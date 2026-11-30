/* Offline-Cache für Danny ClipKraft – Version 2026-11-30-2 */
const V='clipkraft-2026-11-30-2', SHELL=['./','./index.html','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
const CDN=["cdn.jsdelivr.net", "huggingface.co", "hf.co", "fonts.googleapis.com", "fonts.gstatic.com"];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!=='clipkraft-cdn').map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request; if(r.method!=='GET')return; const u=new URL(r.url);
  if(u.origin===location.origin){
    // App: erst Netz (Updates), offline aus dem Speicher
    e.respondWith(fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match('./index.html'))));return;
  }
  if(CDN.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))){
    // Bibliotheken/Sprachmodell: einmal laden, dann offline
    e.respondWith(caches.open('clipkraft-cdn').then(c=>c.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok&&(res.type==='cors'||res.type==='basic'))c.put(r,res.clone());return res}))));
  }
});
