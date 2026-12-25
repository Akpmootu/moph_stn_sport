const crypto=require('node:crypto');
function endpoint(){const value=process.env.GOOGLE_APPS_SCRIPT_URL;if(!value||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(value))throw Error('ยังไม่ได้ตั้งค่า Google Web app');return value}
// Apps Script signs text as ASCII, so a raw Thai letter never matches our signature. JSON escapes read back as the same text.
const asciiJson=value=>JSON.stringify(value).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
async function googleCall(method,args=[],actor){
 let body={method,args};
 if(actor){const secret=process.env.GOOGLE_BRIDGE_SECRET;if(!secret||secret.length<32)throw Error('ยังไม่ได้ตั้งค่า GOOGLE_BRIDGE_SECRET');const payload=asciiJson({method,args,actor,timestamp:Date.now(),nonce:crypto.randomBytes(24).toString('hex')});body={payload,signature:crypto.createHmac('sha256',secret).update(payload).digest('base64')};}
 const response=await fetch(endpoint(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'follow',signal:AbortSignal.timeout(25000)});
 if(!response.ok)throw Error('Google service unavailable');
 let result;try{result=await response.json()}catch{throw Error('กรุณาอัปเดตและ Deploy Apps Script เวอร์ชันล่าสุด')}
 if(result?.ok!==true){
   const error=new Error(result?.error||'Google ปฏิเสธคำขอ');
   if(result?.ok===false && typeof result.code==='string') error.code=result.code;
   throw error;
 }
 return result.data;
}

// Only competition methods translate upstream codes. Never return raw Google diagnostics.
const errors=new Map([
  ['INVALID_INPUT',[400,'กรุณาตรวจสอบข้อมูลที่ส่ง']],
  ['QUOTA_FULL',[409,'คณะสีนี้สมัครครบจำนวนแล้ว']],
  ['REQUEST_ID_CONFLICT',[409,'ข้อมูลไม่ตรงกับคำขอเดิม กรุณาตรวจสอบ']],
  ['REGISTRATION_CLOSED',[409,'ปิดรับสมัครแล้ว']],
  ['CHANGED',[409,'มีคนแก้หรือลบรายชื่อนี้ไปก่อนแล้ว']],
  ['SERVICE_BUSY',[503,'ระบบไม่ว่าง กรุณาลองอีกครั้ง']],
  ['FORBIDDEN',[403,'ไม่มีสิทธิ์ดำเนินการ']]
]);
function failure(res,code){
  if(!errors.has(code)) return res.status(502).json({ok:false,error:'ไม่สามารถยืนยันผลจากระบบได้ กรุณาลองอีกครั้ง'});
  const [status,error]=errors.get(code);
  return res.status(status).json({ok:false,code,error});
}
const text=value=>typeof value==='string' && value.trim().length>0;
const validStatus=value=>['pending','approved','rejected','cancelled'].includes(value);
function competitionArgs(method,args){
  if(!['registerTeam','updateTeam','cancelTeam','updateRegistrationStatus'].includes(method)) return args.length===0 ? [] : null;
  if(args.length!==1 || !args[0]) return null;
  if(method==='updateRegistrationStatus'){
    const {id,status}=args[0];
    return text(id) && validStatus(status) ? [{id,status}] : null;
  }
  if(method==='cancelTeam' || method==='updateTeam'){
    const {id,updated,teamName,phone,players,consent}=args[0];
    if(![id,updated].every(text)) return null;
    if(method==='cancelTeam') return [{id,updated}];
    // An empty phone keeps the number already on file.
    return text(teamName) && typeof phone==='string' && consent===true && Array.isArray(players) && players.length && players.every(p=>text(p?.name)) ?
      [{id,updated,teamName,phone,consent,players:players.map(({name,age})=>({name,age}))}] : null;
  }
  // Project both levels: actor, role, fee and status never come from the browser.
  const {facultyColor,sportId,teamName,phone,players,consent,requestId}=args[0];
  if(![facultyColor,sportId,teamName,phone,requestId].every(text) || consent!==true ||
     !Array.isArray(players) || !players.length || !players.every(p=>text(p?.name) &&
       typeof p.position==='string' && (p.jerseyNo===undefined || typeof p.jerseyNo==='string' || Number.isSafeInteger(p.jerseyNo)))) return null;
  return [{facultyColor,sportId,teamName,phone,consent,requestId,
    players:players.map(({name,position,jerseyNo,age})=>({name,position,jerseyNo,age}))}];
}
function requireShape(ok){if(!ok) throw Error('Invalid competition response')}
function competitionData(method,data){
  if(method==='getCompetitionConfig'){
    requireShape(Array.isArray(data?.sports));
    const seen=new Set();
    return {sports:data.sports.map(({sportId,sportName,type,minPlayers,maxPlayers,fee,quota,open,askAge})=>{
      requireShape([sportId,sportName,type].every(text) && !seen.has(sportId) &&
        [minPlayers,maxPlayers,quota].every(Number.isSafeInteger) && minPlayers>0 && maxPlayers>=minPlayers &&
        Number.isFinite(fee) && fee>=0 && typeof open==='boolean' && quota>=(open?1:0));
      seen.add(sportId);
      return {sportId,sportName,type,minPlayers,maxPlayers,fee,quota,open,askAge:askAge===true};
    })};
  }
  if(method==='getRegisteredTeams' || method==='getMyRegistrations'){
    const mine=method==='getMyRegistrations';
    requireShape(Array.isArray(data?.teams));
    return {teams:data.teams.map(({teamName,facultyColor,sportId,status,id,updated,players})=>{
      requireShape([id,teamName,facultyColor,sportId].every(text) && validStatus(status) && (mine || Array.isArray(players)));
      const team={id,teamName,facultyColor,sportId,status};
      // Names and ages only. Anything else Google might send, a phone number above all, stops here.
      return mine ? team : {...team,updated,players:players.map(({name,age})=>({name:String(name),age}))};
    })};
  }
  // Manager/owner only; Google checks the role. Contact details are needed for review.
  if(method==='getTeamRegistrations'){
    requireShape(Array.isArray(data?.teams));
    return {teams:data.teams.map(({id,facultyColor,sportId,teamName,phone,status,created,players})=>{
      requireShape([id,facultyColor,sportId,teamName].every(text) && validStatus(status) && Array.isArray(players));
      return {id,facultyColor,sportId,teamName,phone,status,created,
        players:players.map(({name,position,jerseyNo,age})=>({name,position,jerseyNo,age}))};
    })};
  }
  requireShape(text(data?.id) && validStatus(data.status));
  return method==='updateTeam' ? {id:data.id,status:data.status,updated:data.updated} : {id:data.id,status:data.status};
}
async function competitionCall(res,body,actor){
  const {method,args}=body;
  if(!['getCompetitionConfig','getRegisteredTeams'].includes(method) && !text(actor)){
    return res.status(401).json({ok:false,error:'กรุณาเข้าสู่ระบบ LINE'});
  }
  const input=Array.isArray(args) && competitionArgs(method,args);
  if(!input) return failure(res,'INVALID_INPUT');
  try{
    const data=competitionData(method,await googleCall(method,input,actor));
    return res.status(200).json({ok:true,data});
  }catch(error){return failure(res,error?.code)}
}
module.exports={googleCall,competitionCall,asciiJson};
