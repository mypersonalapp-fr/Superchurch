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
