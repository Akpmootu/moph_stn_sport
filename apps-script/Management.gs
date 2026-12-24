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
 const index=rows_(name).findIndex(row=>row[key]===obj[key]);
 if(index<0)return append_(name,obj);
 const row=cells_(name,obj);
 const range=db_().getSheetByName(name).getRange(index+2,1,1,row.length);range.setNumberFormat('@');range.setValues([row]);
}
function audit_(action,target){append_('AuditLog',{id:Utilities.getUuid(),actor:lineActor_||OWNER_EMAIL,action,target,created:new Date().toISOString()})}
function publicEvents_(){
 const sheet=db_().getSheetByName('Events');
 if(sheet&&sheet.getLastRow()>1)return rows_('Events');
 return SEED_EVENTS;
}
// Owner runs this once from the Apps Script editor: setup never touches rows that already exist.
// Replaces the Nov-Dec 2569 programme, keeps rows managers added or edited, and is safe to run again.
function updateSchedule2570(){
 requireAdmin_();
 return locked_(()=>{
  const old=/^(esport|petanque|badminton|volleyball|basketball|futsal|athletics)-1[12]-\d{1,2}$/;
  if(rows_('Scores').some(s=>old.test(s.eventKey)))throw new Error('มีผลคะแนนผูกกับโปรแกรมเดิม กรุณาตรวจชีต Scores ก่อน ยังไม่มีการเปลี่ยนข้อมูล');
  const current=rows_('Events'),kept=current.filter(e=>!old.test(e.eventKey)),keys=new Set(kept.map(e=>e.eventKey));
  const added=SEED_EVENTS.filter(e=>!keys.has(e.eventKey)),removed=current.length-kept.length;
  if(added.length||removed){
   const sheet=db_().getSheetByName('Events'),width=TABLES.Events.length;
   const values=kept.concat(added).map(e=>cells_('Events',e));
   // One write covers every old row, so a failure cannot leave half a schedule.
   while(values.length<sheet.getLastRow()-1)values.push(Array(width).fill(''));
   const range=sheet.getRange(2,1,values.length,width);range.setNumberFormat('@');range.setValues(values);
  }
  const seeds=new Map(SEED_SPORTS.map(s=>[s.id,JSON.stringify(s.dates)]));
  rows_('Sports').filter(s=>seeds.has(s.id)&&s.dates!==seeds.get(s.id)).forEach(s=>upsert_('Sports','id',{...s,dates:seeds.get(s.id)}));
  // Only announcements that still carry their original headline are replaced.
  const headlines={n1:'แจ้งปรับโปรแกรมการแข่งขันกีฬา ประจำปี 2569',n2:'งดการแข่งขันระหว่างวันที่ 14–19 ธันวาคม 2569',n3:'26 ธันวาคม — วันกิจกรรมใหญ่ กีฬา สา’สุข สตูล'};
  const stale=rows_('News').filter(n=>headlines[n.id]===n.title);
  stale.forEach(n=>upsert_('News','id',SEED_NEWS.find(s=>s.id===n.id)));
  const result={removed,added:added.length,kept:kept.length,news:stale.length};
  console.log(JSON.stringify(result));return result;
 });
}
function contacts_(contacts){
 if(!Array.isArray(contacts)||contacts.length<1||contacts.length>10)throw new Error('กรุณาระบุผู้รับผิดชอบ 1–10 คน');
 return contacts.map(contact=>{const name=text_(contact.name,100),phone=text_(contact.phone,15);if(!/^[0-9+\- ]{9,15}$/.test(phone)||phone.replace(/\D/g,'').length<9)throw new Error('เบอร์โทรไม่ถูกต้อง');return {name,phone}});
}
function registerCoordinator(data){
 if(!data||data.consent!==true)throw new Error('กรุณายืนยันข้อมูลและยินยอมให้เก็บข้อมูลเพื่อประสานงาน');
 const team=text_(data.team,20),sport=text_(data.sport,30),requestId=text_(data.requestId,80);
 if(!/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)||!TEAM_COLORS.some(t=>t.id===team)||!rows_('Sports').some(s=>s.id===sport))throw new Error('ทีม กีฬา หรือรหัสคำขอไม่ถูกต้อง');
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
 if(['registerTeam','getMyRegistrations','getTeamRegistrations','updateRegistrationStatus'].includes(request.method))return signedCompetition_(request);
 locked_(()=>consumeNonce_(request));
 lineActor_=request.actor;
 try{
  if(request.method==='loginLineUser')return loginLineUser_(request.args[0]);
  if(request.method==='getLineUser')return lineUser_()||null;
  requireAdmin_();
  const methods={getManagementData,saveScore,publishNews,saveEvent,saveSport,updateNews,updateLineUser,updateCoordinator};
  if(!Object.prototype.hasOwnProperty.call(methods,request.method))throw new Error('Unsupported management operation');
  const result=methods[request.method](...request.args);
  if(request.method!=='getManagementData')locked_(()=>audit_(request.method,String(request.args[0]?.id||request.args[0]?.eventKey||'content')));
  return result;
 }finally{lineActor_=null}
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
   return method==='registerTeam' ? registerTeam_(data,actor) : updateRegistrationStatus_(data,actor);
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
// Private read-only assessment. Derive it from a locked snapshot rather than
// maintaining a second balance that could drift on cancellation or retry.
// This is neither a payment record nor a refund instruction.
function badmintonEstimate_(facultyColor){
 if(!TEAM_COLORS.some(t=>t.id===facultyColor))competitionError_('INVALID_INPUT');
 return locked_(()=>{
  const active=competitionRows_('TeamRegistrations').some(r=>
   r.facultyColor===facultyColor && isBadminton_(r.sportId) && ['pending','approved'].includes(r.status));
  return active ? BADMINTON_RATE_2570 : 0;
 });
}
function registerTeam_(data,actor){
 const {requestId,facultyColor,sportId}=data;
 if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{10,80}$/.test(requestId))competitionError_('INVALID_INPUT');
 const records=competitionRows_('TeamRegistrations');
 const old=records.find(r=>r.actor===actor&&r.requestId===requestId);
 const invalid=()=>competitionError_(old?'REQUEST_ID_CONFLICT':'INVALID_INPUT');
 if(data.consent!==true||!TEAM_COLORS.some(t=>t.id===facultyColor)||typeof sportId!=='string'||
    !Array.isArray(data.players)||!data.players.length)invalid();
 let teamName,phone,players;
 try {
  teamName=text_(data.teamName,120);
  phone=text_(data.phone,15);
  if(!/^[0-9+\- ]{9,15}$/.test(phone)||phone.replace(/\D/g,'').length<9)invalid();
  players=JSON.stringify(data.players.map(p=>{
   const player={name:text_(p.name,120),position:text_(p.position,120,false)};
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
 const id=Utilities.getUuid(),created=new Date().toISOString(),status='pending';
 // Blank means not assessed per team. Never sum badminton rows as invoices.
 const fee=isBadminton_(sportId)?'':sport.fee;
 append_('TeamRegistrations',{...fields,id,actor,requestId,consent:true,fee,status,created,updated:created});
 return {id,status};
}
function requireCompetitionManager_(actor){
 const user=rows_('Users').find(u=>u.id===actor);
 if(!user||user.status!=='active'||!['manager','owner'].includes(user.role))competitionError_('FORBIDDEN');
}
// Contains phone numbers and player names: managers only, never the public list.
function teamRegistrations_(actor){
 requireCompetitionManager_(actor);
 return {teams:competitionRows_('TeamRegistrations').map(({id,facultyColor,sportId,teamName,phone,players,status,created})=>{
  let list=[];
  // A hand-edited cell must not hide every other registration.
  try{const parsed=JSON.parse(players);if(Array.isArray(parsed))list=parsed}catch(e){}
  return {id,facultyColor,sportId,teamName,phone,players:list,status,created};
 })};
}
function updateRegistrationStatus_({id,status},actor){
 requireCompetitionManager_(actor);
 if(!['pending','approved','rejected','cancelled'].includes(status))competitionError_('INVALID_INPUT');
 const records=competitionRows_('TeamRegistrations');
 const team=records.find(r=>r.id===id);
 if(!team)competitionError_('INVALID_INPUT');
 if(team.status===status)return {id,status};
 if(['pending','approved'].includes(status))checkCapacity_(records,team);
 const updated=new Date().toISOString();
 // Use physical row numbers: a blank line in Sheets must never shift another team's record.
 const sheet=db_().getSheetByName('TeamRegistrations');
 const index=sheet.getDataRange().getValues().findIndex((row,i)=>i>0&&row[0]===id);
 if(index<1)competitionError_('SERVICE_BUSY');
 const row=TABLES.TeamRegistrations.map(k=>{
  const value=k==='status'?status:k==='updated'?updated:team[k];
  return /^[=+@-]/.test(value)?"'"+value:value;
 });
 sheet.getRange(index+1,1,1,row.length).setValues([row]);
 append_('AuditLog',{id:Utilities.getUuid(),actor,action:`updateRegistrationStatus:${team.status}:${status}`,target:id,created:updated});
 return {id,status};
}
function loginLineUser_(data){
 if(!data||data.id!==lineActor_)throw new Error('Identity mismatch');
 return locked_(()=>{
  const existing=lineUser_(),now=new Date().toISOString();
  const user={id:lineActor_,lineName:text_(data.name,120),picture:text_(data.picture,1000,false),role:existing?.role||'viewer',status:existing?.status||'pending',created:existing?.created||now,updated:now};
  upsert_('Users','id',user);return user;
 });
}
function getManagementData(){requireAdmin_();const user=lineActor_?lineUser_():{role:'owner',status:'active'};return {user,events:publicEvents_(),sports:rows_('Sports'),coordinators:rows_('CoordinatorLog'),users:user.role==='owner'?rows_('Users'):[],audit:user.role==='owner'?rows_('AuditLog').slice(-100).reverse():[]}}
function updateLineUser(data){
 requireOwner_();
 if(!data||!['owner','manager','viewer'].includes(data.role)||!['pending','active','disabled'].includes(data.status)||data.id===lineActor_)throw new Error('สิทธิ์ไม่ถูกต้อง หรือกำลังแก้บัญชีตัวเอง');
 return locked_(()=>{const user=rows_('Users').find(u=>u.id===data.id);if(!user)throw new Error('ไม่พบผู้ใช้');upsert_('Users','id',{...user,role:data.role,status:data.status,updated:new Date().toISOString()});return {ok:true}});
}
function saveEvent(data){
 requireAdmin_();const obj={eventKey:text_(data.eventKey,80),sport:text_(data.sport,30),startsAt:text_(data.startsAt,40),venue:text_(data.venue,200,false),status:text_(data.status,20),label:text_(data.label,120)};
 if(!rows_('Sports').some(s=>s.id===obj.sport)||!['scheduled','live','final','postponed','cancelled'].includes(obj.status)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(?:Z|[+-]\d{2}:\d{2})$/.test(obj.startsAt)||!Number.isFinite(Date.parse(obj.startsAt))||!/^[a-zA-Z0-9_-]+$/.test(obj.eventKey))throw new Error('วันเวลา สถานะ หรือกีฬาไม่ถูกต้อง');
 return locked_(()=>{upsert_('Events','eventKey',obj);return {ok:true}});
}
function saveSport(data){requireAdmin_();const sport=rows_('Sports').find(s=>s.id===data.id);if(!sport)throw new Error('ไม่พบกีฬา');return locked_(()=>{upsert_('Sports','id',{...sport,name:text_(data.name,100),short:text_(data.short,40)});return {ok:true}})}
function updateCoordinator(data){
 requireAdmin_();const contacts=JSON.stringify(contacts_(data.contacts));
 return locked_(()=>{const original=rows_('CoordinatorLog').filter(r=>r.id===data.id).pop();if(!original)throw new Error('ไม่พบรายการลงทะเบียน');append_('CoordinatorLog',{...original,requestId:Utilities.getUuid(),contacts,created:new Date().toISOString(),action:'update',actor:lineActor_||OWNER_EMAIL});return {ok:true}});
}

function updateNews(data){
 requireAdmin_();const original=rows_('News').find(n=>n.id===data.id);if(!original)throw new Error('ไม่พบข่าว');
 const type=text_(data.type,40);if(!['ข่าว','ประกาศ','รายงานกิจกรรม'].includes(type))throw new Error('หมวดข่าวไม่ถูกต้อง');
 const obj={...original,title:text_(data.title,200),body:text_(data.body,10000),type};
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
