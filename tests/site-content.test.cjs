// Everything the site shows besides the programme: stored as changes on top of what the code says.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {staff}=require('./helpers/staff.cjs');
const VENUE={sports:['futsal'],title:'ฟุตซอล',name:'สนามทดสอบ',area:'อ.เมือง',from:'09.00',shared:false,map:'https://maps.app.goo.gl/abc'};
const FEES={due:'5 มกราคม 2570',note:'หมายเหตุ',unit:'คปสอ.ละ',contactName:'ผู้ประสาน สมมติ',contactPhone:'081-234-5678',items:[{sport:'futsal',name:'ฟุตซอล',amount:1500},{sport:'esport',name:'ROV',amount:0}]};
const PNG={mimeType:'image/png',base64:Buffer.from([137,80,78,71,13,10,26,10,1,2]).toString('base64'),name:'a.png'};
const PDF={mimeType:'application/pdf',base64:Buffer.from('%PDF-1.7 test').toString('base64'),name:'ระเบียบ.pdf'};

test('nothing is stored until someone saves, and the site says so',async t=>{
  const {h,seen}=staff(t);assert.deepEqual(seen().content,{});
  h.sheets.delete('SiteContent');assert.deepEqual(seen().content,{});
});
test('a saved section reaches the public site and can go back to the original',async t=>{
  const {h,ok,seen}=staff(t);h.sheets.delete('SiteContent');
  const {updated}=await ok('mgr','saveContent',{section:'venues',value:[VENUE],updated:''});
  assert.deepEqual(seen().content,{venues:[VENUE]});
  assert.deepEqual(JSON.parse(JSON.stringify(h.api.publicRequest_('getSiteContent',[]))),{venues:[VENUE]});
  await ok('mgr','saveContent',{section:'venues',value:null,updated});
  assert.deepEqual(seen().content,{});
});
test('two people editing the same section do not overwrite each other',async t=>{
  const {ok,refused,seen}=staff(t);
  const first=await ok('mgr','saveContent',{section:'texts',value:{'home-title':'หนึ่ง'},updated:''});
  await refused(/มีคนแก้/,'own','saveContent',{section:'texts',value:{'home-title':'สอง'},updated:''});
  assert.equal(seen().content.texts['home-title'],'หนึ่ง');
  await ok('own','saveContent',{section:'texts',value:{'home-title':'สอง'},updated:first.updated});
  assert.equal(seen().content.texts['home-title'],'สอง');
  assert.equal((await ok('mgr','getManagementData')).contentUpdated.texts.length>0,true);
});
test('a section going back to the original still counts as a change for others',async t=>{
  const {ok,refused}=staff(t);
  const first=await ok('mgr','saveContent',{section:'texts',value:{'home-title':'หนึ่ง'},updated:''});
  await ok('mgr','saveContent',{section:'texts',value:null,updated:first.updated});
  await refused(/มีคนแก้/,'own','saveContent',{section:'texts',value:{'home-title':'สอง'},updated:first.updated});
});
test('a damaged cell falls back to the original instead of breaking the site',async t=>{
  const {h,ok,seen}=staff(t);await ok('mgr','saveContent',{section:'venues',value:[VENUE],updated:''});
  h.sheets.get('SiteContent').rows[1][1]='{พัง';
  assert.deepEqual(seen().content,{});
});
test('values that would break or endanger the page are refused',async t=>{
  const {refused}=staff(t),bad=(section,value)=>refused(/ไม่ถูกต้อง|ไม่ครบ/,'mgr','saveContent',{section,value,updated:''});
  await bad('secrets',{});await bad('__proto__',{});
  await bad('venues',[{...VENUE,map:'javascript:alert(1)'}]);await bad('venues',[{...VENUE,name:''}]);await bad('venues',[{...VENUE,sports:['ไม่มี']}]);
  await bad('fees',{...FEES,items:[{sport:'futsal',name:'ฟุตซอล',amount:-1}]});await bad('fees',{...FEES,contactPhone:'<b>'});
  await bad('teams',[{id:'red',name:'แดง',agency:'รพ.',color:'red'}]);await bad('teams',[{id:'red',name:'แดง',agency:'รพ.',color:'#ff0000'}]);
  await bad('texts',{'home-title':5});await bad('images',{logo:'not-uploaded'});
  await bad('calendar',[{date:'14/1',text:'กวป.',feature:false}]);await bad('welcome',{show:'yes',until:'2027-01-23'});
  await bad('rules:futsal',{facts:'x'});await bad('rules:none',{facts:[],points:null,sharedThird:false,sides:[],notes:[],fileName:'',fileId:''});
});
test('unknown fields are dropped before saving',async t=>{
  const {ok,seen}=staff(t);await ok('mgr','saveContent',{section:'venues',value:[{...VENUE,extra:'<script>'}],updated:''});
  assert.deepEqual(seen().content.venues,[VENUE]);
});
test('scorers cannot change what the site shows',async t=>{
  const {refused}=staff(t);
  for(const [method,data] of [['saveContent',{section:'texts',value:{},updated:''}],['uploadFile',{file:PNG}],['deleteNews',{id:'n1'}],['restoreNews',{id:'n1'}],['addSport',{name:'ก',short:'ก',icon:'🏓',color:'#112233'}],['deleteSport',{id:'futsal'}],['saveCompetition',{sportId:'futsal-m'}],['deleteCompetition',{sportId:'futsal-m'}]])
    await refused(/สิทธิ์/,'ref',method,data);
});

test('a new fee changes what the site charges and the total owed',async t=>{
  const {h,ok}=staff(t);
  h.api.append_('CompetitionConfig',{sportId:'futsal-m',sportName:'ฟุตซอล',type:'ชาย',minPlayers:1,maxPlayers:15,fee:800,quota:5,open:'true'});
  h.api.append_('CompetitionConfig',{sportId:'badminton-md',sportName:'แบดมินตัน',type:'ชายคู่',minPlayers:1,maxPlayers:15,fee:800,quota:5,open:'true'});
  const fee=id=>h.api.publicRequest_('getCompetitionConfig',[]).sports.find(s=>s.sportId===id).fee;
  assert.equal(fee('futsal-m'),1000);
  for(const [i,sportId] of ['futsal-m','badminton-md'].entries())h.api.append_('TeamRegistrations',{id:'t'+i,actor:'public-form',requestId:'r'+i,facultyColor:'red',sportId,teamName:'ก',phone:'',players:'[]',consent:true,fee:'',status:'approved',created:'',updated:''});
  assert.equal(h.api.feeEstimate_('red'),2000);
  await ok('mgr','saveContent',{section:'fees',value:FEES,updated:''});
  assert.equal(fee('futsal-m'),1500);assert.equal(fee('badminton-md'),0,'a sport no longer on the fee list is free');
  assert.equal(h.api.feeEstimate_('red'),1500);
});
test('which sports ask for ages follows the setting',async t=>{
  const {h,ok}=staff(t);
  for(const sportId of ['futsal-m','petanque'])h.api.append_('CompetitionConfig',{sportId,sportName:'ก',type:'ข',minPlayers:1,maxPlayers:15,fee:0,quota:5,open:'true'});
  const asks=()=>h.api.publicRequest_('getCompetitionConfig',[]).sports.filter(s=>s.askAge).map(s=>s.sportId).join();
  assert.equal(asks(),'futsal-m');
  await ok('mgr','saveContent',{section:'entry',value:{askAge:['petanque']},updated:''});assert.equal(asks(),'petanque');
});
test('team names and colours change everywhere, and the eight teams stay',async t=>{
  const {ok,refused,seen}=staff(t),teams=seen().teams.map(x=>x.id==='red'?{...x,name:'สีแดงเข้ม',color:'#aa0000'}:x);
  await ok('mgr','saveContent',{section:'teams',value:teams,updated:''});
  assert.deepEqual(seen().teams,teams);
  await refused(/ไม่ถูกต้อง/,'mgr','saveContent',{section:'teams',value:teams.slice(1),updated:''});
});

test('a picture is public only while the site uses it',async t=>{
  const {h,ok}=staff(t),get=id=>JSON.parse(h.api.doPost({postData:{contents:JSON.stringify({method:'getSiteFile',args:[id]})}}).value);
  const {id}=await ok('mgr','uploadFile',{file:PNG});
  assert.equal(get(id).ok,false,'uploaded but not used yet');
  const {updated}=await ok('mgr','saveContent',{section:'images',value:{'fee-poster':id},updated:''});
  assert.deepEqual(get(id).data,{mimeType:'image/png',name:'a.png',base64:PNG.base64});
  await ok('mgr','saveContent',{section:'images',value:{},updated});
  assert.equal(get(id).ok,false);
  assert.equal(get('ไม่มี').ok,false);
});
test('rule documents may be PDF or Word; anything whose content does not match is refused',async t=>{
  const {ok,refused,seen}=staff(t);
  const {id}=await ok('mgr','uploadFile',{file:PDF});
  await ok('mgr','saveContent',{section:'rules:futsal',value:{facts:['ก'],points:{won:3,drawn:1,lost:0},sharedThird:false,sides:[{name:'ชาย',facts:[['ลงแข่ง','5 คน']],ages:[['ไม่เกิน 34','2536','1']],ageNote:''}],notes:[['แต้ม',['ชนะ 3']]],fileName:'ระเบียบ',fileId:id},updated:''});
  assert.equal(seen().content['rules:futsal'].fileId,id);
  for(const file of [{...PNG,mimeType:'image/svg+xml'},{...PNG,mimeType:'application/pdf'},{...PDF,mimeType:'image/png'},{...PNG,mimeType:'text/html'}])await refused(/ไฟล์/,'mgr','uploadFile',{file});
  await refused(/ไม่ถูกต้อง/,'mgr','saveContent',{section:'images',value:{logo:id},updated:''});
});

test('news can be removed, brought back and given another picture',async t=>{
  const {h,ok,refused,seen}=staff(t),ids=()=>seen().articles.map(n=>n.id);
  await ok('mgr','deleteNews',{id:'n1'});assert.ok(!ids().includes('n1'));
  assert.equal((await ok('mgr','getManagementData')).news.find(n=>n.id==='n1').status,'deleted');
  await ok('mgr','restoreNews',{id:'n1'});assert.ok(ids().includes('n1'));
  const n2=seen().articles.find(n=>n.id==='n2');
  await ok('mgr','updateNews',{...n2,image:PNG});
  const image=seen().articles.find(n=>n.id==='n2').imageId;assert.ok(image);
  assert.match(h.api.getNewsImage(image),/^data:image\/png/);
  await ok('mgr','updateNews',{id:'n2',type:n2.type,title:'ใหม่',body:n2.body});
  assert.equal(seen().articles.find(n=>n.id==='n2').imageId,image,'an edit that says nothing about the picture keeps it');
  await ok('mgr','updateNews',{id:'n2',type:n2.type,title:'ใหม่',body:n2.body,removeImage:true});
  assert.equal(seen().articles.find(n=>n.id==='n2').imageId,'');
  assert.throws(()=>h.api.getNewsImage(image));
  await refused(/ไม่พบข่าว/,'mgr','deleteNews',{id:'none'});
});
test('a picture of removed news is no longer public',async t=>{
  const {h,ok,seen}=staff(t),n=seen().articles[0];await ok('mgr','updateNews',{...n,image:PNG});
  const image=seen().articles[0].imageId;await ok('mgr','deleteNews',{id:n.id});assert.throws(()=>h.api.getNewsImage(image));
});

test('a sport can be added, edited and removed while nothing depends on it',async t=>{
  const {ok,refused,seen}=staff(t);
  const {id}=await ok('mgr','addSport',{name:'เทเบิลเทนนิส',short:'ปิงปอง',icon:'🏓',color:'#112233'});
  assert.match(id,/^[a-z0-9]+$/,'the part before a dash names the sport in entry ids');
  await ok('mgr','saveSport',{id,name:'ปิงปอง',short:'ปิงปอง',icon:'🏓',color:'#445566'});
  assert.equal(seen().sports.find(s=>s.id===id).color,'#445566');
  await ok('mgr','saveSport',{id,name:'ปิงปองคู่',short:'ปิงปอง'});
  assert.equal(seen().sports.find(s=>s.id===id).color,'#445566','the earlier page sends only names');
  await ok('mgr','deleteSport',{id});assert.ok(!seen().sports.some(s=>s.id===id));
  await refused(/ยังมี/,'mgr','deleteSport',{id:'futsal'});
  await refused(/ไม่ถูกต้อง/,'mgr','addSport',{name:'ก',short:'ก',icon:'🏓',color:'red'});
});
test('entry settings open, close and add categories, and keep those already used',async t=>{
  const {h,ok,refused}=staff(t);
  const row={sport:'futsal',sportName:'ฟุตซอล',type:'ชาย',minPlayers:5,maxPlayers:15,fee:0,quota:2,open:true};
  const {sportId}=await ok('mgr','saveCompetition',row);
  assert.match(sportId,/^futsal-[a-z0-9]+$/);
  const config=()=>h.api.publicRequest_('getCompetitionConfig',[]).sports.find(s=>s.sportId===sportId);
  assert.equal(config().open,true);
  await ok('mgr','saveCompetition',{...row,sportId,open:false,maxPlayers:20});
  assert.deepEqual([config().open,config().maxPlayers],[false,20]);
  await refused(/ไม่ถูกต้อง/,'mgr','saveCompetition',{...row,sportId,minPlayers:10,maxPlayers:5});
  await refused(/ไม่ถูกต้อง/,'mgr','saveCompetition',{...row,sportId,quota:0});
  h.api.append_('TeamRegistrations',{id:'t',actor:'public-form',requestId:'r',facultyColor:'red',sportId,teamName:'ก',phone:'',players:'[]',consent:true,fee:'',status:'approved',created:'',updated:''});
  await refused(/ลงชื่อ/,'mgr','deleteCompetition',{sportId});
  const other=(await ok('mgr','saveCompetition',{...row,type:'หญิง'})).sportId;
  await ok('mgr','deleteCompetition',{sportId:other});
  assert.deepEqual((await ok('mgr','getManagementData')).competition.map(r=>r.sportId),[sportId]);
});
test('scorers do not receive settings or removed items',async t=>{
  const {ok}=staff(t);await ok('mgr','deleteEvents',{keys:['futsal-2570-1']});await ok('mgr','deleteNews',{id:'n1'});
  const data=await ok('ref','getManagementData');
  assert.ok(!data.events.some(e=>e.status==='deleted'));assert.deepEqual([data.news,data.competition],[[],[]]);
});
test('settings read back from the sheet as text still work',async t=>{
  const {h,ok}=staff(t);
  const {sportId}=await ok('mgr','saveCompetition',{sport:'futsal',sportName:'ฟุตซอล',type:'ชาย',minPlayers:5,maxPlayers:15,fee:0,quota:2,open:true});
  const rows=h.sheets.get('CompetitionConfig').rows;rows[1]=rows[1].map(String);
  assert.deepEqual(JSON.parse(JSON.stringify(h.api.publicRequest_('getCompetitionConfig',[]).sports.find(s=>s.sportId===sportId))),{sportId,sportName:'ฟุตซอล',type:'ชาย',minPlayers:5,maxPlayers:15,fee:1000,quota:2,open:true,askAge:true});
});
test('the date line of news can be corrected and stays when left alone',async t=>{
  const {ok,seen}=staff(t),n=seen().articles.find(n=>n.id==='n1'),read=()=>seen().articles.find(n=>n.id==='n1').date;
  await ok('mgr','updateNews',{id:'n1',type:n.type,title:n.title,body:n.body});assert.equal(read(),n.date);
  await ok('mgr','updateNews',{id:'n1',type:n.type,title:n.title,body:n.body,date:'5 มกราคม 2570'});assert.equal(read(),'5 มกราคม 2570');
});
test('a sport stays while a deleted match could still be restored to it',async t=>{
  const {ok,refused,seen}=staff(t),{id}=await ok('mgr','addSport',{name:'เทเบิลเทนนิส',short:'ปิงปอง',icon:'🏓',color:'#112233'});
  const match={eventKey:id+'-1',sport:id,startsAt:'2027-01-06T09:00:00+07:00',venue:'รอประกาศสถานที่',status:'scheduled',label:'พิธีเปิด'};
  await ok('mgr','saveEvent',match);await ok('mgr','deleteEvents',{keys:[match.eventKey]});
  await refused(/คู่แข่งขันที่ลบแล้ว/,'mgr','deleteSport',{id});
  await ok('mgr','restoreEvents',{keys:[match.eventKey]});assert.ok(seen().sports.some(s=>s.id===id));
  // Moving the match to another sport frees this one.
  await ok('mgr','saveEvent',{...match,sport:'futsal'});await ok('mgr','deleteSport',{id});assert.ok(!seen().sports.some(s=>s.id===id));
});
