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
