// Planning publié et notifications du moniteur connecté (lecture seule, droits vérifiés par Supabase).
const $=id=>document.getElementById(id);
const DAYS=['Dim.','Lun.','Mar.','Mer.','Jeu.','Ven.','Sam.'];
const parse=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const label=s=>{const d=parse(s);return DAYS[d.getDay()]+' '+String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')};
const slotName=s=>s==='afternoon'?'Après-midi':'Matin';
const nice=v=>String(v??'').toLocaleLowerCase('fr-FR').replace(/(^|[\s\-’'])(\p{L})/gu,(_,a,c)=>a+c.toLocaleUpperCase('fr-FR'));
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};

export async function loadMemberPlanning(request,token){
 let month=new Date();month=new Date(month.getFullYear(),month.getMonth(),1);
 const mine=$('myServices'),full=$('fullPlanning'),title=$('planningMonth');
 async function render(){
  title.textContent=month.toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  const start=iso(month),end=iso(new Date(month.getFullYear(),month.getMonth()+1,1));
  mine.replaceChildren(el('p','Chargement…'));full.replaceChildren();
  try{
   const rows=await request('/rest/v1/planning_services?select=service_date,slot,group_code,section,teacher&service_date=gte.'+start+'&service_date=lt.'+end+'&order=service_date','GET',null,token);
   if(!rows.length){mine.replaceChildren(el('p','Aucun service publié pour ce mois.'));}
   else mine.replaceChildren(...rows.map(r=>{
    const p=el('p',null,r.teacher?'service-teacher':'service');
    p.append(el('strong',label(r.service_date)),document.createTextNode(' · '+slotName(r.slot)+' · '+r.group_code+' ('+r.section+')'));
    if(r.teacher)p.append(el('span',' 📖 Tu enseignes','teacher-flag'));
    return p;
   }));
   const all=await request('/rest/v1/rpc/planning_month','POST',{p_month:start},token);
   const byDate=new Map();
   for(const r of all){const k=r.service_date+'|'+r.slot;if(!byDate.has(k))byDate.set(k,[]);byDate.get(k).push(r)}
   for(const [k,list] of byDate){
    const [d,slot]=k.split('|');const box=el('details',null,'plan-day');box.append(el('summary',label(d)+' · '+slotName(slot)));
    const sections=new Map();for(const r of list){if(!sections.has(r.section))sections.set(r.section,[]);sections.get(r.section).push(r)}
    for(const [sec,people] of sections){
     const line=el('p');line.append(el('strong',sec+' : '));
     people.forEach((r,i)=>{const s=el('span',nice(r.first_name)+(r.role==='Responsable'?' 👩‍⚖️':r.role==='Aide'?' 🟣':'')+(r.teacher?' 📖':''),r.teacher?'person teacher':'person');if(i)line.append(document.createTextNode(', '));line.append(s)});
     box.append(line);
    }
    full.append(box);
   }
  }catch{mine.replaceChildren(el('p','Planning indisponible pour le moment.'));}
 }
 $('planningPrev').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);render()};
 $('planningNext').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);render()};
 await render();
 await loadNotifications(request,token);
}

async function loadNotifications(request,token){
 const list=$('notificationItems'),banner=$('notifBanner'),mark=$('markRead');
 try{
  const rows=await request('/rest/v1/notifications?select=id,title,body,created_at,read_at&order=created_at.desc&limit=30','GET',null,token);
  const unread=rows.filter(r=>!r.read_at);
  list.replaceChildren(...(rows.length?rows.map(r=>{
   const p=el('p',null,r.read_at?'notif':'notif unread');
   p.append(el('strong',(r.read_at?'':'● ')+r.title),el('br'),document.createTextNode(r.body));return p;
  }):[el('p','Aucune notification.')]));
  banner.hidden=!unread.length;
  banner.textContent=unread.length?'🔔 '+unread.length+' nouvelle'+(unread.length>1?'s':'')+' notification'+(unread.length>1?'s':'')+' — touche pour voir':'';
  banner.onclick=()=>$('notifCard').scrollIntoView({behavior:'smooth'});
  mark.hidden=!unread.length;
  mark.onclick=async()=>{
   mark.disabled=true;
   try{await request('/rest/v1/notifications?read_at=is.null','PATCH',{read_at:new Date().toISOString()},token);await loadNotifications(request,token)}catch{}
   mark.disabled=false;
  };
 }catch{list.replaceChildren(el('p','Notifications indisponibles pour le moment.'))}
}
