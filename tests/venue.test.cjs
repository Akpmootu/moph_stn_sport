// สถานที่แข่งขัน เวลาเริ่ม และแผนที่ ตามที่ผู้จัดแจ้ง 25 ธ.ค. 2569
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');
const {site,strip,rows,plain}=require('./helpers/site.cjs');
function fresh(setup=()=>{}){const h=harness();h.api.setupGoogleStorage();setup(h);return h}
const edit=(h,eventKey,changes)=>h.api.saveEvent({...plain(h.api.getPublicData()).events.find(e=>e.eventKey===eventKey),...changes});
const GYM='โรงยิม สนามกีฬารัชกิจประการ',MAPS={gym:'https://maps.app.goo.gl/16pTbEhu7A6T9TN29',petanque:'https://maps.app.goo.gl/mwtvSnTynNHKDg8t9',esport:'https://maps.app.goo.gl/Bh8uUqFdg7Sbigwv7',badminton:'https://maps.app.goo.gl/jZVzRNdfF3R55PDi6'};

test('home and schedule list every venue with its sports, start time and map',async()=>{
  const {nodes}=await site(fresh());
  for(const id of ['homeVenues','scheduleVenues']){
    const items=nodes[id].innerHTML.split('<li').slice(1).map(html=>({html,text:strip('<'+html)}));
    assert.equal(items.length,4,id);
    const has=(i,map,...words)=>{for(const w of words)assert.ok(items[i].text.includes(w),`${w} | ${items[i].text}`);assert.ok(items[i].html.includes(`href="${map}"`))};
    has(0,MAPS.gym,'ฟุตซอล','บาสเกตบอล','วอลเลย์บอล',GYM,'อ.เมือง จ.สตูล','13.00 น. เป็นต้นไป');
    has(1,MAPS.petanque,'เปตอง','สนามเปตอง ทางเข้าสนามกีฬารัชกิจประการ','อ.เมือง จ.สตูล','13.00 น. เป็นต้นไป');
    has(2,MAPS.esport,'ROV','ห้องประชุมนครี สำนักงานสาธารณสุขจังหวัดสตูล','10.00 น. เป็นต้นไป');
    has(3,MAPS.badminton,'แบดมินตัน','สนามแบดมินตัน ศูนย์วิทยาศาสตร์การกีฬาจังหวัดสตูล','10.00 น. เป็นต้นไป');
  }
});

test('petanque starts at 13:00 in the programme and in the announcement',()=>{
  const data=plain(fresh().api.getPublicData());
  assert.equal(new Date(data.events.find(e=>e.sport==='petanque').startsAt).toISOString(),'2027-01-21T06:00:00.000Z');
  const body=data.articles.find(n=>n.id==='n1').body;
  assert.match(body,/เปตอง 21 ม\.ค\. เริ่ม 13\.00 น\./);assert.doesNotMatch(body,/แบดมินตันและเปตอง/);
});

test('a match day says where to go once, and names each venue when there are two',async()=>{
  const {nodes}=await site(fresh());
  assert.ok(strip(nodes.dayNote.innerHTML).includes(GYM));assert.ok(nodes.dayNote.innerHTML.includes(MAPS.gym));
  const two=(await site(fresh(),{now:'2027-01-21T01:00:00Z'})).nodes;
  assert.ok(two.dayNote.innerHTML.includes(MAPS.badminton)&&two.dayNote.innerHTML.includes(MAPS.petanque));
  assert.ok(rows(two.dayList.innerHTML).every(r=>!/สนามแบดมินตัน|สนามเปตอง/.test(r)));
  // แบดมินตันย้ายไปเล่นสองสนาม แต่ละคู่จึงต้องบอกสนามของตัวเอง
  const split=(await site(fresh(h=>edit(h,'badminton-2570-md1',{venue:'สนามสอง'})),{now:'2027-01-21T01:00:00Z'})).nodes;
  assert.ok(rows(split.dayList.innerHTML).every(r=>/สนามแบดมินตัน|สนามเปตอง|สนามสอง/.test(r)));
});

test('a match with a court of its own keeps the usual venue and map, and shows its own time',async()=>{
  const {nodes,window}=await site(fresh(),{now:'2027-01-21T01:00:00Z'}),list=rows(nodes.dayList.innerHTML);
  assert.match(list[0],/10:00.*ชายคู่.*สนามที่ 1/);assert.ok(list.filter(r=>/แบดมินตัน/.test(r)).every(r=>/สนามที่ \d/.test(r)&&!/ตั้งแต่/.test(r)));
  assert.doesNotMatch(strip(nodes.dayNote.innerHTML),/แจ้งให้ทราบอีกครั้ง/);
  const e=window.Satun.events.find(e=>e.key==='badminton-2570-wd5');
  assert.deepEqual([e.court,e.venue],['สนามที่ 3','สนามแบดมินตัน ศูนย์วิทยาศาสตร์การกีฬาจังหวัดสตูล']);
  const other=(await site(fresh(h=>edit(h,'badminton-2570-md1',{venue:'โรงยิมเทศบาล สนามที่ 2'})))).window.Satun.events.find(e=>e.key==='badminton-2570-md1');
  assert.deepEqual([other.court,other.venue],['สนามที่ 2','โรงยิมเทศบาล']);
  const badminton=nodes.homeVenues.innerHTML.split('<li').at(-1);assert.doesNotMatch(badminton,/แจ้งให้ทราบอีกครั้ง/);
});

test('a venue the organiser typed for one match wins over the usual one, without its map',async()=>{
  const {nodes}=await site(fresh(h=>edit(h,'petanque-2570-1',{venue:'สนาม<b>สำรอง</b>'})),{now:'2027-01-21T01:00:00Z'});
  assert.ok(nodes.dayNote.innerHTML.includes('สนาม&lt;b&gt;สำรอง'));assert.ok(!nodes.dayNote.innerHTML.includes(MAPS.petanque));
});

test('athletics day still waits for its venue',async()=>{
  const {nodes}=await site(fresh(),{now:'2027-01-23T01:00:00Z'});
  assert.match(strip(nodes.dayNote.innerHTML),/รอประกาศสถานที่/);
});

test('the running text says where the match is',async()=>{
  const {nodes}=await site(fresh(),{now:'2027-01-04T06:10:00Z'});
  assert.ok(strip(nodes.tickerItems.innerHTML).includes(GYM));
});

test('the calendar picture still says 10:00 for petanque, so the popup corrects it',()=>{
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../apps-script/Index.html'),'utf8');
  assert.match(strip(html.split('<dialog id="welcome"')[1].split('</dialog>')[0]),/เปตองเริ่ม 13\.00 น\./);
});
