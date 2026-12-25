// Anyone can send an athlete list without signing in. Invented data only; Google is replaced by the real script in memory.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');const google=require('../api/google');const manage=require('../api/manage');
const ORIGIN='https://mophstnsport.vercel.app';
const ENTRY={facultyColor:'orange',sportId:'futsal-m',teamName:'สีส้ม',phone:'0800000000',consent:true,requestId:'open-request-0001',players:[{name:'ผู้เล่น สมมติ',position:'',age:30}]};
function setup(t,{quota=2,open='true'}={}){
  const saved={...process.env};
  Object.assign(process.env,{APP_BASE_URL:ORIGIN,LINE_CHANNEL_ID:'123456',LINE_CHANNEL_SECRET:'test-line-secret',SESSION_SECRET:'session-secret-at-least-32-characters-long',
    GOOGLE_APPS_SCRIPT_URL:'https://script.google.com/macros/s/open-form/exec',GOOGLE_BRIDGE_SECRET:'bridge-secret-at-least-32-characters-long'});
  t.after(()=>{for(const k of ['APP_BASE_URL','LINE_CHANNEL_ID','LINE_CHANNEL_SECRET','SESSION_SECRET','GOOGLE_APPS_SCRIPT_URL','GOOGLE_BRIDGE_SECRET'])saved[k]===undefined?delete process.env[k]:process.env[k]=saved[k]});
  const h=harness();h.api.setupGoogleStorage();h.as('');h.props.set('GOOGLE_BRIDGE_SECRET',process.env.GOOGLE_BRIDGE_SECRET);
  h.api.append_('CompetitionConfig',{sportId:'futsal-m',sportName:'ฟุตซอล',type:'ชาย',minPlayers:'1',maxPlayers:'30',fee:'800',quota:String(quota),open});
  t.mock.method(global,'fetch',async(url,options)=>new Response(h.api.doPost({postData:{contents:options.body}}).value,{status:200}));
  async function send(method,args,{origin=ORIGIN,handler=google}={}){
    const res={code:200,setHeader(){},status(n){this.code=n;return this},json(body){this.body=JSON.parse(JSON.stringify(body));return this}};
    await handler({method:'POST',headers:{origin},body:{method,args}},res);return res;
  }
  return {h,send};
}
test('a visitor with no account can send one name or a whole team',async t=>{
  const {h,send}=setup(t);
  const one=await send('registerTeam',[ENTRY]);
  assert.equal(one.code,200);assert.equal(one.body.data.status,'approved');
  const many=Array.from({length:30},(_,i)=>({name:'นักกีฬาชื่อยาวพอสมควร นามสกุลสมมติยาวมากพอสมควร '+i,position:'',age:30}));
  assert.equal((await send('registerTeam',[{...ENTRY,requestId:'open-request-0002',players:many}])).code,200);
  const saved=h.api.competitionRows_('TeamRegistrations');
  assert.equal(saved.length,2);assert.equal(JSON.parse(saved[1].players).length,30);
});
test('Thai names reach the sheet exactly as typed',async t=>{
  const {h,send}=setup(t);
  const typed={...ENTRY,teamName:'ทีม “ส้ม” 🧡',players:[{name:'น้ำผึ้ง ใจดี',position:'หัวหน้าทีม',age:45}]};
  const sent=await send('registerTeam',[typed]);
  assert.equal(sent.code,200,sent.body.error);
  const [row]=h.api.competitionRows_('TeamRegistrations');
  assert.equal(row.teamName,typed.teamName);assert.deepEqual(JSON.parse(row.players),typed.players);
});
test('sending the same request twice keeps one entry, and a full category is refused in plain words',async t=>{
  const {h,send}=setup(t,{quota:1});
  const [a,b]=[await send('registerTeam',[ENTRY]),await send('registerTeam',[ENTRY])];
  assert.equal(a.body.data.id,b.body.data.id);assert.equal(h.api.competitionRows_('TeamRegistrations').length,1);
  const full=await send('registerTeam',[{...ENTRY,requestId:'open-request-0003'}]);
  assert.equal(full.code,409);assert.equal(full.body.code,'QUOTA_FULL');
});
test('the open form cannot choose who it is, and closed sports stay closed',async t=>{
  const {h,send}=setup(t);
  await send('registerTeam',[{...ENTRY,actor:'U-owner',role:'owner',status:'cancelled',fee:0}]);
  const [row]=h.api.competitionRows_('TeamRegistrations');
  assert.equal(row.actor,'public-form');assert.equal(row.fee,'');
  const closed=setup(t,{open:'false'});
  assert.equal((await closed.send('registerTeam',[ENTRY])).body.code,'REGISTRATION_CLOSED');
});
test('other websites cannot post to the form',async t=>{
  const {h,send}=setup(t);
  assert.equal((await send('registerTeam',[ENTRY],{origin:'https://attacker.test'})).code,403);
  assert.equal(h.api.competitionRows_('TeamRegistrations').length,0);
});
test('phone numbers and every staff action still need a signed-in account',async t=>{
  const {send}=setup(t);await send('registerTeam',[ENTRY]);
  const list=await send('getRegisteredTeams',[]);
  assert.equal(list.code,200);assert.doesNotMatch(JSON.stringify(list.body),/0800000000|public-form|open-request/);
  for(const method of ['getTeamRegistrations','getMyRegistrations','updateRegistrationStatus','getManagementData','saveScore','clearScore']){
    assert.equal((await send(method,[])).code,400,method);
    assert.equal((await send(method,[],{handler:manage})).code,401,method);
  }
});

// ---- Seeing, correcting and removing a list that was already sent ----
const people=(...names)=>names.map(name=>({name,position:'',age:30}));
const shown=(...names)=>names.map(name=>({name,age:30}));
async function sent(t,options,entry={}){
  const site=setup(t,options);
  const {body}=await site.send('registerTeam',[{...ENTRY,...entry}]);assert.ok(body.ok,JSON.stringify(body));
  const lists=async()=>(await site.send('getRegisteredTeams',[])).body.data.teams;
  const rows=()=>site.h.api.competitionRows_('TeamRegistrations');
  // Two saves in the same millisecond would look like the same version.
  const change=(list,edit={})=>site.send('updateTeam',[{id:list.id,updated:list.updated,teamName:list.teamName,phone:'',players:list.players,consent:true,...edit}]);
  return {...site,id:body.data.id,lists,rows,change};
}
test('the public list shows who has been entered, so the next person can carry on',async t=>{
  const {lists,id}=await sent(t,{},{players:people('สมชาย สมมติ','สมหญิง สมมติ')});
  const [{updated,...list}]=await lists();
  assert.ok(Date.parse(updated));
  assert.deepEqual(list,{id,facultyColor:'orange',sportId:'futsal-m',teamName:'สีส้ม',status:'approved',players:shown('สมชาย สมมติ','สมหญิง สมมติ')});
});
test('anyone can add, correct and remove names at once, and the phone number is kept',async t=>{
  const {lists,rows,change}=await sent(t,{},{players:[{name:'สมชาย สมมติ',position:'หัวหน้าทีม',age:30},{name:'สมหญง สมมติ',position:'',age:30}]});
  const saved=await change((await lists())[0],{players:shown('สมชาย สมมติ','สมหญิง สมมติ','มาใหม่ สมมติ'),teamName:'ส้มจี๊ด'});
  assert.equal(saved.code,200,JSON.stringify(saved.body));
  const [list]=await lists();
  assert.equal(saved.body.data.updated,list.updated); // the next edit can follow without loading the page again
  assert.deepEqual([list.teamName,list.players],['ส้มจี๊ด',shown('สมชาย สมมติ','สมหญิง สมมติ','มาใหม่ สมมติ')]);
  assert.equal(rows().length,1);assert.equal(rows()[0].phone,'0800000000');assert.equal(rows()[0].status,'approved');
  assert.equal(JSON.parse(rows()[0].players)[0].position,'หัวหน้าทีม');
  await change(list,{phone:'0811111111'});
  assert.equal(rows()[0].phone,'0811111111');
});
test('a list the organisers have not looked at, or have confirmed, can still be edited',async t=>{
  const {h,lists,change}=await sent(t);
  for(const status of ['pending','approved']){
    h.sheets.get('TeamRegistrations').rows[1][10]=status;
    assert.equal((await change((await lists())[0],{players:shown('แก้ตอน '+status)})).code,200,status);
    assert.deepEqual((await lists())[0].players,shown('แก้ตอน '+status));
  }
});
test('two people editing at once: the second is told instead of wiping the first one out',async t=>{
  const {h,lists,change,send}=await sent(t);
  const [seen]=await lists();
  h.sheets.get('TeamRegistrations').rows[1][12]='2026-01-01T00:00:00.000Z';
  for(const late of [await change(seen,{players:shown('คนที่สอง สมมติ')}),await send('cancelTeam',[{id:seen.id,updated:seen.updated}])]){
    assert.equal(late.code,409);assert.equal(late.body.code,'CHANGED');
  }
  assert.deepEqual((await lists())[0].players,shown('ผู้เล่น สมมติ'));
});
test('pressing save again after a lost reply is not an error',async t=>{
  const {h,lists,change,send}=await sent(t);
  const [seen]=await lists();
  h.sheets.get('TeamRegistrations').rows[1][12]=seen.updated='2026-01-01T00:00:00.000Z';
  assert.equal((await change(seen,{players:shown('คนใหม่ สมมติ')})).code,200);
  assert.equal((await change(seen,{players:shown('คนใหม่ สมมติ')})).code,200);
  const [now]=await lists();
  for(let i=0;i<2;i++)assert.equal((await send('cancelTeam',[{id:now.id,updated:now.updated}])).code,200);
  // Saving a list that someone removed in the meantime must not look like it worked.
  assert.equal((await change(now)).body.code,'CHANGED');
});
test('a removed list leaves the public page and frees its place, and the organisers can still find it',async t=>{
  const {lists,rows,send,h}=await sent(t,{quota:1});
  const [{id,updated}]=await lists();
  assert.equal((await send('cancelTeam',[{id,updated}])).code,200);
  assert.deepEqual(await lists(),[]);
  assert.equal(rows()[0].status,'cancelled');assert.match(rows()[0].players,/ผู้เล่น สมมติ/);
  assert.equal((await send('registerTeam',[{...ENTRY,requestId:'open-request-0009'}])).code,200);
  assert.deepEqual(h.api.competitionRows_('AuditLog').map(r=>[r.actor,r.action]),[['public-form','cancelTeam']]);
});
test('every edit records what it replaced',async t=>{
  const {h,lists,change}=await sent(t,{},{players:people('สมชาย สมมติ','สมหญิง สมมติ')});
  await change((await lists())[0],{players:shown('สมชาย สมมติ','มาใหม่ สมมติ'),teamName:'ส้มจี๊ด',phone:'0811111111'});
  const [{action,target}]=h.api.competitionRows_('AuditLog');
  assert.equal(action,'updateTeam');
  for(const part of ['สีส้ม ฟุตซอล ชาย','ลบ สมหญิง สมมติ','เพิ่ม มาใหม่ สมมติ','ชื่อทีมเดิม สีส้ม','เบอร์เดิม 0800000000'])assert.ok(target.includes(part),part+' / '+target);
  assert.doesNotMatch(target,/ลบ สมชาย/);
});
test('edits are checked like a new list',async t=>{
  const {h,lists,change,send}=await sent(t);
  const [list]=await lists();
  for(const bad of [{players:[]},{players:shown(' ')},{players:Array(31).fill({name:'ก',age:30})},{players:['ก']},{teamName:''},{phone:'12'},{consent:false},{id:'none'},{updated:''}])
    assert.equal((await change(list,bad)).code,400,JSON.stringify(bad).slice(0,60));
  for(const method of ['updateTeam','cancelTeam']){
    const other=await send(method,[{id:list.id,updated:list.updated,teamName:'x',phone:'',players:shown('x'),consent:true}],{origin:'https://attacker.test'});
    assert.equal(other.code,403,method);
  }
  h.sheets.get('CompetitionConfig').rows[1][7]='false';
  assert.equal((await change(list,{players:shown('หลังปิดรับ')})).body.code,'REGISTRATION_CLOSED');
  assert.equal((await send('cancelTeam',[{id:list.id,updated:list.updated}])).body.code,'REGISTRATION_CLOSED');
  assert.deepEqual((await lists())[0].players,shown('ผู้เล่น สมมติ'));
});

// ---- Age: always asked for futsal and basketball ----
const ages=(...list)=>list.map((age,i)=>({name:'คนที่ '+i,position:'',age}));
test('futsal and basketball refuse a player without a believable age, other sports never store one',async t=>{
  const {h,send}=setup(t,{quota:9});
  const sport=(sportId,sportName)=>h.api.append_('CompetitionConfig',{sportId,sportName,type:'ชาย',minPlayers:'1',maxPlayers:'30',fee:'0',quota:'9',open:'true'});
  sport('basketball-m','บาสเกตบอล');sport('volleyball-m','วอลเลย์บอล');
  let n=0;const add=(sportId,players)=>send('registerTeam',[{...ENTRY,sportId,players,requestId:'age-request-000'+(++n).toString(36)}]);
  for(const sportId of ['futsal-m','basketball-m']){
    for(const age of [undefined,null,'',0,14,100,2530,35.5,'35'])assert.equal((await add(sportId,ages(30,age))).code,400,sportId+' '+age);
    assert.equal((await add(sportId,ages(15,99))).code,200,sportId);
  }
  assert.equal((await add('volleyball-m',ages(undefined,40))).code,200);
  assert.doesNotMatch(h.api.competitionRows_('TeamRegistrations').at(-1).players,/age/);
  const {sports}=(await send('getCompetitionConfig',[])).body.data;
  assert.deepEqual(sports.map(s=>[s.sportId,s.askAge]),[['futsal-m',true],['basketball-m',true],['volleyball-m',false]]);
});
test('an age can be corrected, a new player needs one, and the old age is on record',async t=>{
  const {h,lists,change}=await sent(t);
  const [list]=await lists();
  assert.equal((await change(list,{players:[...list.players,{name:'มาใหม่ สมมติ'}]})).code,400);
  assert.equal((await change(list,{players:[{name:'ผู้เล่น สมมติ',age:41}]})).code,200);
  assert.deepEqual((await lists())[0].players,[{name:'ผู้เล่น สมมติ',age:41}]);
  assert.match(h.api.competitionRows_('AuditLog')[0].target,/ผู้เล่น สมมติ อายุเดิม 30/);
});
test('a list sent before ages were asked can still lose a name, and be completed later',async t=>{
  const {h,lists,change}=await sent(t,{},{players:people('สมชาย สมมติ','สมหญิง สมมติ')});
  h.sheets.get('TeamRegistrations').rows[1][7]=JSON.stringify([{name:'สมชาย สมมติ',position:''},{name:'สมหญิง สมมติ',position:''}]);
  const [list]=await lists();
  assert.deepEqual(list.players,[{name:'สมชาย สมมติ'},{name:'สมหญิง สมมติ'}]);
  assert.equal((await change(list,{players:[{name:'สมหญิง สมมติ'}]})).code,200);
  assert.equal((await change((await lists())[0],{players:shown('สมหญิง สมมติ')})).code,200);
  assert.deepEqual((await lists())[0].players,shown('สมหญิง สมมติ'));
});
