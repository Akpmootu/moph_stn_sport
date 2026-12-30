const {googleCall}=require('../lib/google.cjs');
// What staff changed on the site, for anyone. Held at the edge so the page has it before the slower match data.
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({ok:false,error:'Method not allowed'});
 try{
  const data=await googleCall('getSiteContent');
  res.setHeader('Cache-Control','public, max-age=0, s-maxage=20, stale-while-revalidate=86400');
  return res.status(200).json({ok:true,data});
 }catch{return res.status(502).json({ok:false,error:'โหลดเนื้อหาที่แก้ไขไม่สำเร็จ'})}
};
