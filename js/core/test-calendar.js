import {calendarDays,missionIcon,personalRows} from './test-planning-model.js';
const el=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const fmt=(date,opts)=>new Date(date+'T12:00:00').toLocaleDateString('fr-FR',opts);
const box=(title,body,cls='')=>{const c=el('article','','sc-test-card '+cls);c.append(el('h3',title),el('p',body));return c};
function calendar(root,days,paint){
 root.replaceChildren();
 if(!days.length){root.append(el('p','Aucune date disponible.'));return}
 const nav=el('div','','test-date-strip');nav.setAttribute('aria-label','Dates du planning');
 const body=el('div','','test-calendar-body');
 const btns=[];
 for(const d of days){
  const b=el('button','','test-date-key');b.type='button';b.setAttribute('aria-label',fmt(d.date,{weekday:'long',day:'numeric',month:'long',year:'numeric'}));b.append(el('small',fmt(d.date,{weekday:'short'})),el('strong',d.date.slice(-2)),el('small',fmt(d.date,{month:'short'})));
  b.onclick=()=>show(d);btns.push([b,d.date]);nav.append(b);
 }
 function show(d){for(const [b,date] of btns)b.setAttribute('aria-pressed',String(date===d.date));body.replaceChildren(el('h3',fmt(d.date,{weekday:'long',day:'numeric',month:'long',year:'numeric'}),'test-selected-date'));paint(body,d)}
 root.append(nav,body);show(days[0]);
}
function sectionTeams(parent,items){
 if(!items.length){parent.append(el('p','Aucune affectation renseignée.','test-empty'));return}
 const groups=new Map();
 for(const s of items){const key=s.section||s.group||'Équipe';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s)}
 const grid=el('div','','test-team-grid');
 for(const [section,team] of groups){
  const c=el('article','','test-team');c.append(el('h4',section));
  for(const s of team){
   if(s.audience){c.append(el('p',s.title||'Tous les moniteurs','test-collective'));continue}
   const chip=el('div','','test-member-chip');const symbol=el('span',(missionIcon[s.mission]||'🤝')+(s.counter?' 🔢':''),'test-mission-icon');symbol.setAttribute('role','img');symbol.setAttribute('aria-label',[s.mission,s.counter?'Effectif':''].filter(Boolean).join(' · '));symbol.title=s.mission||'Service';
   chip.append(symbol,el('span',s.label||'Nom non renseigné','test-member-name'));if(!s.member_id)chip.append(el('span','Fiche à vérifier','test-unresolved'));c.append(chip)
  }
  grid.append(c)
 }
 parent.append(grid)
}
function programmeNotes(parent,day,slot){
 for(const n of day[slot+'Notes'])parent.append(box('📌 À prévoir',n.title,'test-note'));
}
export function renderImportCalendar(root,draft,{onClassify}={}){
 calendar(root,calendarDays(draft),(body,d)=>{
  for(const [slot,label,content] of [['morning','☀️ Matin',d.message],['afternoon','🌤️ Après-midi',d.activity]]){
   const part=el('section','','test-slot '+slot);part.append(el('h3',label));
   if(content)part.append(box(slot==='morning'?'📖 Message du matin':'🎨 Activité de l’après-midi',content,'test-programme-card'));
   programmeNotes(part,d,slot);
   sectionTeams(part,d[slot]);
   for(const n of d.notes.filter(n=>n.kind==='staff_note'&&n.slot===slot)){part.append(box('⚠️ Aide TopTeens',n.reason,'test-note'))}
   body.append(part)
  }
  if(d.meetings.length){const part=el('section','','test-slot');part.append(el('h3','👥 Réunions'));for(const m of d.meetings)part.append(box(m.time||'Horaire non précisé',m.title,'meeting'));body.append(part)}
  for(const n of d.notes.filter(n=>n.kind==='meeting_note'||n.kind==='meeting')){
   const detail=el('details','','test-source-note');const summary=el('summary',n.selection&&n.selection!=='Ne pas intégrer'?'Note de l’onglet Réunions — destinataires confirmés':'Note de l’onglet Réunions — non publiée');detail.append(summary,box([n.source,n.time].filter(Boolean).join(' · '),n.text));
   const p=el('p','Cette note ne modifie ni le message du matin ni l’activité de l’après-midi. Elle n’est pas une réunion attribuée tant que les destinataires ne sont pas confirmés.');detail.append(p);
   if(onClassify){const sel=el('select');sel.setAttribute('aria-label','Destinataires de la réunion');for(const opt of ['Ne pas intégrer','Tous les membres','Responsables','BBZ','SK1','SK2/CK','TTF/TTG'])sel.add(new Option(opt,opt));sel.value= n.selection||'Ne pas intégrer';sel.onchange=()=>{n.selection=sel.value;onClassify(n,sel.value);summary.textContent=sel.value==='Ne pas intégrer'?'Note de l’onglet Réunions — non publiée':'Note de l’onglet Réunions — destinataires confirmés';};detail.append(sel)}
   body.append(detail);
  }
  for(const x of d.exceptions){body.append(box(x.reason,x.row?.text||'','blocked'))}
 })
}
export function renderPersonalCalendar(root,items){
 const unique=personalRows(items);calendar(root,calendarDays({services:unique}),(body,d)=>{
  for(const [slot,label] of [['morning','☀️ Matin'],['afternoon','🌤️ Après-midi']])if(d[slot].length||d[slot+'Notes'].length){const part=el('section','','test-slot '+slot);part.append(el('h3',label));for(const s of d[slot])part.append(box((missionIcon[s.mission]||'🤝')+' '+(s.mission||'Service'),[s.section,s.counter?'🔢 Effectif':'',s.title].filter(Boolean).join(' · '),'service'));programmeNotes(part,d,slot);body.append(part)}
  if(d.meetings.length){const part=el('section','','test-slot');part.append(el('h3','👥 Réunions'));for(const m of d.meetings)part.append(box('👥 Réunion',[m.time,m.title].filter(Boolean).join(' · '),'meeting'));body.append(part)}
 })
}


// Import verification uses the actual Studio stylesheet inside an isolated frame.
// This is read-only: the normal validation/publish controls and exceptions stay in the test workspace.
const studioColors=['#f9dfca','#fae8a9','#dcefd3','#dce7fa','#efdbef','#e1ddfa'];
const studioGroups=['BABIES','SK1','SK2','CHAMPIONS','TOPTEENS','TOPTEENS GARÇONS'];
const studioGroupIcons=['🍼','🌈','⭐','🏆','⚡','⚡'];
function teamGroups(items){
 const groups=new Map();
 for(const item of items){const key=item.section||item.group||'Équipe';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item)}
 return [...groups];
}
export function renderStudioImportReview(root,draft,{onClassify}={}){
 const days=calendarDays(draft);root.replaceChildren();if(!days.length){root.append(el('p','Aucune date disponible.'));return}
 let day=days[0],slot='morning',monthly=false;
 const nav=el('nav','','studio-nav');const dayView=el('button','▣ Par jour'),monthView=el('button','▦ Mensuel');dayView.type=monthView.type='button';nav.append(dayView,monthView);
 const datebar=el('div','','dchips');datebar.id='dayChips';const periods=el('div','','ptabs');periods.id='periodTabs';const body=el('div');body.id='tables';
 const morning=el('button','☀️ Matin','ptab'),afternoon=el('button','⛅ Après-midi','ptab');morning.type=afternoon.type='button';periods.append(morning,afternoon);
 root.append(nav,datebar,periods,body);
 const openDay=d=>{day=d;monthly=false;paint()};
 dayView.onclick=()=>{monthly=false;paint()};monthView.onclick=()=>{monthly=true;paint()};
 morning.onclick=()=>{slot='morning';paint()};afternoon.onclick=()=>{slot='afternoon';paint()};
 function percent(d){const groups=teamGroups(d[slot]).filter(([,items])=>items.some(x=>!x.audience));return groups.length?Math.round(groups.filter(([,items])=>items.some(x=>x.counter)).length/groups.length*100):0}
 function paint(){
  dayView.setAttribute('aria-pressed',String(!monthly));monthView.setAttribute('aria-pressed',String(monthly));datebar.hidden=monthly;periods.hidden=monthly;datebar.replaceChildren();
  for(const d of days){const b=el('button','','dchip'+(d===day?' on':''));b.type='button';b.setAttribute('aria-pressed',String(d===day));const progress=el('progress');progress.max=100;progress.value=percent(d);progress.title='Effectifs renseignés';b.append(el('small',fmt(d.date,{weekday:'short'})),el('b',d.date.slice(-2)),progress,el('small',percent(d)+'%'));b.setAttribute('aria-label',fmt(d.date,{weekday:'long',day:'numeric',month:'long'})+' · '+percent(d)+'% des effectifs renseignés');b.onclick=()=>openDay(d);datebar.append(b)}
  morning.classList.toggle('on',slot==='morning');afternoon.classList.toggle('on',slot==='afternoon');morning.setAttribute('aria-pressed',String(slot==='morning'));afternoon.setAttribute('aria-pressed',String(slot==='afternoon'));body.replaceChildren();
  if(monthly){const grid=el('div','','studio-cards');for(const d of days){const c=el('article','','studio-group');c.style.setProperty('--group-color','#f1e7fc');const b=el('button',fmt(d.date,{weekday:'short',day:'numeric',month:'short'}),'studio-group-title');b.type='button';b.onclick=()=>openDay(d);c.append(b,el('p','☀️ '+d.morning.filter(x=>!x.audience).length+' affectation(s)'),el('p','⛅ '+d.afternoon.filter(x=>!x.audience).length+' affectation(s)'));if(d.meetings.length)c.append(el('p','👥 '+d.meetings.length+' réunion(s)'));grid.append(c)}body.append(grid);return}
  const legend=el('div','','studio-legend');legend.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:8px 0';for(const [label,color,bg] of [['📖 Enseignement','#a32232','#fbe3e3'],['🌱 Formation','#28733d','#e1f0d8'],['🔢 Effectifs','#315b9a','#e1eaf8'],['✿ Aide','#713a98','#f1e5fa'],['🤝 Accompagnement','#302b26','#fff9e8']]){const tile=el('span',label);tile.style.cssText='color:'+color+';background:'+bg+';border-radius:12px;padding:8px 4px;text-align:center;font-size:13px;font-weight:700';legend.append(tile)}
  body.append(legend,el('div',(slot==='morning'?'Service du matin':'Service de l’après-midi')+' · '+day[slot].filter(x=>!x.audience).length+' affectation(s)','studio-service'));
  const grid=el('div','','studio-cards');
  for(const [section,team] of teamGroups(day[slot])){
   const pos=Math.max(0,studioGroups.indexOf(section.split(' / ')[0]));const c=el('article','','studio-group');c.style.setProperty('--group-color',studioColors[pos]);const head=el('header');head.append(el('span',studioGroupIcons[pos]+' '+section,'studio-group-title'));c.append(head);
   const names=el('div','','studio-members');for(const x of team){if(x.audience){names.append(el('div',x.title||'Tous les moniteurs','studio-name'));continue}const role=x.mission==='Enseignement'?'teacher':x.mission==='Formation'?'training':x.mission==='Aide'?'aide':'';const row=el('div','','studio-name '+role);row.append(el('span',x.label||'Nom non renseigné'),el('span',' '+(x.mission==='Aide'?'✿':missionIcon[x.mission]||'🤝')+(x.counter?' 🔢':''),'mission-icons'));if(!x.member_id)row.append(el('small',' · Fiche à vérifier'));names.append(row)}
   const count=team.filter(x=>x.counter).length;c.append(names,el('div',team.filter(x=>!x.audience).length+' membre(s)','studio-meta'),el('div','🔢 '+count+'/1'+(count?' ✓':' ◌'),'studio-count'+(count?' complete':'')));grid.append(c);
  }
  if(grid.children.length)body.append(grid);else body.append(el('p','Aucune affectation renseignée.','studio-meta'));
  const content=slot==='morning'?day.message:day.activity;
  if(content)body.append(box(slot==='morning'?'📖 Message du matin':'🎨 Activité de l’après-midi',content,'test-programme-card'));
  programmeNotes(body,day,slot);
  for(const n of day.notes.filter(n=>n.kind==='staff_note'&&n.slot===slot))body.append(box('⚠️ Aide TopTeens',n.reason,'test-note'));
  if(day.meetings.length){body.append(el('h3','👥 Réunions'));for(const m of day.meetings)body.append(box(m.time||'Horaire non précisé',m.title,'meeting'))}
  for(const n of day.notes.filter(n=>n.kind==='meeting_note'||n.kind==='meeting')){
   const detail=el('details','','test-source-note');detail.append(el('summary',n.selection&&n.selection!=='Ne pas intégrer'?'Destinataires confirmés':'Note de l’onglet Réunions — non publiée'),box([n.source,n.time].filter(Boolean).join(' · '),n.text));
   if(onClassify){const sel=el('select');sel.setAttribute('aria-label','Destinataires de la réunion');for(const opt of ['Ne pas intégrer','Tous les membres','Responsables','BBZ','SK1','SK2/CK','TTF/TTG'])sel.add(new Option(opt,opt));sel.value=n.selection||'Ne pas intégrer';sel.onchange=()=>{n.selection=sel.value;onClassify(n,sel.value);detail.querySelector('summary').textContent=sel.value==='Ne pas intégrer'?'Note de l’onglet Réunions — non publiée':'Destinataires confirmés'};detail.append(sel)}body.append(detail);
  }
  for(const x of day.exceptions)body.append(box(x.reason,x.row?.text||'','blocked'));
 }
 paint();
}
export function mountStudioImportReview(root,draft,options){
 const frame=el('iframe','','test-studio-preview-frame');frame.title='Vérification Excel — présentation Planning Studio';
 // No untrusted workbook contents enter srcdoc; cells are rendered with textContent.
 frame.srcdoc='<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="../css/test-planning.css"><link rel="stylesheet" href="../css/planning-atelier.css"><style>html,body{height:auto!important;min-height:0!important}main{height:auto!important;min-height:0!important;overflow:visible!important;margin:0!important;padding:4px!important}main [hidden]{display:none!important}.studio-group .studio-name{white-space:normal!important;overflow-wrap:normal!important;word-break:normal!important}.studio-group-title{max-width:100%}</style></head><body><main></main></body></html>';
 frame.addEventListener('load',()=>{
  const inner=frame.contentDocument?.querySelector('main');if(!inner)return;
  renderStudioImportReview(inner,draft,options);
  const resize=()=>{if(frame.isConnected)frame.style.height=Math.ceil(inner.getBoundingClientRect().height+8)+'px'};
  resize();if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(resize);observer.observe(inner)}
 });
 root.replaceChildren(frame);
}
