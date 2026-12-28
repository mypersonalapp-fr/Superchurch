/* Ajustement de la seule hauteur des cases sur l'accueil fictif, en fonction du viewport réellement disponible. */
(function(){
const h=document.documentElement,home=document.getElementById('monoHome'),area=document.getElementById('memberArea'),whole=document.getElementById('home');
if(!home||!area||!whole)return;
let pending=false;
function fit(){
 pending=false;h.classList.remove('demo-home-fit');h.style.setProperty('--demo-tile-h','112px');
 if(home.hidden||area.hidden||whole.hidden)return;
 const viewport=Math.floor(Math.min(innerHeight,window.visualViewport?.height||innerHeight));
 const tiles=[...home.querySelectorAll('.mono-tiles>.mono-tile')].filter(e=>getComputedStyle(e).display!=='none');
 const rows=Math.max(1,Math.ceil(tiles.length/3));
 let px=112,overflow=Math.max(0,h.scrollHeight-viewport);
 for(let i=0;i<5&&overflow>1&&px>58;i++){
  px=Math.max(58,px-Math.max(2,Math.ceil(overflow/rows)+1));
  h.style.setProperty('--demo-tile-h',px+'px');overflow=Math.max(0,h.scrollHeight-viewport);
 }
 // Ne jamais masquer une partie du contenu sur une taille exceptionnellement basse.
 if(overflow<=1){h.classList.add('demo-home-fit');window.scrollTo(0,0)}
}
function schedule(){if(!pending){pending=true;requestAnimationFrame(fit)}}
window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);
const mo=new MutationObserver(schedule);
for(const el of [home,area,whole])mo.observe(el,{attributes:true,attributeFilter:['hidden']});
for(const el of [document.getElementById('homeCal'),document.getElementById('verseCard')])if(el)mo.observe(el,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
for(const el of home.querySelectorAll('.mono-tiles>.mono-tile'))mo.observe(el,{attributes:true,attributeFilter:['disabled','hidden']});
document.fonts?.ready.then(schedule);
schedule();
})();
