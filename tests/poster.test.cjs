// สายและโปรแกรมของแต่ละประเภทในหน้าเดียว สำหรับแคปหน้าจอหรือบันทึกเป็นภาพส่งต่อให้นักกีฬา
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');
const {site,strip,plain}=require('./helpers/site.cjs');
function fresh(setup=()=>{}){const h=harness();h.api.setupGoogleStorage();setup(h);return h}
const event=(h,key)=>plain(h.api.getPublicData()).events.find(e=>e.eventKey===key);
const score=(h,eventKey,teamA,teamB,a,b,status)=>{h.api.saveScore({eventKey,teamA,teamB,a,b});if(status)h.api.saveEvent({...event(h,eventKey),status})};
const link=(sport,type,view)=>'#results?'+new URLSearchParams({sport,...(type?{type}:{}),...(view?{view}:{})});
const open=async(hash,setup,options={})=>{const s=await site(fresh(setup),{hash,...options});return {...s,html:s.nodes.bracketView.innerHTML,text:strip(s.nodes.bracketView.innerHTML),head:strip(s.nodes.posterHead.innerHTML),model:()=>plain(s.window.Satun.poster())}};
const M='สสจ./เมืองสตูล',MD='badminton-2570-md';
const press=(s,id,data)=>s.nodes[id].listeners.click({target:{closest:selector=>selector==='[data-'+Object.keys(data)[0].replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+']'?{dataset:data}:null}});

test('a link opens one type of one sport, as a bracket or as a programme',async()=>{
  const s=await open(link('badminton','หญิงคู่','program'));
  assert.match(s.head,/กีฬา สา’สุข สตูล 2570.*โปรแกรมแข่งขัน.*แบดมินตันหญิงคู่.*21 มกราคม 2570.*สนามแบดมินตัน ศูนย์วิทยาศาสตร์การกีฬาจังหวัดสตูล/);
  assert.equal((s.html.match(/class="prow/g)||[]).length,7);
  assert.match(s.text,/10:30 น\. สนามที่ 2 คู่ที่ 2 • รอบแรก ละงู พบ ควนโดน/);assert.match(s.text,/14:00 น\. สนามที่ 2 คู่ที่ 7 • ชิงชนะเลิศ/);
  press(s,'posterViews',{posterView:'bracket'});
  assert.equal(decodeURIComponent(s.location.hash),'#results?sport=badminton&type=หญิงคู่');assert.match(s.nodes.bracketView.innerHTML,/class="bracket"/);
  press(s,'bracketSports',{bracketSport:'esport'});assert.equal(s.location.hash,'#results?sport=esport');
});

test('a link to a sport or type that does not exist falls back to the next one to play',async()=>{
  const s=await open(link('chess','<b>','x'));
  assert.match(s.head,/ฟุตซอลหญิง/);assert.match(s.html,/class="bracket"/);
});

test('the programme can hold every type of a sport, in order of time and court',async()=>{
  const s=await open(link('badminton','ทุกประเภท','program'));
  assert.equal((s.html.match(/class="prow/g)||[]).length,21);assert.match(s.head,/แบดมินตัน ทุกประเภท/);
  const rows=s.model().days[0].rows;assert.deepEqual(rows.slice(12,16).map(r=>[r.time,r.court,r.type]),[['11:30 น.','สนามที่ 1','ชายคู่'],['11:30 น.','สนามที่ 2','ชายคู่'],['11:30 น.','สนามที่ 3','หญิงคู่'],['11:30 น.','สนามที่ 4','หญิงคู่']]);
  press(s,'posterViews',{posterView:'bracket'});assert.match(strip(s.nodes.posterHead.innerHTML),/แบดมินตันชายคู่/);
});

test('a programme over several days names each day once',async()=>{
  const s=await open(link('futsal','หญิง','program')),days=s.model().days;
  assert.deepEqual(days.map(d=>d.rows.length),[4,4,4,3,1]);assert.match(days[0].title,/จันทร์ที่ 4 มกราคม/);
  assert.match(s.head,/4–22 มกราคม 2570/);assert.match(s.text,/รอบแรก สาย A.*คปสอ\.มะนัง พบ รพ\.สตูล/);
  const basketball=(await open(link('basketball','ชาย','program'))).text;assert.match(basketball,/รอเวลา คู่ที่ 16 • ชิงชนะเลิศ/);
});

test('pairs that only share a start are not given a time of their own',async()=>{
  const s=await open(link('esport','','program'));
  assert.match(s.head,/เริ่ม 10:00 น\. เวลารายคู่จะแจ้งให้ทราบอีกครั้ง/);assert.doesNotMatch(s.text,/10:00/);assert.match(s.text,/รอเวลา คู่ที่ 1/);
});

test('a sport without a draw says so and has nothing to send on as a bracket',async()=>{
  const s=await open(link('petanque'));assert.match(s.text,/รอประกาศคู่แข่งขัน/);assert.equal(s.nodes.posterImage.hidden,true);
  press(s,'posterViews',{posterView:'program'});assert.equal(s.nodes.posterImage.hidden,false);assert.match(strip(s.nodes.bracketView.innerHTML),/13:00 น\. เปตอง \(รอประกาศคู่แข่งขัน\)/);
});

test('a match in play is marked on its card and on its way to the next round',async()=>{
  const s=await open(link('badminton','ชายคู่'),h=>score(h,MD+1,M,'ละงู',1,0,'live')),m=s.model();
  assert.match(s.html,/class="match live"[^>]*data-no="1"/);assert.match(s.text,/คู่ที่ 1 .*กำลังแข่ง.*สสจ/);
  assert.deepEqual(m.wires.filter(w=>w.state==='live').map(w=>[w.from,w.to,w.side]),[[1,5,0]]);assert.equal(m.wires.filter(w=>w.state==='idle').length,6);
  // ยังไม่จบจึงไม่มีผู้ชนะ แต่บอกว่ารอใครกับใคร
  assert.match(s.text,/ผู้ชนะคู่ที่ 1 สสจ\.\/เมืองสตูล หรือ ละงู/);assert.doesNotMatch(s.html,/class="side[^"]*(won|lost)/);
});

test('a decided match draws the winner’s line to the place it waits in',async()=>{
  const s=await open(link('badminton','ชายคู่'),h=>{score(h,MD+1,M,'ละงู',2,1,'final');score(h,MD+4,'มะนัง','รพ.สตูล',0,2,'final')}),m=s.model();
  assert.deepEqual(m.wires.filter(w=>w.state==='won').map(w=>[w.from,w.fromSide,w.to,w.side,w.color]),[[1,0,5,0,'#dc3545'],[4,1,6,1,'#8b5cf6']]);
  assert.match(s.html,/class="side lost"[^>]*><span>ละงู/);assert.match(s.text,/สสจ\.\/เมืองสตูล ✓/);
  assert.equal(m.champion,null);
});

test('the final’s line leads to the champion',async()=>{
  const s=await open(link('badminton','ชายคู่'),h=>{for(const [n,a,b,x,y] of [[1,M,'ละงู',2,0],[2,'ควนกาหลง','ทุ่งหว้า',2,0],[3,'ท่าแพ','ควนโดน',2,0],[4,'มะนัง','รพ.สตูล',2,0],[5,M,'ควนกาหลง',2,0],[6,'ท่าแพ','มะนัง',2,0],[7,M,'ท่าแพ',1,2]])score(h,MD+n,a,b,x,y,'final')}),m=s.model();
  assert.equal(m.champion.name,'ท่าแพ');assert.deepEqual(m.wires.at(-1),{from:7,fromSide:1,to:'champion',side:0,state:'won',color:'#eab308'});assert.ok(m.wires.every(w=>w.state==='won'));
  assert.match(s.text,/🏆 ชนะเลิศ ท่าแพ/);
});

test('losers sent to the third-place match are not drawn as winners',async()=>{
  const s=await open(link('futsal','หญิง'),h=>score(h,'futsal-2570-25','คปสอ.มะนัง','คปสอ.ละงู',1,3,'final')),m=s.model();
  assert.deepEqual(m.wires.map(w=>[w.from,w.to,w.state]),[[25,31,'won'],[27,31,'idle'],[31,'champion','idle']]);
  assert.deepEqual(m.third.map(c=>c.sides.map(x=>x.name)),[['คปสอ.มะนัง','ผู้แพ้คู่ที่ 27']]);
});

test('a group match in play stands under its table',async()=>{
  const s=await open(link('futsal','หญิง'),h=>score(h,'futsal-2570-1','คปสอ.มะนัง','รพ.สตูล',1,0,'live'));
  const [,a,b]=s.html.split('class="group"').map(strip);assert.match(a,/กำลังแข่ง.*คปสอ\.มะนัง 1 – 0 รพ\.สตูล/);assert.doesNotMatch(b.split('รอบแพ้คัดออก')[0],/กำลังแข่ง/);
  assert.equal((s.html.match(/class="gnow/g)||[]).length,1);
});

test('the page says when its information was read',async()=>{
  const s=await open(link('badminton','ชายคู่'),()=>{},{now:'2027-01-21T03:35:00Z'});
  assert.match(s.nodes.posterAsOf.textContent,/ข้อมูล ณ 21 ม\.ค\. 70 10:35 น\./);assert.match(s.nodes.posterHost.textContent,/example\.test/);
});

test('names typed by staff are shown as text',async()=>{
  const s=await open(link('badminton','ชายคู่'),h=>score(h,MD+1,'<img src=x>','ละงู',2,0,'final'));
  assert.doesNotMatch(s.html,/<img src=x>/);assert.match(s.html,/&lt;img src=x&gt;/);
});

test('the schedule leads to the programme of a sport',async()=>{
  const s=await site(fresh());assert.match(s.nodes.sportPrograms.innerHTML,/data-program-link="badminton"/);
  s.nodes.sportPrograms.listeners.click({target:{closest:selector=>selector==='[data-program-link]'?{dataset:{programLink:'badminton'}}:null}});
  assert.equal(decodeURIComponent(s.location.hash),'#results?sport=badminton&view=program');assert.match(strip(s.nodes.posterHead.innerHTML),/โปรแกรมแข่งขัน/);
});
