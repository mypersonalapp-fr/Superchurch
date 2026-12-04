// Navigation de l'espace moniteur : accueil en tuiles, une rubrique à la fois.
const $=id=>document.getElementById(id);
function show(name){
 const home=name==null;
 $('monoHome').hidden=!home;
 document.querySelectorAll('.mono-view').forEach(v=>v.hidden=home||v.id!=='view-'+name);
 document.querySelector('.mono-hero').hidden=!home;
 $('notifBanner').dataset.hold=home?'':'1';
 if(!home&&name==='group'&&$('teamPanel').hidden)$('teamOpen').click();
 window.scrollTo(0,0);
}
document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.open)));
document.querySelectorAll('.mono-back').forEach(b=>b.addEventListener('click',()=>show(null)));
