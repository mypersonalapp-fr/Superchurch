// Réception des absences : responsables, direction et personnes habilitées. Les droits sont vérifiés par Supabase.
const $=id=>document.getElementById(id);
const el=(t,text,cls)=>{const e=document.createElement(t);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const GN={BBZ:'BabyKidz',SK1:'SuperKids 1','SK2/CK':'SuperKids 2 / Champions','TTF/TTG':'TopTeens',Superchurch:'Direction'};
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const SM=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
const short=s=>{const [y,m,d]=s.split('-').map(Number);return d+' '+SM[m-1]};
const FILTERS=[['all','Toutes'],['bad','Injustifiées'],['ok','Normales'],['next','À venir']];
export function initReceived({API,KEY,getToken}){
 const root=$('recvRoot');if(!root)return;
 let rows=null,filter='all',err=false;
 async function load(){
  rows=null;err=false;draw();
  try{
   const r=await fetch(API+'/rest/v1/rpc/absences_received',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()},body:'{}'});
   if(!r.ok)throw Error();rows=await r.json();
  }catch{err=true}
  draw();
 }
 function card(r){
  const bad=r.status==='unjustified',off=!!r.cancelled_at;
  const c=el('article',null,'recv '+(off?'ro':bad?'rr':'ry'));
  const top=el('div',null,'abs-top');
  top.append(el('strong',r.first_name+' · '+(GN[r.group_code]||r.group_code)),el('span',off?'Supprimée':bad?'Injustifiée':'Normale','abs-chip'));
  c.append(top,el('div',r.kind+' · '+(r.date_from===r.date_to?short(r.date_from):'du '+short(r.date_from)+' au '+short(r.date_to)),'recv-main'));
  const dec=new Date(r.declared_at).toLocaleDateString('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'});
  c.append(el('small','Déclarée le '+dec+' · '+(r.lead_days===0?'le jour même':r.lead_days===1?'la veille':r.lead_days+' jours avant')));
  if(!off){
   if(r.services.length){
    const s=el('div',null,'recv-svc');s.append(el('b',r.services.length+(r.services.length>1?' services à remplacer':' service à remplacer')));
    r.services.forEach(x=>s.append(el('span',short(x.date)+' · '+(x.slot==='afternoon'?'Après-midi':'Matin')+' · '+x.group+(x.section?' · '+x.section:''))));
    c.append(s);
   }else c.append(el('small','Aucun service publié sur ces dates.'));
  }
  return c;
 }
 function draw(){
  const bar=el('div',null,'recv-bar');
  FILTERS.forEach(([k,t])=>{const b=el('button',t,'recv-f'+(k===filter?' on':''));b.type='button';b.onclick=()=>{filter=k;draw()};bar.append(b)});
  const list=el('div',null,'recv-list');
  if(err)list.append(el('p','Réception indisponible pour le moment.'));
  else if(rows===null)list.append(el('p','Chargement…'));
  else{
   const t=today();
   const f=rows.filter(r=>filter==='all'||(filter==='bad'&&r.status==='unjustified'&&!r.cancelled_at)||(filter==='ok'&&r.status==='announced'&&!r.cancelled_at)||(filter==='next'&&!r.cancelled_at&&r.date_to>=t));
   if(!f.length)list.append(el('p','Aucune absence.'));
   f.forEach(r=>list.append(card(r)));
  }
  root.replaceChildren(bar,list);
 }
 document.querySelectorAll('[data-open=received]').forEach(b=>b.addEventListener('click',load));
 document.addEventListener('absences:changed',()=>{if(!$('view-received').hidden)load()});
 draw();
}
