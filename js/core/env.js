// Choix de la base : officielle par défaut. Base de test : site « development », ou mode test activé sur cet appareil
// (?test=1 pour activer, ?test=0 pour quitter ; il s'arrête tout seul quand on ferme l'appli), ou page d'Espace test (SC_FORCE_TEST).
(function(){
 var PROD={API:'https://ssjtajnqcdyfhzafllwh.supabase.co',KEY:'sb_publishable_-tOWnKIXv2qKXz0BivcKnw_OnC4cENA'};
 var TEST={API:'https://vetbicbysoguqasxuoff.supabase.co',KEY:'sb_publishable_X3XBy26LG84HCBVGDYvo3A_Njh4Vnug'};
 var t=false,k='superchurch.testmode';
 try{
  var q=new URLSearchParams(location.search).get('test');
  if(q==='1')sessionStorage.setItem(k,'1');
  if(q==='0'){sessionStorage.removeItem(k);localStorage.removeItem(k)}
  t=sessionStorage.getItem(k)==='1';
 }catch(e){}
 if(/^development\./.test(location.hostname))t=true;
 if(window.SC_FORCE_TEST)t=true;
 var c=t?TEST:PROD;
 window.SC_ENV={API:c.API,KEY:c.KEY,IS_TEST:t,NS:t?'.test':'',TEST:TEST,REAL_DELIVERY:t?false:true};
})();
