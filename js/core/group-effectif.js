/* SC-EFF-RIGHTS-03: read-only aggregate, no child records in the browser. */
export function mountGroupEffectif(root,rpc,onBack){
 const el=(t,v,c)=>{const a=document.createElement(t);if(v!=null)a.textContent=v;if(c)a.className=c;return a};
 const btn=(v,fn,cls='eff-group-btn')=>{let b=el('button',v,cls);b.type='button';b.onclick=fn;return b};
 const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
 let m=today().slice(0,7),rows=[],page=0,busy=false,msg='',requestId=0;
 const wrapper=el('section',null,'eff-group-read');root.replaceChildren(wrapper);
 const lab=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'short'});
 const shift=n=>{let [y,mo]=m.split('-').map(Number);let a=new Date(Date.UTC(y,mo-1+n,15));m=a.toISOString().slice(0,7);page=0;msg='';load()};
 async function load(){let id=++requestId;busy=true;draw();try{let x=await rpc('sc_group_effectif_list',{p_month:m+'-01'});if(id!==requestId)return;if(!Array.isArray(x))throw Error('Données indisponibles');rows=x}catch(e){if(id===requestId){rows=[];msg=e.message||'Consultation indisponible'}}finally{if(id===requestId){busy=false;draw()}}}
 function draw(){
  wrapper.replaceChildren(btn('‹ Effectif',onBack,'eff-group-btn eff-group-back'),el('h3','Effectifs de mon groupe','eff-group-title'));
  const nav=el('div',null,'eff-group-nav'),month=el('strong',new Date(m+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'}));let next=btn('›',()=>shift(1));next.disabled=m>=today().slice(0,7);nav.append(btn('‹',()=>shift(-1)),month,next);wrapper.append(nav);
  if(msg)wrapper.append(el('p',msg,'eff-group-note'));if(busy){wrapper.append(el('p','Chargement…','eff-group-note'));return}
  if(!rows.length){wrapper.append(el('p','Aucun service publié pour ce mois.','eff-group-note'));return}
  const sizes=window.innerHeight<690?1:2;page=Math.min(page,Math.max(0,Math.ceil(rows.length/sizes)-1));
  for(let r of rows.slice(page*sizes,page*sizes+sizes)){
   const box=el('article',null,'eff-group-card');box.append(el('strong',lab(r.service_date)+' · '+(r.slot==='morning'?'Matin':'Après-midi')));
   if(r.submitted){const g=el('div',null,'eff-group-kpis');for(let [n,t] of [[r.attendance,'Présents'],[r.girls,'Filles'],[r.boys,'Garçons']]){let c=el('div');c.append(el('b',String(n)),el('small',t));g.append(c)}box.append(g);if(r.incomplete_origin)box.append(el('small','Origine de certaines présences inconnue : total partiel.'))}
   else{box.append(el('small',r.can_remind?'Bilan en attente':'Bilan non transmis'));if(r.escalated_at)box.append(el('small','Direction alertée'));else if(r.first_at)box.append(el('small','Relance envoyée · délai de 24 h'));else if(r.can_remind)box.append(btn('🔔 Relancer',async()=>{if(!confirm('Envoyer le rappel au moniteur chargé de l’effectif, à Afie et à l’administration ?'))return;busy=true;draw();try{let x=await rpc('sc_group_effectif_remind',{p_date:r.service_date,p_slot:r.slot,p_section:r.section});msg=x.created?'Rappel envoyé.':'Un rappel a déjà été envoyé.';await load()}catch(e){msg=e.message;busy=false;draw()}}))}
   wrapper.append(box);
  }
  if(rows.length>sizes){const nav=el('div',null,'eff-group-nav');const previous=btn('‹',()=>{page--;draw()}),next=btn('›',()=>{page++;draw()});previous.disabled=page===0;next.disabled=(page+1)*sizes>=rows.length;nav.append(previous,el('small',(page+1)+' / '+Math.ceil(rows.length/sizes)),next);wrapper.append(nav)}
  wrapper.append(el('p','Consultation uniquement · aucun nom ni fiche individuelle.','eff-group-note'))
 }
 load();
}
