// Navigation de l'espace moniteur : accueil en tuiles, une rubrique à la fois.
const $=id=>document.getElementById(id);
export function show(name){
 const home=name==null;
 $('monoHome').hidden=!home;
 document.querySelectorAll('.mono-view').forEach(v=>v.hidden=home||v.id!=='view-'+name);
 document.querySelector('.mono-hero').hidden=!home;
 $('notifBanner').dataset.hold=home?'':'1';
 if(!home&&name==='group'&&$('teamPanel').hidden)$('teamOpen').click();
 document.documentElement.classList.toggle('in-view',!home);
 window.scrollTo(0,0);
}
document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.open)));
document.querySelectorAll('.mono-back').forEach(b=>b.addEventListener('click',()=>show(null)));

// Date et heure sous le bonjour.
function tick(){const c=$('clock');if(!c)return;const d=new Date();const day=d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});c.textContent=day.charAt(0).toUpperCase()+day.slice(1)+' · '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}
tick();setInterval(tick,15000);

