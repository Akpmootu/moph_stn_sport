const fs=require('node:fs');
fs.mkdirSync('public',{recursive:true});
const bridge=`<script>
// Adapter for the public Vercel site; the Apps Script version uses Google's native RPC.
window.SATUN_VERCEL=true;
window.google={script:{get run(){let success=()=>{},failure=()=>{};const runner=new Proxy({},{get:(_,key)=>{
if(key==='withSuccessHandler')return fn=>{success=fn;return runner};
if(key==='withFailureHandler')return fn=>{failure=fn;return runner};
return (...args)=>fetch(['getPublicData','getNewsImage','registerCoordinator','registerParticipant','getCompetitionConfig','getRegisteredTeams'].includes(key)?'/api/google':'/api/manage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method:key,args})})
.catch(()=>{throw Object.assign(new Error('ไม่ได้เชื่อมต่ออินเทอร์เน็ต'),{offline:true})})
.then(async response=>{
  const result=await response.json().catch(()=>null);
  if(response.ok===false || !result?.ok){
    const error=new Error(result?.error||'Google connection failed');
    error.code=result?.code;
    error.status=response.status;
    throw error;
  }
  return result.data;
})
.then(data=>{if(key==='getPublicData')document.getElementById('connectionStatus').hidden=true;success(data)}).catch(error=>{if(key==='getPublicData'){const status=document.getElementById('connectionStatus');status.hidden=false;status.textContent=error.offline?'ไม่ได้เชื่อมต่ออินเทอร์เน็ต ตารางและผลจะขึ้นเองเมื่อกลับมาออนไลน์':'เชื่อมต่อ Google ไม่สำเร็จ: '+error.message+' — กรุณาโหลดหน้าใหม่เพื่อลองอีกครั้ง'}failure(error)});
}});return runner;}}};
</script>`;
let html=fs.readFileSync('apps-script/Index.html','utf8');
html=html.replace('<body>', '<body><div id="connectionStatus" role="status" hidden style="position:relative;padding:12px 20px;background:#102745;color:white;text-align:center"></div>');
// Replacer functions keep '$&' and the like in the page source as written.
html=html.replace('<!-- FEATURES -->',()=>fs.readFileSync('apps-script/Features.html','utf8')+fs.readFileSync('admin/panes.html','utf8'));
html=html.replace('<script>',bridge+'\n<script>');
// Remove only the Apps Script admin route, preserving new public routes.
const routes=/const valid\s*=\s*\[([^\]]*)\]/;
const valid=html.match(routes)?.[1];
if(!valid)throw new Error('Cannot locate the route list in Index.html');
const publicRoutes=valid.split(',').filter(route=>!/^\s*['"]admin['"]\s*$/.test(route));
html=html.replace(routes,`const valid=[${publicRoutes.join(',')}]`);
// Absolute asset paths work at both / and /moph_stn_sport.
html=html.replaceAll('src="assets/','src="/assets/');
// Installable on phones. Only the public site can do this: Apps Script pages run inside Google's frame.
html=html.replace('</title>',`</title>
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="กีฬาสา’สุข">
<script defer src="/install.js"></script>`);
fs.cpSync('pwa','public',{recursive:true});
fs.writeFileSync('public/index.html',html);
fs.cpSync('assets','public/assets',{recursive:true});
console.log('Built Vercel public website in public/');
