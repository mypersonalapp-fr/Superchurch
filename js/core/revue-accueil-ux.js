// Demo only: short centered captions; preserve exact app entry points.
(function(){
 const p=new URLSearchParams(location.search),profile=p.get('profil')||'sarah';
 const key=profile==='admin'?(p.get('mode')==='admin'?'admin':'ashley'):profile==='sarah'?(p.get('effectif')==='1'?'mono-effectif':'mono'):profile==='andrea'&&p.get('effectif')==='1'?'andrea-effectif':profile;
 const stats=(view='home')=>'statistiques-carnet.html?profil='+encodeURIComponent(key)+'&domaine='+(view==='materiel'?'materiel':'effectifs')+(view==='effectifs'?'&vue=effectifs':'');
 const fix=()=>{
  const g=document.getElementById('group');if(profile==='afie'&&g?.textContent&&g.textContent!=='Responsable Superchurch · Démo')g.textContent='Responsable Superchurch · Démo';
  const s=document.querySelector('#statsTile small');if(s&&s.textContent!=='Enfants · Équipe')s.textContent='Enfants · Équipe';
  const c=document.getElementById('counterNote');if(c&&/bilans|allergie/i.test(c.textContent)&&c.textContent!=='Bilans · Fiches')c.textContent='Bilans · Fiches';
 };
 document.addEventListener('DOMContentLoaded',()=>{fix();const target=document.getElementById('memberArea');if(target)new MutationObserver(fix).observe(target,{childList:true,subtree:true,characterData:true});});
 document.addEventListener('click',e=>{const b=e.target.closest('button,a');if(!b)return;if(b.id==='statsTile'){e.preventDefault();e.stopImmediatePropagation();location.href=stats();return}if(b.closest('#supRoot')&&/^Statistiques$/i.test(b.querySelector('strong')?.textContent.trim()||b.textContent.trim())){e.preventDefault();e.stopImmediatePropagation();location.href=stats('materiel');return}if(b.closest('#adView')&&/^Statistiques$/i.test(b.querySelector('strong')?.textContent.trim()||b.textContent.trim())){e.preventDefault();e.stopImmediatePropagation();location.href=stats();return}if(b.closest('#cntRoot')&&/^Statistiques( des effectifs)?$/i.test(b.querySelector('strong')?.textContent.trim()||b.textContent.trim())){e.preventDefault();e.stopImmediatePropagation();location.href=stats('effectifs')}},true);
})();
