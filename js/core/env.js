// Choix de la base : officielle par défaut ; base de test sur le site « development » ou si le mode test est activé sur cet appareil (?test=1 pour activer, ?test=0 pour quitter).
(function(){
 var PROD={API:'https://ssjtajnqcdyfhzafllwh.supabase.co',KEY:'sb_publishable_-tOWnKIXv2qKXz0BivcKnw_OnC4cENA'};
 var TEST={API:'https://vetbicbysoguqasxuoff.supabase.co',KEY:'sb_publishable_X3XBy26LG84HCBVGDYvo3A_Njh4Vnug'};
 var t=false,k='superchurch.testmode';
 try{
  var q=new URLSearchParams(location.search).get('test');
  if(q==='1')localStorage.setItem(k,'1');
  if(q==='0')localStorage.removeItem(k);
  t=localStorage.getItem(k)==='1';
 }catch(e){}
 if(/^development\./.test(location.hostname))t=true;
 var c=t?TEST:PROD;
 window.SC_ENV={API:c.API,KEY:c.KEY,IS_TEST:t,NS:t?'.test':'',TEST:TEST};
 if(t)document.addEventListener('DOMContentLoaded',function(){
  var d=document.createElement('div');
  d.style.cssText='position:fixed;left:50%;transform:translateX(-50%);top:calc(6px + env(safe-area-inset-top));white-space:nowrap;z-index:99999;background:#7a2a9a;color:#fff;font:800 12px/1 Nunito,system-ui,sans-serif;padding:7px 11px;border-radius:999px;box-shadow:0 2px 6px rgba(0,0,0,.25)';
  d.textContent='🧪 Mode test · base fictive';
  if(!/^development\./.test(location.hostname)){var a=document.createElement('a');a.href='?test=0';a.textContent=' · quitter';a.style.cssText='color:#fff;text-decoration:underline';d.appendChild(a)}
  document.body.appendChild(d);
 });
})();
