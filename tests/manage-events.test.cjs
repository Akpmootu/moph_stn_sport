// Managing the programme: many matches at once, removing and bringing back.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {staff}=require('./helpers/staff.cjs');
const KEY='futsal-2570-1',OTHER='futsal-2570-2';
const keys=data=>data.events.map(e=>e.eventKey);

test('a manager moves several matches in one save and the rest stay as they were',async t=>{
  const {ok,seen}=staff(t),before=seen().events,pick=before.filter(e=>[KEY,OTHER].includes(e.eventKey));
  await ok('mgr','saveEvents',{events:pick.map(e=>({...e,startsAt:'2027-01-05T09:00:00+07:00',venue:'สนามสำรอง'}))});
  const after=seen().events;
  assert.equal(after.length,before.length);
  assert.deepEqual(after.filter(e=>pick.some(p=>p.eventKey===e.eventKey)).map(e=>[e.startsAt,e.venue]),[['2027-01-05T09:00:00+07:00','สนามสำรอง'],['2027-01-05T09:00:00+07:00','สนามสำรอง']]);
  assert.deepEqual(after.filter(e=>!pick.some(p=>p.eventKey===e.eventKey)),before.filter(e=>!pick.some(p=>p.eventKey===e.eventKey)));
});
test('one invalid match stops the whole save',async t=>{
  const {refused,seen}=staff(t),before=seen().events,[a,b]=before;
  await refused(/ไม่ถูกต้อง/,'mgr','saveEvents',{events:[{...a,venue:'ใหม่'},{...b,startsAt:'พรุ่งนี้'}]});
  assert.deepEqual(seen().events,before);
});
test('a removed match leaves the site but can be brought back unchanged',async t=>{
  const {ok,seen}=staff(t),was=seen().events.find(e=>e.eventKey===KEY);
  await ok('mgr','deleteEvents',{keys:[KEY]});
  assert.ok(!keys(seen()).includes(KEY));
  assert.equal((await ok('mgr','getManagementData')).events.find(e=>e.eventKey===KEY).status,'deleted');
  await ok('mgr','restoreEvents',{keys:[KEY]});
  assert.deepEqual(seen().events.find(e=>e.eventKey===KEY),was);
});
test('a match with a result cannot be removed until its result is cleared',async t=>{
  const {ok,refused,seen}=staff(t);
  await ok('mgr','saveScore',{eventKey:KEY,teamA:'ก',teamB:'ข',a:1,b:0,status:'final'});
  await refused(/ลบผล/,'mgr','deleteEvents',{keys:[KEY,OTHER]});
  assert.ok(keys(seen()).includes(OTHER),'nothing is removed when one match is refused');
  await ok('mgr','clearScore',{eventKey:KEY});await ok('mgr','deleteEvents',{keys:[KEY,OTHER]});
  assert.ok(!keys(seen()).includes(KEY));
});
test('nobody can record a result for a removed match',async t=>{
  const {ok,refused}=staff(t);await ok('mgr','deleteEvents',{keys:[KEY]});
  await refused(/ไม่พบรายการ/,'ref','saveScore',{eventKey:KEY,teamA:'ก',teamB:'ข',a:1,b:0,status:'final'});
});
test('updating the calendar does not bring removed matches back',async t=>{
  const {h,ok,seen}=staff(t);await ok('mgr','deleteEvents',{keys:[KEY]});
  h.as('dh.satun@gmail.com');h.api.updateSchedule2570();
  assert.ok(!keys(seen()).includes(KEY));
});
test('saving one match on an empty programme sheet keeps the built-in programme',async t=>{
  const {h,ok,seen}=staff(t),rows=h.sheets.get('Events').rows;rows.splice(1);
  const total=seen().events.length;
  await ok('mgr','saveEvent',{eventKey:KEY,sport:'futsal',startsAt:'2027-01-04T13:00:00+07:00',venue:'สนามใหม่',status:'scheduled',label:'ฟุตซอลหญิง'});
  assert.equal(seen().events.length,total);
  assert.equal(seen().events.find(e=>e.eventKey===KEY).venue,'สนามใหม่');
});
test('an empty line in the sheet does not make a save land on another match',async t=>{
  const {h,ok,seen}=staff(t),before=seen().events;
  h.sheets.get('Events').rows.splice(2,0,['','','','','','']);
  await ok('mgr','saveEvents',{events:[{...before[5],venue:'สนามใหม่'}]});
  assert.deepEqual(seen().events,before.map((e,i)=>i===5?{...e,venue:'สนามใหม่'}:e));
});
test('a save leaves every other row of the sheet untouched, even one edited by hand',async t=>{
  const {h,ok}=staff(t),rows=h.sheets.get('Events').rows,odd=new Date('2027-01-05T02:00:00Z');rows[3][2]=odd;
  const [a,,,,b]=h.api.rows_('Events');await ok('mgr','saveEvents',{events:[{...a,venue:'ก'},{...b,venue:'ข'},{...b,eventKey:'extra-1'}]});
  assert.equal(rows[3][2],odd);assert.deepEqual([rows[1][3],rows[5][3],rows.at(-1)[0]],['ก','ข','extra-1']);
});
test('scorers and strangers cannot change the programme',async t=>{
  const {refused,seen}=staff(t),[a]=seen().events;
  for(const actor of ['ref','new'])for(const [method,data] of [['saveEvents',{events:[a]}],['deleteEvents',{keys:[KEY]}],['restoreEvents',{keys:[KEY]}]])await refused(/สิทธิ์/,actor,method,data);
});
test('the history names the match and how many were changed',async t=>{
  const {ok,rows}=staff(t);await ok('mgr','deleteEvents',{keys:[KEY,OTHER]});
  const last=rows('AuditLog').at(-1);assert.equal(last.action,'deleteEvents');assert.match(last.target,new RegExp('^'+KEY));assert.match(last.target,/2 รายการ/);
});
