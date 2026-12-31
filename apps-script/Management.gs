// New tables are additive. Run setupGoogleStorage once after uploading this version.
const TEAM_COLORS=[
 {id:'red',name:'สีแดง',agency:'สสจ.สตูล, สสอ.เมือง',color:'#dc3545'},
 {id:'purple',name:'สีม่วง',agency:'รพ.สตูล',color:'#8b5cf6'},
 {id:'pink',name:'สีชมพู',agency:'รพ.ควนโดน, สสอ.ควนโดน',color:'#ec4899'},
 {id:'yellow',name:'สีเหลือง',agency:'รพ.ท่าแพ, สสอ.ท่าแพ',color:'#eab308'},
 {id:'sky',name:'สีฟ้า',agency:'รพ.ทุ่งหว้า, สสอ.ทุ่งหว้า',color:'#38bdf8'},
 {id:'green',name:'สีเขียว',agency:'รพ.มะนัง, สสอ.มะนัง',color:'#22c55e'},
 {id:'orange',name:'สีส้ม',agency:'รพ.ละงู, สสอ.ละงู',color:'#f97316'},
 {id:'blue',name:'สีน้ำเงิน',agency:'รพ.ควนกาหลง, สสอ.ควนกาหลง',color:'#2563eb'}
];
let lineActor_=null;
function lineUser_(){return rows_('Users').find(u=>u.id===lineActor_)}
function requireOwner_(){
 if(lineActor_){const user=lineUser_();if(!user||user.status!=='active'||user.role!=='owner')throw new Error('เฉพาะเจ้าของเว็บไซต์เท่านั้น');}
 else requireAdmin_();
}
function upsert_(name,key,obj){
 // Physical rows: an empty line in the sheet must never shift the change onto another record.
 const column=TABLES[name].indexOf(key),index=db_().getSheetByName(name).getDataRange().getValues().findIndex((row,i)=>i>0&&String(row[column])===obj[key]);
 if(index<0)return append_(name,obj);
 const row=cells_(name,obj);
 const range=db_().getSheetByName(name).getRange(index+1,1,1,row.length);range.setNumberFormat('@');range.setValues([row]);
}
function audit_(action,target){append_('AuditLog',{id:Utilities.getUuid(),actor:lineActor_||OWNER_EMAIL,action,target,created:new Date().toISOString()})}
function publicEvents_(){return allEvents_().filter(e=>e.status!=='deleted')}
// วันแข่งที่ขึ้นเว็บก่อนผู้จัดส่งไฟล์ชุด 25 ธ.ค. 2569 รูปแบบ {วันใหม่:วันเดิม} วันที่ไม่ได้ระบุคือไม่เปลี่ยน
const FORMER_DAYS={futsal:{22:23},basketball:{22:23},volleyball:{7:13,13:20,20:22,22:23},petanque:{21:7}};
// วอลเลย์บอลเลิกชิงอันดับ 3 เลขคู่ 29–30 จึงเปลี่ยนเป็นรอบชิงชนะเลิศ และไม่มีคู่ 31–32 รูปแบบ {eventKey:[เวลาเดิม,ชื่อเดิม]}
const FORMER_VOLLEYBALL={
 'volleyball-2570-29':['2027-01-22T15:00:00+07:00','วอลเลย์บอลหญิง คู่ที่ 29 (ชิงอันดับ 3): ผู้แพ้คู่ที่ 25 พบ ผู้แพ้คู่ที่ 26'],
 'volleyball-2570-30':['2027-01-23T00:00:00+07:00','วอลเลย์บอลหญิง คู่ที่ 30 (ชิงชนะเลิศ): ผู้ชนะคู่ที่ 25 พบ ผู้ชนะคู่ที่ 26'],
 'volleyball-2570-31':['2027-01-22T16:00:00+07:00','วอลเลย์บอลชาย คู่ที่ 31 (ชิงอันดับ 3): ผู้แพ้คู่ที่ 27 พบ ผู้แพ้คู่ที่ 28'],
 'volleyball-2570-32':['2027-01-23T00:00:00+07:00','วอลเลย์บอลชาย คู่ที่ 32 (ชิงชนะเลิศ): ผู้ชนะคู่ที่ 27 พบ ผู้ชนะคู่ที่ 28']
};
const FORMER_NEWS={
 n1:'แข่งขันระหว่างวันที่ 4–23 มกราคม 2570\nฟุตซอล 4, 8, 11, 18 ม.ค. • บาสเกตบอล 5, 12, 15, 19 ม.ค. • วอลเลย์บอล 6, 13, 20, 22 ม.ค. เริ่ม 13.00 น. เป็นต้นไป\nROV และเปตอง 7 ม.ค. • แบดมินตัน 21 ม.ค. เริ่ม 10.00 น. เป็นต้นไป\nรอบชิงชนะเลิศทุกกีฬาประเภททีม เสาร์ที่ 23 ม.ค.\nเวลาอาจเปลี่ยนแปลง จะแจ้งให้ทราบอีกครั้ง',
 n2:'ฟุตซอล บาสเกตบอล และวอลเลย์บอล (ชาย/หญิง) ทีมละ 800 บาท แบดมินตัน สีละ 800 บาท E-Sport และเปตอง ไม่มีค่าใช้จ่าย รวมทุกรายการเป็นเงิน 5,600 บาท ชำระภายในวันที่ 4 มกราคม 2570',
 n3:'วันเสาร์ที่ 23 มกราคม 2570 ชิงชนะเลิศกีฬาประเภททีม พร้อมกรีฑา กีฬามหาสนุก ฟุตบอลผู้บริหาร และกองเชียร์ เวลาและสถานที่จะประกาศอีกครั้ง'
};
// ลำดับคู่ฟุตซอลรอบแรกก่อนโปรแกรมฉบับ 29 ธ.ค. 2569 เลขคู่เดิมกลายเป็นคู่อื่น รูปแบบ {eventKey:ชื่อเดิม}
const FORMER_FUTSAL=(()=>{
 const labels={};let no=0;
 for(const [group,a,b] of [
  ['B','คปสอ.ท่าแพ','คปสอ.ควนโดน'],['B','คปสอ.ละงู','คปสอ.ควนกาหลง'],['A','คปสอ.ทุ่งหว้า','สสจ.+ สสอ.เมืองสตูล'],['A','คปสอ.มะนัง','รพ.สตูล'],
  ['B','คปสอ.ควนกาหลง','คปสอ.ท่าแพ'],['B','คปสอ.ละงู','คปสอ.ควนโดน'],['A','สสจ.+ สสอ.เมืองสตูล','คปสอ.มะนัง'],['A','รพ.สตูล','คปสอ.ทุ่งหว้า'],
  ['A','สสจ.+ สสอ.เมืองสตูล','รพ.สตูล'],['A','คปสอ.ทุ่งหว้า','คปสอ.มะนัง'],['B','คปสอ.ละงู','คปสอ.ท่าแพ'],['B','คปสอ.ควนโดน','คปสอ.ควนกาหลง']])
  for(const gender of ['หญิง','ชาย'])labels['futsal-2570-'+(++no)]=`ฟุตซอล${gender} คู่ที่ ${no} (รอบแรก สาย ${group}): ${a} พบ ${b}`;
 return labels;
})();
// รอบชิงฟุตซอลเดิมยังไม่ประกาศเวลา (00:00)
const formerStart_=seed=>/^futsal-2570-3[12]$/.test(seed.eventKey)?seed.startsAt.replace('T13:00','T00:00'):seed.startsAt;
// แบดมินตันก่อนฉบับ 31 ธ.ค. 2569: ทุกคู่เริ่ม 10.00 น. ยังไม่มีสนาม และรอบแรกใช้ชื่ออื่น
const FORMER_BADMINTON={rounds:['(รอบ 8 ทีม)','(รอบคัดเลือก)'],startsAt:'2027-01-21T10:00:00+07:00',venue:'รอประกาศสถานที่'};
// The futsal numbers now mean other pairs, so every group row must be untouched before any is renamed.
// A row still carrying a former name marks the sheet as pending; once renamed, later runs leave it alone.
function renamedEvents_(events){
 const seeds=new Map(SEED_EVENTS.map(e=>[e.eventKey,e])),scored=new Set(rows_('Scores').map(s=>s.eventKey)),same=(a,b)=>Date.parse(a)===Date.parse(b);
 const pending=events.some(e=>FORMER_FUTSAL[e.eventKey]===e.label),blocked=[];
 const renamedRound=(e,seed)=>FORMER_BADMINTON.rounds.some(round=>seed.label.replace('(รอบแรก)',round)===e.label&&e.label!==seed.label);
 const courts=events.some(e=>e.sport==='badminton'&&seeds.has(e.eventKey)&&renamedRound(e,seeds.get(e.eventKey)));
 const former=e=>{
  const seed=seeds.get(e.eventKey);
  // บาสเกตบอลเดิมใช้ชื่อย่อ เช่น ทุ่งหว้า และ สสจ.
  return seed&&e.sport==='basketball'?seed.label.replace('สสจ.+ สสอ.เมืองสตูล','สสจ.').replace(/คปสอ\./g,''):FORMER_FUTSAL[e.eventKey];
 };
 const renamed=events.map(e=>{
  const seed=seeds.get(e.eventKey);if(!seed)return e;
  // The pairs are unchanged, so a badminton match may already have a score. Times and courts managers chose stay.
  if(e.sport==='badminton')return !courts?e:{...e,label:renamedRound(e,seed)?seed.label:e.label,startsAt:same(e.startsAt,FORMER_BADMINTON.startsAt)?seed.startsAt:e.startsAt,venue:e.venue===FORMER_BADMINTON.venue?seed.venue:e.venue};
  if(pending&&/^futsal-2570-3[12]$/.test(e.eventKey)&&same(e.startsAt,formerStart_(seed)))return {...e,startsAt:seed.startsAt};
  const futsal=pending&&FORMER_FUTSAL[e.eventKey],stale=former(e)===e.label&&e.label!==seed.label;
  if((stale&&scored.has(e.eventKey))||(futsal&&e.label!==seed.label&&(!stale||e.status!=='scheduled'||!same(e.startsAt,seed.startsAt))))blocked.push(e.eventKey);
  return stale?{...e,label:seed.label}:e;
 });
 if(blocked.length)throw new Error('คู่ที่ลำดับเปลี่ยนมีการแก้ไขหรือมีผลคะแนนแล้ว: '+blocked.join(', ')+' กรุณาตรวจชีต Events และ Scores ก่อน ยังไม่มีการเปลี่ยนข้อมูล');
 return renamed;
}
// Rows as they should stand on the revised calendar: only matches still on the day first published move.
// Sports.dates changes in the same run, so a later run leaves days managers picked since then alone.
function revisedEvents_(events){
 const pad=n=>String(n).padStart(2,'0'),dates=new Map(rows_('Sports').map(s=>[s.id,s.dates]));
 const pending=new Set(SEED_SPORTS.filter(s=>FORMER_DAYS[s.id]&&dates.get(s.id)===JSON.stringify(s.dates.map(([m,d])=>[m,FORMER_DAYS[s.id][d]||d]))).map(s=>s.id));
 const seeds=new Map(SEED_EVENTS.map(e=>[e.eventKey,e]));
 const finals=pending.has('volleyball')?FORMER_VOLLEYBALL:{};
 // These four numbers now mean other matches, so a row someone has used must be settled by a person first.
 const used=events.some(e=>finals[e.eventKey]&&(Date.parse(e.startsAt)!==Date.parse(finals[e.eventKey][0])||e.label!==finals[e.eventKey][1]))||rows_('Scores').some(s=>finals[s.eventKey]);
 if(used)throw new Error('วอลเลย์บอลคู่ที่ 29–32 มีการแก้ไขหรือมีผลคะแนนแล้ว กรุณาตรวจชีตก่อน ยังไม่มีการเปลี่ยนข้อมูล');
 return events.flatMap(e=>{
  const seed=pending.has(e.sport)&&seeds.get(e.eventKey);
  if(finals[e.eventKey])return seed?[{...e,startsAt:seed.startsAt,label:seed.label}]:[];
  if(!seed)return [e];
  const day=Number(seed.startsAt.slice(8,10)),former=FORMER_DAYS[e.sport][day];
  return [former&&Date.parse(e.startsAt)===Date.parse(formerStart_(seed).replace('-'+pad(day)+'T','-'+pad(former)+'T'))?{...e,startsAt:seed.startsAt}:e];
 });
}
// Owner runs this once per calendar change from the Apps Script editor: setup never touches rows that already exist.
// Brings a live sheet to the current programme, keeps rows managers added or edited, and is safe to run again.
function updateSchedule2570(){
 requireAdmin_();
 return locked_(()=>{
  const old=/^(esport|petanque|badminton|volleyball|basketball|futsal|athletics)-1[12]-\d{1,2}$/;
  if(rows_('Scores').some(s=>old.test(s.eventKey)))throw new Error('มีผลคะแนนผูกกับโปรแกรมเดิม กรุณาตรวจชีต Scores ก่อน ยังไม่มีการเปลี่ยนข้อมูล');
  const current=rows_('Events'),kept=renamedEvents_(revisedEvents_(current.filter(e=>!old.test(e.eventKey)))),keys=new Set(kept.map(e=>e.eventKey));
  const added=SEED_EVENTS.filter(e=>!keys.has(e.eventKey)),removed=current.length-kept.length,moved=kept.filter(e=>!current.includes(e)).length;
  if(added.length||removed||moved){
   const sheet=db_().getSheetByName('Events'),width=TABLES.Events.length;
   const values=kept.concat(added).map(e=>cells_('Events',e));
   // One write covers every old row, so a failure cannot leave half a schedule.
   while(values.length<sheet.getLastRow()-1)values.push(Array(width).fill(''));
   const range=sheet.getRange(2,1,values.length,width);range.setNumberFormat('@');range.setValues(values);
  }
  const seeds=new Map(SEED_SPORTS.map(s=>[s.id,JSON.stringify(s.dates)]));
  rows_('Sports').filter(s=>seeds.has(s.id)&&s.dates!==seeds.get(s.id)).forEach(s=>upsert_('Sports','id',{...s,dates:seeds.get(s.id)}));
  // Only announcements that still carry their original text are replaced.
  const headlines={n1:'แจ้งปรับโปรแกรมการแข่งขันกีฬา ประจำปี 2569',n2:'งดการแข่งขันระหว่างวันที่ 14–19 ธันวาคม 2569',n3:'26 ธันวาคม — วันกิจกรรมใหญ่ กีฬา สา’สุข สตูล'};
  const stale=rows_('News').filter(n=>headlines[n.id]===n.title||FORMER_NEWS[n.id]===n.body);
  stale.forEach(n=>upsert_('News','id',SEED_NEWS.find(s=>s.id===n.id)));
  const result={removed,moved,added:added.length,kept:kept.length,news:stale.length};
  console.log(JSON.stringify(result));return result;
 });
}
function contacts_(contacts){
 if(!Array.isArray(contacts)||contacts.length<1||contacts.length>10)throw new Error('กรุณาระบุผู้รับผิดชอบ 1–10 คน');
 // The first person leads the team and is the one organisers call; everyone else is listed by name.
 return contacts.map((contact,i)=>{
  const name=text_(contact.name,100),phone=text_(contact.phone??'',15,false);
  if(!phone&&i===0)throw new Error('กรุณาระบุเบอร์โทรหัวหน้าทีม');
  if(phone&&(!/^[0-9+\- ]{9,15}$/.test(phone)||phone.replace(/\D/g,'').length<9))throw new Error('เบอร์โทรไม่ถูกต้อง');
  return {name,phone};
 });
}
function registerCoordinator(data){
 if(!data||data.consent!==true)throw new Error('กรุณายืนยันข้อมูลและยินยอมให้เก็บข้อมูลเพื่อประสานงาน');
 const team=text_(data.team,20),sport=text_(data.sport,30),requestId=text_(data.requestId,80);
 if(!/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)||!teams_().some(t=>t.id===team)||!rows_('Sports').some(s=>s.id===sport))throw new Error('ทีม กีฬา หรือรหัสคำขอไม่ถูกต้อง');
 const contacts=JSON.stringify(contacts_(data.contacts));
 return locked_(()=>{
  const previous=rows_('CoordinatorLog').find(r=>r.requestId===requestId);
  if(previous){if(previous.team!==team||previous.sport!==sport||previous.contacts!==contacts)throw new Error('รหัสคำขอถูกใช้แล้ว');return {id:previous.id,team,sport,contacts:JSON.parse(contacts),created:previous.created};}
  const occupied=coordinatorAssignments_().find(row=>row.team===team&&row.sport===sport);
  if(occupied)throw new Error('รายการนี้ลงทะเบียนแล้ว กรุณาประสานงานกับ '+occupied.names.join(', '));
  const record={id:Utilities.getUuid(),requestId,team,sport,contacts,created:new Date().toISOString(),action:'create',actor:'public'};
  append_('CoordinatorLog',record);return {...record,contacts:JSON.parse(contacts)};
 });
}
function signedRequest_(envelope){
 const secret=PropertiesService.getScriptProperties().getProperty('GOOGLE_BRIDGE_SECRET');
 if(!secret||secret.length<32||typeof envelope.payload!=='string'||typeof envelope.signature!=='string')throw new Error('การเชื่อมต่อผู้จัดการยังไม่พร้อม');
 const expected=Utilities.base64Encode(Utilities.computeHmacSha256Signature(envelope.payload,secret));
 let difference=expected.length^envelope.signature.length;for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^(envelope.signature.charCodeAt(i)||0);
 if(difference)throw new Error('Invalid signature');
 const request=JSON.parse(envelope.payload);
 if(typeof request.actor!=='string'||!request.actor||request.actor.length>100||typeof request.nonce!=='string'||!/^[a-f0-9]{48}$/.test(request.nonce)||!Number.isFinite(request.timestamp)||Math.abs(Date.now()-request.timestamp)>300000||!Array.isArray(request.args)||request.args.length>1)throw new Error('Expired or invalid request');
 if(['registerTeam','updateTeam','cancelTeam','getMyRegistrations','getTeamRegistrations','updateRegistrationStatus'].includes(request.method))return signedCompetition_(request);
 locked_(()=>consumeNonce_(request));
 lineActor_=request.actor;
 try{
  if(request.method==='loginLineUser')return loginLineUser_(request.args[0]);
  if(request.method==='getLineUser')return lineUser_()||null;
  if(request.method==='applyScorer')return applyScorer_(request.args[0]);
  if(['getManagementData','saveScore','clearScore'].includes(request.method))requireScorer_();else requireAdmin_();
  const methods={getManagementData,saveScore,clearScore,publishNews,saveEvent,saveSport,updateNews,updateLineUser,updateCoordinator,
   saveContent,uploadFile,saveEvents,deleteEvents,restoreEvents,deleteNews,restoreNews,addSport,deleteSport,saveCompetition,deleteCompetition};
  if(!Object.prototype.hasOwnProperty.call(methods,request.method))throw new Error('Unsupported management operation');
  const result=methods[request.method](...request.args);
  if(request.method!=='getManagementData')locked_(()=>audit_(request.method,auditTarget_(request.method,request.args[0])));
  return result;
 }finally{lineActor_=null}
}
function auditTarget_(method,data){
 const many=data?.keys||data?.events?.map(e=>e?.eventKey);
 if(many)return String(many[0])+(many.length>1?` | ${many.length} รายการ`:'');
 const target=String(data?.id||data?.eventKey||data?.section||data?.sportId||data?.name||data?.file?.name||data?.title||'content');
 return method==='saveScore'?`${target} | ${data.teamA} ${data.a}–${data.b} ${data.teamB}${data.status?' | '+data.status:''}`:target;
}
function consumeNonce_(request){
 const cache=CacheService.getScriptCache(),key='nonce:'+request.nonce;
 if(cache.get(key))throw new Error('Request replayed');
 cache.put(key,'1',600);
}
// Called only after the bridge signature, timestamp and actor have been checked.
function signedCompetition_({method,args,actor,nonce}){
 const lock=LockService.getScriptLock();
 try {lock.waitLock(10000)} catch(e){competitionError_('SERVICE_BUSY')}
 try {
  consumeNonce_({nonce});
  if(method==='getMyRegistrations'){
   if(args.length)competitionError_('INVALID_INPUT');
   return competitionTeams_(actor);
  }
  if(method==='getTeamRegistrations'){
   if(args.length)competitionError_('INVALID_INPUT');
   return teamRegistrations_(actor);
  }
  const data=args[0];
  if(!data||typeof data!=='object'||Array.isArray(data))competitionError_('INVALID_INPUT');
  try {
   return {registerTeam:registerTeam_,updateTeam:updateTeam_,cancelTeam:cancelTeam_,updateRegistrationStatus:updateRegistrationStatus_}[method](data,actor);
  } finally {
   // Commit even if the audit write failed after a successful status change.
   SpreadsheetApp.flush?.();
  }
 } catch(e){
  if(e.competitionCode)throw e;
  competitionError_('SERVICE_BUSY');
 } finally {lock.releaseLock()}
}
function checkCapacity_(records,team){
 const sport=competitionSports_().find(s=>s.sportId===team.sportId);
 if(!sport)competitionError_('INVALID_INPUT');
 if(!team.id&&!sport.open)competitionError_('REGISTRATION_CLOSED');
 const count=records.filter(r=>r.id!==team.id&&r.facultyColor===team.facultyColor&&
   r.sportId===team.sportId&&['pending','approved'].includes(r.status)).length;
 if(count>=sport.quota)competitionError_('QUOTA_FULL');
 return sport;
}
// Private read-only assessment: one rate per sport a unit has entered, however many teams it sends.
// Derive it from a locked snapshot rather than maintaining a second balance that could drift on
// cancellation or retry. This is neither a payment record nor a refund instruction.
function feeEstimate_(facultyColor){
 if(!teams_().some(t=>t.id===facultyColor))competitionError_('INVALID_INPUT');
 return locked_(()=>{
  const {fees}=siteContent_(),rates=new Map(competitionRows_('TeamRegistrations').filter(r=>
   r.facultyColor===facultyColor&&['pending','approved'].includes(r.status)).map(r=>[r.sportId.split(/[-_]/)[0].toLowerCase(),unitRate_(r.sportId,fees)||0]));
  return [...rates.values()].reduce((sum,rate)=>sum+rate,0);
 });
}
function phone_(value){
 const phone=text_(value,15);
 if(!/^[0-9+\- ]{9,15}$/.test(phone)||phone.replace(/\D/g,'').length<9)competitionError_('INVALID_INPUT');
 return phone;
}
function age_(value){
 if(!Number.isInteger(value)||value<15||value>99)competitionError_('INVALID_INPUT');
 return value;
}
function registerTeam_(data,actor){
 const {requestId,facultyColor,sportId}=data;
 if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{10,80}$/.test(requestId))competitionError_('INVALID_INPUT');
 const records=competitionRows_('TeamRegistrations');
 const old=records.find(r=>r.actor===actor&&r.requestId===requestId);
 const invalid=()=>competitionError_(old?'REQUEST_ID_CONFLICT':'INVALID_INPUT');
 if(data.consent!==true||!teams_().some(t=>t.id===facultyColor)||typeof sportId!=='string'||
    !Array.isArray(data.players)||!data.players.length)invalid();
 let teamName,phone,players;
 try {
  teamName=text_(data.teamName,120);
  phone=phone_(data.phone);
  players=JSON.stringify(data.players.map(p=>{
   const player={name:text_(p.name,120),position:text_(p.position,120,false)};
   if(asksAge_(sportId))player.age=age_(p.age);
   if(p.jerseyNo!==undefined){
    const number=Number.isSafeInteger(p.jerseyNo)?String(p.jerseyNo):p.jerseyNo;
    if(typeof number!=='string'||!/^\d{0,6}$/.test(number))invalid();
    if(number)player.jerseyNo=number;
   }
   return player;
  }));
 } catch(e){invalid()}
 if(players.length>49000)invalid();
 const fields={facultyColor,sportId,teamName,phone,players};
 if(old){
  if(Object.keys(fields).some(k=>fields[k]!==old[k]))invalid();
  return {id:old.id,status:old.status};
 }
 const sport=checkCapacity_(records,fields);
 if(data.players.length<sport.minPlayers||data.players.length>sport.maxPlayers)invalid();
 const id=Utilities.getUuid(),created=new Date().toISOString(),status='approved'; // Sending a list is enough; nobody has to confirm it.
 // Blank means not assessed per team. Never sum these rows as invoices.
 const fee=unitRate_(sportId)===undefined?sport.fee:'';
 append_('TeamRegistrations',{...fields,id,actor,requestId,consent:true,fee,status,created,updated:created});
 return {id,status};
}
// Lists have no password, so each change must name the version it was made from and leaves a record of what it replaced.
function openTeam_({id,updated}){
 const team=competitionRows_('TeamRegistrations').find(r=>r.id===id);
 if(!team)competitionError_('INVALID_INPUT');
 const sport=competitionSports_().find(s=>s.sportId===team.sportId);
 if(!sport?.open)competitionError_('REGISTRATION_CLOSED');
 const active=['pending','approved'].includes(team.status);
 return {team,sport,active,current:active&&team.updated===updated,
  title:[teams_().find(t=>t.id===team.facultyColor)?.name||team.facultyColor,sport.sportName,sport.type].join(' ')};
}
function updateTeam_(data,actor){
 const {team,sport,active,current,title}=openTeam_(data),was=players_(team.players);
 let teamName,phone,list;
 try {
  teamName=text_(data.teamName,120);
  phone=data.phone?phone_(data.phone):team.phone;
  list=data.players.map(({name,age})=>{
   // The form does not ask for position and shirt number; keep them for everyone who stays.
   const old=was.find(p=>p.name===text_(name,120)),player={...(old||{name,position:''})};
   // Lists sent before ages were asked have none: that must not stop anyone from taking a name off.
   if(asksAge_(team.sportId)&&!(old&&age===undefined))player.age=age_(age);
   return player;
  });
 } catch(e){competitionError_('INVALID_INPUT')}
 const names=list.map(p=>p.name),players=JSON.stringify(list);
 if(data.consent!==true||names.length<sport.minPlayers||names.length>sport.maxPlayers||players.length>49000)competitionError_('INVALID_INPUT');
 // Saving again after a lost reply is not a second change.
 if(active&&teamName===team.teamName&&phone===team.phone&&players===team.players)return {id:team.id,status:team.status,updated:team.updated};
 if(!current)competitionError_('CHANGED');
 const removed=was.map(p=>p.name).filter(name=>!names.includes(name)),added=names.filter(name=>!was.some(p=>p.name===name));
 const saved=writeTeam_({...team,teamName,phone,players,status:'approved'},'updateTeam',actor,[title,removed.length&&'ลบ '+removed.join(', '),added.length&&'เพิ่ม '+added.join(', '),
  ...was.filter(p=>p.age&&list.some(q=>q.name===p.name&&q.age!==p.age)).map(p=>p.name+' อายุเดิม '+p.age),
  teamName!==team.teamName&&'ชื่อทีมเดิม '+team.teamName,phone!==team.phone&&'เบอร์เดิม '+team.phone]);
 return {id:team.id,status:'approved',updated:saved};
}
// The row stays in the sheet, so an organiser can bring back a list that was removed by mistake.
function cancelTeam_(data,actor){
 const {team,current,title}=openTeam_(data);
 if(team.status==='cancelled')return {id:team.id,status:team.status};
 if(!current)competitionError_('CHANGED');
 writeTeam_({...team,status:'cancelled'},'cancelTeam',actor,[title,team.teamName]);
 return {id:team.id,status:'cancelled'};
}
function writeTeam_(team,action,actor,details=[]){
 const updated=new Date().toISOString();
 // Use physical row numbers: a blank line in Sheets must never shift another team's record.
 const sheet=db_().getSheetByName('TeamRegistrations');
 const index=sheet.getDataRange().getValues().findIndex((row,i)=>i>0&&row[0]===team.id);
 if(index<1)competitionError_('SERVICE_BUSY');
 const row=cells_('TeamRegistrations',{...team,updated});
 sheet.getRange(index+1,1,1,row.length).setValues([row]);
 append_('AuditLog',{id:Utilities.getUuid(),actor,action,target:[team.id,...details.filter(Boolean)].join(' | '),created:updated});
 return updated;
}
function requireCompetitionManager_(actor){
 const user=rows_('Users').find(u=>u.id===actor);
 if(!user||user.status!=='active'||!['manager','owner'].includes(user.role))competitionError_('FORBIDDEN');
}
// Contains phone numbers and player names: managers only, never the public list.
function teamRegistrations_(actor){
 requireCompetitionManager_(actor);
 return {teams:competitionRows_('TeamRegistrations').map(({id,facultyColor,sportId,teamName,phone,players,status,created})=>
  ({id,facultyColor,sportId,teamName,phone,players:players_(players),status,created}))};
}
function updateRegistrationStatus_({id,status},actor){
 requireCompetitionManager_(actor);
 if(!['pending','approved','rejected','cancelled'].includes(status))competitionError_('INVALID_INPUT');
 const records=competitionRows_('TeamRegistrations');
 const team=records.find(r=>r.id===id);
 if(!team)competitionError_('INVALID_INPUT');
 if(team.status===status)return {id,status};
 if(['pending','approved'].includes(status))checkCapacity_(records,team);
 writeTeam_({...team,status},`updateRegistrationStatus:${team.status}:${status}`,actor);
 return {id,status};
}
function loginLineUser_(data){
 if(!data||data.id!==lineActor_)throw new Error('Identity mismatch');
 return locked_(()=>{
  const existing=lineUser_(),now=new Date().toISOString();
  const user={...existing,id:lineActor_,lineName:text_(data.name,120),picture:text_(data.picture,1000,false),role:existing?.role||'viewer',status:existing?.status||'pending',created:existing?.created||now,updated:now};
  upsert_('Users','id',user);return user;
 });
}
// A committee member asks to record results. The owner approves in updateLineUser; until then the account can do nothing.
function applyScorer_(data){
 if(!data||data.consent!==true)throw new Error('กรุณายินยอมให้เก็บข้อมูลเพื่อติดต่อกรรมการ');
 const fields={fullName:text_(data.fullName,100),agency:text_(data.agency,120),phone:text_(data.phone,15)};
 if(!/^[0-9+\- ]{9,15}$/.test(fields.phone)||fields.phone.replace(/\D/g,'').length<9)throw new Error('เบอร์โทรไม่ถูกต้อง');
 return locked_(()=>{
  const user=lineUser_();
  if(!user)throw new Error('กรุณาเข้าสู่ระบบ LINE ใหม่อีกครั้ง');
  if(user.status==='disabled')throw new Error('บัญชีนี้ถูกปิดการใช้งาน กรุณาติดต่อแอดมินหลัก');
  if(!['viewer','scorer'].includes(user.role)||(user.role==='scorer'&&user.status==='active'))throw new Error('บัญชีนี้มีสิทธิ์อยู่แล้ว ไม่ต้องสมัครอีก');
  widen_('Users');
  const applied={...user,...fields,role:'scorer',status:'pending',updated:new Date().toISOString()};
  upsert_('Users','id',applied);audit_('applyScorer',user.id);return applied;
 });
}
function getManagementData(){
 requireScorer_();
 const user=lineActor_?lineUser_():{role:'owner',status:'active'},staff=user.role!=='scorer',owner=user.role==='owner';
 return {user,events:staff?allEvents_():publicEvents_(),sports:rows_('Sports'),coordinators:staff?rows_('CoordinatorLog'):[],
  news:staff?rows_('News').reverse():[],competition:staff?rows_('CompetitionConfig'):[],content:staff?siteContent_():{},
  contentUpdated:staff?Object.fromEntries(contentRows_().map(r=>[r.key,r.updated])):{},
  users:owner?rows_('Users'):[],audit:owner?rows_('AuditLog').slice(-100).reverse():[]};
}
function updateLineUser(data){
 requireOwner_();
 if(!data||!['owner','manager','scorer','viewer'].includes(data.role)||!['pending','active','disabled'].includes(data.status)||data.id===lineActor_)throw new Error('สิทธิ์ไม่ถูกต้อง หรือกำลังแก้บัญชีตัวเอง');
 return locked_(()=>{const user=rows_('Users').find(u=>u.id===data.id);if(!user)throw new Error('ไม่พบผู้ใช้');upsert_('Users','id',{...user,role:data.role,status:data.status,updated:new Date().toISOString()});return {ok:true}});
}
function saveEvent(data){requireAdmin_();const event=event_(data);return locked_(()=>{writeEvents_([event]);return {ok:true}})}
// The earlier page sends only names; icon and colour then stay as they are.
function saveSport(data){
 requireAdmin_();
 return locked_(()=>{const sport=rows_('Sports').find(s=>s.id===data.id);if(!sport)throw new Error('ไม่พบกีฬา');upsert_('Sports','id',{...sport,...sportFields_({icon:sport.icon,color:sport.color,...data})});return {ok:true}});
}
function updateCoordinator(data){
 requireAdmin_();const contacts=JSON.stringify(contacts_(data.contacts));
 return locked_(()=>{const original=rows_('CoordinatorLog').filter(r=>r.id===data.id).pop();if(!original)throw new Error('ไม่พบรายการลงทะเบียน');append_('CoordinatorLog',{...original,requestId:Utilities.getUuid(),contacts,created:new Date().toISOString(),action:'update',actor:lineActor_||OWNER_EMAIL});return {ok:true}});
}

function updateNews(data){
 requireAdmin_();const original=rows_('News').find(n=>n.id===data.id);if(!original)throw new Error('ไม่พบข่าว');
 const type=text_(data.type,40);if(!['ข่าว','ประกาศ','รายงานกิจกรรม'].includes(type))throw new Error('หมวดข่าวไม่ถูกต้อง');
 const obj={...original,title:text_(data.title,200),body:text_(data.body,10000),type,date:data.date===undefined?original.date:text_(data.date,80,false)};
 if(data.image)obj.imageId=storeFile_(data.image,SITE_IMAGES);else if(data.removeImage===true)obj.imageId='';
 return locked_(()=>{upsert_('News','id',obj);return {ok:true}});
}

function coordinatorAssignments_(){
 const latest=new Map();
 rows_('CoordinatorLog').forEach(row=>latest.set(row.id,row));
 const assignments=new Map();
 latest.forEach(row=>{
  const key=row.team+':'+row.sport;
  let names=[];try{names=JSON.parse(row.contacts).map(contact=>String(contact.name))}catch{}
  if(!assignments.has(key))assignments.set(key,{team:row.team,sport:row.sport,names:[]});
  const entry=assignments.get(key);
  entry.names=[...new Set(entry.names.concat(names))];
 });
 return [...assignments.values()];
}
