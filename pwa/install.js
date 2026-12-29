// Offers "add to home screen" the way each phone allows it. Nothing shows once the site runs as an app.
(()=>{
 if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
 const box=document.getElementById('installApp'),text=document.getElementById('installText'),action=document.getElementById('installAction');
 if(!box||matchMedia('(display-mode: standalone)').matches||navigator.standalone)return;
 const agent=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(agent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 let prompt=null;
 const show=(message,label)=>{text.textContent=message;action.textContent=label||'';action.hidden=!label;box.hidden=false};
 if(/\bLine\//i.test(agent)){
  // LINE's own browser cannot install apps; this parameter makes LINE open the phone's browser instead.
  show('เปิดเว็บในเบราว์เซอร์ของโทรศัพท์ก่อน แล้วจึงเพิ่มลงหน้าจอโฮมได้','เปิดในเบราว์เซอร์');
  action.addEventListener('click',()=>{const url=new URL(location.href);url.searchParams.set('openExternalBrowser','1');location.href=url.href});
  return;
 }
 if(ios){show('แตะปุ่มแชร์ของเบราว์เซอร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”');return}
 addEventListener('beforeinstallprompt',event=>{event.preventDefault();prompt=event;show('เปิดดูตารางแข่งและผลได้จากไอคอนบนหน้าจอ','ติดตั้งแอป')});
 addEventListener('appinstalled',()=>{box.hidden=true});
 action.addEventListener('click',async()=>{if(!prompt)return;const event=prompt;prompt=null;box.hidden=true;event.prompt();await event.userChoice});
})();
