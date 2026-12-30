import {createTestNavigation} from './test-navigation.js?v=2';
import {readSession,saveSession} from './session-store.js';
import {mountActivities} from './planning-activities.js';
import {buildTestPayload} from './test-planning-model.js';
import {mountStudioImportReview,renderPersonalCalendar} from './test-calendar.js?v=legend-2';
const $=id=>document.getElementById(id);
const E=window.SC_ENV;
const el=(tag,text,cls)=>Object.assign(document.createElement(tag),{textContent:text||'',...(cls?{className:cls}:{})});
function card(title,body,cls=''){const c=el('article','','sc-test-card '+cls);c.append(el('h3',title,'sc-name'),el('p',body));return c}
export function renderPersonal(root,items){renderPersonalCalendar(root,items)}
export function publicationCounts(state){
 const targets=state.targets||[],journal=state.journal||[];
 const notified=new Set(journal.filter(j=>['simulated','resynchronized'].includes(j.status)).map(j=>j.identity));
 return {targets:targets.length,ready:targets.filter(t=>!t.reason&&notified.has(t.identity)).length,pending:targets.filter(t=>!!t.reason).length};
}
async function start(){
 if(!E?.IS_TEST||E.API!=='https://vetbicbysoguqasxuoff.supabase.co'){ $('status').textContent='Accès interdit : ouvre l’espace test depuis l’accueil.';return }
 let token;
 const call=async(path,body,access)=>{const r=await fetch(E.API+path,{method:'POST',headers:{apikey:E.KEY,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.message||d.error_description||'Requête refusée');return d};
 const rpc=(action,data={})=>call('/rest/v1/rpc/sc_test_api',{action,data},token);
 let directory=[],draft=null,st,selectedIdentity='';
 const panels=[...document.querySelectorAll('[data-test-panel]')], menu=$('testMenu'), back=$('testBack');
 const headerBack=$('testHeaderBack');
 const navigation=createTestNavigation({history,location,listen:(event,fn)=>window.addEventListener(event,fn),views:panels.map(p=>p.dataset.testPanel),render(name){
  menu.hidden=!!name;$('publishedSummary').parentElement.hidden=!!name;back.hidden=!name;for(const p of panels)p.hidden=p.dataset.testPanel!==name;
  document.documentElement.classList.toggle('studio-open',name==='studio');
  const frame=$('testStudioFrame');if(name==='studio'&&!$('work').hidden&&!frame.getAttribute('src'))frame.src=frame.dataset.src;
  headerBack.setAttribute('aria-label',name?'Retour à l’écran précédent':'Retour au choix des espaces');
  window.scrollTo(0,0);
 }});
 const openView=name=>navigation.open(name);
 for(const b of menu.querySelectorAll('[data-test-view]'))b.onclick=()=>openView(b.dataset.testView);
 back.onclick=()=>navigation.back();
 $('studioBack').onclick=()=>navigation.back();$('openStudio').onclick=()=>openView('studio');
 window.addEventListener('message',e=>{const frame=$('testStudioFrame');if(e.origin!==location.origin||e.source!==frame?.contentWindow)return;if(e.data?.type==='sc-planning-studio-ready')$('studioBack').hidden=true;if(e.data?.type==='sc-planning-studio-close')navigation.back()});
 headerBack.onclick=e=>{if(navigation.current){e.preventDefault();navigation.back()}};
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
 function renderPublicationSummary(root, state){
  root.replaceChildren();
  if(!state.batch){root.hidden=true;return}
  root.hidden=false;
  const counts=publicationCounts(state);
  root.append(el('h3','✅ Planning publié en test'),el('p',counts.targets+' destinataires · '+counts.ready+' notification(s) simulée(s) · '+counts.pending+' à vérifier'),el('p','Aucun e-mail ou push réel envoyé.'));
  const actions=el('div','','test-publication-actions');
  for(const [label,view] of [['📅 Voir les agendas','personal'],['🎨 Messages & Activités','activities'],['⚠️ Voir les alertes','alerts'],['🔔 Journal de diffusion','journal']]){
   const b=el('button',label);b.type='button';b.onclick=()=>openView(view);actions.append(b);
  }
  root.append(actions);
 }
 const refresh=async()=>{directory=await rpc('directory');st=await rpc('state',{month:$('month').value});renderState();renderDirectory();$('status').textContent='Annuaire de test connecté · '+directory.length+' fiches.'};
 $('month').value=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}).slice(0,7);
 function renderState(){
  $('alerts').replaceChildren(el('h2','Alertes Admin & Afie'));
  $('personal').replaceChildren(el('h2','Aperçu de l’espace personnel'));
  $('journal').replaceChildren(el('h2','Journal de diffusion simulée'));
  const summary=el('div','','sc-test-card test-publication-summary');$('journal').append(summary);renderPublicationSummary(summary,st);
  renderPublicationSummary($('publishedSummary'),st);
  let controls=$('importManage');if(!controls){controls=el('div','','sc-test-card');controls.id='importManage';$('review').before(controls);}
  controls.replaceChildren();controls.append(el('h3','Gestion de l’import'));
  const cancel=el('button','Annuler le fichier en cours');cancel.type='button';cancel.onclick=()=>{draft=null;$('file').value='';$('review').replaceChildren();$('publish').hidden=true;$('publishResult').hidden=true;renderState();};controls.append(cancel);
  const withdraw=el('button','Retirer et supprimer le planning publié');withdraw.type='button';withdraw.disabled=!st.batch;withdraw.onclick=run(async()=>{const month=$('month').value;if(!st.batch||!confirm('Supprimer toutes les versions importées de '+month+' et leurs notifications simulées, uniquement en test ?'))return;await rpc('withdraw',{month,batch:st.batch});await refresh();$('status').textContent='Planning importé et notifications simulées supprimés.';});controls.append(withdraw);

  const select=el('select');select.setAttribute('aria-label','Moniteur à consulter');select.append(new Option('Choisir une personne',''));
  const view=el('div','','test-personal');$('personal').append(select,view);
  for(const t of st.targets){const d=directory.find(x=>x.id===t.member_id);select.add(new Option(t.label+(d?.reason?' · fiche à vérifier':''),t.identity))}
  select.onchange=()=>{selectedIdentity=select.value;renderPersonal(view,st.targets.filter(t=>{const selected=st.targets.find(x=>x.identity===select.value);return t.identity===select.value||(selected?.member_id&&t.member_id===selected.member_id)}).flatMap(t=>t.items))};
  if(st.targets.length){select.value=st.targets.find(t=>t.identity===selectedIdentity)?.identity||st.targets.find(t=>!t.reason)?.identity||st.targets[0].identity;select.onchange()}
  else view.append(el('p','Aucun planning publié pour ce mois.'));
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
 try{const saved=readSession('.test');if(!saved){$('status').textContent='Connecte-toi avec ton compte de test.';$('testLogin').hidden=false;return;}const session=await call('/auth/v1/token?grant_type=refresh_token',{refresh_token:saved.refresh_token});token=session.access_token;saveSession(session.refresh_token,false,'.test');await refresh();$('work').hidden=false;if(navigation.current==='studio'){const f=$('testStudioFrame');if(!f.getAttribute('src'))f.src=f.dataset.src}}
 catch(e){$('status').textContent=e.message;$('testLogin').hidden=false;return}
 $('refresh').onclick=run(refresh);$('month').onchange=run(async()=>{draft=null;$('publish').hidden=true;$('review').replaceChildren();await refresh()});
 $('read').onclick=run(async()=>{$('publishResult').hidden=true;await refresh();const parsed=await window.readPlanningWorkbook($('file').files[0]);draft=buildTestPayload(parsed,directory);$('month').value=parsed.month;$('review').replaceChildren(el('h2','Vérification de l’import'),el('p',draft.services.length+' affectations · '+draft.days.length+' dates de programme · '+draft.meetings.filter(m=>m.kind==='meeting').length+' réunion(s) confirmée(s) · '+draft.meetings.filter(m=>m.kind==='service').length+' événement(s) collectif(s).'));
  const globalExceptions=draft.exceptions.filter(x=>!x.row?.date);for(const x of globalExceptions)$('review').append(card(x.reason,x.row?.text||'','blocked'));
  const preview=el('div','','test-import-calendar');$('review').append(preview);
  mountStudioImportReview(preview,draft,{onClassify(n,choice){
   draft.meetings=draft.meetings.filter(m=>m.source!==n.source);
   if(choice!=='Ne pas intégrer')draft.meetings.push({kind:'meeting',date:n.date,time:n.time,title:n.text,source:n.source,audience:choice==='Tous les membres'?'all':choice==='Responsables'?'leaders':'group',group:choice});
  }});
  mountActivities($('root'),draft.days,parsed.month);$('publish').hidden=false;$('publish').disabled=draft.exceptions.length>0;
 });
 $('publish').onclick=async()=>{
  if(!draft||draft.exceptions.length)return;
  const b=$('publish'),out=$('publishResult');b.disabled=true;b.textContent='Publication en cours…';out.hidden=false;out.textContent='Enregistrement du planning en test…';
  try{
   const {services,meetings,days}=draft;
   const result=await rpc('publish',{month:$('month').value,payload:{services,meetings,days}});
   if(!result?.batch)throw Error('La base n’a pas confirmé la publication.');
   st=result;draft=null;b.hidden=true;$('review').replaceChildren();out.textContent='Planning publié en test. Aucun envoi réel.';renderState();
   $('status').textContent=out.textContent;openView('journal');
  }catch(err){out.textContent=(draft?'Publication non confirmée : ':'Planning enregistré, affichage à actualiser : ')+err.message;}
  finally{b.textContent='Valider et publier en test';b.disabled=false;}
 };
}
if($('work')&&$('file'))start();



