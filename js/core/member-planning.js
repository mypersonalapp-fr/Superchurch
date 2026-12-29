import {initServiceSwap} from './service-swaps.js?v=sc-swap-1';
// Planning publié et notifications du moniteur connecté (lecture seule, droits vérifiés par Supabase).
const $=id=>document.getElementById(id);
const DAYS=['Dim.','Lun.','Mar.','Mer.','Jeu.','Ven.','Sam.'];
const parse=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const label=s=>{const d=parse(s);return DAYS[d.getDay()]+' '+String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')};
const slotName=s=>s==='afternoon'?'Après-midi':'Matin';
const nice=v=>String(v??'').toLocaleLowerCase('fr-FR').replace(/(^|[\s\-’'])(\p{L})/gu,(_,a,c)=>a+c.toLocaleUpperCase('fr-FR'));
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};

export async function loadMemberPlanning(request,token,member={}){
 let selectedDate=null,selectedMode='teams',selectedSlot='morning';let month=new Date();month=new Date(month.getFullYear(),month.getMonth(),1);
 const mine=$('myServices'),full=$('fullPlanning'),title=$('planningMonth');
 const swap=initServiceSwap(request,token,member,async()=>{await render();await loadNext(request,token);await loadNotifications(request,token)});
 async function render(){
  swap.setOwn([],null);
  title.textContent=month.toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  const start=iso(month),end=iso(new Date(month.getFullYear(),month.getMonth()+1,1));
  mine.replaceChildren(el('p','Chargement…'));full.replaceChildren();
  let detail=$('dayDetail');if(!detail){detail=el('div',null,'day-detail');detail.id='dayDetail';mine.before(detail)}detail.replaceChildren();detail.hidden=true;let selected=null,allRows=[],rowsM=[],absM=[];
  let mode="teams",loaded=false,testItems=[],testTeams=[];
  const tabs=el('div',null,'mp-tabs');
  const teamTab=el('button','👥 Équipes du jour'),myTab=el('button','👤 Mon service');
  for(const b of [teamTab,myTab])b.type='button';
  tabs.append(teamTab);tabs.style.gridTemplateColumns="1fr";
  const groupMeta=sec=>{const t=String(sec||'').toUpperCase();return t.includes('BAB')||t.includes('BBZ')?['🍼','#fff0b5']:t.includes('SK1')?['🚀','#dceeff']:t.includes('SK2')?['⭐','#e3f2d3']:t.includes('CHAMP')||t==='CK'?['🏆','#e3f2d3']:['🎯','#f9dced']};
  function showDay(k){
   swap.setOwn(rowsM,k);selected=k;selectedDate=k;selectedMode=mode;detail.replaceChildren();detail.hidden=false;mine.hidden=true;full.parentElement.hidden=true;
   teamTab.classList.toggle('active',mode==='teams');myTab.classList.toggle('active',mode==='mine');
   teamTab.setAttribute('aria-pressed',String(mode==='teams'));myTab.setAttribute('aria-pressed',String(mode==='mine'));
   detail.append(tabs);if(window.SC_ENV?.IS_TEST){const legend=el('div',null,'mp-legend');legend.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:8px 0';for(const [label,color,bg] of [['📖 Enseignement','#a32232','#fbe3e3'],['🌱 Formation','#28733d','#e1f0d8'],['🔢 Effectifs','#315b9a','#e1eaf8'],['✿ Aide','#713a98','#f1e5fa'],['🤝 Accompagnement','#302b26','#fff9e8']]){const tile=el('span',label);tile.style.cssText='color:'+color+';background:'+bg+';border-radius:12px;padding:8px 4px;text-align:center;font-size:13px;font-weight:700';legend.append(tile)}detail.append(legend);}
   if(mode==='mine'){
    const ab=absM.find(x=>k>=x.date_from&&k<=x.date_to);if(ab)detail.append(el('p','🌴 Tu es déclaré(e) absent(e) ce jour.','day-note'));
    const my=rowsM.filter(x=>x.service_date===k);
    for(const r of my){const c=el('div',null,r.teacher?'svc teach':'svc');const m=el('div',null,'svc-main');m.append(el('strong',slotName(r.slot)+' · '+(r.section||r.group_code)),el('small',(r.teacher?'📖 De service · tu enseignes':'De service')+(r.counter?' · 🔢 Tu fais l’effectif':'')));c.append(m);detail.append(c)}
    for(const x of testItems.filter(x=>x.date===k&&(x.kind!=='service'||x.audience)))detail.append(el('p',[x.kind==='meeting'?'👥 Réunion':'📌 À prévoir',x.time,x.title].filter(Boolean).join(' · '),'day-note'));
    if(!my.length&&!ab)detail.append(el('p','Tu n’es pas de service ce jour.'));
    return;
   }
   if(!loaded){detail.append(el('p','Chargement des équipes…'));return}
   const day=allRows.filter(x=>x.service_date===k);
   if(!day.length){detail.append(el('p','Aucun planning publié pour cette date.'));return}
   {const hasS=x=>day.some(r=>r.slot===x);if(!hasS(selectedSlot)){const o=selectedSlot==='morning'?'afternoon':'morning';if(hasS(o))selectedSlot=o}}const slots=el('div',null,'mp-tabs');for(const [slot,label] of [['morning','☀️ Matin'],['afternoon','🌤️ Après-midi']]){const b=el('button',label);b.type='button';b.classList.toggle('active',selectedSlot===slot);b.setAttribute('aria-pressed',String(selectedSlot===slot));b.onclick=()=>{selectedSlot=slot;showDay(k)};slots.append(b)}detail.append(slots);if(selectedSlot==='afternoon')detail.querySelectorAll('.mp-legend').forEach(x=>x.remove());for(const sl of [selectedSlot]){
    const box=el('section',null,'mp-service');box.append(el('h4',sl==='morning'?'☀️ Service du matin':'🌤️ Service de l’après-midi'));
    const sections=new Map();for(const r of day.filter(x=>x.slot===sl)){const sec=r.section||r.group_code||'Groupe';if(!sections.has(sec))sections.set(sec,[]);sections.get(sec).push(r)}
    if(!sections.size)box.append(el('p','Aucun service publié.'));
    for(const [sec,ps] of sections){const line=el('div',null,'mp-group');const [icon,color]=groupMeta(sec);const tag=el('strong',icon+' '+sec,'mp-group-tag');tag.style.background=color;const names=el('div',null,'mp-names');names.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%';ps.forEach(r=>{const icons=[r.role==='Responsable'?'👸':r.role==='Aide'?'✿':r.role==='Formation'?'🌱':r.role==='Accompagnement'?'🤝':'',r.teacher||r.role==='Enseignement'?'📖':'',r.attendance||r.counts_attendance||r.counter?'🔢':''].filter(Boolean).join(' ');const card=el('div',null,'person');card.style.cssText='display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:5px 4px;min-height:38px;gap:2px;font-size:12px;line-height:1.15;border-radius:12px;box-shadow:0 3px 0 #d5c4e8;background:'+(r.teacher?'#fbe3e3':r.role==='Formation'?'#e1f0d8':r.role==='Aide'?'#f1e5fa':'#fff9e8')+';border:2px solid #fff';card.append(el('span',icons),el('strong',nice(r.first_name)));names.append(card)});line.style.cssText='display:flex;flex-direction:column;align-items:stretch;gap:8px';line.append(tag,names);box.append(line)}
    detail.append(box)
   }
   if(!window.SC_ENV?.IS_TEST)detail.append(el('p','👸 Responsable · 🟣 Aide · 📖 Enseigne · 🔢 Effectif','mp-legend'));
  }
  teamTab.onclick=()=>{mode='teams';showDay(selected)};myTab.onclick=()=>{mode='mine';showDay(selected)};
  try{
   let rows=await request('/rest/v1/planning_services?select=id,member_id,service_date,slot,group_code,section,teacher,counter&service_date=gte.'+start+'&service_date=lt.'+end+'&order=service_date','GET',null,token);
   let myAbs=[];try{const mid=document.body.dataset.memberId;if(mid)myAbs=await request('/rest/v1/absences?select=date_from,date_to,status&cancelled_at=is.null&member_id=eq.'+mid+'&date_to=gte.'+start+'&date_from=lt.'+end,'GET',null,token)}catch{}
   if(window.SC_ENV?.IS_TEST){const data=await request('/rest/v1/rpc/sc_test_api','POST',{action:'personal',data:{}},token);const endX=iso(new Date(month.getFullYear(),month.getMonth()+1,8));const inM=x=>x.date>=start&&(x.date<end||(x.date<endX&&parse(x.date).getDay()!==0));testTeams=(data.teams||[]).filter(inM);testItems=(data.items||[]).filter(inM);const imported=testItems.filter(x=>x.kind==='service'&&!x.audience).map(x=>({service_date:x.date,slot:x.slot,section:x.section,group_code:x.group,teacher:x.mission==='Enseignement',counter:!!x.counter,mission:x.mission}));rows=[...rows,...imported.filter(x=>!rows.some(y=>y.service_date===x.service_date&&y.slot===x.slot&&y.section===x.section))];}
   rowsM=rows;absM=myAbs;
   const all=await request('/rest/v1/rpc/planning_month','POST',{p_month:start},token);allRows=[...all,...testTeams.map(x=>({service_date:x.date,slot:x.slot,section:x.section,group_code:x.group,first_name:x.label,role:x.mission,teacher:x.mission==='Enseignement',attendance:!!x.counter})).filter(x=>!all.some(y=>y.service_date===x.service_date&&y.slot===x.slot&&y.section===x.section&&nice(y.first_name)===nice(x.first_name)))];
   loaded=true;
   const serviceDates=new Set([...rows,...allRows].map(x=>x.service_date).filter(k=>k>=start&&k<end));
   const monthDates=[];for(let d=1;d<=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();d++){const dt=new Date(month.getFullYear(),month.getMonth(),d),k=iso(dt);if(dt.getDay()===0||serviceDates.has(k))monthDates.push(k)}
   const grid=$('calGrid');grid.replaceChildren();
   if(grid){grid.classList.add('mp-sundays');const now=iso(new Date());const dates=[];
    for(const k of monthDates){dates.push(k);const dt=parse(k);const b=el('button',null,'mp-sunday');b.type='button';b.dataset.day=k;b.append(el('small',DAYS[dt.getDay()]),el('strong',label(k).slice(5)));if(dt.getDay()!==0)b.setAttribute('aria-label','Service exceptionnel '+label(k));b.onclick=()=>{grid.querySelectorAll('button').forEach(x=>{x.classList.toggle('sel',x===b);x.setAttribute('aria-pressed',String(x===b))});showDay(k)};grid.append(b)}
    for(const k of [...new Set([...testTeams,...testItems].map(x=>x.date))].filter(k=>k>=end&&!dates.includes(k)).sort()){dates.push(k);const dt=parse(k);const b=el('button',null,'mp-sunday');b.type='button';b.dataset.day=k;b.append(el('small',DAYS[dt.getDay()]),el('strong',label(k).slice(5)));b.onclick=()=>{grid.querySelectorAll('button').forEach(x=>{x.classList.toggle('sel',x===b);x.setAttribute('aria-pressed',String(x===b))});showDay(k)};grid.append(b)}
    const initial=dates.includes(selectedDate)?selectedDate:dates.find(k=>k>=now)||dates[0];grid.querySelectorAll('button').forEach(b=>{b.classList.toggle('sel',b.dataset.day===initial);b.setAttribute('aria-pressed',String(b.dataset.day===initial))});showDay(initial);
   }
   {const hc=$('homeCal'),now=new Date();
    if(hc&&iso(month)===iso(new Date(now.getFullYear(),now.getMonth(),1))){
     const strip=el('div',null,'hc-strip'+(monthDates.some(k=>parse(k).getDay()!==0)?' has-exceptional':'')),td=iso(now);
     for(const k of monthDates){
      const dt=parse(k),d=dt.getDate(),r=rows.find(x=>x.service_date===k),ab=myAbs.find(x=>k>=x.date_from&&k<=x.date_to);
      const cls=ab?(ab.status==='unjustified'?'ar':'ay'):r?(r.teacher?'t':'s'):'';
      const c=el('div',null,'hc-day '+cls+(k===td?' td':''));
      c.append(el('small',DAYS[dt.getDay()].replace('.','')),el('b',String(d)),el('small',ab?'Absent':r?(r.teacher?'Enseigne':slotName(r.slot)):'—'));
      strip.append(c);
     }
     hc.replaceChildren(el('div',title.textContent,'hc-head'),strip);}}
   if(!rows.length){mine.replaceChildren(el('p','Aucun service publié pour ce mois.'));}
   else mine.replaceChildren(...rows.map(r=>{
    const d=parse(r.service_date);
    const c=el('div',null,r.teacher?'svc teach':'svc');
    const dt=el('div',null,'svc-date');dt.append(el('small',DAYS[d.getDay()].replace('.','')),el('b',String(d.getDate())),el('small',d.toLocaleDateString('fr-FR',{month:'short'}).replace('.','')));
    const m=el('div',null,'svc-main');m.append(el('strong',slotName(r.slot)+' · '+(r.section||r.group_code)),el('small',(r.teacher?'📖 De service · tu enseignes':'De service')+(r.section?' · '+r.section:'')));
    c.append(dt,m);return c;
   }));

  }catch{detail.hidden=false;detail.replaceChildren(el('p','Planning indisponible pour le moment.'));}
 }
 $('planningPrev').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);render()};
 $('planningNext').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);render()};
 document.addEventListener('absences:changed',()=>render());
 await render();
 loadNext(request,token);
 await loadNotifications(request,token);
 let refreshing=false;const refresh=async()=>{if(refreshing)return;refreshing=true;try{await loadNotifications(request,token);await render();await loadNext(request,token)}finally{refreshing=false}};
 setInterval(refresh,45000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
}

async function loadNotifications(request,token){
 const list=$('notificationItems'),banner=$('notifBanner'),mark=$('markRead');
 try{
  let rows=await request('/rest/v1/notifications?select=id,title,body,created_at,read_at&order=created_at.desc&limit=30','GET',null,token);
  const readKey='sc.test.notifications.read.'+(document.body.dataset.memberId||'unknown');
  let seen=[];try{seen=JSON.parse(localStorage.getItem(readKey)||'[]')}catch{}
  if(window.SC_ENV?.IS_TEST){const simulated=await request('/rest/v1/rpc/sc_test_api','POST',{action:'personal_notifications',data:{}},token);rows=[...rows,...simulated.map(x=>({...x,simulated:true,read_at:seen.includes(x.id+':'+x.created_at)?x.created_at:null}))].sort((a,b)=>b.created_at.localeCompare(a.created_at));}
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
   try{if(window.SC_ENV?.IS_TEST)localStorage.setItem(readKey,JSON.stringify([...new Set([...seen,...rows.filter(x=>x.simulated).map(x=>x.id+':'+x.created_at)])]));await request('/rest/v1/notifications?read_at=is.null','PATCH',{read_at:new Date().toISOString()},token);await loadNotifications(request,token)}catch{}
   mark.disabled=false;
  };
 }catch{list.replaceChildren(el('p','Notifications indisponibles pour le moment.'))}
}

async function loadNext(request,token){
 const box=$('nextService');if(!box)return;
 try{
  let rows=await request('/rest/v1/planning_services?select=service_date,slot,group_code,section,teacher,counter&service_date=gte.'+iso(new Date())+'&order=service_date&limit=3','GET',null,token);
  if(window.SC_ENV?.IS_TEST){const data=await request('/rest/v1/rpc/sc_test_api','POST',{action:'personal',data:{}},token);const imported=(data.items||[]).filter(x=>x.kind==='service'&&!x.audience&&x.date>=iso(new Date())).map(x=>({service_date:x.date,slot:x.slot,section:x.section,group_code:x.group,teacher:x.mission==='Enseignement',counter:!!x.counter}));rows=[...rows,...imported.filter(x=>!rows.some(y=>y.service_date===x.service_date&&y.slot===x.slot&&y.section===x.section))].sort((a,b)=>a.service_date.localeCompare(b.service_date)).slice(0,3);}
  box.replaceChildren(el('h3','À venir'));
  if(!rows.length){box.append(el('p','Aucun service à venir.'));return}
  rows.forEach(r=>{const d=parse(r.service_date);const c=el('div',null,r.teacher?'svc teach':'svc');
   const dt=el('div',null,'svc-date');dt.append(el('small',DAYS[d.getDay()].replace('.','')),el('b',String(d.getDate())),el('small',d.toLocaleDateString('fr-FR',{month:'short'}).replace('.','')));
   const m=el('div',null,'svc-main');m.append(el('strong',slotName(r.slot)+' · '+(r.section||r.group_code)),el('small',(r.teacher?'📖 Tu enseignes':'De service')+(r.section?' · '+r.section:'')));
   c.append(dt,m);box.append(c)});
 }catch{box.replaceChildren(el('h3','À venir'),el('p','Indisponible pour le moment.'))}
}
