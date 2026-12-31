// แถบตัวหนังสือวิ่ง "กำลังแข่งขันขณะนี้" และป๊อปอัปประกาศก่อนเข้าเว็บ
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');
const {site,strip,plain}=require('./helpers/site.cjs');
function fresh(setup=()=>{}){const h=harness();h.api.setupGoogleStorage();setup(h);return h}
const edit=(h,eventKey,changes)=>h.api.saveEvent({...plain(h.api.getPublicData()).events.find(e=>e.eventKey===eventKey),...changes});
const ticker=async(now,setup)=>{const {nodes}=await site(fresh(setup),{now});return {hidden:nodes.ticker.hidden,items:nodes.tickerItems.innerHTML.split('<li').slice(1).map(x=>strip('<'+x))}};

test('nothing runs across the page on a day without matches or before the first one starts',async()=>{
  assert.deepEqual(await ticker('2026-12-24T03:00:00Z'),{hidden:true,items:[]});
  assert.equal((await ticker('2027-01-04T02:00:00Z')).hidden,true);
});

test('a match in its own time slot runs across the page with both teams',async()=>{
  const {hidden,items}=await ticker('2027-01-04T06:10:00Z');
  assert.equal(hidden,false);assert.equal(items.length,1);
  assert.match(items[0],/ฟุตซอลหญิง.*คปสอ\.มะนัง พบ รพ\.สตูล/);
});

test('a match the scorer marked as live replaces the guess from the timetable',async()=>{
  const {items}=await ticker('2027-01-04T08:10:00Z',h=>edit(h,'futsal-2570-3',{status:'live'}));
  assert.equal(items.length,1);
  const name=plain(fresh().api.getPublicData()).events.find(e=>e.eventKey==='futsal-2570-3').label.match(/: (.+) พบ/)[1];
  assert.ok(items[0].includes(name),items[0]);
});

test('sports whose pairs share one start appear once each, and stop in the evening',async()=>{
  const {items}=await ticker('2027-01-07T04:00:00Z');
  assert.equal(items.filter(i=>/อีสปอร์ต/.test(i)).length,1);assert.match(items.find(i=>/อีสปอร์ต/.test(i)),/เริ่ม 10:00 น\./);
  assert.equal((await ticker('2027-01-07T15:00:00Z')).hidden,true);
  // แบดมินตันมีเวลาและสนามรายคู่ จึงขึ้นทุกสนามที่ถึงเวลา
  const courts=(await ticker('2027-01-21T04:40:00Z')).items;assert.equal(courts.length,4);courts.forEach((i,n)=>assert.ok(i.includes('สนามที่ '+(n+1)),i));
});

test('called-off matches never run across the page',async()=>{
  const first=plain(fresh().api.getPublicData()).events.find(e=>e.startsAt.startsWith('2027-01-04T13:00')||Date.parse(e.startsAt)===Date.parse('2027-01-04T06:00:00Z'));
  assert.equal((await ticker('2027-01-04T06:10:00Z',h=>edit(h,first.eventKey,{status:'postponed'}))).hidden,true);
});

test('both announcements open before the site until the last day, but never for organisers',async()=>{
  const opened=async options=>Boolean((await site(fresh(),options)).nodes.welcome.open);
  assert.equal(await opened({}),true);
  assert.equal(await opened({hash:'#manager'}),false);
  assert.equal(await opened({now:'2027-01-23T10:00:00Z'}),true);
  assert.equal(await opened({now:'2027-01-24T03:00:00Z'}),false);
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../apps-script/Index.html'),'utf8');
  const box=html.split('<dialog id="welcome"')[1].split('</dialog>')[0];
  assert.match(box,/src="assets\/fee-poster\.webp"/);assert.match(box,/src="assets\/calendar-poster\.webp"/);
});
