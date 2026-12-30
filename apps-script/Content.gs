// Everything the site shows besides scores: what staff changed is kept here, on top of what the code says.
// One row per section. The sheet is made on the first save, so a site nobody has edited needs nothing.
TABLES.SiteContent=['key','value','updated','actor'];
const SITE_IMAGES={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const SITE_DOCUMENTS={'application/pdf':'pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx'};
const EVENT_STATUS=['scheduled','live','final','postponed','cancelled'];

function contentRows_(){return db_().getSheetByName('SiteContent')?rows_('SiteContent'):[]}
function siteContent_(){
 const content={};
 // A cell damaged by hand must not take the site down; that section shows its original again.
 contentRows_().forEach(({key,value})=>{if(value)try{content[key]=JSON.parse(value)}catch(e){}});
 return content;
}
function ensureTable_(name){
 if(db_().getSheetByName(name))return;
 const sheet=db_().insertSheet(name);sheet.appendRow(TABLES[name]);sheet.setFrozenRows(1);
}
function invalid_(){throw new Error('ข้อมูลไม่ถูกต้อง กรุณาตรวจอีกครั้ง')}
function check_(ok){if(!ok)invalid_()}
function list_(value,max,each,min=0){check_(Array.isArray(value)&&value.length>=min&&value.length<=max);return value.map(each)}
function flag_(value){check_(typeof value==='boolean');return value}
function whole_(value,max,min=0){check_(Number.isInteger(value)&&value>=min&&value<=max);return value}
function color_(value){check_(/^#[a-f0-9]{6}$/i.test(value));return value}
function day_(value){check_(/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value)));return value}
function sportId_(value){check_(rows_('Sports').some(s=>s.id===value));return value}
function map_(value,check){
 check_(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length<=150);
 return Object.fromEntries(Object.entries(value).map(([key,v])=>{check_(/^[a-z][a-z0-9-]{0,40}$/.test(key));return [key,check(v)]}));
}
function uploaded_(id,types){check_(rows_('Media').some(m=>m.id===id&&types[m.mimeType]));return id}
// Each section lists the fields it keeps; anything else in the request is dropped.
const SECTIONS_={
 venues:v=>list_(v,20,x=>{
  const map=text_(x.map,500,false);check_(!map||/^https:\/\/[^\s"'<>]+$/.test(map));
  return {sports:list_(x.sports,20,sportId_,1),title:text_(x.title,120),name:text_(x.name,200),area:text_(x.area,120,false),from:text_(x.from,20,false),shared:flag_(x.shared),map};
 }),
 fees:v=>{
  const contactPhone=text_(v.contactPhone,20,false);check_(/^[0-9+\- ]*$/.test(contactPhone));
  return {due:text_(v.due,80,false),note:text_(v.note,600,false),unit:text_(v.unit,40,false),contactName:text_(v.contactName,120,false),contactPhone,
   items:list_(v.items,20,x=>({sport:sportId_(x.sport),name:text_(x.name,120),amount:whole_(x.amount,1000000)}))};
 },
 // Entries already sent point at these eight ids, so teams may change but not come or go.
 teams:v=>{
  const teams=list_(v,TEAM_COLORS.length,x=>({id:text_(x.id,20),name:text_(x.name,60),agency:text_(x.agency,200),color:color_(x.color)}));
  check_(TEAM_COLORS.every(t=>teams.filter(x=>x.id===t.id).length===1));return teams;
 },
 entry:v=>({askAge:list_(v.askAge,30,sportId_)}),
 calendar:v=>list_(v,60,x=>({date:day_(x.date),text:text_(x.text,80),feature:flag_(x.feature)})),
 welcome:v=>({show:flag_(v.show),until:day_(v.until)}),
 texts:v=>map_(v,x=>text_(x,1500,false)),
 images:v=>map_(v,x=>uploaded_(x,SITE_IMAGES)),
 rules:v=>({
  facts:list_(v.facts,30,x=>text_(x,500)),
  points:v.points===null?null:{won:whole_(v.points.won,99),drawn:whole_(v.points.drawn,99),lost:whole_(v.points.lost,99)},
  sharedThird:flag_(v.sharedThird),
  sides:list_(v.sides,6,s=>({name:text_(s.name,60),facts:list_(s.facts,20,pair_),ages:list_(s.ages,20,a=>{check_(Array.isArray(a)&&a.length===3);return a.map(x=>text_(x,120,false))}),ageNote:text_(s.ageNote,400,false)})),
  notes:list_(v.notes,20,([title,facts])=>[text_(title,120),list_(facts,30,x=>text_(x,800))]),
  fileName:text_(v.fileName,200,false),fileId:v.fileId?uploaded_(v.fileId,SITE_DOCUMENTS):'',
 })
};
function pair_(x){check_(Array.isArray(x)&&x.length===2);return [text_(x[0],120),text_(x[1],400,false)]}
function sectionValue_(section,value){
 const [name,sport]=section.split(':');
 check_(Object.prototype.hasOwnProperty.call(SECTIONS_,name)&&(name==='rules')===(sport!==undefined));
 if(sport!==undefined)sportId_(sport);
 try{return SECTIONS_[name](value)}catch(e){if(e instanceof TypeError)invalid_();throw e}
}
// `updated` names the version the change was made from. A section set back to its original keeps its row for the same reason.
function saveContent(data){
 requireAdmin_();const section=text_(data.section,60);
 return locked_(()=>{
  const value=data.value===null?'':JSON.stringify(sectionValue_(section,data.value));
  if(value.length>49000)throw new Error('ข้อมูลส่วนนี้ยาวเกินกำหนด');
  ensureTable_('SiteContent');
  const old=rows_('SiteContent').find(r=>r.key===section);
  if((old?.updated||'')!==(data.updated||''))throw new Error('มีคนแก้ข้อมูลส่วนนี้ไปก่อน กรุณาโหลดข้อมูลล่าสุดแล้วแก้อีกครั้ง');
  const updated=new Date().toISOString()+' '+Utilities.getUuid().slice(0,8);
  upsert_('SiteContent','key',{key:section,value,updated,actor:lineActor_||OWNER_EMAIL});
  return {updated};
 });
}

// ---- Files ----
function storeFile_(file,types){
 const bad=()=>{throw new Error('ไฟล์ไม่ถูกต้อง ใช้ '+Object.values(types).join(', ').toUpperCase()+' ขนาดไม่เกิน 2 MB')};
 if(!file||!Object.prototype.hasOwnProperty.call(types,file.mimeType)||typeof file.base64!=='string'||file.base64.length>2800000)bad();
 const bytes=Utilities.base64Decode(file.base64),head=bytes.slice(0,12).map(v=>(v+256)%256),ascii=String.fromCharCode(...head),ext=types[file.mimeType];
 const genuine={jpg:head[0]===255&&head[1]===216&&head[2]===255,png:head.slice(0,8).join(',')==='137,80,78,71,13,10,26,10',webp:ascii.startsWith('RIFF')&&ascii.slice(8)==='WEBP',pdf:ascii.startsWith('%PDF-'),docx:ascii.startsWith('PK\x03\x04')}[ext];
 if(!genuine||bytes.length>2*1024*1024)bad();
 const name=String(file.name||'').replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').trim().slice(0,120)||Utilities.getUuid()+'.'+ext;
 const stored=DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID')).createFile(Utilities.newBlob(bytes,file.mimeType,name));
 try{locked_(()=>append_('Media',{id:stored.getId(),name,mimeType:file.mimeType,created:new Date().toISOString()}))}catch(e){stored.setTrashed(true);throw e}
 return stored.getId();
}
function uploadFile(data){requireAdmin_();return {id:storeFile_(data.file,{...SITE_IMAGES,...SITE_DOCUMENTS})}}
// Public, so only for files the site is showing right now.
function getSiteFile(id){
 const content=siteContent_(),used=Object.values(content.images||{}).concat(Object.keys(content).filter(k=>k.startsWith('rules:')).map(k=>content[k].fileId));
 const file=typeof id==='string'&&id&&used.includes(id)&&rows_('Media').find(m=>m.id===id);
 if(!file)throw new Error('ไม่พบไฟล์ที่เผยแพร่');
 return {mimeType:file.mimeType,name:file.name,base64:Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes())};
}

// ---- Settings other parts of the backend read ----
function teams_(){return siteContent_().teams||TEAM_COLORS}
// Charged once per unit for each sport on the fee list, whatever its categories. Undefined when the list says nothing.
function unitRate_(sportId,fees=siteContent_().fees){
 const sport=String(sportId).split(/[-_]/)[0].toLowerCase();
 if(!fees)return unitFeeSport_(sportId)?UNIT_RATE_2570:undefined;
 return fees.items.find(item=>item.sport===sport)?.amount??(unitFeeSport_(sportId)?0:undefined);
}

// ---- Programme ----
function allEvents_(){
 const sheet=db_().getSheetByName('Events');
 return sheet&&sheet.getLastRow()>1?rows_('Events'):SEED_EVENTS;
}
function event_(data){
 const obj={eventKey:text_(data.eventKey,80),sport:text_(data.sport,30),startsAt:text_(data.startsAt,40),venue:text_(data.venue,200,false),status:text_(data.status,20),label:text_(data.label,200)};
 if(!rows_('Sports').some(s=>s.id===obj.sport)||!EVENT_STATUS.includes(obj.status)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(?:Z|[+-]\d{2}:\d{2})$/.test(obj.startsAt)||!Number.isFinite(Date.parse(obj.startsAt))||!/^[a-zA-Z0-9_-]+$/.test(obj.eventKey))throw new Error('วันเวลา สถานะ หรือกีฬาไม่ถูกต้อง');
 return obj;
}
// Call inside locked_. Touches only the rows that change, one write for each run of neighbouring rows.
function writeEvents_(changed){
 const sheet=db_().getSheetByName('Events');
 if(sheet.getLastRow()<2){
  const byKey=new Map(changed.map(e=>[e.eventKey,e]));
  return appendAll_('Events',SEED_EVENTS.map(e=>byKey.get(e.eventKey)||e).concat(changed.filter(e=>!SEED_EVENTS.some(s=>s.eventKey===e.eventKey))));
 }
 const at=new Map(sheet.getDataRange().getValues().map((row,i)=>[String(row[0]),i+1])),added=changed.filter(e=>!at.has(e.eventKey));
 const rows=changed.filter(e=>at.has(e.eventKey)).sort((x,y)=>at.get(x.eventKey)-at.get(y.eventKey)),runs=[];
 rows.forEach(e=>{const run=runs.at(-1),row=at.get(e.eventKey);if(run&&run.start+run.rows.length===row)run.rows.push(cells_('Events',e));else runs.push({start:row,rows:[cells_('Events',e)]})});
 runs.forEach(({start,rows})=>{const range=sheet.getRange(start,1,rows.length,TABLES.Events.length);range.setNumberFormat('@');range.setValues(rows)});
 if(added.length)appendAll_('Events',added);
}
function saveEvents(data){
 requireAdmin_();const events=list_(data?.events,300,event_,1);check_(new Set(events.map(e=>e.eventKey)).size===events.length);
 return locked_(()=>{writeEvents_(events);return {ok:true}});
}
function pickEvents_(data){
 const keys=list_(data?.keys,300,k=>text_(k,80),1),events=allEvents_().filter(e=>keys.includes(e.eventKey));
 if(events.length!==new Set(keys).size)throw new Error('ไม่พบรายการแข่งขัน กรุณาโหลดข้อมูลล่าสุด');
 return events;
}
// The row stays, so it can be brought back and a later calendar update does not add it again.
function deleteEvents(data){
 requireAdmin_();
 return locked_(()=>{
  const events=pickEvents_(data),scored=rows_('Scores').map(s=>s.eventKey),held=events.filter(e=>scored.includes(e.eventKey));
  if(held.length)throw new Error('ต้องลบผลที่บันทึกไว้ก่อนจึงจะลบคู่นี้ได้: '+held.map(e=>e.label).join(', '));
  writeEvents_(events.map(e=>({...e,status:'deleted'})));return {ok:true};
 });
}
function restoreEvents(data){
 requireAdmin_();
 return locked_(()=>{writeEvents_(pickEvents_(data).map(e=>e.status==='deleted'?{...e,status:'scheduled'}:e));return {ok:true}});
}

// ---- News ----
function newsStatus_(id,status){
 return locked_(()=>{
  const news=rows_('News').find(n=>n.id===id);if(!news)throw new Error('ไม่พบข่าว');
  widen_('News');upsert_('News','id',{...news,status});return {ok:true};
 });
}
function deleteNews(data){requireAdmin_();return newsStatus_(data.id,'deleted')}
function restoreNews(data){requireAdmin_();return newsStatus_(data.id,'')}

// ---- Sports and entry categories ----
function sportFields_(data){return {name:text_(data.name,100),short:text_(data.short,40),icon:text_(data.icon,16),color:color_(data.color)}}
function removeRow_(name,column,value){
 const sheet=db_().getSheetByName(name),index=sheet.getDataRange().getValues().findIndex((row,i)=>i>0&&String(row[column])===value);
 if(index<1)invalid_();
 sheet.deleteRow(index+1);
}
const shortId_=()=>Date.now().toString(36)+Utilities.getUuid().replace(/[^a-z0-9]/g,'').slice(-3);
function addSport(data){
 requireAdmin_();const fields=sportFields_(data);
 return locked_(()=>{const id='s'+shortId_();append_('Sports',{id,...fields,dates:'[]'});return {id}});
}
function deleteSport(data){
 requireAdmin_();const id=text_(data.id,30);
 return locked_(()=>{
  sportId_(id);const own=v=>String(v).split(/[-_]/)[0]===id;
  // A deleted match can come back, so it still needs its sport.
  const events=allEvents_().filter(e=>e.sport===id);
  const used=[[events.some(e=>e.status!=='deleted'),'คู่แข่งขัน'],[events.some(e=>e.status==='deleted'),'คู่แข่งขันที่ลบแล้ว (กู้คืนแล้วย้ายไปกีฬาอื่นก่อน)'],[rows_('CoordinatorLog').some(r=>r.sport===id),'ผู้รับผิดชอบทีม'],[rows_('TeamRegistrations').some(r=>own(r.sportId)),'รายชื่อผู้เข้าแข่งขัน'],[rows_('CompetitionConfig').some(r=>own(r.sportId)),'รายการรับสมัคร']].filter(([is])=>is).map(([,name])=>name);
  if(used.length)throw new Error('ลบไม่ได้ เพราะกีฬานี้ยังมี'+used.join(' '));
  removeRow_('Sports',0,id);return {ok:true};
 });
}
function saveCompetition(data){
 requireAdmin_();
 const row={sportName:text_(data.sportName,100),type:text_(data.type,60),minPlayers:whole_(data.minPlayers,200,1),maxPlayers:whole_(data.maxPlayers,200,1),fee:whole_(data.fee,1000000),quota:whole_(data.quota,500),open:flag_(data.open)};
 check_(row.maxPlayers>=row.minPlayers&&(!row.open||row.quota>0));
 return locked_(()=>{
  const sportId=data.sportId?text_(data.sportId,60):sportId_(data.sport)+'-'+shortId_();
  if(data.sportId)check_(rows_('CompetitionConfig').some(r=>r.sportId===sportId));
  upsert_('CompetitionConfig','sportId',{...row,sportId,open:String(row.open)});return {sportId};
 });
}
function deleteCompetition(data){
 requireAdmin_();const sportId=text_(data.sportId,60);
 return locked_(()=>{
  if(rows_('TeamRegistrations').some(r=>r.sportId===sportId))throw new Error('มีคนลงชื่อในรายการนี้แล้ว ให้ปิดรับสมัครแทนการลบ');
  removeRow_('CompetitionConfig',0,sportId);return {ok:true};
 });
}
