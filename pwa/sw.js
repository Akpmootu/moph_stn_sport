// The network always comes first, so a new deployment or an edited page is never hidden behind an old copy.
// Copies serve only when there is no connection. /api/ (match data, sign-in, registrations) is never touched or stored.
const CACHE='satun-sports-v1';
self.addEventListener('install',event=>{
 self.skipWaiting();
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(['/','/assets/logo.webp'])));
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name!==CACHE)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const {request}=event,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/')||request.headers.has('range'))return;
 // Every address of the site is the same page, so one copy of it is enough.
 const key=request.mode==='navigate'&&!url.pathname.startsWith('/assets/')?'/':request;
 event.respondWith((async()=>{
  try{
   const response=await fetch(request);
   if(response.ok&&response.type==='basic'&&!response.redirected){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(key,copy)))}
   return response;
  }catch(error){
   const saved=await caches.match(key);if(saved)return saved;
   throw error;
  }
 })());
});
