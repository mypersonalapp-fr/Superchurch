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
  let detail=$('dayDetail');if(!detail){detail=el('div',null,'day-detail');detail.id='dayDetail';mine.before(detail)}detail.replaceChildren();detail.hidden=true;let selected=null,allRows=[],rowsM=[],absM=[];
  function showDay(k){detail.replaceChildren();detail.hidden=!k;mine.hidden=!!k;if(!k)return;
   const head=el('h3',label(k));detail.append(head);
   const ab=absM.find(x=>k>=x.date_from&&k<=x.date_to);if(ab)detail.append(el('p','🌴 Tu es déclaré(e) absent(e) ce jour.','day-note'));
   const my=rowsM.filter(x=>x.service_date===k);
   if(my.length)for(const r of my){const c=el('div',null,r.teacher?'svc teach':'svc');const m=el('div',null,'svc-main');m.append(el('strong',slotName(r.slot)+' · '+r.group_code),el('small',(r.teacher?'📖 De service · tu enseignes':'De service')+(r.section?' · '+r.section:'')));c.append(m);detail.append(c)}
   else if(!ab)detail.append(el('p',parse(k).getDay()===0?'Tu n’es pas de service ce dimanche.':'Pas de service ce jour (les services sont le dimanche).'));
   const day=allRows.filter(x=>x.service_date===k);
   if(day.length){detail.append(el('h4','Tous les groupes'));for(const sl of ['morning','afternoon']){const l=day.filter(x=>x.slot===sl);if(!l.length)continue;const box=el('div',null,'plan-day');box.append(el('strong',slotName(sl)));const secs=new Map();for(const r of l){if(!secs.has(r.section))secs.set(r.section,[]);secs.get(r.section).push(r)}for(const [sec,ps] of secs){const line=el('p');line.append(el('strong',sec+' : '));ps.forEach((r,i)=>{if(i)line.append(document.createTextNode(', '));line.append(el('span',nice(r.first_name)+(r.role==='Responsable'?' 👩‍⚖️':r.role==='Aide'?' 🟣':'')+(r.teacher?' 📖':''),r.teacher?'person teacher':'person'))});box.append(line)}detail.append(box)}}
   const back=el('button','Voir tout le mois','admin-secondary');back.type='button';back.onclick=()=>{selected=null;$('calGrid').querySelectorAll('button').forEach(x=>x.classList.remove('sel'));showDay(null)};detail.append(back)}
  try{
   const rows=await request('/rest/v1/planning_services?select=service_date,slot,group_code,section,teacher&service_date=gte.'+start+'&service_date=lt.'+end+'&order=service_date','GET',null,token);
   let myAbs=[];try{const mid=document.body.dataset.memberId;if(mid)myAbs=await request('/rest/v1/absences?select=date_from,date_to,status&cancelled_at=is.null&member_id=eq.'+mid+'&date_to=gte.'+start+'&date_from=lt.'+end,'GET',null,token)}catch{}
   rowsM=rows;absM=myAbs;
   const grid=$('calGrid');grid.replaceChildren();
   if(grid){['L','M','M','J','V','S','D'].forEach(x=>grid.append(el('span',x,'h')));
    const lead=(month.getDay()+6)%7;for(let i=0;i<lead;i++)grid.append(el('span','','e'));
    const by=new Map(rows.map(r=>[r.service_date,r]));const today=iso(new Date());
    for(let d=1;d<=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();d++){
     const k=iso(new Date(month.getFullYear(),month.getMonth(),d));const r=by.get(k);
     const ab=myAbs.find(x=>k>=x.date_from&&k<=x.date_to);const b=el('button',String(d),(ab?(ab.status==='unjustified'?'ar':'ay'):r?(r.teacher?'t':'s'):'')+(k===today?' td':''));b.type='button';b.dataset.day=k;b.setAttribute('aria-label',label(k));b.onclick=()=>{selected=selected===k?null:k;grid.querySelectorAll('button').forEach(x=>x.classList.toggle('sel',x.dataset.day===selected));showDay(selected)};grid.append(b);}
    const lg=el('p',null,'sub');lg.style.gridColumn='1/-1';lg.textContent='Violet : de service · Rouge : de service et tu enseignes · Jaune : absence · Rouge rayé : absence injustifiée';grid.append(lg);}
   {const hc=$('homeCal'),now=new Date();
    if(hc&&iso(month)===iso(new Date(now.getFullYear(),now.getMonth(),1))){
     const strip=el('div',null,'hc-strip'),td=iso(now);
     for(let d=1;d<=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();d++){
      const dt=new Date(month.getFullYear(),month.getMonth(),d);if(dt.getDay()!==0)continue;
      const k=iso(dt),r=rows.find(x=>x.service_date===k),ab=myAbs.find(x=>k>=x.date_from&&k<=x.date_to);
      const cls=ab?(ab.status==='unjustified'?'ar':'ay'):r?(r.teacher?'t':'s'):'';
      const c=el('div',null,'hc-day '+cls+(k===td?' td':''));
      c.append(el('small','DIM'),el('b',String(d)),el('small',ab?'Absent':r?(r.teacher?'Enseigne':slotName(r.slot)):'—'));
      strip.append(c);
     }
     hc.replaceChildren(el('div',title.textContent,'hc-head'),strip);}}
   if(!rows.length){mine.replaceChildren(el('p','Aucun service publié pour ce mois.'));}
   else mine.replaceChildren(...rows.map(r=>{
    const d=parse(r.service_date);
    const c=el('div',null,r.teacher?'svc teach':'svc');
    const dt=el('div',null,'svc-date');dt.append(el('small',DAYS[d.getDay()].replace('.','')),el('b',String(d.getDate())),el('small',d.toLocaleDateString('fr-FR',{month:'short'}).replace('.','')));
    const m=el('div',null,'svc-main');m.append(el('strong',slotName(r.slot)+' · '+r.group_code),el('small',(r.teacher?'📖 De service · tu enseignes':'De service')+(r.section?' · '+r.section:'')));
    c.append(dt,m);return c;
   }));
   const all=await request('/rest/v1/rpc/planning_month','POST',{p_month:start},token);allRows=all;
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
 document.addEventListener('absences:changed',()=>render());
 await render();
 loadNext(request,token);
 await loadNotifications(request,token);
 const refresh=()=>loadNotifications(request,token).catch(()=>{});
 setInterval(refresh,45000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
}

async function loadNotifications(request,token){
 const list=$('notificationItems'),banner=$('notifBanner'),mark=$('markRead');
 try{
  const rows=await request('/rest/v1/notifications?select=id,title,body,created_at,read_at&order=created_at.desc&limit=30','GET',null,token);
  const unread=rows.filter(r=>!r.read_at);
  list.replaceChildren(...(rows.length?rows.map(r=>{
   const p=el('p',null,r.read_at?'notif':'notif unread');
   p.append(el('strong',(r.read_at?'':'● ')+r.title),document.createTextNode(r.body),el('small',new Date(r.created_at).toLocaleDateString('fr-FR',{day:'numeric',month:'long'})));return p;
  }):[el('p','Aucune notification.')]));
  banner.hidden=!unread.length;
  banner.textContent=unread.length?'🔔 '+unread.length+' nouvelle'+(unread.length>1?'s':'')+' notification'+(unread.length>1?'s':'')+' — touche pour voir':'';
  banner.onclick=()=>document.querySelector('[data-open=notifs]').click();
  const nc=$('notifCount'),tile=document.querySelector('[data-open=notifs]');tile.querySelector('.dot-new')?.remove();
  nc.textContent=unread.length?unread.length+' nouvelle'+(unread.length>1?'s':''):'Aucune nouvelle';
  if(unread.length){const b=el('span',String(unread.length),'dot-new');tile.append(b)}
  mark.hidden=!unread.length;
  mark.onclick=async()=>{
   mark.disabled=true;
   try{await request('/rest/v1/notifications?read_at=is.null','PATCH',{read_at:new Date().toISOString()},token);await loadNotifications(request,token)}catch{}
   mark.disabled=false;
  };
 }catch{list.replaceChildren(el('p','Notifications indisponibles pour le moment.'))}
}

async function loadNext(request,token){
 const box=$('nextService');if(!box)return;
 try{
  const rows=await request('/rest/v1/planning_services?select=service_date,slot,group_code,section,teacher&service_date=gte.'+iso(new Date())+'&order=service_date&limit=3','GET',null,token);
  box.replaceChildren(el('h3','À venir'));
  if(!rows.length){box.append(el('p','Aucun service à venir.'));return}
  rows.forEach(r=>{const d=parse(r.service_date);const c=el('div',null,r.teacher?'svc teach':'svc');
   const dt=el('div',null,'svc-date');dt.append(el('small',DAYS[d.getDay()].replace('.','')),el('b',String(d.getDate())),el('small',d.toLocaleDateString('fr-FR',{month:'short'}).replace('.','')));
   const m=el('div',null,'svc-main');m.append(el('strong',slotName(r.slot)+' · '+r.group_code),el('small',(r.teacher?'📖 Tu enseignes':'De service')+(r.section?' · '+r.section:'')));
   c.append(dt,m);box.append(c)});
 }catch{box.replaceChildren(el('h3','À venir'),el('p','Indisponible pour le moment.'))}
}
