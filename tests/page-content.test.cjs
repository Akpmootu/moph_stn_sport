// The public page draws what staff saved, falls back to its own text, and never runs what they typed.
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {harness}=require('./helpers/google.cjs');
const {site,strip}=require('./helpers/site.cjs');
const HTML=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
const EVIL='<script>x</script>"><img src=x onerror=y>';
const fresh=(content={})=>{
  const h=harness();h.api.setupGoogleStorage();
  for(const [section,value] of Object.entries(content))h.api.append_('SiteContent',{key:section,value:JSON.stringify(value),updated:'1',actor:'a'});
  return h;
};
const VENUE={sports:['futsal'],title:'ฟุตซอล',name:'สนามใหม่',area:'อ.ละงู',from:'09.00',shared:false,map:'https://maps.app.goo.gl/new'};
const RULES={facts:['ข้อใหม่','สาย A: รพ.สตูล, คปสอ.มะนัง'],points:{won:5,drawn:1,lost:0},sharedThird:true,sides:[{name:'ทีมผสม',facts:[['ลงแข่งขัน','7 คน']],ages:[],ageNote:''}],notes:[['หมายเหตุ',['บรรทัดหนึ่ง']]],fileName:'ฉบับแก้ไข',fileId:'FILE9'};
const FEES={due:'10 มกราคม 2570',note:'หมายเหตุใหม่',unit:'ทีมละ',contactName:'ผู้ประสาน สมมติ',contactPhone:'081-234-5678',items:[{sport:'futsal',name:'ฟุตซอล (รวม)',amount:1500},{sport:'badminton',name:'แบดมินตัน',amount:500},{sport:'esport',name:'ROV',amount:0}]};

test('without edits the fees read exactly as the page is written',async()=>{
  const {nodes}=await site(fresh());
  for(const [id,mark] of [['homeFeeList','<ul class="home-fee-list"'],['trFeeList','<ul class="tr-fee-list"']])
    assert.equal(strip(nodes[id].innerHTML).trim(),strip(HTML.split(mark)[1].split('</ul>')[0].replace(/^[^>]*>/,'')).trim(),id);
});
test('edited fees change the list, the total, the due date and the contact on both pages',async()=>{
  const {nodes}=await site(fresh({fees:FEES}));
  for(const id of ['homeFeeList','trFeeList']){
    const text=strip(nodes[id].innerHTML);
    assert.match(text,/ฟุตซอล \(รวม\) ทีมละ 1,500 บาท/);assert.match(text,/ROV ไม่มีค่าใช้จ่าย/);assert.match(text,/รวมทุกรายการ 2,000 บาท/);assert.doesNotMatch(text,/บาสเกตบอล/);
  }
  assert.match(strip(nodes.trFeeSummary.innerHTML),/2,000 บาท.*ชำระภายในวันที่ 10 มกราคม 2570/);
  assert.equal(nodes.feeDue.textContent,'10 มกราคม 2570');
  for(const id of ['feeContact','trFeeContact']){assert.match(nodes[id].innerHTML,/href="tel:0812345678"/);assert.match(nodes[id].innerHTML,/ผู้ประสาน สมมติ/)}
});
test('edited venues show on the pages and on matches without a place of their own',async()=>{
  const {nodes,window}=await site(fresh({venues:[VENUE]}));
  assert.match(nodes.homeVenues.innerHTML,/สนามใหม่/);assert.match(nodes.scheduleVenues.innerHTML,/maps\.app\.goo\.gl\/new/);
  assert.equal(window.Satun.events.find(e=>e.id==='futsal').venue,'สนามใหม่');
  assert.equal(window.Satun.events.find(e=>e.id==='badminton').venue,'รอประกาศสถานที่');
});
test('edited rules drive the rules page, the points and shared third place',async()=>{
  const {nodes,goto}=await site(fresh({'rules:futsal':RULES}),{hash:'#rules?sport=futsal'});goto('#rules?sport=futsal');
  const page=nodes.rulesView.innerHTML;
  assert.match(page,/ข้อใหม่/);assert.match(page,/7 คน/);assert.match(page,/ดาวน์โหลดฉบับแก้ไข/);assert.match(page,/\/api\/file\?id=FILE9/);assert.doesNotMatch(page,/ลงสนามตามกลุ่มอายุ/);
});
test('team order in a group follows the edited draw line',async()=>{
  const draw=async content=>{const {nodes,goto,click}=await site(fresh(content));goto('#results');click({openSport:'futsal',openCategory:'ฟุตซอลหญิง'});return strip(nodes.bracketView.innerHTML.split('<tbody>')[1].split('</tr>')[0])};
  assert.match(await draw({}),/มะนัง/);assert.match(await draw({'rules:futsal':RULES}),/รพ\.สตูล/);
});
test('calendar notes come from the settings',async()=>{
  const plain=await site(fresh());assert.match(plain.nodes.calendarGrid.innerHTML,/กวป\./);assert.match(plain.nodes.calendarGrid.innerHTML,/พิธีเปิด/);
  const {nodes}=await site(fresh({calendar:[{date:'2027-01-05',text:'ประชุมผู้จัดการทีม',feature:true}]}));
  assert.match(nodes.calendarGrid.innerHTML,/ประชุมผู้จัดการทีม/);assert.doesNotMatch(nodes.calendarGrid.innerHTML,/กวป\./);
});
test('the calendar opens on the month being played and can turn to another month with matches',async()=>{
  const h=fresh(),e=h.api.rows_('Events').find(e=>e.eventKey==='futsal-2570-1');
  assert.equal((await site(h)).nodes.calendarMonths.hidden,true);
  h.api.upsert_('Events','eventKey',{...e,startsAt:'2027-02-03T13:00:00+07:00'});
  const {nodes,click}=await site(h);
  assert.match(nodes.calendarTitle.textContent,/มกราคม/);assert.equal(nodes.calendarMonths.hidden,false);
  click({month:'1'});assert.match(nodes.calendarTitle.textContent,/กุมภาพันธ์ 2570/);
  assert.match((await site(h,{now:'2027-02-02T03:00:00Z'})).nodes.calendarTitle.textContent,/กุมภาพันธ์/);
});
test('the welcome announcement can be switched off or kept longer',async()=>{
  const open=async(value,now)=>Boolean((await site(fresh(value?{welcome:value}:{}),{now})).nodes.welcome.open);
  assert.equal(await open(null),true);assert.equal(await open({show:false,until:'2027-01-23'}),false);
  assert.equal(await open({show:true,until:'2027-02-01'},'2027-01-30T03:00:00Z'),true);
});
test('what staff type is shown as text, never run',async()=>{
  const {nodes,goto}=await site(fresh({
    venues:[{...VENUE,title:EVIL,name:EVIL,area:EVIL,from:EVIL,map:'javascript:alert(1)'}],
    fees:{...FEES,due:EVIL,note:EVIL,unit:EVIL,contactName:EVIL,contactPhone:EVIL,items:[{sport:'futsal',name:EVIL,amount:1}]},
    'rules:futsal':{facts:[EVIL],points:null,sharedThird:false,sides:[{name:EVIL,facts:[[EVIL,EVIL]],ages:[[EVIL,EVIL,EVIL]],ageNote:EVIL}],notes:[[EVIL,[EVIL]]],fileName:EVIL,fileId:EVIL},
    calendar:[{date:'2027-01-05',text:EVIL,feature:false}]
  }),{hash:'#rules?sport=futsal'});goto('#rules?sport=futsal');
  for(const [id,{innerHTML}] of Object.entries(nodes)){assert.ok(!String(innerHTML).includes('<script>'),id);assert.ok(!String(innerHTML).includes('<img src=x'),id);assert.ok(!String(innerHTML).includes('href="javascript:'),id)}
});
test('a sport added later gets a drawn picture instead of a missing file',async()=>{
  const h=fresh();h.api.append_('Sports',{id:'snew1',name:'ปิงปอง',short:'ปิงปอง',icon:'🏓',color:'#112233',dates:'[]'});
  const {window,nodes}=await site(h);
  assert.match(window.Satun.art('card','snew1'),/^data:image\/svg\+xml,/);assert.match(window.Satun.art('card','futsal'),/assets\/card-futsal\.webp$/);
  assert.doesNotMatch(nodes.sportsHome.innerHTML,/card-snew1/);
  assert.match((await site(fresh({images:{'card-futsal':'PIC1'}}))).window.Satun.art('card','futsal'),/\/api\/file\?id=PIC1$/);
});
test('an older backend without content leaves the page as written',async()=>{
  const h=fresh(),original=h.api.getPublicData;h.api.getPublicData=()=>{const d=original();delete d.content;return d};
  const {nodes}=await site(h);assert.match(nodes.homeVenues.innerHTML,/รัชกิจประการ/);assert.equal(nodes.welcome.open,true);
});
test('pictures stay as written until one is replaced, everywhere it appears',async()=>{
  const img=(mark,key)=>({mark,dataset:{[mark==='data-pic'?'pic':'samePic']:key},src:`assets/${key}.webp`,getAttribute(){return this.src},closest:()=>null});
  const marked=[img('data-pic','logo'),img('data-same-pic','logo'),img('data-pic','line-group')],h=fresh();
  await site(h,{marked});assert.deepEqual(marked.map(i=>i.src),['assets/logo.webp','assets/logo.webp','assets/line-group.webp']);
  const original=h.api.getPublicData;h.api.getPublicData=()=>({...original(),content:{images:{logo:'file1'}}});
  await site(h,{marked});assert.deepEqual(marked.map(i=>i.src),['/api/file?id=file1','/api/file?id=file1','assets/line-group.webp']);
});
test('removing every match does not bring back the old list of days',async()=>{
  const h=fresh();h.api.deleteEvents({keys:h.api.getPublicData().events.map(e=>e.eventKey)});
  const {window}=await site(h);assert.equal(window.Satun.events.length,0);
});
test('every editable text and picture has a unique key and a name staff can read',()=>{
  for(const kind of ['text','pic']){
    const tags=[...HTML.matchAll(new RegExp(`<[^>]*data-${kind}="([^"]+)"[^>]*>`,'g'))];
    assert.ok(tags.length>=(kind==='text'?35:8),kind+tags.length);
    assert.equal(new Set(tags.map(m=>m[1])).size,tags.length);
    for(const [tag,key] of tags){assert.match(key,/^[a-z][a-z0-9-]{0,40}$/);assert.match(tag,/data-name="[^"]+"/,key)}
  }
  // Text is replaced whole, so an element that contains other elements must not be marked.
  for(const [,,inner] of HTML.matchAll(/<(\w+)[^>]*data-text="[^"]+"[^>]*>([\s\S]*?)<\/\1>/g))assert.doesNotMatch(inner,/</,inner);
});
