import {readSession,saveSession} from './session-store.js';
import {mountActivities} from './planning-activities.js';
import {buildTestPayload,personalRows,missionIcon} from './test-planning-model.js';
const $=id=>document.getElementById(id);
const E=window.SC_ENV;
const el=(tag,text,cls)=>Object.assign(document.createElement(tag),{textContent:text||'',...(cls?{className:cls}:{})});
function card(title,body,cls=''){const c=el('article','','sc-test-card '+cls);c.append(el('h3',title,'sc-name'),el('p',body));return c}
export function renderPersonal(root,items){
 root.replaceChildren();
 const dates=new Map();for(const i of personalRows(items)){if(!dates.has(i.date))dates.set(i.date,[]);dates.get(i.date).push(i)}
 if(!dates.size)root.append(el('p','Aucune affectation publiée.'));
 for(const [date,rows] of dates){root.append(el('h3',new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})));const grid=el('div','','sc-grid');for(const i of rows){const meeting=i.kind==='meeting';grid.append(card(meeting?'👥 Réunion':(missionIcon[i.mission]||'🤝')+' '+(i.mission||'Service'),meeting?[i.time,i.title].filter(Boolean).join(' · '):[(i.slot==='afternoon'?'Après-midi':'Matin'),i.section,i.counter?'🔢 Effectif':''].filter(Boolean).join(' · '),meeting?'meeting':'service'))}root.append(grid)}
}
async function start(){
 if(!E?.IS_TEST||E.API!=='https://vetbicbysoguqasxuoff.supabase.co'){ $('status').textContent='Accès interdit : ouvre l’espace test depuis l’accueil.';return }
 let token;
 const call=async(path,body,access)=>{const r=await fetch(E.API+path,{method:'POST',headers:{apikey:E.KEY,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.message||d.error_description||'Requête refusée');return d};
 const rpc=(action,data={})=>call('/rest/v1/rpc/sc_test_api',{action,data},token);
 let directory=[],draft=null,st;
 const panels=[...document.querySelectorAll('[data-test-panel]')], menu=$('testMenu'), back=$('testBack');
 function openView(name){const valid=panels.some(p=>p.dataset.testPanel===name);menu.hidden=valid;back.hidden=!valid;for(const p of panels)p.hidden=!valid||p.dataset.testPanel!==name;window.scrollTo(0,0)}
 for(const b of menu.querySelectorAll('[data-test-view]'))b.onclick=()=>openView(b.dataset.testView);
 back.onclick=()=>openView(null);
 function renderDirectory(){
  const q=$('directorySearch').value.toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const root=$('directoryList');root.replaceChildren();
  const matches=directory.filter(d=>[d.first_name,d.last_name,d.group_code].filter(Boolean).join(' ').toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q));
  root.append(el('p',matches.length+' fiche(s)'));
  for(const d of matches)root.append(card([d.first_name,d.last_name].filter(Boolean).join(' '),[d.group_code,d.role,d.reason||'Fiche complète'].filter(Boolean).join(' · '),d.reason?'blocked':''));
 }
 $('directorySearch').oninput=renderDirectory;
 $('directoryManage').onclick=()=>{try{sessionStorage.setItem('sc.mode.test','admin')}catch{}};
 $('testLogin').onclick=()=>{try{sessionStorage.setItem('sc.test.workspace','1')}catch{}};

 const run=fn=>async e=>{const b=e?.currentTarget;if(b)b.disabled=true;try{await fn()}catch(err){$('status').textContent=err.message}finally{if(b)b.disabled=false}};
 const refresh=async()=>{directory=await rpc('directory');st=await rpc('state',{month:$('month').value});renderState();renderDirectory();$('status').textContent='Annuaire de test connecté · '+directory.length+' fiches.'};
 $('month').value=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}).slice(0,7);
 function renderState(){
  $('alerts').replaceChildren(el('h2','Alertes Admin & Afie'));
  $('personal').replaceChildren(el('h2','Aperçu de l’espace personnel'));
  $('journal').replaceChildren(el('h2','Journal de diffusion simulée'));
  const select=el('select');select.setAttribute('aria-label','Moniteur à consulter');select.append(new Option('Choisir une personne',''));
  const view=el('div','','test-personal');$('personal').append(select,view);
  for(const t of st.targets){const d=directory.find(x=>x.id===t.member_id);select.add(new Option(t.label+(d?.reason?' · fiche à vérifier':''),t.identity))}
  select.onchange=()=>renderPersonal(view,st.targets.filter(t=>{const selected=st.targets.find(x=>x.identity===select.value);return t.identity===select.value||(selected?.member_id&&t.member_id===selected.member_id)}).flatMap(t=>t.items));
  const pending=st.targets.filter(t=>t.reason);
  if(!pending.length)$('alerts').append(el('p','Aucune exception de diffusion.'));
  const eligible=pending.filter(t=>t.member_id&&directory.some(d=>d.id===t.member_id&&d.active&&!d.reason));
  if(eligible.length){const bulk=el('button','Renvoyer les '+eligible.length+' fiches corrigées');bulk.onclick=run(async()=>{for(const t of eligible)await rpc('resync',{batch:st.batch,identity:t.identity,member_id:t.member_id});await refresh()});$('alerts').append(bulk)}
  for(const t of pending){
   const c=card(t.label,t.reason,'blocked');const pick=el('select');pick.setAttribute('aria-label','Fiche correspondante');
   pick.append(new Option('Choisir une fiche',''));for(const d of directory.filter(d=>d.active))pick.add(new Option([d.first_name,d.last_name,d.group_code].filter(Boolean).join(' · '),d.id));
   if(t.member_id){pick.value=t.member_id;pick.disabled=true}else c.append(pick);
   const detail=el('p');const b=el('button','Renvoyer le planning');
   const update=()=>{const d=directory.find(x=>x.id===pick.value);detail.textContent=d?.reason||(!d?'Créer ou rattacher la fiche dans l’annuaire de test.':'Fiche complète : renvoi disponible.');b.disabled=!d||!!d.reason};pick.onchange=update;update();
   b.onclick=run(async()=>{st=await rpc('resync',{batch:st.batch,identity:t.identity,member_id:pick.value});await refresh()});c.append(detail,b);$('alerts').append(c);
  }
  for(const j of st.journal){const t=st.targets.find(t=>t.identity===j.identity);$('journal').append(card(t?.label||j.identity,[j.status==='blocked'?'Non notifié':j.status==='resynchronized'?'Renvoyé / synchronisé':'Notification simulée',j.reason||'Ton planning est disponible dans ton espace personnel.',new Date(j.at).toLocaleString('fr-FR'), 'Par '+(directory.find(d=>d.id===j.actor)?.first_name||'Compte autorisé')].join(' · '),j.status==='blocked'?'blocked':''))}
  mountActivities($('root'),st.days||[],$('month').value);
 }
 try{const saved=readSession('.test');if(!saved){$('status').textContent='Connecte-toi avec ton compte de test.';$('testLogin').hidden=false;return;}const session=await call('/auth/v1/token?grant_type=refresh_token',{refresh_token:saved.refresh_token});token=session.access_token;saveSession(session.refresh_token,false,'.test');await refresh();$('work').hidden=false}
 catch(e){$('status').textContent=e.message;$('testLogin').hidden=false;return}
 $('refresh').onclick=run(refresh);$('month').onchange=run(async()=>{draft=null;$('publish').hidden=true;$('review').replaceChildren();await refresh()});
 $('read').onclick=run(async()=>{await refresh();const parsed=await window.readPlanningWorkbook($('file').files[0]);draft=buildTestPayload(parsed,directory);$('month').value=parsed.month;$('review').replaceChildren(el('h2','Vérification de l’import'),el('p',draft.services.length+' affectations · '+draft.days.length+' dates de programme · '+draft.meetings.length+' réunions ou événements collectifs.'));
  for(const x of draft.exceptions){const c=card(x.reason,x.row?.text||'');if(x.row?.kind==='meeting'){const sel=el('select');['À vérifier','Tous les membres','Responsables','BBZ','SK1','SK2/CK','TTF/TTG','Ne pas publier'].forEach(v=>sel.add(new Option(v,v)));sel.onchange=()=>{draft.meetings=draft.meetings.filter(m=>m.source!==x.row.source);if(sel.value!=='À vérifier'&&sel.value!=='Ne pas publier')draft.meetings.push({kind:'meeting',date:x.row.date,time:x.row.time,title:x.row.text,source:x.row.source,audience:sel.value==='Tous les membres'?'all':sel.value==='Responsables'?'leaders':'group',group:sel.value});x.reviewed=sel.value!=='À vérifier';$('publish').disabled=draft.exceptions.some(e=>e.row?.kind==='meeting'&&!e.reviewed)};c.append(sel)}$('review').append(c)}
  const preview=el('div','','test-personal');for(const s of draft.services)preview.append(card(s.label,[s.date,s.section,s.mission].join(' · ')));const details=el('details');details.append(el('summary','Voir toutes les affectations'),preview);$('review').append(details);mountActivities($('root'),draft.days,parsed.month);$('publish').hidden=false;$('publish').disabled=draft.exceptions.some(e=>e.row?.kind==='meeting'&&!e.reviewed);
 });
 $('publish').onclick=run(async()=>{if(!draft)return;const {services,meetings,days}=draft;st=await rpc('publish',{month:$('month').value,payload:{services,meetings,days}});$('publish').hidden=true;$('review').replaceChildren();draft=null;await refresh();openView('journal');$('status').textContent='Planning publié en test. Aucun envoi réel.'});
}
if($('work')&&$('file'))start();
