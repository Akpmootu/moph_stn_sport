// ใบสมัครทีมในหน้าผู้จัดการ: handler ของ Vercel → bridge ที่ลงลายเซ็น → Apps Script จริงบนชีตจำลอง
// ข้อมูลสมมติทั้งหมด ไม่ติดต่อ LINE, Google หรือ Vercel จริง
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');
const auth=require('../lib/auth.cjs');
const manageHandler=require('../api/manage');
const googleHandler=require('../api/google');

const ORIGIN='https://mophstnsport.vercel.app';
const SPORT={sportId:'futsal-m',sportName:'ฟุตซอล',type:'ทีมชาย',minPlayers:1,maxPlayers:10,fee:800,quota:1,open:true};
const TEAM={facultyColor:'orange',sportId:'futsal-m',teamName:'ทีมส้มสมมติ',phone:'0812345678',consent:true,
  players:[{name:'นักกีฬาสมมติ',position:'กองหน้า',jerseyNo:'9',age:35}],requestId:'manager-req-0001'};

function setup(t){
  Object.assign(process.env,{APP_BASE_URL:ORIGIN,LINE_CHANNEL_ID:'123456',LINE_CHANNEL_SECRET:'test-line-secret',
    SESSION_SECRET:'session-secret-at-least-32-characters-long',GOOGLE_BRIDGE_SECRET:'bridge-secret-at-least-32-characters-long',
    GOOGLE_APPS_SCRIPT_URL:'https://script.google.com/macros/s/testdeployment/exec'});
  const h=harness();
  h.api.setupGoogleStorage();
  h.props.set('GOOGLE_BRIDGE_SECRET',process.env.GOOGLE_BRIDGE_SECRET);
  h.api.append_('CompetitionConfig',SPORT);
  const user=(id,role,status)=>h.api.append_('Users',{id,lineName:id,picture:'',role,status,created:'',updated:''});
  user('mgr','manager','active');user('own','owner','active');user('view','viewer','active');user('off','manager','disabled');
  h.as('');
  t.mock.method(global,'fetch',async(_,options)=>({ok:true,json:async()=>JSON.parse(h.api.doPost({postData:{contents:options.body}}).value)}));
  async function send(handler,actor,method,...args){
    const headers={origin:ORIGIN};
    if(actor)headers.cookie='satun_session='+auth.sign({kind:'session',sub:actor,exp:Date.now()+300000});
    const res={setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this}};
    await handler({method:'POST',headers,body:{method,args}},res);
    return res;
  }
  return {h,call:(actor,method,...args)=>send(manageHandler,actor,method,...args),publicCall:(method,...args)=>send(googleHandler,null,method,...args)};
}

test('manager and owner list every applicant with the details needed for review',async t=>{
  const {call}=setup(t);
  const {body:{data:{id}}}=await call('applicant','registerTeam',TEAM);
  for(const actor of ['mgr','own']){
    const r=await call(actor,'getTeamRegistrations');
    assert.equal(r.code,200,JSON.stringify(r.body));
    const [{created,...team}]=r.body.data.teams;
    assert.ok(!Number.isNaN(Date.parse(created)));
    // เท่ากันทุก field: actor และ requestId ของผู้สมัครต้องไม่หลุดมา
    assert.deepEqual(team,{id,facultyColor:'orange',sportId:'futsal-m',teamName:'ทีมส้มสมมติ',phone:'0812345678',status:'approved',players:TEAM.players});
  }
});

test('applicants, viewers and disabled managers cannot list registrations',async t=>{
  const {call}=setup(t);
  await call('applicant','registerTeam',TEAM);
  for(const actor of ['applicant','view','off']){
    const r=await call(actor,'getTeamRegistrations');
    assert.equal(r.code,403,actor);
    assert.ok(!JSON.stringify(r.body).includes(TEAM.phone));
  }
  assert.equal((await call(null,'getTeamRegistrations')).code,401);
});

test('the registration list is not reachable through the public endpoint',async t=>{
  const {publicCall}=setup(t);
  assert.equal((await publicCall('getTeamRegistrations')).code,400);
});

test('the listed id can be used to change a status, and the list shows the result',async t=>{
  const {call}=setup(t);
  await call('applicant','registerTeam',TEAM);
  const {id}=(await call('mgr','getTeamRegistrations')).body.data.teams[0];
  assert.equal((await call('mgr','updateRegistrationStatus',{id,status:'approved'})).code,200);
  assert.equal((await call('mgr','getTeamRegistrations')).body.data.teams[0].status,'approved');
});

test('one unreadable player list does not hide the other registrations',async t=>{
  const {h,call}=setup(t);
  await call('applicant','registerTeam',TEAM);
  await call('applicant','registerTeam',{...TEAM,facultyColor:'red',requestId:'manager-req-0002'});
  h.sheets.get('TeamRegistrations').rows[1][7]='not json';
  const r=await call('mgr','getTeamRegistrations');
  assert.equal(r.code,200,JSON.stringify(r.body));
  assert.deepEqual(r.body.data.teams.map(x=>x.players.length),[0,1]);
});

// หน้าจอ: รันสคริปต์จริงจาก Features.html กับ API ชุดเดียวกันข้างต้น จำลองเฉพาะ DOM
function openScreen(call){
  const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Features.html'),'utf8');
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(code=>code.includes('window.showTeamRegistrations='));
  assert.ok(script,'missing team registration manager screen');
  const escapeHTML=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
  const toasts=[];
  const answers=[],window={Satun:{escapeHTML,confirm:async()=>answers.shift(),toast:m=>toasts.push(m),rpc:async()=>({sports:[SPORT]})}};
  vm.runInNewContext(script,{window,Date,Map});
  const list={innerHTML:'',querySelectorAll:()=>[]},alert={textContent:''};
  const manage=async(...args)=>{const {body}=await call('mgr',...args);if(!body.ok)throw Error(body.error);return body.data};
  return {list,alert,toasts,answers,
    open:()=>window.showTeamRegistrations({list,alert,manage,teams:[{id:'orange',name:'สีส้ม'},{id:'red',name:'สีแดง'}]}),
    save:(id,status)=>list.onsubmit({preventDefault(){},target:{dataset:{id},elements:{status:{value:status}},querySelector:()=>({})}})};
}
const chosen=html=>[...html.matchAll(/<option value="(\w+)" selected>/g)].map(m=>m[1]);

test('screen shows who applied, with contact and players, in readable names',async t=>{
  const {call}=setup(t);await call('applicant','registerTeam',TEAM);
  const s=openScreen(call);await s.open();
  for(const text of ['สีส้ม','ฟุตซอล','ทีมชาย','ทีมส้มสมมติ','0812345678','นักกีฬาสมมติ','อายุ 35 ปี','ลงทะเบียนแล้ว'])assert.ok(s.list.innerHTML.includes(text),text);
});

test('screen escapes text typed by applicants',async t=>{
  const {call}=setup(t);
  await call('applicant','registerTeam',{...TEAM,teamName:'<img src=x onerror=1>',players:[{name:'<b>x</b>',position:'"><i>',age:35}]});
  const s=openScreen(call);await s.open();
  assert.doesNotMatch(s.list.innerHTML,/<img|<b>x|<i>/);
});

test('screen says so when nobody has applied',async t=>{
  const s=openScreen(setup(t).call);await s.open();
  assert.match(s.list.innerHTML,/ยังไม่มีใบสมัคร/);
});

test('saving a status updates the sheet and the screen',async t=>{
  const {h,call}=setup(t);const {id}=(await call('applicant','registerTeam',TEAM)).body.data;
  const s=openScreen(call);await s.open();await s.save(id,'approved');
  assert.equal(h.sheets.get('TeamRegistrations').rows[1][10],'approved');
  assert.deepEqual(chosen(s.list.innerHTML),['approved']);
  assert.equal(s.toasts.length,1);assert.equal(s.alert.textContent,'');
});

test('a refused change explains why and shows the status still on record',async t=>{
  const {call}=setup(t);
  const first=(await call('applicant','registerTeam',TEAM)).body.data.id;
  await call('mgr','updateRegistrationStatus',{id:first,status:'rejected'});
  await call('other','registerTeam',{...TEAM,requestId:'manager-req-0002'});
  const s=openScreen(call);await s.open();await s.save(first,'approved');
  assert.match(s.alert.textContent,/ครบจำนวน/);
  // แถบแจ้งเตือนอยู่บนสุดของแผง จึงต้องบอกเหตุผลใน toast ที่เห็นได้จากทุกตำแหน่งด้วย
  assert.equal(s.toasts.length,1);assert.match(s.toasts[0],/ครบจำนวน/);
  assert.deepEqual(chosen(s.list.innerHTML),['approved','rejected']);
});

test('nothing waits for review, and removed lists go to the bottom where they can be brought back',async t=>{
  const {h,call}=setup(t);
  await call('applicant','registerTeam',TEAM);
  await call('applicant','registerTeam',{...TEAM,facultyColor:'red',requestId:'manager-req-0002'});
  const rows=h.sheets.get('TeamRegistrations').rows;rows[1][10]='pending';rows[2][10]='cancelled';
  const s=openScreen(call);await s.open();
  assert.deepEqual(chosen(s.list.innerHTML),['approved','cancelled']);
  assert.doesNotMatch(s.list.innerHTML,/รอตรวจสอบ/);
  await s.save(rows[2][0],'approved');
  assert.deepEqual(chosen(s.list.innerHTML),['approved','approved']);
});

test('removing a list asks first',async t=>{
  const {h,call}=setup(t);const {id}=(await call('applicant','registerTeam',TEAM)).body.data;
  const s=openScreen(call),status=()=>h.sheets.get('TeamRegistrations').rows[1][10];await s.open();
  s.answers.push(false);await s.save(id,'cancelled');assert.equal(status(),'approved');
  s.answers.push(true);await s.save(id,'cancelled');assert.equal(status(),'cancelled');
});

test('a failed load is reported instead of looking like an empty list',async t=>{
  const {h,call}=setup(t);h.sheets.delete('TeamRegistrations');
  const s=openScreen(call);await s.open();
  assert.match(s.list.innerHTML,/ลองใหม่/);
  assert.doesNotMatch(s.list.innerHTML,/ยังไม่มีใบสมัคร/);
});
