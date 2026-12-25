// Anyone can send an athlete list without signing in. Invented data only; Google is replaced by the real script in memory.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');const google=require('../api/google');const manage=require('../api/manage');
const ORIGIN='https://mophstnsport.vercel.app';
const ENTRY={facultyColor:'orange',sportId:'futsal-m',teamName:'สีส้ม',phone:'0800000000',consent:true,requestId:'open-request-0001',players:[{name:'ผู้เล่น สมมติ',position:''}]};
function setup(t,{quota=2,open='true'}={}){
  const saved={...process.env};
  Object.assign(process.env,{APP_BASE_URL:ORIGIN,LINE_CHANNEL_ID:'123456',LINE_CHANNEL_SECRET:'test-line-secret',SESSION_SECRET:'session-secret-at-least-32-characters-long',
    GOOGLE_APPS_SCRIPT_URL:'https://script.google.com/macros/s/open-form/exec',GOOGLE_BRIDGE_SECRET:'bridge-secret-at-least-32-characters-long'});
  t.after(()=>{for(const k of ['APP_BASE_URL','LINE_CHANNEL_ID','LINE_CHANNEL_SECRET','SESSION_SECRET','GOOGLE_APPS_SCRIPT_URL','GOOGLE_BRIDGE_SECRET'])saved[k]===undefined?delete process.env[k]:process.env[k]=saved[k]});
  const h=harness();h.api.setupGoogleStorage();h.as('');h.props.set('GOOGLE_BRIDGE_SECRET',process.env.GOOGLE_BRIDGE_SECRET);
  h.api.append_('CompetitionConfig',{sportId:'futsal-m',sportName:'ฟุตซอล',type:'ชาย',minPlayers:'1',maxPlayers:'30',fee:'800',quota:String(quota),open});
  t.mock.method(global,'fetch',async(url,options)=>new Response(h.api.doPost({postData:{contents:options.body}}).value,{status:200}));
  async function send(method,args,{origin=ORIGIN,handler=google}={}){
    const res={code:200,setHeader(){},status(n){this.code=n;return this},json(body){this.body=body;return this}};
    await handler({method:'POST',headers:{origin},body:{method,args}},res);return res;
  }
  return {h,send};
}
test('a visitor with no account can send one name or a whole team',async t=>{
  const {h,send}=setup(t);
  const one=await send('registerTeam',[ENTRY]);
  assert.equal(one.code,200);assert.equal(one.body.data.status,'pending');
  const many=Array.from({length:30},(_,i)=>({name:'นักกีฬาชื่อยาวพอสมควร นามสกุลสมมติยาวมากพอสมควร '+i,position:''}));
  assert.equal((await send('registerTeam',[{...ENTRY,requestId:'open-request-0002',players:many}])).code,200);
  const saved=h.api.competitionRows_('TeamRegistrations');
  assert.equal(saved.length,2);assert.equal(JSON.parse(saved[1].players).length,30);
});
test('Thai names reach the sheet exactly as typed',async t=>{
  const {h,send}=setup(t);
  const typed={...ENTRY,teamName:'ทีม “ส้ม” 🧡',players:[{name:'น้ำผึ้ง ใจดี',position:'หัวหน้าทีม'}]};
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
  await send('registerTeam',[{...ENTRY,actor:'U-owner',role:'owner',status:'approved',fee:0}]);
  const [row]=h.api.competitionRows_('TeamRegistrations');
  assert.equal(row.actor,'public-form');assert.equal(row.status,'pending');
  const closed=setup(t,{open:'false'});
  assert.equal((await closed.send('registerTeam',[ENTRY])).body.code,'REGISTRATION_CLOSED');
});
test('other websites cannot post to the form',async t=>{
  const {h,send}=setup(t);
  assert.equal((await send('registerTeam',[ENTRY],{origin:'https://attacker.test'})).code,403);
  assert.equal(h.api.competitionRows_('TeamRegistrations').length,0);
});
test('phone numbers, names and every staff action still need a signed-in account',async t=>{
  const {send}=setup(t);await send('registerTeam',[ENTRY]);
  const list=await send('getRegisteredTeams',[]);
  assert.equal(list.code,200);assert.doesNotMatch(JSON.stringify(list.body),/0800000000|ผู้เล่น สมมติ|public-form/);
  for(const method of ['getTeamRegistrations','getMyRegistrations','updateRegistrationStatus','getManagementData','saveScore','clearScore']){
    assert.equal((await send(method,[])).code,400,method);
    assert.equal((await send(method,[],{handler:manage})).code,401,method);
  }
});
