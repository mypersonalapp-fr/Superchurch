// Navigation de l'espace moniteur : accueil en tuiles, une rubrique à la fois.
const $=id=>document.getElementById(id);
let chooserNotifications=null;
function show(name){
 const home=name==null;
 const chooser=$('modeChooser'),space=$('home');
 // The bell is visible on the space chooser as well as the member home.
 // Temporarily reveal the member notifications without saving a chosen mode.
 if(name==='notifs'&&chooser&&!chooser.hidden&&space?.hidden){
  chooserNotifications={memberHidden:$('memberArea').hidden};chooser.hidden=true;space.hidden=false;$('memberArea').hidden=false;
 }
 const returnToChooser=home&&chooserNotifications;
 $('monoHome').hidden=!home;
 document.querySelectorAll('.mono-view').forEach(v=>v.hidden=home||v.id!=='view-'+name);
 document.querySelector('.mono-hero').hidden=!home;
 $('notifBanner').dataset.hold=home?'':'1';
 if(!home&&name==='group'&&$('teamPanel').hidden)$('teamOpen').click();
 document.documentElement.classList.toggle('in-view',!home);
 if(returnToChooser){$('memberArea').hidden=returnToChooser.memberHidden;chooserNotifications=null;space.hidden=true;chooser.hidden=false;}
 window.scrollTo(0,0);
}
document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.open)));
document.querySelectorAll('.mono-back').forEach(b=>b.addEventListener('click',()=>show(null)));

// Date et heure sous le bonjour.
function tick(){const c=$('clock');if(!c)return;const demo=window.__SC_DEMO__;const d=demo?.effectifScenario?new Date(demo.serviceDate+'T10:00:00'):new Date();const day=d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});c.textContent=day.charAt(0).toUpperCase()+day.slice(1)+' · '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}
tick();setInterval(tick,15000);
