// Fond animé Superchurch : composant commun à toutes les pages.
// Les gouttes s'éloignent puis reviennent ; la phase est gardée d'une page à l'autre (pas de redémarrage).
(function(){
 if(window.__fondAnime)return;window.__fondAnime=1;
 var ITEMS=[[0,30.571,0.0,8.287,5.663,-1.16,-4.66,3.27,5.4],[1,11.51,13.052,8.287,6.561,-3.55,-4.6,3.75,4.7],[2,29.006,18.646,22.652,17.127,-1.83,-6.23,5.02,5.1],[3,61.971,18.923,21.087,19.199,4.16,-6.01,5.97,5.7],[4,50.368,21.961,10.589,7.735,1.5,-9.41,2.86,6.1],[5,8.748,24.309,27.624,15.815,-5.37,-4.5,3.81,6.7],[6,31.4,28.453,8.564,6.423,-2.87,-4.8,4.45,6.2],[7,74.678,30.387,9.669,7.182,5.35,-4.0,4.55,6.0],[8,71.271,33.702,25.322,13.191,7.1,-2.58,0.19,6.7],[9,6.63,36.464,10.221,7.666,-7.74,-2.68,4.31,6.7],[10,3.223,44.337,23.204,10.566,-9.08,-0.08,5.53,5.5],[11,85.451,45.304,9.392,6.975,6.35,-0.31,2.67,6.8],[12,13.444,52.141,8.656,6.423,-6.43,1.34,0.58,4.8],[13,68.785,53.108,27.532,13.95,6.81,2.47,5.79,5.6],[14,5.525,56.906,31.952,17.265,-7.35,4.76,1.81,5.8],[15,70.258,60.29,8.564,6.354,4.2,3.08,2.11,6.0],[16,52.026,61.188,22.928,16.92,3.86,7.68,5.43,6.2],[17,47.145,64.71,9.208,6.975,0.36,6.7,5.14,7.0],[18,0.0,67.956,10.221,10.428,-7.46,4.89,0.98,6.7],[19,25.967,67.956,9.484,7.39,-5.72,8.2,5.43,5.9],[20,0.0,78.177,6.077,5.456,-4.65,3.98,1.27,6.6],[21,66.39,93.992,8.103,6.008,1.74,5.46,1.71,4.7]],BLOB=[12.247, 26.105, 76.335, 48.273];
 var t0;try{t0=+sessionStorage.getItem('sc.fond.t0');if(!t0){t0=Date.now();sessionStorage.setItem('sc.fond.t0',t0)}}catch(e){t0=Date.now()}
 var el=document.createElement('div');el.className='fa';el.setAttribute('aria-hidden','true');
 var h='<div class="fa-s"><img class="fa-plate" src="assets/fond/plate.webp" alt="" decoding="async">';
 ITEMS.forEach(function(o){h+='<img class="fa-d" src="assets/fond/d'+(o[0]<10?'0':'')+o[0]+'.webp" alt="" decoding="async" style="left:'+o[1]+'%;top:'+o[2]+'%;width:'+o[3]+'%;height:'+o[4]+'%;--x:'+o[5]+';--y:'+o[6]+';animation-duration:'+o[8]+'s;animation-delay:-'+(((Date.now()-t0)/1000+o[7])%(o[8]*2)).toFixed(2)+'s">'});
 h+='<div class="fa-bw" style="left:'+BLOB[0]+'%;top:'+BLOB[1]+'%;width:'+BLOB[2]+'%;height:'+BLOB[3]+'%"><img class="fa-blob" src="assets/fond/blob.webp" alt="" decoding="async"><img class="fa-logo" src="assets/logo.svg" alt=""></div></div>';
 el.innerHTML=h;
 function put(){var s=document.documentElement.dataset;if(!s.fond)s.fond='app';document.body.prepend(el)}
 if(document.body)put();else document.addEventListener('DOMContentLoaded',put);
})();
