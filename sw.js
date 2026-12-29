// Service worker Superchurch : rend l'appli installable et garde l'écran de base si le réseau coupe.
// Aucune donnée privée n'est mise en cache : seules les pages et ressources statiques du site le sont.
const CACHE='superchurch-shell-v156-studio-charte-accueil1-abigail1-fortunat1';
const SHELL=['auth.html','espace.html','css/accueil-charte.css?v=sc-accueil-1','planning-atelier.html','css/planning-atelier.css?v=sc-studio-charte-4','css/style.css','css/auth.css','css/admin.css','css/mono.css','css/supplies.css','css/mono-centering.css?v=sc-type-8','css/fond-anime.css','css/connexion.css','js/core/fond-anime.js','assets/logo.svg','assets/fond/plate.webp','assets/fond/blob.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==location.origin)return;
 e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{if(res.ok){const c=res.clone();caches.open(CACHE).then(x=>x.put(r,c))}return res}).catch(()=>caches.match(r).then(m=>m||caches.match('auth.html'))));
});
self.addEventListener('push',e=>{
 let d={};try{d=e.data?e.data.json():{}}catch{}
 e.waitUntil(self.registration.showNotification(d.title||'Superchurch',{body:d.body||'',icon:'assets/icons/icon-192.png',badge:'assets/icons/icon-192.png',data:{url:d.url||'espace.html'}}));
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow(e.notification.data?.url||'espace.html'))});
