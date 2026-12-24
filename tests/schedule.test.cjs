// โปรแกรมแข่งขัน 4–30 ม.ค. 2570 ตามปฏิทินและโปรแกรมรายกีฬาที่ผู้จัดส่งให้
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {harness}=require('./helpers/google.cjs');

function fresh(){const h=harness();h.api.setupGoogleStorage();return h}
const plain=value=>JSON.parse(JSON.stringify(value));
const published=h=>plain(h.api.getPublicData());
const bangkok=e=>new Date(Date.parse(e.startsAt)+7*3600000).toISOString();
const day=e=>Number(bangkok(e).slice(8,10)),time=e=>bangkok(e).slice(11,16);
const of=(events,sport)=>events.filter(e=>e.sport===sport);

test('competition days match the calendar poster',()=>{
  const {events,sports}=published(fresh());
  const expected={futsal:[4,11,18,25,30],basketball:[5,12,19,26,30],volleyball:[6,13,20,27,30],esport:[7],badminton:[21],petanque:[28],athletics:[30]};
  for(const [sport,days] of Object.entries(expected)){
    assert.deepEqual([...new Set(of(events,sport).map(day))],days,sport);
    assert.deepEqual(sports.find(s=>s.id===sport).dates,days.map(d=>[1,d]),sport);
  }
  assert.ok(events.every(e=>bangkok(e).startsWith('2027-01-')));
});

test('match counts and start times follow each programme',()=>{
  const {events}=published(fresh());
  const count=Object.fromEntries(['futsal','basketball','volleyball','esport','badminton','petanque','athletics'].map(s=>[s,of(events,s).length]));
  assert.deepEqual(count,{futsal:32,basketball:32,volleyball:32,esport:7,badminton:21,petanque:1,athletics:1});
  const half=['13:00','13:30','14:00','14:30','15:00','15:30','16:00','16:30'];
  for(const [sport,days] of [['futsal',[4,11,18]],['basketball',[5,12,19]],['volleyball',[6,13,20]]])
    for(const d of days)assert.deepEqual(of(events,sport).filter(e=>day(e)===d).map(time),half,sport+d);
  assert.deepEqual(of(events,'futsal').filter(e=>day(e)===25).map(time),['13:00','13:30','14:00','14:30','15:00','15:30']);
  assert.deepEqual(of(events,'basketball').filter(e=>day(e)===26).map(time),['13:00','13:30','14:00','14:30','15:30','16:00']);
  assert.deepEqual(of(events,'volleyball').filter(e=>day(e)===27).map(time),['13:00','13:30','14:00','14:30','15:00','16:00']);
  for(const sport of ['esport','badminton','petanque'])assert.ok(of(events,sport).every(e=>time(e)==='10:00'),sport);
});

test('in the group stage every pair in a group meets exactly once, for women and men',()=>{
  const {events}=published(fresh());
  const S='สสจ.+ สสอ.เมืองสตูล',k=n=>'คปสอ.'+n;
  const groups={
    futsal:{A:[k('มะนัง'),k('ทุ่งหว้า'),S,'รพ.สตูล'],B:[k('ละงู'),k('ควนกาหลง'),k('ท่าแพ'),k('ควนโดน')]},
    volleyball:{A:[k('ท่าแพ'),k('ละงู'),k('ควนโดน'),k('ควนกาหลง')],B:[k('มะนัง'),S,k('ทุ่งหว้า'),'รพ.สตูล']},
    basketball:{A:['รพ.สตูล','ทุ่งหว้า','ละงู','ควนโดน'],B:['ควนกาหลง','ท่าแพ','มะนัง','สสจ.']}};
  for(const [sport,byGroup] of Object.entries(groups))for(const [group,teams] of Object.entries(byGroup))for(const gender of ['หญิง','ชาย']){
    const pairs=of(events,sport).map(e=>e.label.match(/^\S+?(หญิง|ชาย) คู่ที่ \d+ \(รอบแรก สาย (.)\): (.+) พบ (.+)$/))
      .filter(m=>m&&m[1]===gender&&m[2]===group).map(m=>[m[3],m[4]].sort().join('|')).sort();
    const all=teams.flatMap((a,i)=>teams.slice(i+1).map(b=>[a,b].sort().join('|'))).sort();
    assert.deepEqual(pairs,all,`${sport} ${group} ${gender}`);
  }
});

test('badminton draws put all eight units in each event once',()=>{
  const {events}=published(fresh());
  const units=['สสจ./เมืองสตูล','ควนกาหลง','ท่าแพ','มะนัง','รพ.สตูล','ควนโดน','ทุ่งหว้า','ละงู'].sort();
  for(const type of ['ชายคู่','หญิงคู่','คู่ผสม']){
    const list=of(events,'badminton').filter(e=>e.label.includes(type));
    assert.equal(list.length,7,type);
    assert.deepEqual(list.filter(e=>e.label.includes('รอบ 8 ทีม')).flatMap(e=>e.label.split(': ')[1].split(' พบ ')).sort(),units,type);
  }
});

test('team-sport finals are on 30 January with the time still to be announced',()=>{
  const {events}=published(fresh());
  const finals=events.filter(e=>['futsal','basketball','volleyball'].includes(e.sport)&&e.label.includes('ชิงชนะเลิศ')&&!e.label.includes('รอบรอง'));
  assert.equal(finals.length,6);
  // เที่ยงคืนหมายถึงยังไม่ประกาศเวลา
  assert.ok(finals.every(e=>day(e)===30&&time(e)==='00:00'));
});

test('every seeded match can be edited and scored by a manager',()=>{
  const h=fresh(),{events}=published(h);
  assert.equal(new Set(events.map(e=>e.eventKey)).size,events.length);
  for(const e of events)assert.equal(h.api.saveEvent(e).ok,true,e.eventKey);
  assert.equal(published(h).events.length,events.length);
  assert.equal(h.api.saveScore({eventKey:events[0].eventKey,teamA:'ก',teamB:'ข',a:1,b:0}).ok,true);
});

test('news no longer announces the November–December schedule',()=>{
  const text=JSON.stringify(published(fresh()).articles);
  assert.doesNotMatch(text,/พฤศจิกายน|ธันวาคม|2569/);
  assert.match(text,/4–30 มกราคม 2570/);assert.match(text,/800 บาท/);
});

// ชีตจริงมีโปรแกรมเดิมอยู่แล้ว setup จึงไม่แตะ ต้องย้ายด้วยฟังก์ชันที่เจ้าของสั่งเอง
function legacy(){
  const h=fresh();
  const events=h.sheets.get('Events').rows,sports=h.sheets.get('Sports').rows,news=h.sheets.get('News').rows;
  events.splice(1);
  events.push(['futsal-11-26','futsal','2026-11-26T13:00:00+07:00','','scheduled','ฟุตซอล'],
    ['meeting-1','futsal','2027-01-02T09:00:00+07:00','สสจ.','scheduled','ประชุมผู้จัดการทีม'],
    ['athletics-12-26','athletics','2026-12-26T13:00:00+07:00','','scheduled','กรีฑา']);
  sports.slice(1).forEach(row=>{row[5]='[[11,26]]'});
  sports.find(row=>row[0]==='futsal')[1]='ฟุตซอล (แก้ชื่อ)';
  news[1][2]='แจ้งปรับโปรแกรมการแข่งขันกีฬา ประจำปี 2569';news[1][3]='เดิม';
  news[2][2]='หัวข้อที่ผู้จัดการแก้เอง';
  return h;
}

test('updating a live sheet replaces the old schedule and keeps what managers added',()=>{
  const h=legacy();h.api.updateSchedule2570();
  const {events,sports,articles}=published(h);
  assert.equal(events.length,127);
  assert.ok(events.some(e=>e.eventKey==='meeting-1'));
  assert.ok(!events.some(e=>/-1[12]-\d+$/.test(e.eventKey)));
  const futsal=sports.find(s=>s.id==='futsal');
  assert.equal(futsal.name,'ฟุตซอล (แก้ชื่อ)');assert.deepEqual(futsal.dates[0],[1,4]);
  assert.ok(articles.some(n=>n.title==='หัวข้อที่ผู้จัดการแก้เอง'));
  assert.ok(!articles.some(n=>n.body==='เดิม'));
});

test('running the update again changes nothing, including later edits',()=>{
  const h=legacy();h.api.updateSchedule2570();
  const first=published(h).events.find(e=>e.eventKey!=='meeting-1');
  h.api.saveEvent({...first,venue:'สนามใหม่'});
  const before=published(h);h.api.updateSchedule2570();
  assert.deepEqual(published(h),before);
});

test('the update stops before writing when scores belong to the old schedule',()=>{
  const h=legacy();h.api.append_('Scores',{eventKey:'futsal-11-26',teamA:'ก',teamB:'ข',a:1,b:0});
  const before=published(h);
  assert.throws(()=>h.api.updateSchedule2570(),/คะแนน/);
  assert.deepEqual(published(h),before);
});

test('only the owner can run the update',()=>{
  const h=legacy();h.as('');assert.throws(()=>h.api.updateSchedule2570(),/ผู้ดูแล/);
});

// หน้าเว็บ: รันสคริปต์จริงของ Index.html กับ DOM จำลองขั้นต่ำ
async function site(h=fresh()){
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const nodes={};
  const node=id=>nodes[id]??={id,innerHTML:'',textContent:'',value:'all',options:[],dataset:{},listeners:{},style:{},
    classList:{toggle(){},add(){},remove(){},contains:()=>false},setAttribute(){},querySelectorAll:()=>[],querySelector:()=>null,
    addEventListener(type,fn){this.listeners[type]=fn},scrollIntoView(){},focus(){}};
  const google={script:{get run(){let ok,no;const r=new Proxy({},{get:(_,k)=>k==='withSuccessHandler'?f=>(ok=f,r):k==='withFailureHandler'?f=>(no=f,r):(...a)=>{try{ok(plain(h.api[k](...a)))}catch(e){no(e)}}});return r}}};
  const window={google,addEventListener(){},dispatchEvent(){},scrollTo(){}};
  const document={getElementById:node,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){}};
  class Clock extends Date{constructor(...a){super(...(a.length?a:['2026-12-24T03:00:00Z']))}}
  vm.runInNewContext(script,{window,google,document,location:{hash:''},history:{replaceState(){}},CustomEvent:class{},Date:Clock,Intl,Map,Set,setTimeout,clearTimeout,URL,Blob});
  await window.Satun.refresh();
  return {nodes,window};
}
const strip=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');

test('home lists upcoming competition days, not every single match',async()=>{
  const {nodes}=await site(),rows=nodes.upcomingList.innerHTML.split('class="next-row"').slice(1).map(strip);
  assert.equal(rows.length,5);
  for(const [i,[d,name]] of [[4,'ฟุตซอล'],[5,'บาสเกตบอล'],[6,'วอลเลย์บอล'],[7,'อีสปอร์ต'],[11,'ฟุตซอล']].entries()){
    assert.match(rows[i],new RegExp(`${d} ม\\.ค\\.`));assert.ok(rows[i].includes(name),rows[i]);
  }
  assert.match(rows[0],/8 คู่/);assert.match(rows[0],/13:00/);
  assert.match(rows[3],/10:00/);assert.match(rows[3],/จะแจ้งให้ทราบอีกครั้ง/);
});

test('sport cards count competition days',async()=>{
  const cards=(await site()).nodes.sportsHome.innerHTML.split('<button').slice(1).map(strip);
  assert.ok(cards.some(c=>c.includes('ฟุตซอล')&&c.includes('5 วันแข่งขัน')));
  assert.ok(cards.some(c=>c.includes('แบดมินตัน')&&c.includes('1 วันแข่งขัน')));
});

test('calendar opens on January 2570 with one entry per sport per day',async()=>{
  const {nodes}=await site();
  assert.equal(nodes.calendarTitle.textContent,'มกราคม 2570');
  const cells=nodes.calendarGrid.innerHTML.split('role="gridcell"').slice(1);
  const entries=d=>(cells[d-1].match(/class="cal-event"/g)||[]).length;
  assert.deepEqual([4,5,6,7,8,14,21,28,30].map(entries),[1,1,1,1,0,0,1,1,4]);
  assert.match(strip(cells[13]),/กวป\./);assert.match(strip(cells[29]),/ชิงชนะเลิศ/);
});

test('programme lists each sport\'s matches, format and rules',async()=>{
  const html=(await site()).nodes.sportPrograms.innerHTML,part=id=>strip(html.split(`id="program-${id}"`)[1].split('</details>')[0]);
  assert.match(part('futsal'),/คปสอ\.ท่าแพ พบ คปสอ\.ควนโดน/);assert.match(part('futsal'),/รอประกาศเวลา/);
  assert.match(part('basketball'),/40 ปี/);assert.match(part('badminton'),/21 แต้ม/);
  assert.match(part('esport'),/จะแจ้งให้ทราบอีกครั้ง/);assert.match(part('petanque'),/รอประกาศ/);
});

test('results can be searched by a unit name before any score is entered',async()=>{
  const {nodes}=await site();
  nodes.resultSearch.value='ทุ่งหว้า';nodes.resultSearch.listeners.input();
  const rows=nodes.resultList.innerHTML.split('class="result-item"').slice(1).map(strip);
  assert.ok(rows.length>=18);assert.ok(rows.every(r=>r.includes('ทุ่งหว้า')));
});

test('score form tells matches on the same day apart',async()=>{
  const options=[...(await site()).nodes.scoreEvent.innerHTML.matchAll(/<option[^>]*>([^<]*)/g)].map(m=>m[1]);
  assert.equal(new Set(options).size,options.length);
});

test('pages show the fee contact and no longer mention the old dates',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
  assert.equal((html.match(/href="tel:0988858630"/g)||[]).length,2);
  assert.doesNotMatch(html,/ธ\.ค\.|26 ธันวาคม|พฤศจิกายน–ธันวาคม/);
});

test('operating fees follow the 2570 announcement on both pages',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
  assert.doesNotMatch(html+fs.readFileSync(path.join(__dirname,'../apps-script/Features.html'),'utf8'),/ค่าสมัคร|ค่าลงทะเบียน/);
  for(const list of ['home-fee-list','tr-fee-list']){
    const text=strip(html.split(`<ul class="${list}"`)[1].split('</ul>')[0]);
    for(const sport of ['ฟุตซอล','บาสเกตบอล','วอลเลย์บอล'])assert.match(text,new RegExp(`${sport} \\(ชาย/หญิง\\) ทีมละ 800 บาท`));
    assert.match(text,/แบดมินตัน สีละ 800 บาท/);
    assert.match(text,/E-Sport ไม่มีค่าใช้จ่าย/);assert.match(text,/เปตอง ไม่มีค่าใช้จ่าย/);
    assert.match(text,/รวมทุกรายการ 5,600 บาท/);
  }
  const image=html.match(/src="(assets\/fee-2570\.webp)"/);
  assert.ok(image&&fs.existsSync(path.join(__dirname,'..',image[1])));
});

test('countdown does not invent a start time while the time is unannounced',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../apps-script/Features.html'),'utf8').match(/function updateCountdowns\(\)\{[\s\S]*?\n\}/)[0];
  const at=now=>{
    const el={dataset:{countdown:'athletics'},textContent:''},date=new Date('2027-01-30T00:00:00+07:00');
    const Satun={events:[{id:'athletics',status:'scheduled',date}],when:()=>'30 ม.ค. 2570 • รอประกาศเวลา',undecided:()=>true};
    vm.runInNewContext(source+';updateCountdowns()',{window:{Satun},document:{querySelectorAll:()=>[el]},Date:{now:()=>Date.parse(now)}});
    return el.textContent;
  };
  assert.equal(at('2027-01-24T15:00:00+07:00'),'เหลือ 6 วัน • 30 ม.ค. 2570 • รอประกาศเวลา');
  assert.equal(at('2027-01-30T08:00:00+07:00'),'วันนี้ • รอประกาศเวลา');
  assert.match(at('2027-01-31T08:00:00+07:00'),/รออัปเดตผล/);
});
