// What the score desk offers a scorer, from the real page script on a mocked sheet.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');const {site,plain}=require('./helpers/site.cjs');
async function desk(now,prepare=()=>{}){
  const h=harness();h.api.setupGoogleStorage();prepare(h);
  const {window,nodes,visits,goto}=await site(h,{now});
  return {S:window.Satun,nodes,visits,goto,at:key=>window.Satun.matches.find(m=>m.e.key===key)};
}
const save=(h,eventKey,teamA,teamB,a,b,status)=>h.api.saveScore({eventKey,teamA,teamB,a,b,status});
test('before the season nothing waits for a result',async()=>{
  const {S}=await desk('2026-12-24T03:00:00Z');
  assert.equal(S.matches.filter(S.needsResult).length,0);
});
test('a played match waits until its final result is saved, and the ceremony never does',async()=>{
  const {S,at}=await desk('2027-02-01T03:00:00Z',h=>{save(h,'futsal-2570-1','คปสอ.มะนัง','คปสอ.ทุ่งหว้า',2,1,'final');save(h,'futsal-2570-2','คปสอ.ละงู','คปสอ.ควนกาหลง',1,1,'live')});
  assert.equal(S.needsResult(at('futsal-2570-1')),false);
  assert.equal(S.needsResult(at('futsal-2570-2')),true,'a live score still needs its final result');
  assert.equal(S.needsResult(at('futsal-2570-3')),true);
  assert.ok(S.matches.filter(m=>m.e.id==='athletics').every(m=>!S.needsResult(m)));
});
test('postponed and cancelled matches do not wait',async()=>{
  const {S,at}=await desk('2027-02-01T03:00:00Z',h=>{for(const [i,status] of ['postponed','cancelled'].entries())h.api.saveEvent({...h.api.rows_('Events').find(e=>e.eventKey==='futsal-2570-'+(i+1)),status})});
  assert.equal(S.needsResult(at('futsal-2570-1')),false);assert.equal(S.needsResult(at('futsal-2570-2')),false);
});
test('known teams are fixed; undecided places offer the teams of that category',async()=>{
  const {S}=await desk('2026-12-24T03:00:00Z');
  const group=S.matches.find(m=>m.e.id==='futsal'&&/^รอบแรก/.test(m.round)),semi=S.matches.find(m=>m.e.id==='futsal'&&/รอง/.test(m.round)&&m.category===group.category);
  const [a]=plain(S.scoreSides(group)),[c]=plain(S.scoreSides(semi));
  assert.equal(a.fixed,true);assert.equal(a.name,group.teams[0]);
  assert.equal(c.fixed,false);assert.equal(c.name,'');assert.equal(c.options.length,8);
  assert.ok(c.options.every(name=>!/^(ที่ \d|ผู้)/.test(name)));
});
test('a match without published teams offers the eight colour teams',async()=>{
  const {S}=await desk('2026-12-24T03:00:00Z');
  const [a]=plain(S.scoreSides(S.matches.find(m=>m.e.id==='petanque')));
  assert.equal(a.fixed,false);assert.equal(a.options.length,8);
});
test('the admin section stays in the address',async()=>{
  const {visits,goto}=await desk('2026-12-24T03:00:00Z');
  goto('#manager?tab=score');assert.equal(visits.at(-1)[1],'#manager?tab=score');
});
test('the LINE User ID shows on both sides of an approval, so the owner can match the person',()=>{
  const code=require('node:fs').readFileSync(require('node:path').join(__dirname,'../apps-script/Features.html'),'utf8');
  const body=name=>code.split(`function ${name}(){`)[1].split(/\r?\n}/)[0];
  assert.match(body('apply'),/\$\{lineId\(user\)\}/);
  assert.match(body('waiting'),/\$\{lineId\(user\)\}/);
  assert.equal(body('drawUsers').match(/\$\{lineId\(u\)\}/g)?.length,2);
});
