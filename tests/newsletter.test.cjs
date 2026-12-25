// จดหมายข่าวหน้าเดียวของแต่ละกีฬา: คู่เด่น ผลวันเดียวกัน และแมตช์ถัดไป
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');
const {site,plain}=require('./helpers/site.cjs');

function fresh(setup=()=>{}){const h=harness();h.api.setupGoogleStorage();setup(h);return h}
const score=(h,eventKey,teamA,teamB,a,b)=>h.api.saveScore({eventKey,teamA,teamB,a,b});
const edit=(h,eventKey,changes)=>h.api.saveEvent({...plain(h.api.getPublicData()).events.find(e=>e.eventKey===eventKey),...changes});
async function letter(sport,setup,now,key){const {window}=await site(fresh(setup),{now});return plain(window.Satun.newsletter(sport,key))}
const names=row=>row.teams.map(t=>t.name).join(' v ');

test('before any result the letter announces the opening day',async()=>{
  const l=await letter('futsal');
  assert.equal(l.kind,'preview');
  assert.equal(l.headline,'ฟุตซอลเริ่มแข่ง 4 มกราคม');
  assert.equal(names(l.lead),'คปสอ.ท่าแพ v คปสอ.ควนโดน');
  assert.ok(l.lead.teams.every(t=>t.score===undefined&&/^#/.test(t.color)));
  assert.equal(l.results.length,0);
  assert.equal(l.next.rows.length,7);
});

test('after a match day the letter leads with the last result and lists the others and the next day',async()=>{
  const l=await letter('futsal',h=>{score(h,'futsal-2570-7','คปสอ.มะนัง','รพ.สตูล',1,3);score(h,'futsal-2570-8','คปสอ.มะนัง','รพ.สตูล',4,2);score(h,'futsal-2570-1','คปสอ.ท่าแพ','คปสอ.ควนโดน',2,2)},'2027-01-04T12:00:00Z');
  assert.equal(l.kind,'result');
  assert.equal(l.headline,'คปสอ.มะนัง ชนะ รพ.สตูล');
  assert.deepEqual(l.lead.teams.map(t=>[t.score,t.won]),[[4,true],[2,false]]);
  assert.match(l.lead.day,/4 มกราคม 2570/);
  assert.deepEqual(l.results.map(names),['คปสอ.ท่าแพ v คปสอ.ควนโดน','คปสอ.มะนัง v รพ.สตูล']);
  assert.equal(l.waiting,5);
  assert.match(l.next.day,/8 มกราคม/);
  assert.equal(l.next.rows.length,8);
  assert.equal(l.next.rows[0].time,'13:00');
});

test('matches still to come on the same day are the next ones',async()=>{
  const l=await letter('futsal',h=>score(h,'futsal-2570-1','คปสอ.ท่าแพ','คปสอ.ควนโดน',1,0),'2027-01-04T06:40:00Z');
  assert.match(l.next.day,/4 มกราคม/);
  assert.ok(l.next.rows.every(r=>r.time!=='13:00'));
  assert.equal(l.waiting,0);
});

test('a live match is shown as live, and its running score is not reported as a result',async()=>{
  const l=await letter('futsal',h=>{score(h,'futsal-2570-1','คปสอ.ท่าแพ','คปสอ.ควนโดน',1,0);score(h,'futsal-2570-2','คปสอ.ท่าแพ','คปสอ.ควนโดน',0,1);edit(h,'futsal-2570-2',{status:'live'})},'2027-01-04T06:40:00Z');
  assert.equal(l.lead.key,'futsal-2570-1');
  assert.equal(l.results.length,0);
  assert.equal(l.next.rows[0].live,true);
});

test('postponed and cancelled matches are not announced as next',async()=>{
  const l=await letter('volleyball',h=>{edit(h,'volleyball-2570-1',{status:'postponed'});edit(h,'volleyball-2570-2',{status:'cancelled'})});
  assert.equal(l.lead.no,3);
  assert.equal(l.next.rows.length,5);
});

test('headlines say no more than the result allows',async()=>{
  const of=async(sport,key,a,b,now='2027-01-24T01:00:00Z')=>(await letter(sport,h=>score(h,key,'รพ.สตูล','คปสอ.ละงู',a,b),now)).headline;
  assert.equal(await of('futsal','futsal-2570-32',2,1),'รพ.สตูล แชมป์ฟุตซอลชาย');
  assert.equal(await of('futsal','futsal-2570-29',0,1),'คปสอ.ละงู คว้าอันดับ 3 ฟุตซอลหญิง');
  assert.equal(await of('futsal','futsal-2570-26',2,1),'รพ.สตูล เข้าชิงชนะเลิศฟุตซอลชาย');
  assert.equal(await of('badminton','badminton-2570-xd1',2,0),'รพ.สตูล เข้ารอบรองชนะเลิศแบดมินตันคู่ผสม');
  assert.equal(await of('futsal','futsal-2570-2',1,1),'รพ.สตูล เสมอ คปสอ.ละงู');
  assert.equal(await of('futsal','futsal-2570-26',1,1),'รพ.สตูล เสมอ คปสอ.ละงู');
});

test('a final leads its day, and a finished sport ends with its winners instead of a next match',async()=>{
  const l=await letter('esport',h=>{const T=['รพ.สตูล','คปสอ.ละงู'];
    score(h,'esport-2570-7',...T,2,1);for(const n of [1,2,3,4,5,6])score(h,'esport-2570-'+n,...T,1,0)},'2027-01-08T01:00:00Z');
  assert.equal(l.lead.no,7);assert.equal(l.headline,'รพ.สตูล แชมป์ ROV');
  assert.equal(l.next,null);assert.equal(l.finished,true);
  assert.deepEqual(l.honours,[{category:'ROV',champion:'รพ.สตูล',runnerUp:'คปสอ.ละงู',third:''}]);
  assert.equal(l.results.length,6);
  assert.equal(l.results[0].round,'รอบรองชนะเลิศ');
});

test('volleyball winners include both losing semi-finalists as joint third',async()=>{
  const setup=h=>{score(h,'volleyball-2570-27','คปสอ.ละงู','รพ.สตูล',2,1);score(h,'volleyball-2570-28','คปสอ.มะนัง','คปสอ.ท่าแพ',2,0);score(h,'volleyball-2570-30','คปสอ.ละงู','คปสอ.มะนัง',2,0)};
  const l=await letter('volleyball',setup,'2027-01-23T01:00:00Z');
  assert.deepEqual(l.honours,[{category:'วอลเลย์บอลชาย',champion:'คปสอ.ละงู',runnerUp:'คปสอ.มะนัง',third:'รพ.สตูล และ คปสอ.ท่าแพ',shared:true}]);
});

test('any played or coming match can be put in the lead',async()=>{
  const setup=h=>{score(h,'futsal-2570-7','คปสอ.มะนัง','รพ.สตูล',1,3);score(h,'futsal-2570-9','คปสอ.ควนกาหลง','คปสอ.ท่าแพ',1,0)},now='2027-01-08T12:00:00Z';
  const latest=await letter('futsal',setup,now),older=await letter('futsal',setup,now,'futsal-2570-7'),coming=await letter('futsal',setup,now,'futsal-2570-17');
  assert.equal(latest.lead.no,9);assert.equal(older.lead.no,7);
  assert.match(older.next.day,/11 มกราคม/);
  assert.equal(coming.kind,'preview');assert.equal(coming.headline,'สสจ.+ สสอ.เมืองสตูล พบ รพ.สตูล');
  assert.ok(coming.next.rows.every(r=>r.key!=='futsal-2570-17'));
  const keys=latest.choices.flatMap(g=>g.items.map(i=>i.key));
  assert.ok(keys.includes('futsal-2570-7')&&keys.includes('futsal-2570-17')&&!keys.includes('futsal-2570-10'));
});

test('sports without announced pairs still get a letter, unknown ones none',async()=>{
  const l=await letter('petanque');
  assert.equal(l.headline,'เปตองเริ่มแข่ง 21 มกราคม');assert.equal(l.lead.teams,null);assert.equal(l.next,null);assert.ok(l.facts.length);
  assert.equal(await letter('nothing'),null);
  const over=await letter('athletics',undefined,'2027-02-01T01:00:00Z');
  assert.equal(over.lead,null);
});

test('the page opens on the sport in the link and keeps it in the address',async()=>{
  const s=await site(fresh(),{hash:'#newsletter?sport=volleyball'});
  assert.equal(s.location.hash,'#newsletter?sport=volleyball');
  s.click({letter:'futsal'});
  assert.equal(s.location.hash,'#newsletter?sport=futsal');
});
