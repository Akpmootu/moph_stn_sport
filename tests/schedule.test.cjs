// โปรแกรมแข่งขัน 4–23 ม.ค. 2570 ตามปฏิทินและโปรแกรมรายกีฬาที่ผู้จัดส่งให้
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
  const expected={futsal:[4,8,11,18,22],basketball:[5,12,15,19,22],volleyball:[6,7,13,20,22],esport:[7],badminton:[21],petanque:[21],athletics:[23]};
  for(const [sport,days] of Object.entries(expected)){
    assert.deepEqual([...new Set(of(events,sport).map(day))],days,sport);
    assert.deepEqual(sports.find(s=>s.id===sport).dates,days.map(d=>[1,d]),sport);
  }
  assert.ok(events.every(e=>bangkok(e).startsWith('2027-01-')));
});

test('match counts and start times follow each programme',()=>{
  const {events}=published(fresh());
  const count=Object.fromEntries(['futsal','basketball','volleyball','esport','badminton','petanque','athletics'].map(s=>[s,of(events,s).length]));
  assert.deepEqual(count,{futsal:32,basketball:32,volleyball:30,esport:7,badminton:21,petanque:1,athletics:1});
  const half=['13:00','13:30','14:00','14:30','15:00','15:30','16:00','16:30'];
  for(const [sport,days] of [['futsal',[4,8,11]],['basketball',[5,12,15]],['volleyball',[6,7,13]]])
    for(const d of days)assert.deepEqual(of(events,sport).filter(e=>day(e)===d).map(time),half,sport+d);
  assert.deepEqual(of(events,'futsal').filter(e=>day(e)===18).map(time),['13:00','13:30','14:00','14:30','15:00','15:30']);
  assert.deepEqual(of(events,'basketball').filter(e=>day(e)===19).map(time),['13:00','13:30','14:00','14:30','15:30','16:00']);
  assert.deepEqual(of(events,'volleyball').filter(e=>day(e)===20).map(time),['13:00','13:30','14:00','14:30']);
  for(const [sport,start] of [['esport','10:00'],['petanque','13:00']])assert.ok(of(events,sport).every(e=>time(e)===start),sport);
});

test('in the group stage every pair in a group meets exactly once, for women and men',()=>{
  const {events}=published(fresh());
  const S='สสจ.+ สสอ.เมืองสตูล',k=n=>'คปสอ.'+n;
  const groups={
    futsal:{A:[k('มะนัง'),k('ทุ่งหว้า'),S,'รพ.สตูล'],B:[k('ละงู'),k('ควนกาหลง'),k('ท่าแพ'),k('ควนโดน')]},
    volleyball:{A:[k('ท่าแพ'),k('ละงู'),k('ควนโดน'),k('ควนกาหลง')],B:[k('มะนัง'),S,k('ทุ่งหว้า'),'รพ.สตูล']},
    basketball:{A:['รพ.สตูล',k('ทุ่งหว้า'),k('ละงู'),k('ควนโดน')],B:[k('ควนกาหลง'),k('ท่าแพ'),k('มะนัง'),S]}};
  for(const [sport,byGroup] of Object.entries(groups))for(const [group,teams] of Object.entries(byGroup))for(const gender of ['หญิง','ชาย']){
    const pairs=of(events,sport).map(e=>e.label.match(/^\S+?(หญิง|ชาย) คู่ที่ \d+ \(รอบแรก สาย (.)\): (.+) พบ (.+)$/))
      .filter(m=>m&&m[1]===gender&&m[2]===group).map(m=>[m[3],m[4]].sort().join('|')).sort();
    const all=teams.flatMap((a,i)=>teams.slice(i+1).map(b=>[a,b].sort().join('|'))).sort();
    assert.deepEqual(pairs,all,`${sport} ${group} ${gender}`);
  }
});

test('futsal follows the organisers’ programme match by match',()=>{
  const S='สสจ.+ สสอ.เมืองสตูล',k=n=>'คปสอ.'+n,H='รพ.สตูล';
  const programme=[[4,'A',k('มะนัง'),H],[4,'A',k('ทุ่งหว้า'),S],[4,'B',k('ท่าแพ'),k('ควนโดน')],[4,'B',k('ละงู'),k('ควนกาหลง')],
    [8,'A',H,k('ทุ่งหว้า')],[8,'A',S,k('มะนัง')],[8,'B',k('ละงู'),k('ควนโดน')],[8,'B',k('ควนกาหลง'),k('ท่าแพ')],
    [11,'A',k('ทุ่งหว้า'),k('มะนัง')],[11,'A',S,H],[11,'B',k('ควนโดน'),k('ควนกาหลง')],[11,'B',k('ละงู'),k('ท่าแพ')]];
  const events=published(fresh()).events;
  programme.forEach(([on,group,a,b],i)=>['หญิง','ชาย'].forEach((gender,j)=>{
    const no=i*2+j+1,e=events.find(e=>e.eventKey==='futsal-2570-'+no),minutes=13*60+(no-1)%8*30;
    assert.equal(e.label,`ฟุตซอล${gender} คู่ที่ ${no} (รอบแรก สาย ${group}): ${a} พบ ${b}`);
    assert.deepEqual([day(e),time(e)],[on,`${Math.floor(minutes/60)}:${String(minutes%60).padStart(2,'0')}`]);
  }));
});

test('badminton draws put all eight units in each event once',()=>{
  const {events}=published(fresh());
  const units=['สสจ./เมืองสตูล','ควนกาหลง','ท่าแพ','มะนัง','รพ.สตูล','ควนโดน','ทุ่งหว้า','ละงู'].sort();
  for(const type of ['ชายคู่','หญิงคู่','คู่ผสม']){
    const list=of(events,'badminton').filter(e=>e.label.includes(type));
    assert.equal(list.length,7,type);
    assert.deepEqual(list.filter(e=>e.label.includes('(รอบแรก)')).flatMap(e=>e.label.split(': ')[1].split(' พบ ')).sort(),units,type);
  }
});

// ตารางการแข่งขันแบดมินตันของผู้จัด (Word 31 ธ.ค. 2569) [เวลา, สนาม] ของคู่ที่ 1–7
const COURTS={
  md:[['10:00',1],['10:00',2],['10:00',3],['10:00',4],['11:30',1],['11:30',2],['13:30',1]],
  wd:[['10:30',1],['10:30',2],['10:30',3],['10:30',4],['11:30',3],['11:30',4],['14:00',2]],
  xd:[['11:00',1],['11:00',2],['11:00',3],['11:00',4],['13:00',1],['13:00',2],['14:30',3]]};
const courtsOf=h=>Object.fromEntries(Object.keys(COURTS).map(k=>[k,COURTS[k].map((_,i)=>{const e=published(h).events.find(e=>e.eventKey===`badminton-2570-${k}${i+1}`);return [time(e),Number(e.venue.replace('สนามที่ ',''))]})]));

test('badminton follows the organisers’ time and court for every match, one match per court at a time',()=>{
  const h=fresh();assert.deepEqual(courtsOf(h),COURTS);
  const slots=of(published(h).events,'badminton').map(e=>e.startsAt+e.venue);assert.equal(new Set(slots).size,21);
});

test('team-sport finals are on 22 January and only basketball still waits for a time',()=>{
  const {events}=published(fresh());
  const finals=events.filter(e=>['futsal','basketball','volleyball'].includes(e.sport)&&e.label.includes('ชิงชนะเลิศ')&&!e.label.includes('รอบรอง'));
  assert.equal(finals.length,6);
  // เที่ยงคืนหมายถึงยังไม่ประกาศเวลา
  assert.ok(finals.every(e=>day(e)===22));
  assert.ok(of(finals,'basketball').every(e=>time(e)==='00:00'));assert.deepEqual(of(finals,'futsal').map(time),['13:00','13:00']);
  assert.deepEqual(of(finals,'volleyball').map(e=>[time(e),e.label]),[['15:30','วอลเลย์บอลหญิง คู่ที่ 29 (ชิงชนะเลิศ): ผู้ชนะคู่ที่ 25 พบ ผู้ชนะคู่ที่ 26'],['16:30','วอลเลย์บอลชาย คู่ที่ 30 (ชิงชนะเลิศ): ผู้ชนะคู่ที่ 27 พบ ผู้ชนะคู่ที่ 28']]);
  assert.ok(!of(events,'volleyball').some(e=>e.label.includes('ชิงอันดับ 3')));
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
  assert.match(text,/4–23 มกราคม 2570/);assert.match(text,/คปสอ\.ละ 1,000 บาท/);assert.match(text,/4,000 บาท/);assert.doesNotMatch(text,/800|5,600/);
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
  assert.equal(events.length,125);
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

// โปรแกรมที่อยู่บนเว็บก่อนผู้จัดส่งไฟล์ชุด 25 ธ.ค. 2569 ใช้ข้อความจริงจากเว็บ
const FORMER_VOLLEY=[
  [29,'22T15:00','วอลเลย์บอลหญิง คู่ที่ 29 (ชิงอันดับ 3): ผู้แพ้คู่ที่ 25 พบ ผู้แพ้คู่ที่ 26'],
  [31,'22T16:00','วอลเลย์บอลชาย คู่ที่ 31 (ชิงอันดับ 3): ผู้แพ้คู่ที่ 27 พบ ผู้แพ้คู่ที่ 28'],
  [30,'23T00:00','วอลเลย์บอลหญิง คู่ที่ 30 (ชิงชนะเลิศ): ผู้ชนะคู่ที่ 25 พบ ผู้ชนะคู่ที่ 26'],
  [32,'23T00:00','วอลเลย์บอลชาย คู่ที่ 32 (ชิงชนะเลิศ): ผู้ชนะคู่ที่ 27 พบ ผู้ชนะคู่ที่ 28']];
const FORMER={futsal:{22:23},basketball:{22:23},volleyball:{7:13,13:20,20:22},petanque:{21:7}};
const FORMER_DATES={futsal:[4,8,11,18,23],basketball:[5,12,15,19,23],volleyball:[6,13,20,22,23],petanque:[7]};
// ลำดับคู่และชื่อหน่วยงานที่ขึ้นเว็บก่อนโปรแกรมฟุตซอลและระเบียบบาสเกตบอลฉบับ 29 ธ.ค. 2569
const FORMER_FUTSAL_PAIRS=['B): คปสอ.ท่าแพ พบ คปสอ.ควนโดน','B): คปสอ.ละงู พบ คปสอ.ควนกาหลง','A): คปสอ.ทุ่งหว้า พบ สสจ.+ สสอ.เมืองสตูล','A): คปสอ.มะนัง พบ รพ.สตูล',
  'B): คปสอ.ควนกาหลง พบ คปสอ.ท่าแพ','B): คปสอ.ละงู พบ คปสอ.ควนโดน','A): สสจ.+ สสอ.เมืองสตูล พบ คปสอ.มะนัง','A): รพ.สตูล พบ คปสอ.ทุ่งหว้า',
  'A): สสจ.+ สสอ.เมืองสตูล พบ รพ.สตูล','A): คปสอ.ทุ่งหว้า พบ คปสอ.มะนัง','B): คปสอ.ละงู พบ คปสอ.ท่าแพ','B): คปสอ.ควนโดน พบ คปสอ.ควนกาหลง'];
function before29Dec(){
  const h=fresh();
  h.sheets.get('Events').rows.slice(1).forEach(row=>{
    const no=Number(row[0].match(/^futsal-2570-(\d+)$/)?.[1]);
    if(no&&no<=24)row[5]=`ฟุตซอล${no%2?'หญิง':'ชาย'} คู่ที่ ${no} (รอบแรก สาย ${FORMER_FUTSAL_PAIRS[Math.ceil(no/2)-1]}`;
    if(no>30)row[2]=row[2].replace('T13:00','T00:00');
    if(row[1]==='badminton'){row[5]=row[5].replace('(รอบแรก)','(รอบ 8 ทีม)');row[2]='2027-01-21T10:00:00+07:00';row[3]='รอประกาศสถานที่'}
    if(row[1]==='basketball')row[5]=row[5].replace('สสจ.+ สสอ.เมืองสตูล','สสจ.').replaceAll('คปสอ.','');
  });
  return h;
}

test('the new futsal order and basketball names replace the former ones, once',()=>{
  const h=before29Dec(),want=published(fresh()),get=key=>published(h).events.find(e=>e.eventKey===key);
  assert.match(get('futsal-2570-1').label,/ท่าแพ พบ คปสอ\.ควนโดน/);assert.match(get('basketball-2570-4f').label,/: มะนัง พบ สสจ\.$/);
  h.api.saveEvent({...get('futsal-2570-1'),venue:'โรงยิม'});
  // แบดมินตันคู่เดิมทุกคู่ เปลี่ยนชื่อรอบ เวลา และสนาม คู่ที่มีผลแล้วจึงเปลี่ยนได้
  h.api.saveScore({eventKey:'badminton-2570-md1',teamA:'สสจ./เมืองสตูล',teamB:'ละงู',a:2,b:0});
  const result=h.api.updateSchedule2570();
  assert.deepEqual(plain(result),{removed:0,moved:71,added:0,kept:124,news:0});
  assert.equal(get('futsal-2570-1').venue,'โรงยิม');
  assert.deepEqual(published(h).events.map(e=>({...e,venue:''})),want.events.map(e=>({...e,venue:''})));
  // ผู้จัดการแก้หลังอัปเดตแล้ว รันซ้ำต้องไม่ทับ
  h.api.saveEvent({...get('futsal-2570-31'),startsAt:'2027-01-22T00:00:00+07:00'});h.api.saveEvent({...get('futsal-2570-3'),status:'postponed'});
  h.api.saveScore({eventKey:'futsal-2570-1',teamA:'ก',teamB:'ข',a:1,b:0});
  const after=published(h);h.api.updateSchedule2570();assert.deepEqual(published(h),after);
});

test('badminton courts and times reach a sheet published before them, and later edits stay',()=>{
  const h=fresh(),get=key=>published(h).events.find(e=>e.eventKey===key),START='2027-01-21T10:00:00+07:00';
  h.sheets.get('Events').rows.slice(1).forEach(row=>{if(row[1]==='badminton'){row[5]=row[5].replace('(รอบแรก)','(รอบคัดเลือก)');row[2]=START;row[3]='รอประกาศสถานที่'}});
  // ผู้จัดการเลื่อนคู่หนึ่งและใส่สนามเองไว้ก่อนอัปเดต
  h.api.saveEvent({...get('badminton-2570-wd2'),startsAt:'2027-01-21T16:00:00+07:00',venue:'สนามสำรอง'});
  assert.equal(h.api.updateSchedule2570().moved,21);
  assert.deepEqual([time(get('badminton-2570-wd2')),get('badminton-2570-wd2').venue],['16:00','สนามสำรอง']);
  assert.match(get('badminton-2570-wd2').label,/\(รอบแรก\)/);
  const now=courtsOf(h);now.wd[1]=COURTS.wd[1];assert.deepEqual(now,COURTS);
  // แก้กลับเป็น 10.00 น. หลังอัปเดตแล้ว ถือเป็นการตัดสินใจของผู้จัดการ
  h.api.saveEvent({...get('badminton-2570-md7'),startsAt:START,venue:'รอประกาศสถานที่'});
  const before=published(h);h.api.updateSchedule2570();assert.deepEqual(published(h),before);
});

test('the futsal order is left for a person when a match was scored, moved or renamed',()=>{
  const row=(h,key)=>published(h).events.find(e=>e.eventKey===key);
  for(const change of [
    h=>h.api.saveScore({eventKey:'futsal-2570-7',teamA:'ก',teamB:'ข',a:1,b:0}),
    h=>h.api.saveEvent({...row(h,'futsal-2570-7'),startsAt:'2027-01-04T17:00:00+07:00'}),
    h=>h.api.saveEvent({...row(h,'futsal-2570-7'),label:'ฟุตซอลหญิง คู่ที่ 7 (รอบแรก สาย A): ก พบ ข'})]){
    const h=before29Dec();change(h);const before=published(h);
    assert.throws(()=>h.api.updateSchedule2570(),/futsal-2570-7 /);assert.deepEqual(published(h),before);
  }
});

function before25Dec(){
  const h=before29Dec(),pad=n=>String(n).padStart(2,'0'),events=h.sheets.get('Events').rows;
  for(let i=events.length-1;i>0;i--)if(/^volleyball-2570-(29|30)$/.test(events[i][0]))events.splice(i,1);
  events.slice(1).forEach(row=>{const d=Number(row[2].slice(8,10)),was=FORMER[row[1]]?.[d];if(was)row[2]=row[2].replace('-01-'+pad(d),'-01-'+pad(was))});
  for(const [no,start,label] of FORMER_VOLLEY)events.push(['volleyball-2570-'+no,'volleyball','2027-01-'+start+':00+07:00','รอประกาศสถานที่','scheduled',label]);
  h.sheets.get('Sports').rows.slice(1).forEach(row=>{if(FORMER_DATES[row[0]])row[5]=JSON.stringify(FORMER_DATES[row[0]].map(d=>[1,d]))});
  const news=h.sheets.get('News').rows;
  news[1][3]='แข่งขันระหว่างวันที่ 4–23 มกราคม 2570\nฟุตซอล 4, 8, 11, 18 ม.ค. • บาสเกตบอล 5, 12, 15, 19 ม.ค. • วอลเลย์บอล 6, 13, 20, 22 ม.ค. เริ่ม 13.00 น. เป็นต้นไป\nROV และเปตอง 7 ม.ค. • แบดมินตัน 21 ม.ค. เริ่ม 10.00 น. เป็นต้นไป\nรอบชิงชนะเลิศทุกกีฬาประเภททีม เสาร์ที่ 23 ม.ค.\nเวลาอาจเปลี่ยนแปลง จะแจ้งให้ทราบอีกครั้ง';
  news[2][2]='ค่าดำเนินการกิจกรรมกีฬาสาธารณสุข จังหวัดสตูล 2570';
  news[2][3]='ฟุตซอล บาสเกตบอล และวอลเลย์บอล (ชาย/หญิง) ทีมละ 800 บาท แบดมินตัน สีละ 800 บาท E-Sport และเปตอง ไม่มีค่าใช้จ่าย รวมทุกรายการเป็นเงิน 5,600 บาท ชำระภายในวันที่ 4 มกราคม 2570';
  news[3][2]='23 มกราคม 2570 — รอบชิงชนะเลิศและวันกิจกรรมใหญ่';news[3][5]='กิจกรรมเด่น • 23 ม.ค. 2570';
  news[3][3]='วันเสาร์ที่ 23 มกราคม 2570 ชิงชนะเลิศกีฬาประเภททีม พร้อมกรีฑา กีฬามหาสนุก ฟุตบอลผู้บริหาร และกองเชียร์ เวลาและสถานที่จะประกาศอีกครั้ง';
  return h;
}

test('the revised files move matches already published and are safe to apply twice',()=>{
  const h=before25Dec(),old=published(h).events;
  assert.equal(old.length,126);assert.equal(day(old.find(e=>e.eventKey==='futsal-2570-32')),23);
  h.api.updateSchedule2570();
  const after=published(h),want=published(fresh());
  const sorted=list=>list.slice().sort((a,b)=>a.eventKey<b.eventKey?-1:1);
  assert.deepEqual(sorted(after.events),sorted(want.events));
  assert.deepEqual(after.sports,want.sports);assert.deepEqual(after.articles,want.articles);
  h.api.updateSchedule2570();assert.deepEqual(published(h),after);
});

test('moving the calendar keeps scores, venues, renamed teams and days managers chose',()=>{
  const h=before25Dec(),get=key=>published(h).events.find(e=>e.eventKey===key);
  h.api.saveEvent({...get('volleyball-2570-9'),venue:'สนามกลาง',label:'วอลเลย์บอลหญิง คู่ที่ 9 (รอบแรก สาย A): ก พบ ข'});
  h.api.saveEvent({...get('volleyball-2570-10'),startsAt:'2027-01-16T09:00:00+07:00'});
  h.api.saveEvent({...get('volleyball-2570-30'),venue:'โรงยิม'});
  h.api.saveScore({eventKey:'esport-2570-1',teamA:'ก',teamB:'ข',a:1,b:0});
  h.api.updateNews({id:'n1',type:'ประกาศ',title:'ปฏิทินการแข่งขันกีฬา ประจำปี 2570',body:'ผู้จัดการแก้เนื้อหาเอง'});
  h.api.updateSchedule2570();
  assert.equal(day(get('volleyball-2570-9')),7);assert.equal(get('volleyball-2570-9').venue,'สนามกลาง');assert.match(get('volleyball-2570-9').label,/ก พบ ข/);
  assert.equal(get('volleyball-2570-10').startsAt,'2027-01-16T09:00:00+07:00');
  assert.equal(get('volleyball-2570-30').venue,'โรงยิม');assert.match(get('volleyball-2570-30').label,/ชาย คู่ที่ 30 \(ชิงชนะเลิศ\)/);
  assert.equal(published(h).scores.length,1);
  assert.equal(published(h).articles.find(n=>n.id==='n1').body,'ผู้จัดการแก้เนื้อหาเอง');
  // กลับไปวันเดิมหลังย้ายแล้วถือเป็นการตัดสินใจของผู้จัดการ
  h.api.saveEvent({...get('volleyball-2570-9'),startsAt:'2027-01-13T13:00:00+07:00'});
  h.api.updateSchedule2570();assert.equal(day(get('volleyball-2570-9')),13);
});

test('renumbered volleyball finals are left for a person when someone already used them',()=>{
  for(const change of [
    h=>h.api.saveScore({eventKey:'volleyball-2570-32',teamA:'ก',teamB:'ข',a:2,b:0}),
    h=>h.api.saveEvent({...published(h).events.find(e=>e.eventKey==='volleyball-2570-31'),startsAt:'2027-01-22T18:00:00+07:00'})]){
    const h=before25Dec();change(h);const before=published(h);
    assert.throws(()=>h.api.updateSchedule2570(),/วอลเลย์บอล/);
    assert.deepEqual(published(h),before);
  }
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
const {site:openSite,strip,rows}=require('./helpers/site.cjs');
const site=(h=fresh())=>openSite(h);

test('sport list counts competition days and names the next one',async()=>{
  const cards=(await site()).nodes.sportsHome.innerHTML.split('<button').slice(1).map(strip);
  assert.ok(cards.some(c=>c.includes('ฟุตซอล')&&c.includes('5 วันแข่งขัน')&&c.includes('ถัดไป 4 ม.ค.')));
  assert.ok(cards.some(c=>c.includes('แบดมินตัน')&&c.includes('1 วันแข่งขัน')));
});

test('calendar opens on January 2570 with one entry per sport per day',async()=>{
  const {nodes}=await site();
  assert.equal(nodes.calendarTitle.textContent,'มกราคม 2570');
  const cells=nodes.calendarGrid.innerHTML.split('role="gridcell"').slice(1);
  const entries=d=>(cells[d-1].match(/class="cal-event"/g)||[]).length;
  assert.deepEqual([4,5,6,7,8,14,15,18,19,21,22,23,28,30].map(entries),[1,1,1,2,1,0,1,1,1,2,3,1,0,0]);
  assert.match(strip(cells[13]),/กวป\./);assert.match(strip(cells[21]),/ชิงชนะเลิศ/);assert.doesNotMatch(strip(cells[22]),/ชิงชนะเลิศ/);
});

test('each sport shows its format, and its matches are in the schedule',async()=>{
  const {nodes,click}=await site(),part=id=>strip(nodes.sportPrograms.innerHTML.split(`id="program-${id}"`)[1].split('</details>')[0]);
  assert.match(part('basketball'),/สาย B: คปสอ\.ควนกาหลง.*สสจ\.\+ สสอ\.เมืองสตูล/);assert.match(part('badminton'),/21 แมตช์/);assert.match(part('petanque'),/รอประกาศ/);
  click({day:'all'});const agenda=strip(nodes.agenda.innerHTML);
  assert.match(agenda,/คปสอ\.มะนัง รพ\.สตูล/);assert.match(agenda,/รอเวลา/);assert.match(agenda,/ตั้งแต่ 10:00/);assert.match(agenda,/เวลารายคู่จะแจ้งให้ทราบอีกครั้ง/);
});

const TEAMS=['สสจ.+ สสอ.เมืองสตูล','รพ.สตูล'];
async function bracket(sport,category,setup=()=>{}){
  const h=fresh();setup(h);const {nodes}=await site(h);
  const pick=(id,name,value)=>nodes[id].listeners.click({target:{closest:s=>s==='[data-'+name+']'?{dataset:{[name.replace(/-(.)/g,(_,c)=>c.toUpperCase())]:value}}:null}});
  pick('bracketSports','bracket-sport',sport);if(category)pick('bracketCategories','bracket-category',category);
  return nodes;
}
const columns=nodes=>nodes.bracketView.innerHTML.split('class="round').slice(1).map(strip);

test('the bracket opens on the next sport to play and offers every event with matches',async()=>{
  const {nodes}=await site();
  assert.match(strip(nodes.bracketSports.innerHTML),/ฟุตซอล/);assert.doesNotMatch(strip(nodes.bracketSports.innerHTML),/กรีฑา/);
  assert.match(nodes.bracketSports.innerHTML,/data-bracket-sport="futsal" aria-pressed="true"/);
  assert.match(strip(nodes.bracketCategories.innerHTML),/หญิง.*ชาย/);
});

test('team sports show both groups, then semi-finals, final and third place',async()=>{
  const nodes=await bracket('futsal','ฟุตซอลชาย'),html=nodes.bracketView.innerHTML;
  const groups=html.split('class="group"').slice(1).map(strip);
  assert.equal(groups.length,2);assert.match(groups[0],/สาย A/);assert.match(groups[1],/สาย B/);
  for(const name of TEAMS)assert.ok(groups[0].includes(name));
  const [semi,final]=columns(nodes);
  assert.match(semi,/ที่ 1 สาย A/);assert.match(semi,/18 ม\.ค\./);
  assert.match(final,/ผู้ชนะคู่ที่ 26/);assert.match(final,/22 ม\.ค\./);
  assert.match(strip(html),/ชิงอันดับ 3/);assert.doesNotMatch(strip(html),/ฟุตซอลหญิง/);
});

test('volleyball has no third-place match: both losing semi-finalists share it',async()=>{
  const nodes=await bracket('volleyball','วอลเลย์บอลชาย'),text=strip(nodes.bracketView.innerHTML);
  assert.match(text,/ไม่มีการชิงอันดับ 3/);assert.match(text,/อันดับ 3 ร่วม/);
  assert.doesNotMatch(strip((await bracket('badminton','แบดมินตันคู่ผสม')).bracketView.innerHTML),/อันดับ 3/);
});

test('knockout sports run from eight teams to the champion',async()=>{
  const nodes=await bracket('badminton','แบดมินตันคู่ผสม'),cols=columns(nodes);
  assert.equal(cols.length,3);
  assert.match(cols[0],/รอบแรก.*สสจ\.\/เมืองสตูล.*ควนโดน/);assert.match(columns(await bracket('esport'))[0],/รอบ 8 ทีม/);assert.match(cols[2],/ชนะเลิศ รอผลการแข่งขัน.*ผู้ชนะคู่ที่ 5/);
});

test('saved scores send winners through to the champion',async()=>{
  const nodes=await bracket('badminton','แบดมินตันชายคู่',h=>{
    for(const [no,teamA,teamB,a,b] of [[1,'สสจ./เมืองสตูล','ละงู',2,1],[2,'ควนกาหลง','ทุ่งหว้า',0,2],[5,'สสจ./เมืองสตูล','ทุ่งหว้า',1,2]])
      h.api.saveScore({eventKey:'badminton-2570-md'+no,teamA,teamB,a,b});
  }),cols=columns(nodes);
  assert.match(cols[1],/สสจ\.\/เมืองสตูล/);assert.match(cols[2],/ทุ่งหว้า/);assert.match(cols[2],/ผู้ชนะคู่ที่ 6/);
  assert.match(cols[2],/ชนะเลิศ รอผลการแข่งขัน/);
});

test('a score still in play sends nobody through',async()=>{
  const nodes=await bracket('badminton','แบดมินตันชายคู่',h=>{
    h.api.saveScore({eventKey:'badminton-2570-md1',teamA:'สสจ./เมืองสตูล',teamB:'ละงู',a:1,b:0});
    h.api.saveEvent({...published(h).events.find(e=>e.eventKey==='badminton-2570-md1'),status:'live'});
  });
  assert.match(columns(nodes)[1],/ผู้ชนะคู่ที่ 1/);
});

test('group tables add up results without declaring who qualifies',async()=>{
  const nodes=await bracket('futsal','ฟุตซอลหญิง',h=>h.api.saveScore({eventKey:'futsal-2570-1',teamA:'รพ.สตูล',teamB:'คปสอ.มะนัง',a:3,b:1}));
  const rows=nodes.bracketView.innerHTML.split('class="group"')[1].split('<tr>').slice(2).map(strip);
  assert.match(rows[0],/รพ\.สตูล 1 1 0 0 3–1 3/);assert.match(rows[3],/มะนัง 1 0 0 1 1–3 0/);
  assert.match(columns(nodes)[0],/ที่ 1 สาย A/);
});

test('group tables start in the order of the draw',async()=>{
  const names=async(sport,category)=>(await bracket(sport,category)).bracketView.innerHTML.split('class="group"').slice(1).map(g=>g.split('<tr>').slice(2).map(r=>strip(r).split(' 0 ')[0].trim()));
  const S='สสจ.+ สสอ.เมืองสตูล';
  for(const type of ['หญิง','ชาย'])assert.deepEqual(await names('futsal','ฟุตซอล'+type),[['คปสอ.มะนัง','คปสอ.ทุ่งหว้า',S,'รพ.สตูล'],['คปสอ.ละงู','คปสอ.ควนกาหลง','คปสอ.ท่าแพ','คปสอ.ควนโดน']]);
  assert.deepEqual(await names('basketball','บาสเกตบอลชาย'),[['รพ.สตูล','คปสอ.ทุ่งหว้า','คปสอ.ละงู','คปสอ.ควนโดน'],['คปสอ.ควนกาหลง','คปสอ.ท่าแพ','คปสอ.มะนัง',S]]);
});

test('both futsal finals show the 13.00 the programme prints, not a session start',async()=>{
  const {nodes}=await openSite(fresh(),{now:'2027-01-22T01:00:00Z'});
  const finals=nodes.dayList.innerHTML.split('<li>').map(strip).filter(r=>/ฟุตซอล/.test(r));
  assert.equal(finals.length,2);
  for(const row of finals){assert.match(row,/13:00/);assert.doesNotMatch(row,/ตั้งแต่/)}
  assert.match(columns(await bracket('futsal','ฟุตซอลชาย'))[1],/22 ม\.ค\. 13:00 น\./);
});

test('group tables rank by the points and head-to-head of the rules',async()=>{
  const table=async(sport,category,group,results)=>{
    const nodes=await bracket(sport,category,h=>results.forEach(([no,teamA,teamB,a,b])=>h.api.saveScore({eventKey:sport+'-2570-'+no,teamA,teamB,a,b})));
    return nodes.bracketView.innerHTML.split('class="group"')[group].split('<tr>').slice(2).map(strip);
  };
  const S='สสจ.+ สสอ.เมืองสตูล',MN='คปสอ.มะนัง',TW='คปสอ.ทุ่งหว้า',H='รพ.สตูล';
  // ทุ่งหว้าและมะนังมี 3 แต้มเท่ากัน ผลต่างประตูของมะนังดีกว่า แต่ทุ่งหว้าชนะในนัดที่พบกัน
  const futsal=await table('futsal','ฟุตซอลหญิง',1,[[1,MN,H,9,0],[17,TW,MN,1,0],[3,TW,S,0,5]]);
  assert.match(futsal[0],/สสจ.* 3 $/);assert.match(futsal[1],/ทุ่งหว้า.* 3 $/);assert.match(futsal[2],/มะนัง.* 3 $/);
  // บาสเกตบอลแพ้ได้ 1 แต้ม
  const basketball=await table('basketball','บาสเกตบอลชาย',1,[['1m',H,TW,40,30]]);
  assert.match(basketball[0],/รพ\.สตูล.* 2 $/);assert.match(basketball[1],/ทุ่งหว้า.* 1 $/);
  assert.doesNotMatch((await bracket('volleyball','วอลเลย์บอลชาย')).bracketView.innerHTML,/แต้ม/);
});

test('the rules page follows the organisers’ documents and links to the files',async()=>{
  const {nodes,goto,location}=await site(),text=()=>strip(nodes.rulesView.innerHTML);
  const pick=id=>nodes.rulesSports.listeners.click({target:{closest:()=>({dataset:{rulesSport:id}})}});
  goto('#rules?sport=basketball');
  assert.match(text(),/ควอเตอร์ละ 15 นาที.*ควอเตอร์ละ 12 นาที/);assert.match(text(),/40 ปีขึ้นไป 2530 ลงไป ต้องอยู่ในสนามตลอดเวลา 2 คน/);assert.match(text(),/ชนะ 2 แต้ม แพ้ 1 แต้ม/);
  pick('futsal');assert.equal(location.hash,'#rules?sport=futsal');
  assert.match(text(),/ไม่เกิน 15 คน/);assert.match(text(),/35–39 ปี 2531–2535 1 คน/);assert.match(text(),/ชนะ 3 แต้ม เสมอ 1 แต้ม/);assert.match(text(),/ยิงจุดโทษ/);assert.match(text(),/สกอร์ 0-2/);
  pick('badminton');assert.match(text(),/21 แต้ม/);assert.match(text(),/ได้เพียง 1 ประเภท/);
  pick('esport');
  for(const said of [/ตัวจริง 5 คน/,/สำรอง ไม่เกิน 2 คน/,/Draft Pick/,/Best of 3 \(ชนะ 2 ใน 3 เกม\)/,/Best of 5 \(ชนะ 3 ใน 5 เกม\)/,/อย่างน้อย 15 นาที/,/มาสายเกิน 10 นาที/,/ถือเป็นที่สิ้นสุด/,/ข้อเสนอเบื้องต้น/])assert.match(text(),said);
  assert.doesNotMatch(text(),/1 เกมตัดสินผล|ยังไม่มีระเบียบฉบับเต็ม/);assert.match(nodes.rulesView.innerHTML,/assets\/docs\/rov-2570\.docx/);
  pick('petanque');assert.match(text(),/ชายคู่ หญิงคู่ และคู่ผสม.*ไม่เกิน 45 ปี และ 45 ปีขึ้นไป/);
  pick('badminton');assert.match(text(),/ไม่แบ่งช่วงอายุ/);assert.doesNotMatch(text(),/45 ปี/);
  pick('volleyball');assert.match(text(),/ไม่แบ่งรุ่นอายุ.*กติกาสากลทั่วไป/);assert.match(text(),/ยังไม่มีระเบียบฉบับเต็ม/);assert.doesNotMatch(nodes.rulesView.innerHTML,/assets\/docs/);
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8'),files=[...html.matchAll(/file:'([\w-]+\.\w+)'/g)].map(m=>m[1]);
  assert.equal(files.length,4);for(const file of files)assert.ok(fs.existsSync(path.join(__dirname,'../assets/docs',file)),file);
});

test('rule files download from the public site when the page is served by Apps Script',async()=>{
  const link=async vercel=>(await openSite(fresh(),{vercel})).nodes.rulesView.innerHTML.match(/<a class="btn btn-lime" ([^>]*)>/)[1];
  assert.equal(await link(true),'href="/assets/docs/futsal-2570.pdf" download');
  assert.equal(await link(false),'href="https://mophstnsport.vercel.app/assets/docs/futsal-2570.pdf" target="_blank" rel="noopener"');
});

test('a sport without a draw says so',async()=>{
  assert.match(strip((await bracket('petanque')).bracketView.innerHTML),/รอประกาศคู่แข่งขัน/);
});

test('choosing a match fills in its teams on the score form',async()=>{
  const {nodes}=await site();
  nodes.scoreEvent.value='futsal-2570-1';nodes.scoreEvent.listeners.change();
  assert.equal(nodes.scoreTeamA.value,'คปสอ.มะนัง');assert.equal(nodes.scoreTeamB.value,'รพ.สตูล');
  nodes.scoreEvent.value='futsal-2570-25';nodes.scoreEvent.listeners.change();
  assert.equal(nodes.scoreTeamA.value,'');
});

test('one menu entry leads to signing up',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
  const nav=html.match(/<nav class="nav"[\s\S]*?<\/nav>/)[0],routes=[...nav.matchAll(/data-route="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(routes,['home','schedule','results','rules','news','register','admin','manager']);
  assert.equal((html.match(/<nav class="signup-steps"/g)||[]).length,2);
  assert.doesNotMatch(html,/class="top-cta"/);
});

test('results can be searched by a unit name before any score is entered',async()=>{
  const {nodes}=await site();
  nodes.resultsStatus.listeners.change({target:{value:'all'}});
  nodes.resultSearch.value='ทุ่งหว้า';nodes.resultSearch.listeners.input();
  const list=rows(nodes.resultList.innerHTML);
  assert.ok(list.length>=18);assert.ok(list.every(r=>r.includes('ทุ่งหว้า')));
});

test('score form tells matches on the same day apart',async()=>{
  const options=[...(await site()).nodes.scoreEvent.innerHTML.matchAll(/<option[^>]*>([^<]*)/g)].map(m=>m[1]);
  assert.equal(new Set(options).size,options.length);
});

test('pages show the fee contact and no longer mention the old dates',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
  assert.equal((html.match(/href="tel:0988858630"/g)||[]).length,2);
  assert.doesNotMatch(html,/ธ\.ค\.|26 ธันวาคม|พฤศจิกายน–ธันวาคม|30 ม\.ค\.|30 มกราคม|4–30/);
});

test('operating fees are 1,000 baht per unit for each of four sports on both pages',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
  assert.doesNotMatch(html,/ค่าสมัคร|800 บาท|5,600/);
  for(const list of ['home-fee-list','tr-fee-list']){
    const text=strip(html.split(`<ul class="${list}"`)[1].split('</ul>')[0]);
    for(const sport of ['ฟุตซอล','บาสเกตบอล','วอลเลย์บอล'])assert.match(text,new RegExp(`${sport} \\(ชาย/หญิง\\) คปสอ\\.ละ 1,000 บาท`));
    assert.match(text,/แบดมินตัน คปสอ\.ละ 1,000 บาท/);
    assert.match(text,/E-Sport ไม่มีค่าใช้จ่าย/);assert.match(text,/เปตอง ไม่มีค่าใช้จ่าย/);
    assert.match(text,/รวมทุกรายการ 4,000 บาท/);
  }
  // ประกอบด้วยอะไรบ้าง ตามที่ผู้จัดแจ้ง
  assert.equal((html.split('<script>\n(function')[0].match(/ค่ากรรมการ ค่าน้ำ\/น้ำแข็ง ค่าบำรุงสถานที่ และอื่นๆ/g)||[]).length,2);
  // ภาพประกาศฉบับเก่ามีราคาเดิม จึงห้ามกลับมา
  assert.doesNotMatch(html,/fee-2570/);
  assert.match(strip(fs.readFileSync(path.join(__dirname,'../apps-script/Seed.gs'),'utf8').match(/"id":"n2"[^}]*/)[0]),/"title":"ค่าดำเนินการ/);
});

test('the home page states the fees in the open, before anything else to do',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
  const home=html.split('id="view-home"')[1].split('id="view-schedule"')[0],fees=home.split('id="home-fee-section"')[1].split('</section>')[0];
  assert.ok(home.indexOf('id="home-fee-section"')<home.indexOf('id="followTeam"'));
  const open=fees.replace(/<details[\s\S]*?<\/details>/g,'');
  assert.match(open,/<h2[^>]*>ค่าดำเนินการ/);assert.match(open,/class="home-fee-list"/);assert.match(open,/4 มกราคม 2570/);
  assert.match(open,/href="tel:0988858630"/);assert.match(open,/line-group\.webp/);
  assert.match(fees,/fee-poster\.webp/);
});

test('every picture named in the pages exists',()=>{
  const root=path.join(__dirname,'..'),html=['Index.html','Features.html'].map(f=>fs.readFileSync(path.join(root,'apps-script',f),'utf8')).join('');
  const names=new Set([...html.matchAll(/assets\/([\w-]+\.(?:webp|svg))/g)].map(m=>m[1]));
  for(const id of ['futsal','basketball','volleyball','badminton','esport','petanque','athletics'])names.add(`card-${id}.webp`).add(`scene-${id}.webp`);
  for(const name of names)assert.ok(fs.existsSync(path.join(root,'assets',name)),name);
});
