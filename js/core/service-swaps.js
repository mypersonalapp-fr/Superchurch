// SC-SWAP-001. Espace moniteur commun, décisions et périmètre contrôlés par les RPC.
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!=null)x.textContent=txt;if(cls)x.className=cls;return x};
const button=(txt,fn,cls='sc-swap-btn')=>{const b=el('button',txt,cls);b.type='button';b.onclick=fn;return b};
const todayParis=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const dateLabel=d=>d?d.split('-').reverse().join('/'):'—';
const slotLabel=s=>s==='afternoon'?'Après-midi':'Matin';
const statusLabels={pending_recipient:'En attente du mono sollicité',pending_group:'En attente du responsable',pending_head:'En attente de la validation finale',approved:'Échange validé',refused:'Échange refusé',cancelled:'Demande annulée',obsolete:'Service devenu indisponible'};
const pending=s=>s.startsWith('pending_');
function serviceLine(s,name,caption){
 const c=el('div',null,'sc-swap-service');const d=el('div',null,'sc-swap-date');d.append(el('small',dateLabel(s.service_date).slice(3)),el('strong',s.service_date.slice(8)));const text=el('div');text.append(el('strong',name||caption),el('small',slotLabel(s.slot)+' · '+(s.section||s.group_code)+(s.teacher?' · Enseignement':'')+(s.counter?' · Effectif':'')));
 c.append(d,text);return c;
}
export function initServiceSwap(request,token,member,onChanged){
 const view=document.getElementById('view-planning'),grid=document.getElementById('calGrid');
 if(!view||!grid)return {setOwn(){}};
 const bar=el('div',null,'sc-swap-bar');grid.after(bar);
 const panel=el('div',null,'sc-swap-panel');panel.hidden=true;view.append(panel);
 let own=[],busy=false,seq=0,current='list',rows=[];
 const rpc=(name,data={})=>request('/rest/v1/rpc/'+name,'POST',data,token);
 const show=(mode)=>{current=mode;panel.hidden=false;view.classList.add('sc-swap-open');window.scrollTo(0,0)};
 const hide=()=>{seq++;panel.hidden=true;view.classList.remove('sc-swap-open');current='list';window.scrollTo(0,0)};
 // The existing Accueil back button returns to the calendar first.
 const back=view.querySelector('.mono-back');back?.addEventListener('click',e=>{if(view.classList.contains('sc-swap-open')){e.preventDefault();e.stopImmediatePropagation();hide()}},true);
 function base(title){panel.replaceChildren(el('h2',title));return panel}
 function setOwn(serviceRows,date){
  own=(serviceRows||[]).filter(s=>s.id&&s.member_id===member.id&&s.service_date===date&&date>=todayParis());
  bar.replaceChildren(button('⇄ Mes échanges',()=>list(),'sc-swap-btn secondary'));
  for(const s of own)bar.append(button('⇄ Échanger mon service'+(own.length>1?' · '+slotLabel(s.slot):''),()=>form(s)));
 }
 function error(text){panel.append(el('p',text,'sc-swap-error'))}
 function ordered(r){return [r.own_service,r.other_service]}
 function card(r){
  const c=el('article',null,'sc-swap-card');c.append(el('span',statusLabels[r.state]||'Demande indisponible','sc-swap-status '+(r.state==='approved'?'ok':pending(r.state)?'wait':'bad')));
  const stages=['Demande','Mono','Responsable',r.final_label||'Afie'], step={pending_recipient:1,pending_group:2,pending_head:3,approved:4}[r.state]??-1;
  const p=el('div',null,'sc-swap-progress');stages.forEach((s,i)=>{const x=el('div',null,i<step?'done':i===step?'active':'');x.append(el('span',i<step?'✓':String(i+1)),el('small',s));p.append(x)});c.append(p);
  const [a,b]=ordered(r);c.append(serviceLine(a,r.requester_name,'Service à échanger'),serviceLine(b,r.recipient_name,'Service proposé'));
  if(r.state==='approved')c.append(el('p','Planning actualisé. Les deux monos sont informés.','sc-swap-note'));
  else if(!pending(r.state))c.append(el('p','Le planning n’a pas été modifié par cette demande.','sc-swap-note'));
  if(r.can_decide){
   const actions=el('div',null,'sc-swap-actions');actions.append(button(r.state==='pending_recipient'?'Accepter':'Valider',()=>decide(r,'accept'),'sc-swap-btn positive'),button('Refuser',()=>decide(r,'refuse'),'sc-swap-btn danger'));c.append(actions)
  }
  if(r.can_cancel)c.append(button('Annuler ma demande',()=>decide(r,'cancel'),'sc-swap-btn secondary'));
  return c;
 }
 async function list(){
  show('list');const k=++seq;base('Mes échanges');panel.append(el('p','Chargement…','sc-swap-note'));
  try{
   const data=await rpc('sc_swap_list');if(k!==seq)return;
   rows=Array.isArray(data)?data:[];renderList('pending');
  }catch{if(k!==seq)return;base('Mes échanges');error('Les échanges sont indisponibles pour le moment.');panel.append(button('Réessayer',list,'sc-swap-btn secondary'))}
 }
 function renderList(filter){
  base('Mes échanges');
  const tabs=el('div',null,'sc-swap-actions');for(const [f,t] of [['pending','En cours'],['history','Historique']]){const n=rows.filter(r=>pending(r.state)===(f==='pending')).length;const b=button(t+' · '+n,()=>renderList(f),f===filter?'sc-swap-btn':'sc-swap-btn secondary');b.setAttribute('aria-pressed',String(f===filter));tabs.append(b)}panel.append(tabs);
  const selected=rows.filter(r=>pending(r.state)===(filter==='pending'));
  if(!selected.length){const c=el('article',null,'sc-swap-card');c.append(el('p',filter==='pending'?'Aucune demande en cours.':'Aucun échange terminé.','sc-swap-note'));panel.append(c);return;}
  // Cards open one detail page at a time: no wall of long forms.
  const cards=el('div',null,'sc-swap-list');
  for(const r of selected){const c=button('',()=>detail(r,filter),'sc-swap-key');c.append(el('strong',r.requester_name+' ⇄ '+r.recipient_name),el('small',dateLabel(r.own_service.service_date)+' ↔ '+dateLabel(r.other_service.service_date)),el('span',statusLabels[r.state]||r.state,'sc-swap-status '+(r.state==='approved'?'ok':pending(r.state)?'wait':'bad')));cards.append(c)}panel.append(cards)
 }
 function detail(r,filter){base('Échange de services');panel.append(button('‹ Mes échanges',()=>renderList(filter),'sc-swap-btn secondary'),card(r))}
 async function decide(r,action){
  if(busy)return;const verb=action==='cancel'?'Annuler':action==='refuse'?'Refuser':r.state==='pending_recipient'?'Accepter':'Valider';
  if(!window.confirm(verb+' cette demande ?'))return;
  busy=true;panel.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{const response=await rpc('sc_swap_action',{p_id:r.id,p_action:action});await onChanged();await list();if(response?.state&&!pending(response.state))renderList('history')}
  catch{error('Impossible d’enregistrer la décision. Actualise la demande et réessaie.');panel.querySelectorAll('button').forEach(b=>b.disabled=false)}
  finally{busy=false}
 }
 async function form(service){
  show('form');const k=++seq;base('Échanger mon service');panel.append(serviceLine(service,member.first_name,'Ton service actuel'),el('p','Recherche des services compatibles…','sc-swap-note'));
  try{
   const candidates=await rpc('sc_swap_candidates',{p_service:service.id});if(k!==seq)return;
   base('Échanger mon service');
   const c=el('article',null,'sc-swap-card');c.append(el('h3','Ton service actuel'),serviceLine(service,member.first_name,'Ton service actuel'));
   if(!Array.isArray(candidates)||!candidates.length){c.append(el('p','Aucun service compatible pour cette date, ou un échange est déjà en cours.','sc-swap-note'),button('Mes échanges',list,'sc-swap-btn secondary'));panel.append(c);return}
   const label=el('label','Service proposé','sc-swap-label'),select=el('select');select.setAttribute('aria-label','Choisir le service proposé');
   candidates.forEach(x=>{const o=el('option',x.name+' · '+dateLabel(x.service_date)+' · '+slotLabel(x.slot));o.value=x.id;select.append(o)});label.append(select);const preview=el('div');const showPreview=()=>{const item=candidates.find(x=>x.id===select.value);preview.replaceChildren(serviceLine(item,item.name,'Service proposé'))};select.onchange=showPreview;showPreview();
   const send=button('Envoyer la demande',async()=>{
    if(busy||!select.value)return;if(!window.confirm('Envoyer cette demande d’échange ? Le planning reste inchangé jusqu’à la validation finale.'))return;
    busy=true;send.disabled=true;
    try{await rpc('sc_swap_request',{p_own:service.id,p_other:select.value});await onChanged();await list()}
    catch{error('La demande n’a pas été envoyée. Vérifie que le service est toujours disponible.');send.disabled=false}finally{busy=false}
   });
   c.append(label,preview,el('p','Le mono sollicité reçoit la demande. Le responsable du groupe et Afie sont informés.','sc-swap-note'),send);panel.append(c)
  }catch{if(k!==seq)return;base('Échanger mon service');error('Le service est indisponible pour le moment.');panel.append(button('‹ Calendrier',hide,'sc-swap-btn secondary'))}
 }
 setOwn([],null);return {setOwn,hide};
}

