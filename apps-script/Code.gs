const OWNER_EMAIL = 'dh.satun@gmail.com';
const TABLES = {
  CompetitionConfig:['sportId','sportName','type','minPlayers','maxPlayers','fee','quota','open'],
  TeamRegistrations:['id','actor','requestId','facultyColor','sportId','teamName','phone','players','consent','fee','status','created','updated'],
  Events:['eventKey','sport','startsAt','venue','status','label'],
  Users:['id','lineName','picture','role','status','created','updated','fullName','agency','phone'],
  CoordinatorLog:['id','requestId','team','sport','contacts','created','action','actor'],
  AuditLog:['id','actor','action','target','created'],
  Sports: ['id','name','short','icon','color','dates'],
  News: ['id','type','title','body','date','tone','art','imageId','status'],
  Scores: ['eventKey','teamA','teamB','a','b'],
  Registrations: ['id','sport','type','agency','name','phone','team','email','note','created'],
  Media: ['id','name','mimeType','created']
};
function requireAdmin_() {
  if (typeof lineActor_!=='undefined' && lineActor_) { const user=lineUser_();if(user&&user.status==='active'&&['owner','manager'].includes(user.role))return;throw new Error('บัญชีนี้ยังไม่มีสิทธิ์ผู้จัดการ'); }
  if (Session.getActiveUser().getEmail().toLowerCase() !== OWNER_EMAIL) throw new Error('ต้องลงชื่อเข้าใช้ด้วยบัญชีผู้ดูแล '+OWNER_EMAIL);
}
// Approved scorers may read the programme and record results, nothing else.
function requireScorer_() {
  if (lineActor_) { const user=lineUser_(); if (user&&user.status==='active'&&user.role==='scorer') return; }
  requireAdmin_();
}
function locked_(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function db_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('เจ้าของระบบต้องเรียก setupGoogleStorage ก่อน');
  return SpreadsheetApp.openById(id);
}
function rows_(name) {
  const values = db_().getSheetByName(name).getDataRange().getValues();
  return values.slice(1).filter(row=>row.some(v=>v!=='')).map(row=>Object.fromEntries(TABLES[name].map((k,i)=>[k, String(row[i] ?? '').replace(/^'(?=[=+@-])/, '')])));
}
function cells_(name, obj) {
  return TABLES[name].map(k=>{
    const v = obj[k] ?? '';
    return typeof v === 'string' && /^[=+@-]/.test(v) ? "'"+v : v;
  });
}
function append_(name, obj) { appendAll_(name,[obj]); }
function appendAll_(name, objects) {
  const sheet = db_().getSheetByName(name);
  const target = sheet.getRange(sheet.getLastRow()+1,1,objects.length,TABLES[name].length);
  target.setNumberFormat('@'); target.setValues(objects.map(obj=>cells_(name,obj)));
}
// Columns are only ever added at the end; name them in sheets made by an earlier version.
function widen_(name) {
  const headers=TABLES[name],range=db_().getSheetByName(name).getRange(1,1,1,headers.length),current=range.getValues()[0];
  if (current.some(v=>v==='') && current.every((v,i)=>v===''||v===headers[i])) range.setValues([headers]);
}
function setupGoogleStorage() {
  requireAdmin_();
  return locked_(()=>{
    const props=PropertiesService.getScriptProperties();
    if (!props.getProperty('DRIVE_FOLDER_ID')) {
      const folder=DriveApp.createFolder('Satun Sports 2570');
      props.setProperty('DRIVE_FOLDER_ID',folder.getId());
    }
    if (!props.getProperty('SPREADSHEET_ID')) {
      const ss=SpreadsheetApp.create('Satun Sports 2570 — ข้อมูลเว็บไซต์');
      props.setProperty('SPREADSHEET_ID',ss.getId());
      DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(props.getProperty('DRIVE_FOLDER_ID')));
    }
    const ss=db_();
    const folder=DriveApp.getFolderById(props.getProperty('DRIVE_FOLDER_ID'));
    for (const [name,base64] of Object.entries(BRAND_ASSETS)) {
      if (!props.getProperty('ASSET_'+name)) {
        const file=folder.createFile(Utilities.newBlob(Utilities.base64Decode(base64),'image/webp',name+'.webp'));
        props.setProperty('ASSET_'+name,file.getId());
      }
    }
    for (const [name,headers] of Object.entries(TABLES)) {
      let sheet=ss.getSheetByName(name);
      if (!sheet) { sheet=ss.insertSheet(name); sheet.appendRow(headers); sheet.setFrozenRows(1); }
      widen_(name);
      if (sheet.getRange(1,1,1,headers.length).getValues()[0].join('|')!==headers.join('|')) throw new Error('หัวตารางไม่ตรง: '+name);
    }
    if (!rows_('Sports').length) SEED_SPORTS.forEach(s=>append_('Sports',{...s,dates:JSON.stringify(s.dates)}));
    if (!rows_('News').length) SEED_NEWS.forEach(n=>append_('News',n));
    if(!rows_('Events').length)appendAll_('Events',SEED_EVENTS);
    console.log(JSON.stringify({spreadsheet:ss.getUrl(),folder:'https://drive.google.com/drive/folders/'+props.getProperty('DRIVE_FOLDER_ID')}));
    return {spreadsheet:ss.getUrl()};
  });
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
// Only these public operations are exposed to the Vercel server. Admin RPCs stay in Google.
function publicRequest_(method,args) {
  if (method==='getCompetitionConfig'||method==='getRegisteredTeams') {
    if(args.length) competitionError_('INVALID_INPUT');
    return method==='getCompetitionConfig' ? {sports:competitionSports_()} : rosters_();
  }
  if (method==='getPublicData') return {...getPublicData(),isAdmin:false};
  if (method==='getSiteContent') return siteContent_();
  if (method==='getSiteFile') return getSiteFile(args[0]);
  if (method==='registerCoordinator') return registerCoordinator(args[0]);
  if (method==='getNewsImage') return getNewsImage(args[0]);
  if (method==='registerParticipant') return registerParticipant(args[0]);
  throw new Error('ไม่อนุญาตการทำรายการนี้');
}
function doPost(e) {
  try {
    if (!e || !e.postData || e.postData.contents.length>2900000) throw new Error('คำขอไม่ถูกต้อง');
    const body=JSON.parse(e.postData.contents);
    if(body.payload)return json_({ok:true,data:signedRequest_(body)});
    if(e.postData.contents.length>12000)throw new Error('คำขอใหญ่เกินกำหนด');
    if (!Array.isArray(body.args)||body.args.length>1) throw new Error('คำขอไม่ถูกต้อง');
    return json_({ok:true,data:publicRequest_(body.method,body.args)});
  } catch(error) {
    if(error.competitionCode) return json_({ok:false,code:error.competitionCode,error:error.message});
    return json_({ok:false,error:String(error.message||'ไม่สามารถทำรายการได้')});
  }
}
function competitionError_(code) {
  const messages={INVALID_INPUT:'ข้อมูลไม่ถูกต้อง',FORBIDDEN:'ไม่มีสิทธิ์ดำเนินการ',
    REQUEST_ID_CONFLICT:'ข้อมูลไม่ตรงกับคำขอเดิม',QUOTA_FULL:'คณะสีนี้สมัครครบจำนวนแล้ว',
    REGISTRATION_CLOSED:'ปิดรับสมัครแล้ว',CHANGED:'มีคนแก้หรือลบรายชื่อนี้ไปก่อน',SERVICE_BUSY:'ระบบไม่พร้อม กรุณาลองใหม่'};
  const error=new Error(messages[code]);
  error.competitionCode=code;
  throw error;
}
function competitionRows_(name) {
  try {
    const headers=TABLES[name];
    const sheet=db_().getSheetByName(name);
    const actual=sheet.getRange(1,1,1,headers.length).getValues()[0];
    if(headers.some((key,i)=>key!==actual[i])) competitionError_('SERVICE_BUSY');
    return rows_(name);
  } catch(e) { competitionError_('SERVICE_BUSY'); }
}
// This spreadsheet is dedicated to the 2570 competition. The published rate applies once
// per unit for each of these sports, unless staff have saved another fee list (unitRate_ in Content.gs).
const UNIT_RATE_2570 = 1000;
// The charged sport an event belongs to, or '' when it is free.
function unitFeeSport_(sportId) {
  const match=/^(futsal|basketball|volleyball|badminton)(?:[-_]|$)/i.exec(sportId);
  return match?match[1].toLowerCase():'';
}
// The organisers require the age of everyone who enters these sports.
function asksAge_(sportId,sports=siteContent_().entry?.askAge||['futsal','basketball']) { return sports.includes(sportId.split(/[-_]/)[0].toLowerCase()); }
function competitionSports_() {
  const seen=new Set(),{fees,entry}=siteContent_();
  return competitionRows_('CompetitionConfig').map(row=>{
    const {sportId,sportName,type}=row;
    const flag=row.open.trim().toLowerCase();
    const open=flag==='true';
    const [minPlayers,maxPlayers,fee,quota]=[row.minPlayers,row.maxPlayers,row.fee,row.quota].map(v=>{
      if(!/^\d+(?:\.\d+)?$/.test(v.trim())) competitionError_('SERVICE_BUSY');
      return Number(v);
    });
    if(![sportId,sportName,type].every(v=>v.trim()&&v===v.trim()) || seen.has(sportId) ||
       !['true','false'].includes(flag) || ![minPlayers,maxPlayers,quota].every(Number.isSafeInteger) ||
       minPlayers<1 || maxPlayers<minPlayers || !Number.isFinite(fee) || (open && quota<1)) competitionError_('SERVICE_BUSY');
    seen.add(sportId);
    return {sportId,sportName,type,minPlayers,maxPlayers,fee:unitRate_(sportId,fees)??fee,quota,open,askAge:asksAge_(sportId,entry?.askAge)};
  });
}
function competitionTeams_(actor) {
  return {teams:competitionRows_('TeamRegistrations').filter(r=>r.actor===actor)
    .map(({id,facultyColor,sportId,teamName,status})=>({id,facultyColor,sportId,teamName,status}))};
}
// Anyone may read, continue or correct a list, so names and ages are public. Phone numbers never are, nor is a list that was removed.
function rosters_() {
  return {teams:competitionRows_('TeamRegistrations').filter(r=>['pending','approved'].includes(r.status))
    .map(({id,facultyColor,sportId,teamName,status,updated,players})=>({id,facultyColor,sportId,teamName,status,updated,players:players_(players).map(({name,age})=>({name:String(name),age}))}))};
}
function players_(cell) {
  // A hand-edited cell must not hide every other registration.
  try { const list=JSON.parse(cell); return Array.isArray(list)?list:[]; } catch(e) { return []; }
}
function doGet(e) {
  let html=HtmlService.createHtmlOutputFromFile('Index').getContent().replace('<!-- FEATURES -->',HtmlService.createHtmlOutputFromFile('Features').getContent());
  for (const name of ['logo','mascot']) {
    const id=PropertiesService.getScriptProperties().getProperty('ASSET_'+name);
    if (!id) throw new Error('กรุณาเรียก setupGoogleStorage ก่อนเปิดเว็บไซต์');
    const url='data:image/webp;base64,'+Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes());
    html=html.split('assets/'+name+'.webp').join(url);
  }
  return HtmlService.createHtmlOutput(html).setTitle('กีฬา สา’สุข สตูล 2570').addMetaTag('viewport','width=device-width, initial-scale=1');
}
function getPublicData() {
  return {coordinatorAssignments:coordinatorAssignments_(),teams:teams_(),events:publicEvents_(),sports:rows_('Sports').map(s=>({...s,dates:JSON.parse(s.dates)})),articles:rows_('News').filter(n=>n.status!=='deleted').reverse(),scores:rows_('Scores'),content:siteContent_(),isAdmin:Session.getActiveUser().getEmail().toLowerCase()===OWNER_EMAIL};
}
function text_(value,max,required=true) {
  if (typeof value!=='string' || value.length>max || (required&&!value.trim())) throw new Error('ข้อมูลไม่ครบหรือยาวเกินกำหนด');
  return value.trim();
}
function registerParticipant(data) {
  if (!data || data.consent!==true) throw new Error('กรุณายินยอมให้เก็บข้อมูลเพื่อจัดการแข่งขัน');
  const obj={id:Utilities.getUuid(),created:new Date().toISOString()};
  for (const [k,max] of Object.entries({sport:30,type:20,agency:120,name:100,phone:15,team:120,email:120,note:800})) obj[k]=text_(data[k],max,!['team','email','note'].includes(k));
  if (!rows_('Sports').some(s=>s.id===obj.sport) || !['ทีม','บุคคล'].includes(obj.type) || !/^[0-9+\- ]{9,15}$/.test(obj.phone) || (obj.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(obj.email))) throw new Error('กรุณาตรวจสอบประเภทกีฬา เบอร์โทร และอีเมล');
  // Best-effort abuse protection for Apps Script's anonymous public endpoint.
  return locked_(()=>{
    const cache=CacheService.getScriptCache();
    const key='reg:'+Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,obj.phone+obj.sport));
    if (cache.get(key)) throw new Error('ส่งรายการนี้แล้ว กรุณารอ 5 นาที');
    append_('Registrations',obj); cache.put(key,'1',300); return {id:obj.id};
  });
}
function getRegistrations() { requireAdmin_(); return rows_('Registrations'); }
// `status` moves the match along with its score; pages that do not send it leave the match as it is.
function saveScore(data) {
  requireScorer_();
  if (data.status!==undefined&&!['live','final'].includes(data.status)) throw new Error('สถานะการแข่งขันไม่ถูกต้อง');
  const obj={eventKey:text_(data.eventKey,80),teamA:text_(data.teamA,120),teamB:text_(data.teamB,120)};
  const valid=publicEvents_().some(e=>e.eventKey===obj.eventKey);
  if (!valid) throw new Error('ไม่พบรายการแข่งขัน');
  for (const k of ['a','b']) { if (!Number.isInteger(data[k])||data[k]<0||data[k]>10000) throw new Error('คะแนนไม่ถูกต้อง'); obj[k]=data[k]; }
  return locked_(()=>{
    upsert_('Scores','eventKey',obj);
    if (data.status) setEventStatus_(obj.eventKey,data.status);
    return {ok:true};
  });
}
// Call inside locked_.
function setEventStatus_(eventKey,status) {
  if (!rows_('Events').length) appendAll_('Events',SEED_EVENTS);
  const event=rows_('Events').find(e=>e.eventKey===eventKey);
  if (event&&event.status!==status) upsert_('Events','eventKey',{...event,status});
}
function clearScore(data) {
  requireScorer_();
  const eventKey=text_(data.eventKey,80);
  return locked_(()=>{
    const sheet=db_().getSheetByName('Scores');
    const index=sheet.getDataRange().getValues().findIndex((row,i)=>i>0&&row[0]===eventKey);
    if (index<1) throw new Error('รายการนี้ยังไม่มีผลที่บันทึกไว้');
    sheet.deleteRow(index+1);
    setEventStatus_(eventKey,'scheduled');
    return {ok:true};
  });
}
function publishNews(data) {
  requireAdmin_();
  const obj={id:Utilities.getUuid(),type:text_(data.type,40),title:text_(data.title,200),body:text_(data.body,10000),date:new Date().toISOString(),tone:'blue',art:'📰',imageId:''};
  if (!['ข่าว','ประกาศ','รายงานกิจกรรม'].includes(obj.type)) throw new Error('หมวดข่าวไม่ถูกต้อง');
  if (data.image) obj.imageId=storeFile_(data.image,SITE_IMAGES);
  locked_(()=>append_('News',obj));
  return {id:obj.id};
}
function getNewsImage(id) {
  if (typeof id!=='string'||!id||!rows_('News').some(n=>n.imageId===id&&n.status!=='deleted')) throw new Error('ไม่พบภาพที่เผยแพร่');
  const file=DriveApp.getFileById(id); const blob=file.getBlob();
  return 'data:'+blob.getContentType()+';base64,'+Utilities.base64Encode(blob.getBytes());
}
