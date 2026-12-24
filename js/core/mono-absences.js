import {askSheet} from './sheet.js';
// Absences : déclaration immédiate (type + période), statut calculé, historique repliable.
// Le statut (annoncée / injustifiée) et les notifications sont décidés par Supabase, jamais par l'écran.
const $=id=>document.getElementById(id);
const TYPES=['Vacances','Maladie','Indisponibilité','Imprévu'];
const MONTHS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const el=(t,text,cls)=>{const e=document.createElement(t);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const parisToday=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const toD=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(Date.UTC(y,m-1,d))};
const diff=(a,b)=>Math.round((toD(a)-toD(b))/86400000);
const SM=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
const short=s=>{const d=toD(s);return d.getUTCDate()+' '+SM[d.getUTCMonth()]};
const iso=(y,m,d)=>y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
const sundays=(a,b)=>{let n=0;for(let d=toD(a);d<=toD(b);d=new Date(d.getTime()+86400000))if(d.getUTCDay()===0)n++;return n};
export function initAbsences({API,KEY,getToken,memberId}){
 const root=$('absRoot');if(!root)return;
 async function call(path,method='GET',body){
  const r=await fetch(API+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()},...(body?{body:JSON.stringify(body)}:{})});
  const raw=await r.text();let d=null;try{d=raw?JSON.parse(raw):null}catch{}
  if(!r.ok)throw Error(d?.message||'Erreur '+r.status);return d;
 }
 const S={type:null,from:null,to:null,open:null,off:0,hist:true,rows:[]};
 const today=parisToday();
 function status(){
  if(!S.type||!S.from||!S.to)return null;
  const lead=diff(S.from,today);return {lead,bad:lead<=7&&S.type!=='Maladie'};
 }
 function field(label,value,onclick){
  const w=el('div',null,'abs-f');w.append(el('div',label,'abs-l'));
  const b=el('button',value,'abs-btn');b.type='button';b.onclick=onclick;w.append(b);return w;
 }
 function drawCal(){
  const base=new Date(Date.UTC(+today.slice(0,4),+today.slice(5,7)-1+S.off,1));
  const y=base.getUTCFullYear(),m=base.getUTCMonth(),lead=(base.getUTCDay()+6)%7,nd=new Date(Date.UTC(y,m+1,0)).getUTCDate();
  const box=el('div',null,'abs-cal');
  const nav=el('div',null,'abs-nav');
  const p=el('button','‹','abs-round');p.type='button';p.setAttribute('aria-label','Mois précédent');p.disabled=S.off<=0;p.onclick=()=>{S.off--;draw()};
  const n=el('button','›','abs-round');n.type='button';n.setAttribute('aria-label','Mois suivant');n.onclick=()=>{S.off++;draw()};
  nav.append(p,el('strong',MONTHS[m]+' '+y),n);box.append(nav);
  const g=el('div',null,'abs-grid');
  ['L','M','M','J','V','S','D'].forEach(x=>g.append(el('span',x,'abs-h')));
  for(let i=0;i<lead;i++)g.append(el('span'));
  for(let d=1;d<=nd;d++){
   const k=iso(y,m,d);const b=el('button',String(d),'abs-d');b.type='button';
   if(k<today){b.disabled=true;b.classList.add('past')}
   else{
    if(k===S.from||k===S.to)b.classList.add('end');
    else if(S.from&&S.to&&k>S.from&&k<S.to)b.classList.add('mid');
    if(diff(k,today)<=7)b.classList.add('soon');
    b.onclick=()=>{
     if(!S.from||(S.from&&S.to)){S.from=k;S.to=null}
     else if(k<S.from){S.from=k}
     else{S.to=k;S.open=null}
     draw();
    };
   }
   if(k===today)b.classList.add('today');
   g.append(b);
  }
  box.append(g,el('p','Touche le premier jour, puis le dernier (deux fois le même jour pour une seule journée). Pointillés rouges : moins de 7 jours.','abs-hint'));
  return box;
 }
 async function reload(){
  try{S.rows=await call('/rest/v1/absences?select=id,kind,date_from,date_to,declared_at,lead_days,status,cancelled_at&member_id=eq.'+memberId+'&order=declared_at.desc&limit=50')}catch{S.rows=null}
  draw();
 }
 let flash=null;
 function histList(){
  const box=el('div',null,'abs-hist');
  if(S.rows===null){box.append(el('p','Historique indisponible pour le moment.'));return box}
  if(!S.rows.length){box.append(el('p','Aucune absence enregistrée.'));return box}
  for(const r of S.rows){
   const bad=r.status==='unjustified';
   const row=el('div',null,'abs-row'+(r.cancelled_at?' ro':bad?' rr':' ry'));
   const top=el('div',null,'abs-top');
   top.append(el('strong',r.kind+' · '+(r.date_from===r.date_to?short(r.date_from):short(r.date_from)+' → '+short(r.date_to))),el('span',r.cancelled_at?'Supprimée':bad?'Injustifiée':'Normale','abs-chip'));
   const dec=new Date(r.declared_at).toLocaleDateString('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'});
   const lead=r.lead_days===0?'le jour même':r.lead_days===1?'la veille':r.lead_days+' jours avant';
   row.append(top,el('small','Déclarée le '+dec+' · '+lead));
   if(!r.cancelled_at&&r.date_from>=today){
    const c=el('button','Supprimer ma demande','abs-cancel');c.type='button';
    c.onclick=async()=>{if(!await askSheet('Supprimer cette demande d\'absence ?'))return;c.disabled=true;try{await call('/rest/v1/rpc/cancel_absence','POST',{p_id:r.id});flash='Demande supprimée.';document.dispatchEvent(new Event('absences:changed'));await reload()}catch(e){flash='Non supprimée : '+e.message;draw()}};
    row.append(c);
   }
   box.append(row);
  }
  return box;
 }
 function draw(){
  const st=status();
  const card=el('div',null,'mono-card abs-card');
  // type
  const tf=field("Type d'événement",S.type||'Choisir un événement',()=>{S.open=S.open==='type'?null:'type';draw()});
  if(S.open==='type'){const l=el('div',null,'abs-list');TYPES.forEach(t=>{const b=el('button',t,t===S.type?'sel':'');b.type='button';b.onclick=()=>{S.type=t;S.open=null;draw()};l.append(b)});tf.append(l)}
  card.append(tf);
  const two=el('div',null,'abs-two');
  const tog=()=>{S.open=S.open==='cal'?null:'cal';draw()};
  two.append(field('Du',S.from?short(S.from):'Début',tog),field('Au',S.to?short(S.to):'Fin',tog));
  card.append(two);
  if(S.open==='cal')card.append(drawCal());
  const go=el('button','Déclarer l\'absence','abs-go');go.type='button';go.disabled=!st;
  go.onclick=async()=>{
   go.disabled=true;
   try{
    const res=await call('/rest/v1/rpc/declare_absence','POST',{p_kind:S.type,p_from:S.from,p_to:S.to,p_reason:null});
    flash='✓ Absence enregistrée ('+(res.status==='unjustified'?'injustifiée':'normale')+'). '+res.notified+' personne(s) prévenue(s)'+(res.services?' · '+res.services+' service(s) à remplacer':'')+'.';
    S.type=null;S.from=null;S.to=null;S.open=null;document.dispatchEvent(new Event('absences:changed'));await reload();
   }catch(e){flash='Non enregistrée : '+e.message;draw()}
  };
  card.append(go);
  const parts=[card];
  if(flash){parts.push(el('p',flash,'ad-msg'))}
  if(st){
   const n=sundays(S.from,S.to);
   const box=el('div',null,'abs-status '+(st.bad?'sr':'sy'));
   box.append(el('strong',st.bad?'Absence injustifiée':'Absence normale · '+S.type));
   box.append(el('div',S.type+' · du '+short(S.from)+' au '+short(S.to)+' · '+n+(n>1?' services possibles':' service possible')));
   box.append(el('small','Saisie aujourd\'hui ('+short(today)+'), '+(st.lead===0?'le jour même':st.lead===1?'la veille':st.lead+' jours avant')+' ton premier jour. Visible sur le planning. Prévenus : ton responsable, Afie, Charlène, Ashley.'));
   parts.push(box);
  }else parts.push(el('p','Choisis un type et une période : le statut de ton absence s\'affiche ici.','abs-empty'));
  const hc=el('div',null,'mono-card abs-card');
  const hb=el('button',null,'abs-htoggle');hb.type='button';
  hb.append(el('span','Historique ('+(S.rows?S.rows.length:0)+')'),el('small',S.hist?'Masquer ▴':'Afficher ▾'));
  hb.onclick=()=>{S.hist=!S.hist;draw()};
  hc.append(hb);if(S.hist)hc.append(histList());
  parts.push(hc);
  root.replaceChildren(...parts);
 }
 document.querySelector('[data-open=absences]').addEventListener('click',()=>{flash=null;reload()});
 draw();
}
