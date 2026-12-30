if('serviceWorker' in navigator)window.addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').catch(()=>{})});

['gesturestart','gesturechange','gestureend'].forEach(e=>document.addEventListener(e,ev=>ev.preventDefault()));

// Mise à jour automatique : au retour dans l'appli, on recharge si une nouvelle version est en ligne.
// Jamais pendant une saisie non envoyée, ni dans Planning Studio (travail en cours).
(function(){
 const url=new URL('../../sw.js',document.currentScript.src).href;
 const version=()=>fetch(url,{cache:'no-store'}).then(r=>r.ok?r.text():'').then(t=>(t.match(/CACHE='([^']+)'/)||[])[1]||null).catch(()=>null);
 const busy=()=>/planning-atelier/.test(location.pathname)||[...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea')].some(f=>f.offsetParent&&f.value!==f.defaultValue);
 const first=version();
 document.addEventListener('visibilitychange',async()=>{
  if(document.hidden)return;
  const old=await first,now=await version();
  if(old&&now&&old!==now&&!busy())location.reload();
 });
})();

// Fondu enchaîné : l'ancien écran se transforme en nouveau (pages, onglets, cases de navigation).
(function(){
 if(!document.startViewTransition||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 const NAV='[data-open],.mono-back,[role=tab],[aria-pressed],.mp-sunday,button[class*="tile"],button[class*="tab"],button[class*="card"],button[class*="back"],[class*="tabs"] button,[class*="cards"] button,[class*="chips"] button,#chooseMember,#chooseAdmin,#modeSwitch,#adBack';
 // Ces boutons ouvrent un fichier, un partage ou une autorisation : ils doivent réagir au toucher direct.
 const DIRECT=/pdf|excel|import|télécharg|partag|imprim|activer|envoyer/i;
 let replay=false;
 document.addEventListener('click',e=>{
  if(replay)return;
  const b=e.target.closest?.(NAV);
  if(!b||b.disabled||b.type==='submit'||b.closest('a[href],label')||DIRECT.test(b.textContent))return;
  e.preventDefault();e.stopImmediatePropagation();
  document.startViewTransition(()=>{
   replay=true;try{b.click()}finally{replay=false}
   // L'écran arrive déjà en fondu enchaîné : pas de second fondu par-dessus.
   for(const a of document.getAnimations())if(a.animationName==='fa-in'||a.animationName==='pgFade')a.finish();
  });
 },true);
})();
