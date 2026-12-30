import {askSheet} from './sheet.js';
// Aggregate, group-scoped view; server enforces group membership. No child names or medical data.
const day=(d)=>new Date(d+'T12:00:00Z').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const make=(tag,label,cls)=>{const e=document.createElement(tag);if(label!==null)e.textContent=label;if(cls)e.className=cls;return e};
const button=(label,fn,cls='ad-btn ghost')=>{const b=make('button',label,cls);b.type='button';b.onclick=fn;return b};
export function renderGroupEffectifs(root,{request,getToken,onBack,group}){
 let month=new Date();month=new Date(Date.UTC(month.getFullYear(),month.getMonth(),1));let seq=0,closed=false,selectedDate=null;
 const heading=make('div',null,'st-head sc-gf-head');const back=button('‹',()=>{closed=true;seq++;onBack()},'st-back');back.setAttribute('aria-label','Retour aux équipes');heading.append(back,make('h3','Effectifs de mon groupe'));
 const nav=make('div',null,'plan-nav');const label=make('strong','');const shift=n=>{month.setUTCMonth(month.getUTCMonth()+n);load()};nav.append(button('‹',()=>shift(-1),'admin-secondary'),label,button('›',()=>shift(1),'admin-secondary'));
 const info=make('p','Groupe '+group+' · Consultation et relances uniquement.','ad-hint'),dates=make('div',null,'sc-gf-dates'),body=make('div',null,'sc-gf-cards');root.replaceChildren(heading,nav,info,dates,body);
 async function load(){const rev=++seq;label.textContent=month.toLocaleDateString('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'});body.replaceChildren(make('p','Chargement…'));try{
 const rows=await request('/rest/v1/rpc/sc_group_effectif_list','POST',{p_month:month.toISOString().slice(0,10)},getToken());if(closed||rev!==seq)return;if(!Array.isArray(rows))throw Error('Données indisponibles');body.replaceChildren();dates.replaceChildren();if(!rows.length){body.append(make('p','Aucun service pour ton groupe.','eff-empty'));return;}const available=[...new Set(rows.map(r=>r.service_date))].sort();if(!available.includes(selectedDate))selectedDate=available[available.length-1];const draw=()=>{dates.replaceChildren();body.replaceChildren();for(const d of available){const btn=button(d.slice(8)+'/'+d.slice(5,7),()=>{selectedDate=d;draw()},'admin-secondary sc-gf-date');btn.setAttribute('aria-label',day(d));btn.setAttribute('aria-pressed',String(d===selectedDate));dates.append(btn)};
 for(const row of rows.filter(r=>r.service_date===selectedDate)){const c=make('article',null,'sc-gf-card '+(row.submitted?'sc-gf-received':'sc-gf-pending'));c.append(make('h3',row.slot==='morning'?'☀️ Matin':'🌤️ Après-midi'),make('p',row.section));
 if(row.submitted){c.append(make('strong','Bilan transmis'),make('p',row.attendance+' présents · '+row.girls+' filles · '+row.boys+' garçons'));if(row.incomplete_origin)c.append(make('small','Origine de certaines présences à confirmer.'));}
 else {c.append(make('strong',row.can_remind?'Effectif manquant':'En attente de transmission'));if(row.first_at)c.append(make('small','Relance envoyée'+(row.escalated_at?' · Direction alertée':'')));else if(row.can_remind){const b=button('🔔 Relancer',async()=>{if(!await askSheet('Relancer le moniteur chargé de cet effectif ?'))return;b.disabled=true;try{await request('/rest/v1/rpc/sc_group_effectif_remind','POST',{p_date:row.service_date,p_slot:row.slot,p_section:row.section},getToken());await load()}catch(e){b.disabled=false;c.append(make('p',e.message||'Relance indisponible.','ad-msg'))}},'ad-btn');c.append(b)}}
 body.append(c)}};draw();
 }catch(e){if(!closed&&rev===seq)body.replaceChildren(make('p',e.message||'Effectifs indisponibles.','ad-msg'))}}
 load();
}
