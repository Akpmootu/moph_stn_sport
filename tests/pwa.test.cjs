// เว็บที่ติดตั้งลงหน้าจอโทรศัพท์ได้: ไอคอน manifest และการทำงานตอนไม่มีอินเทอร์เน็ต
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'../pwa',file));

test('the manifest names icons that exist at the size it says',()=>{
  const manifest=JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'/');
  for(const icon of [...manifest.icons,...manifest.shortcuts.flatMap(s=>s.icons)]){
    const png=read(icon.src);assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`,icon.sizes,icon.src);
  }
  assert.ok(manifest.icons.some(i=>i.purpose==='maskable'));
});

function worker(){
  const stored=new Map(),listeners={},id=r=>typeof r==='string'?r:r.url,cache={put:async(r,v)=>{stored.set(id(r),v)},addAll:async()=>{}};
  const net={online:true,status:200};
  const context=vm.createContext({URL,location:{origin:'https://site.test'},
    self:{addEventListener:(name,fn)=>{listeners[name]=fn},skipWaiting(){},clients:{claim:async()=>{}}},
    caches:{open:async()=>cache,match:async r=>stored.get(id(r)),keys:async()=>[]},
    fetch:async r=>{if(!net.online)throw new TypeError('offline');return {ok:net.status===200,type:'basic',redirected:false,from:'network '+r.url,clone(){return {from:'copy '+r.url}}}}});
  vm.runInContext(read('sw.js').toString(),context);
  const go=async(url,{method='GET',mode='no-cors'}={})=>{
    let answer;const waits=[];
    listeners.fetch({request:{url:'https://site.test'+url,method,mode,headers:new Map()},respondWith:p=>{answer=p},waitUntil:p=>waits.push(p)});
    if(!answer)return 'untouched';
    const response=await answer;await Promise.all(waits);return response.from;
  };
  return {go,net,stored};
}

test('match data, sign-in and registrations never pass through the offline copies',async()=>{
  const {go,stored}=worker();
  assert.equal(await go('/api/google',{method:'POST'}),'untouched');
  assert.equal(await go('/api/auth/callback?code=1',{mode:'navigate'}),'untouched');
  assert.equal(stored.size,0);
});

test('online always shows the newest page; offline falls back to the last one seen',async()=>{
  const {go,net,stored}=worker();
  assert.match(await go('/?openExternalBrowser=1',{mode:'navigate'}),/^network/);assert.match(await go('/',{mode:'navigate'}),/^network/);
  assert.deepEqual([...stored.keys()],['/']);
  net.online=false;assert.match(await go('/moph_stn_sport',{mode:'navigate'}),/^copy/);
  await assert.rejects(go('/assets/never-seen.webp'));
  net.online=true;net.status=500;stored.clear();await go('/',{mode:'navigate'});assert.equal(stored.size,0);
});

// เลือกวิธีชวนติดตั้งตามเบราว์เซอร์ที่ผู้ใช้เปิดอยู่
function install(userAgent,standalone=false){
  const node=()=>({hidden:true,textContent:'',on:{},addEventListener(name,fn){this.on[name]=fn}}),nodes={installApp:node(),installText:node(),installAction:node()},events={};
  const location={href:'https://site.test/?a=1#schedule'};
  vm.runInNewContext(read('install.js').toString(),{URL,location,document:{getElementById:id=>nodes[id]},matchMedia:()=>({matches:standalone}),navigator:{userAgent,platform:'',maxTouchPoints:5},addEventListener:(name,fn)=>{events[name]=fn}});
  return {nodes,events,location};
}

test('each phone is told the way it can install, and an installed app is not asked again',async()=>{
  const ios=install('Mozilla/5.0 (iPhone) Safari');assert.equal(ios.nodes.installApp.hidden,false);assert.match(ios.nodes.installText.textContent,/เพิ่มไปยังหน้าจอโฮม/);assert.equal(ios.nodes.installAction.hidden,true);
  const line=install('Mozilla/5.0 (Linux; Android 15) Line/15.1');line.nodes.installAction.on.click();assert.equal(line.location.href,'https://site.test/?a=1&openExternalBrowser=1#schedule');
  const android=install('Mozilla/5.0 (Linux; Android 15) Chrome');assert.equal(android.nodes.installApp.hidden,true);
  let asked=0;android.events.beforeinstallprompt({preventDefault(){},prompt(){asked++},userChoice:Promise.resolve()});
  assert.equal(android.nodes.installAction.textContent,'ติดตั้งแอป');await android.nodes.installAction.on.click();assert.equal(asked,1);assert.equal(android.nodes.installApp.hidden,true);
  assert.equal(install('Mozilla/5.0 (iPhone) Safari',true).nodes.installApp.hidden,true);
});
