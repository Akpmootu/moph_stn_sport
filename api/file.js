const {googleCall}=require('../lib/google.cjs');
const TYPES=new Set(['image/jpeg','image/png','image/webp','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
// A picture or rules document staff uploaded. Google refuses any file the site is not showing.
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({ok:false,error:'Method not allowed'});
 const id=req.query?.id,missing=()=>res.status(404).json({ok:false,error:'ไม่พบไฟล์'});
 if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(id))return missing();
 try{
  const file=await googleCall('getSiteFile',[id]);
  if(!TYPES.has(file?.mimeType)||typeof file.base64!=='string')return missing();
  res.setHeader('Content-Type',file.mimeType);
  res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
  if(!file.mimeType.startsWith('image/'))res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/['*!]/g,''));
  // A new upload always has a new address, so a copy never goes out of date.
  res.setHeader('Cache-Control','public, max-age=86400, s-maxage=86400');
  return res.status(200).send(Buffer.from(file.base64,'base64'));
 }catch(error){return error.message==='ไม่พบไฟล์ที่เผยแพร่'?missing():res.status(502).json({ok:false,error:'โหลดไฟล์ไม่สำเร็จ'})}
};
