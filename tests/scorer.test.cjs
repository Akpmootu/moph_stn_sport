// Scorers apply with LINE, the owner approves them, and they may only record results.
// Invented people; every request goes through the real Vercel handler and the signed bridge to a mocked sheet.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');
const auth=require('../lib/auth.cjs');
const manageHandler=require('../api/manage');
const ORIGIN='https://mophstnsport.vercel.app';
const APPLICATION={fullName:'กรรมการ สมมติ',agency:'รพ.สมมติ',phone:'081-234-5678',consent:true};
const MATCH='futsal-2570-5',RESULT={eventKey:MATCH,teamA:'ทีมหนึ่ง',teamB:'ทีมสอง',a:3,b:1,status:'final'};
function setup(t){
  Object.assign(process.env,{APP_BASE_URL:ORIGIN,LINE_CHANNEL_ID:'123456',LINE_CHANNEL_SECRET:'test-line-secret',SESSION_SECRET:'session-secret-at-least-32-characters-long',
    GOOGLE_BRIDGE_SECRET:'bridge-secret-at-least-32-characters-long',GOOGLE_APPS_SCRIPT_URL:'https://script.google.com/macros/s/testdeployment/exec'});
  const h=harness();h.api.setupGoogleStorage();h.props.set('GOOGLE_BRIDGE_SECRET',process.env.GOOGLE_BRIDGE_SECRET);
  const user=(id,role,status)=>h.api.append_('Users',{id,lineName:id,picture:'',role,status,created:'',updated:''});
  user('own','owner','active');user('mgr','manager','active');user('new','viewer','pending');user('off','viewer','disabled');
  h.as('');
  t.mock.method(global,'fetch',async(_,options)=>({ok:true,json:async()=>JSON.parse(h.api.doPost({postData:{contents:options.body}}).value)}));
  const call=async(actor,method,...args)=>{
    const headers={origin:ORIGIN,cookie:'satun_session='+auth.sign({kind:'session',sub:actor,exp:Date.now()+300000})};
    const res={setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this}};
    await manageHandler({method:'POST',headers,body:{method,args}},res);return res;
  };
  const ok=async(...args)=>{const r=await call(...args);assert.equal(r.code,200,JSON.stringify(r.body));return r.body.data};
  const denied=async(...args)=>assert.equal((await call(...args)).code,403,args.join(' '));
  const approve=async()=>{await ok('new','applyScorer',APPLICATION);await ok('own','updateLineUser',{id:'new',role:'scorer',status:'active'})};
  const user_=id=>h.api.rows_('Users').find(u=>u.id===id),status=key=>h.api.rows_('Events').find(e=>e.eventKey===key).status;
  return {h,call,ok,denied,approve,user:user_,status};
}

test('an application waits for the owner and gives no access by itself',async t=>{
  const {ok,denied,user}=setup(t);
  const mine=await ok('new','applyScorer',APPLICATION);
  assert.equal(mine.status,'pending');
  const {role,status,fullName,agency,phone}=user('new');
  assert.deepEqual({role,status,fullName,agency,phone},{role:'scorer',status:'pending',fullName:'กรรมการ สมมติ',agency:'รพ.สมมติ',phone:'081-234-5678'});
  await denied('new','getManagementData');await denied('new','saveScore',RESULT);
  const seen=(await ok('own','getManagementData')).users.find(u=>u.id==='new');
  assert.equal(seen.fullName,'กรรมการ สมมติ');
});
test('an application needs a name, unit, valid phone and consent',async t=>{
  const {denied,user}=setup(t);
  for(const patch of [{fullName:' '},{agency:''},{phone:'12'},{consent:false}])await denied('new','applyScorer',{...APPLICATION,...patch});
  assert.equal(user('new').role,'viewer');
});
test('applying cannot reopen a disabled account or change a manager',async t=>{
  const {denied,user,approve}=setup(t);
  await denied('off','applyScorer',APPLICATION);await denied('mgr','applyScorer',APPLICATION);
  assert.equal(user('off').status,'disabled');assert.equal(user('mgr').role,'manager');
  await approve();await denied('new','applyScorer',APPLICATION);assert.equal(user('new').status,'active');
});
test('only the owner approves, and signing in again keeps the application',async t=>{
  const {h,ok,denied,user}=setup(t);
  await ok('new','applyScorer',APPLICATION);
  await denied('mgr','updateLineUser',{id:'new',role:'scorer',status:'active'});
  await denied('new','updateLineUser',{id:'new',role:'scorer',status:'active'});
  require('node:vm').runInContext("lineActor_='new';loginLineUser_({id:'new',name:'ชื่อใหม่',picture:''});lineActor_=null",h.api);
  assert.equal(user('new').lineName,'ชื่อใหม่');assert.equal(user('new').phone,'081-234-5678');assert.equal(user('new').role,'scorer');
});
test('an approved scorer records a result and the match status in one step',async t=>{
  const {h,ok,approve,status}=setup(t);await approve();
  await ok('new','saveScore',{...RESULT,a:1,status:'live'});assert.equal(status(MATCH),'live');
  await ok('new','saveScore',RESULT);assert.equal(status(MATCH),'final');
  const saved=h.api.rows_('Scores').filter(s=>s.eventKey===MATCH);
  assert.equal(saved.length,1);assert.equal(saved[0].a,'3');
  const log=h.api.rows_('AuditLog').filter(r=>r.actor==='new'&&r.action==='saveScore').at(-1);
  assert.match(log.target,/futsal-2570-5.*ทีมหนึ่ง 3–1 ทีมสอง/);
});
test('a scorer sees matches but no contacts, users or history, and can change nothing else',async t=>{
  const {h,ok,denied,approve}=setup(t);await approve();
  h.api.registerCoordinator({team:'orange',sport:'futsal',contacts:[{name:'หัวหน้า',phone:'0899999999'}],consent:true,requestId:'scorer_request_123456'});
  const seen=await ok('new','getManagementData');
  assert.ok(seen.events.length);assert.deepEqual([seen.coordinators,seen.users,seen.audit],[[],[],[]]);
  assert.ok(!JSON.stringify(seen).includes('0899999999'));
  const event=h.api.rows_('Events')[0];
  await denied('new','saveEvent',event);await denied('new','publishNews',{});await denied('new','getTeamRegistrations');
  await denied('new','saveSport',{id:'futsal',name:'x',short:'x'});await denied('new','updateCoordinator',{});await denied('new','updateNews',{});
  await denied('new','saveScore',{...RESULT,status:'cancelled'});
});
test('a result saved on the wrong match can be removed, leaving the others alone',async t=>{
  const {h,ok,denied,approve,status}=setup(t);await approve();
  await ok('new','saveScore',{...RESULT,eventKey:'futsal-2570-1'});await ok('new','saveScore',RESULT);
  await ok('new','clearScore',{eventKey:'futsal-2570-1'});
  assert.deepEqual(h.api.rows_('Scores').map(s=>s.eventKey),[MATCH]);
  assert.equal(status('futsal-2570-1'),'scheduled');assert.equal(status(MATCH),'final');
  await denied('new','clearScore',{eventKey:'missing'});await denied('off','clearScore',{eventKey:MATCH});
});
test('a sheet made before scorers existed gains the new columns on first use',async t=>{
  const {h,ok,user}=setup(t);
  const sheet=h.sheets.get('Users');sheet.rows.forEach((row,i)=>{sheet.rows[i]=row.slice(0,7)});
  await ok('new','applyScorer',APPLICATION);
  assert.deepEqual([...sheet.rows[0]].slice(7),['fullName','agency','phone']);assert.equal(user('own').role,'owner');
  h.as('dh.satun@gmail.com');sheet.rows[0]=sheet.rows[0].slice(0,7);
  assert.doesNotThrow(()=>h.api.setupGoogleStorage());
});
test('an older page that sends no status still saves the score only',async t=>{
  const {ok,status}=setup(t);const {status:_,...old}=RESULT;
  await ok('mgr','saveScore',old);assert.equal(status(MATCH),'scheduled');
});
