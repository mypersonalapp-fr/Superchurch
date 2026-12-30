import {readSession,saveSession,clearSession} from './session-store.js';
import {loadMemberPlanning} from './member-planning.js?v=sc-reunions-1';
import {initMeetingBand} from './meeting-band.js?v=sc-reunions-1';
import {initAdmin,renderContactReport} from './admin-space.js?v=sc-alg-1';
import './mono-nav.js?v=space-notifs-1';
import {initPosts} from './mono-posts.js?v=sc-role-sync-1';
import {initAbsences} from './mono-absences.js';
import {initReceived} from './mono-received.js?v=abs-1';
import {initPush} from './mono-push.js';
import {initGaps} from './mono-gaps.js?v=manque-2';
import {initCounter} from './mono-counter.js?v=sc-role-sync-1';
import {renderGroupEffectifs} from './group-effectifs.js?v=sc-role-sync-1';
import {renderStatsTab} from './stats-tab.js?v=sc-role-sync-1';
import {mountSupplies,supplyBadge} from './supplies.js?v=sc-mat-stats-1';
import {askSheet} from './sheet.js';
// Accueil réel isolé des données de démonstration.
const E=window.SC_ENV;
// Planning Studio dans un écran superposé : on ouvre et on ferme sans recharger la page.
const studio={box:null,frame:null,
 make(){if(this.box)return;const b=document.createElement('div');b.id='studioView';b.hidden=true;
  const bk=document.createElement('button');bk.type='button';bk.className='mono-back';bk.textContent='‹ Accueil';bk.onclick=()=>this.close();
  const f=document.createElement('iframe');f.title='Planning Studio';f.setAttribute('loading','eager');
  b.append(bk,f);document.body.append(b);this.box=b;this.frame=f;this.back=bk},
 load(){this.make();if(!this.frame.getAttribute('src'))this.frame.setAttribute('src','planning-atelier.html?embed=1')},
 open(){this.load();this.box.hidden=false;document.documentElement.classList.add('studio-open');window.scrollTo(0,0);this.frame?.contentWindow?.postMessage({type:'sc-planning-refresh-verse'},location.origin)},
 close(){if(!this.box)return;this.box.hidden=true;document.documentElement.classList.remove('studio-open');refreshHomeVerse()}};
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href*="planning-atelier"]');if(a){e.preventDefault();studio.open()}},true);
window.addEventListener('load',()=>setTimeout(()=>{if(adminAllowed||(document.getElementById('studioTile')&&!document.getElementById('studioTile').hidden))studio.load()},2500));
const API=E.API;
const KEY=E.KEY;
const STORE='superchurch.auth.tab.v1'+E.NS;
const $=id=>document.getElementById(id);
let token=null;let adminAllowed=false;let selectedMode="member";let counterAccess=null;
let verseRequest=0;
async function refreshHomeVerse(){
 const id=++verseRequest,card=$('verseCard'),txt=$('verseTxt'),access=token;if(!card||!txt)return;
 card.hidden=!access;if(!access){txt.textContent='';return}
 const heading=card.querySelector('small');
 heading.hidden=true;
 txt.textContent='« Servez l’Éternel avec joie. »\nPsaume 100:2';
 try{const value=await request('/rest/v1/rpc/current_published_verse','POST',{},access);if(id!==verseRequest||token!==access)return;if(typeof value==='string'&&value.trim()){heading.hidden=false;txt.textContent=value;card.hidden=false}}catch{}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshHomeVerse()});
window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==studio.frame?.contentWindow)return;if(e.data?.type==='sc-planning-verse-changed')refreshHomeVerse();if(e.data?.type==='sc-planning-studio-ready'&&studio.back){studio.back.hidden=true;studio.back.style.display='none'};if(e.data?.type==='sc-planning-studio-close')studio.close()});

function unmountAdminEffectif(){const root=$('cntRoot'),original=$('view-counter');if(root&&original&&root.parentElement!==original)original.append(root)}
function mountAdminEffectif(container){if(!adminAllowed)return;const root=$('cntRoot');if(!root)return;container.append(root);counterAccess?.open()}
const adminSpace=initAdmin({API,KEY,getToken:()=>token,openEffectif:mountAdminEffectif,closeEffectif:unmountAdminEffectif});
const niceName=v=>String(v??'').toLocaleLowerCase('fr-FR').replace(/(^|[\s\-’'])(\p{L})/gu,(_,sep,c)=>sep+c.toLocaleUpperCase('fr-FR'));
async function request(path,method='GET',body,access){
 const r=await fetch(API+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('Request failed');const raw=await r.text();return raw?JSON.parse(raw):null;
}
function clear(){clearSession()}
function returnToLogin(){clear();location.replace('auth')}
async function logout(){const old=token;token=null;clear();$('home').hidden=true;try{if(old)await request('/auth/v1/logout','POST',{},old)}catch{}location.replace('auth')}
$('logout').onclick=logout;
async function load(){
 try{
  const saved=readSession();
  if(!saved?.refresh_token){returnToLogin();return}
  const session=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:saved.refresh_token});
  token=session.access_token;
  saveSession(session.refresh_token);
  const user=await request('/auth/v1/user','GET',null,token);
  if(!user.email_confirmed_at)throw Error('Non confirmé');
  const filter='&auth_user_id=eq.'+encodeURIComponent(user.id);
  const rows=await request('/rest/v1/members?select=id,first_name,last_name,gender,group_code,role,active,is_admin,can_plan,can_view_stats,can_export,notify_absences,phone,email'+filter,'GET',null,token);
  if(!Array.isArray(rows)||rows.length!==1||!rows[0].active||rows[0].role==='Formation')throw Error('Non autorisé');
  const personal=await request('/rest/v1/member_personal?select=birth_date&user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
  if(!Array.isArray(personal)||personal.length!==1){await logout();return}
  const m=rows[0];myGroup=m.group_code;$('greeting').textContent='Bonjour '+niceName(m.first_name)+' !';$('group').textContent=m.group_code+' · '+roleWord(m.role,m.first_name,m.gender);$('monoAvatar').textContent=(niceName(m.first_name)[0]||'')+(niceName(m.last_name)[0]||'');
  $('fullName').textContent=[m.first_name,m.last_name].filter(Boolean).map(niceName).join(' ');
  $('email').textContent=user.email||'';
  $('phone').textContent=m.phone||'Non renseigné';
  $('birth').textContent=''+personal[0].birth_date.split('-').reverse().join('/');
  {const f=$('profForm'),eb=$('profEditBtn'),out=$('pfOut');let birthIso=personal[0].birth_date;
   eb.onclick=()=>{$('pfPhone').value=m.phone||'';$('pfBirth').value=birthIso;$('pfEmail').value=user.email||'';out.textContent='';f.hidden=false;eb.hidden=true};
   $('pfCancel').onclick=()=>{f.hidden=true;eb.hidden=false};
   f.onsubmit=async e=>{e.preventDefault();out.textContent='Enregistrement…';
    try{
     const ph=$('pfPhone').value.trim(),bd=$('pfBirth').value||null,em=$('pfEmail').value.trim().toLowerCase();
     await request('/rest/v1/rpc/update_my_profile','POST',{p_phone:ph,p_birth:bd},token);
     m.phone=ph||null;if(bd)birthIso=bd;$('phone').textContent=m.phone||'Non renseigné';if(bd)$('birth').textContent=''+bd.split('-').reverse().join('/');
     let msg='✓ Coordonnées enregistrées.';
     if(em&&em!==(user.email||'').toLowerCase()){
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){out.textContent='Adresse e-mail invalide.';return}
      await request('/auth/v1/user?redirect_to='+encodeURIComponent(location.origin+'/auth'),'PUT',{email:em},token);
      msg+=' Un lien de confirmation a été envoyé à '+em+' : clique dessus pour valider le changement.';
     }
     out.textContent=msg;f.hidden=true;eb.hidden=false;
    }catch{out.textContent='Non enregistré. Vérifie les informations et réessaie.'}
   }}
  adminAllowed=m.is_admin===true;document.querySelectorAll('.av-dot').forEach(b=>b.hidden=!adminAllowed);$('admin').hidden=true;let position=null;
  try {
   const rights=await request('/rest/v1/rpc/my_department_permissions','POST',{},token);position=rights?.position||null;
   const labels=[];
   if(rights?.position==='head')labels.push('Responsable du département');
   if(rights?.position==='deputy')labels.push('Adjointe du département');
   if(rights?.group_approval)labels.push('Première validation : '+(rights.group_approval_targets||[]).join(', '));
   if(rights?.final_approval_available)labels.push('Seconde validation disponible');
   if(rights?.position==='deputy'&&!rights.final_approval_available)labels.push('Seconde validation réservée aux congés de la responsable du département');
   if(rights?.publish_targets?.length)labels.push('Publication : '+rights.publish_targets.map(x=>({all:'Tous',responsables:'Responsables',moniteurs:'Moniteurs',aides:'Aides'}[x]||x)).join(', '));
   if(rights?.statistics)labels.push('Statistiques et exports');
   if(m.is_admin)labels.push('Administrateur : effectifs, statistiques, planning, absences reçues');
   else{if(m.can_view_stats)labels.push('Effectifs et statistiques');if(m.can_plan)labels.push('Planning Studio')}
   if(m.can_export&&!rights?.statistics)labels.push('Export des données');
   if(m.role==='Responsable'&&['BBZ','SK1','SK2/CK','TTF/TTG'].includes(m.group_code))labels.push('Groupe : suivi des effectifs, relances, messages');
   try{if(await request('/rest/v1/rpc/effectif_can_manage','POST',{},token)===true){labels.push('Fiches enfants : registre, allergies, historique');if(m.is_admin||rights?.position==='head')labels.push('Correction des bilans transmis');if(m.is_admin||m.can_export)labels.push('Export des effectifs : classique, médical');}}catch{}
   try{const material=await request('/rest/v1/rpc/supply_role','POST',{},token);if(material==='manager')labels.push('Matériel : demandes, factures, remboursements');else if(material==='controller')labels.push('Matériel : seconde validation, suivi');else if(material==='admin')labels.push('Matériel : consultation, statistiques');}catch{}
   {const box=$('permissionList'),grid=document.createElement('div'),det=document.createElement('div');grid.className='pp-grid';det.className='pp-det';
   const ico=t=>/publication/i.test(t)?'📣':/admin/i.test(t)?'🛡️':/valid/i.test(t)?'✅':/planning/i.test(t)?'📅':/export/i.test(t)?'📤':/stat|effectif/i.test(t)?'📊':'🔑';
   const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
   const items=labels.map(x=>{const k=x.indexOf(' : ');let t=x,v=[x];if(k>0){t=x.slice(0,k);v=x.slice(k+3).split(', ')}else if(x==='Statistiques et exports'){t='Statistiques';v=['Statistiques','Exports']}return {t,v:v.map(cap)}});
   const show=i=>{[...grid.children].forEach((b,j)=>b.classList.toggle('on',j===i));const it=items[i],p=document.createElement('p'),c=document.createElement('div');p.className='pp-l';p.textContent=it.t;c.className='pp-c';it.v.forEach(s=>{const e=document.createElement('i');e.textContent=s;c.append(e)});det.replaceChildren(p,c)};
   items.forEach((it,i)=>{const b=document.createElement('button');b.type='button';b.className='pp-t';const s=document.createElement('span');s.textContent=ico(it.t);b.append(s,document.createTextNode(it.t));b.onclick=()=>show(i);grid.append(b)});
   box.replaceChildren(...(items.length?[grid,det]:[]));if(items.length)show(0)}
   $('permissionStatus').textContent=labels.length?'Droits de coordination du compte':'Accès membre standard';
  }catch{$('permissionStatus').textContent='Droits de coordination indisponibles.'}
initMemberProgramme();
initMeetingBand(request,()=>token);
refreshHomeVerse();
{const privileged=adminAllowed||position==='head'||position==='deputy';initPosts({API,KEY,getToken:()=>token,group:m.group_code,privileged,canModerateAll:adminAllowed||position==='head',minutesGroupOnly:position==='deputy',canWrite:privileged||m.role==='Responsable'});$('studioTile').hidden=!(adminAllowed||position==='head'||m.can_plan===true)}
document.body.dataset.memberId=m.id;initAbsences({API,KEY,getToken:()=>token,memberId:m.id});initGaps({API,KEY,getToken:()=>token});initPush({API,KEY,getToken:()=>token,memberId:m.id});
{const recv=adminAllowed||position==='head'||position==='deputy'||m.role==='Responsable'||m.notify_absences===true;$('receivedTile').hidden=!recv;$('absReceivedTile').hidden=!recv;if(recv)initReceived({API,KEY,getToken:()=>token})}
{const recv2=adminAllowed||position==='head'||m.can_view_stats===true;const groupFollowup=m.role==='Responsable'&&['BBZ','SK1','SK2/CK','TTF/TTG'].includes(m.group_code);counterAccess=initCounter({statsOpts:{canExport:adminAllowed||m.can_export===true},API,KEY,getToken:()=>token,canRead:recv2,canDelete:adminAllowed||position==='head',isAdmin:adminAllowed,meName:niceName(($('greeting').textContent||'').replace(/^Bonjour\s+/,'').replace(/\s*!$/,''))});if(recv2||groupFollowup){const tb=$('teamStatsTile'),box=$('teamStatsRoot'),view=$('view-group');
 const show=on=>{box.hidden=!on;view.querySelector(':scope > h2').hidden=on;view.querySelector(':scope > .mono-card').hidden=on;view.querySelector(':scope > .team-tiles').hidden=on;if(!on)box.replaceChildren()};
 tb.hidden=false;if(!recv2&&groupFollowup){tb.querySelector('strong').textContent='Effectifs du groupe';tb.querySelector('small').textContent='Suivi et relances';tb.onclick=()=>{show(true);renderGroupEffectifs(box,{request,getToken:()=>token,group:m.group_code,onBack:()=>show(false)})};}else{tb.onclick=()=>{show(true);renderStatsTab(box,{API,KEY,getToken:()=>token,only:'eq',onBack:()=>show(false),canExport:adminAllowed||m.can_export===true,canMonitorReport:adminAllowed||position==='head'||m.can_plan===true})};}
 document.querySelector('[data-open="group"]').addEventListener('click',()=>show(false));view.querySelector(':scope > .mono-back').addEventListener('click',()=>show(false))}
 const ex=$('progExportTile'),canProgramme=adminAllowed||position==='head'||m.can_plan===true;ex.hidden=!canProgramme;progShow(false);ex.onclick=()=>{progShow(true);renderStatsTab($('progExportRoot'),{API,KEY,getToken:()=>token,only:'com',initialMonth:$('progList').dataset.month,onBack:()=>progShow(false),canExport:canProgramme,canCommunicationReport:canProgramme})}}
{const sctx={API,KEY,getToken:()=>token};
 $('suppliesTile').addEventListener('click',()=>{mountSupplies($('supRoot'),sctx)});
 try{const allowed=await request('/rest/v1/rpc/contact_report_allowed','POST',{},token);if(allowed===true){$('teamReportsTile').hidden=false;$('teamReportsTile').onclick=()=>renderContactReport($('reportsRoot'),{API,KEY,getToken:()=>token})}}catch{}
 supplyBadge(sctx).then(n=>{const t=$('suppliesTile');t.querySelector('.dot-new')?.remove();if(n>0)t.append(Object.assign(document.createElement('span'),{className:'dot-new',textContent:String(n)}))}).catch(()=>{})}
$('status').hidden=true;if(adminAllowed){let sm=null;try{sm=sessionStorage.getItem('sc.mode'+E.NS)}catch{}let qm=null;try{qm=new URLSearchParams(location.search).get('mode')}catch{}if(qm==='admin'||qm==='member')sm=qm;if(sm==='admin'||sm==='member')chooseMode(sm);else $('modeChooser').hidden=false;}else{$('home').hidden=false;}
  loadMemberPlanning(request,token,m).catch(()=>{});
 }catch{await logout()}
}
window.addEventListener('pageshow',e=>{if(e.persisted){$('home').hidden=true;location.reload()}});
load();

let teamRows=[],editRows=[],teamGeneration=0,myGroup=null;
const teamLabels={Superchurch:'Direction Superchurch',BBZ:'BabyKidz',SK1:'SuperKids 1','SK2/CK':'SuperKids 2 / Champions','TTF/TTG':'TopTeens'};
const teamColors={Superchurch:'#e8d8fb',BBZ:'#ffe59c',SK1:'#cce5ff','SK2/CK':'#d9efbf','TTF/TTG':'#f8cfe4'};
const searchKey=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function teamText(tag,value){const el=document.createElement(tag);el.textContent=value;return el}
function contactLine(parent,label,value,kind){
 const p=teamText('p',label+' : ');
 if(value&&kind==='phone'&&/^\+?[0-9 ()-]{6,30}$/.test(value)){const a=teamText('a',value);a.href='tel:'+value.replace(/[^+0-9]/g,'');p.append(a,document.createTextNode(' · '));const sms=teamText('a','SMS');sms.href='sms:'+value.replace(/[^+0-9]/g,'');p.append(sms)}
 else if(value&&kind==='email'&&/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(value)){const a=teamText('a',value);a.href='mailto:'+value;p.append(a)}
 else p.append(document.createTextNode(value||'Non renseigné'));
 parent.append(p);
}
var MALE=new Set(['aurelio','kevin','jonathan','jean baptiste','joel','wilem','sabi','itou','théophile','theophile','aurelien','aurélien']),UNSURE=new Set([]);
function roleWord(role,first,g){if(role!=='Moniteur')return role;if(g==='H')return 'Moniteur';if(g==='F')return 'Monitrice';const f=String(first||'').trim().toLowerCase();return MALE.has(f)?'Moniteur':UNSURE.has(f)?'Moniteur·trice':'Monitrice'}
let teamSel=null,teamPick=null;
function tmTile(cls,title,sub,fn){const b=document.createElement('button');b.type='button';b.className='tm-tile '+cls;b.append(teamText('b',title));if(sub)b.append(teamText('small',sub));if(fn)b.onclick=fn;return b}
function tmLink(title,sub,href){const a=document.createElement('a');a.className='tm-tile';a.href=href;a.append(teamText('b',title),teamText('small',sub));return a}
function tmName(m){return [m.first_name,m.last_name].filter(Boolean).map(niceName).join(' ')}
function tmRole(m){return m.department_position==='head'?'Responsable du département':m.department_position==='deputy'?'Adjointe du département':m.role_marker==='Responsable'?'Responsable':m.role_marker==='Aide'?'Aide':roleWord('Moniteur',m.first_name,m.gender)}
function tmBack(label,fn){const b=document.createElement('button');b.type='button';b.className='mono-back tm-back';b.textContent='‹ '+label;b.onclick=fn;return b}
function showTeam(){
 const q=searchKey($('teamSearch').value.trim()),root=$('teamGroups');root.replaceChildren();
 const sorted=a=>[...a].sort((x,y)=>x.first_name.localeCompare(y.first_name,'fr')||String(x.last_name||'').localeCompare(String(y.last_name||''),'fr'));
 const grid=()=>{const g=document.createElement('div');g.className='tm-grid';return g};
 const memberTile=(m,showGroup)=>tmTile(m.role_marker==='Responsable'?'tm-resp':'',tmName(m),showGroup?(teamLabels[m.group_code]||m.group_code):tmRole(m),()=>{teamPick=m;showTeam()});
 const filtered=teamRows.filter(m=>searchKey([m.first_name,m.last_name,m.group_code,teamLabels[m.group_code]].join(' ')).includes(q));
 $('teamStatus').textContent='';
 if(teamPick&&!q){
  const m=teamPick;
  root.append(tmBack('Retour',()=>{teamPick=null;showTeam()}));
  root.append(teamText('h3',tmName(m)));
  const g=grid();g.append(tmTile('tm-wide tm-static',teamLabels[m.group_code]||m.group_code,tmRole(m)));
  const ph=m.phone&&/^\+?[0-9 ()-]{6,30}$/.test(m.phone)?m.phone.replace(/[^+0-9]/g,''):null;
  const em=m.email&&/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(m.email)?m.email:null;
  g.append(ph?tmLink('Appeler',m.phone,'tel:'+ph):tmTile('tm-static','Appeler','Non renseigné'));
  g.append(ph?tmLink('SMS',m.phone,'sms:'+ph):tmTile('tm-static','SMS','Non renseigné'));
  const e=em?tmLink('E-mail',em,'mailto:'+em):tmTile('tm-static','E-mail','Non renseigné');e.classList.add('tm-wide');g.append(e);
  if(m.birth_date)g.append(tmTile('tm-wide tm-static','Date de naissance',m.birth_date.split('-').reverse().join('/')));
  root.append(g);return;
 }
 if(q){
  const g=grid();for(const m of sorted(filtered))g.append(memberTile(m,true));
  if(!g.children.length)root.append(teamText('p','Personne ne correspond à cette recherche.'));else root.append(g);
  return;
 }
 const keys=[...Object.keys(teamLabels),...new Set(teamRows.map(m=>m.group_code).filter(x=>!Object.hasOwn(teamLabels,x)))];
 const count=k=>teamRows.filter(m=>m.group_code===k).length;
 if(teamSel){
  root.append(tmBack('Groupes',()=>{teamSel=null;showTeam()}));
  root.append(teamText('h3',teamLabels[teamSel]||teamSel));
  const g=grid();for(const m of sorted(teamRows.filter(m=>m.group_code===teamSel)))g.append(memberTile(m,false));
  root.append(g);return;
 }
 const first=document.createElement('div');first.className='tm-grid';
 if(myGroup&&count(myGroup))first.append(tmTile('tm-mine tm-wide','Mon groupe · '+(teamLabels[myGroup]||myGroup),count(myGroup)+' personnes · touche pour ouvrir',()=>{teamSel=myGroup;showTeam()}));
 if(first.children.length)root.append(first);
 const rest=keys.filter(k=>k!==myGroup&&count(k));
 if(rest.length){const sub=teamText('p','Les autres groupes');sub.className='tm-sub';root.append(sub);const g=grid();for(const k of rest)g.append(tmTile('',teamLabels[k]||k,String(count(k)),()=>{teamSel=k;showTeam()}));root.append(g)}
}
function selectTeamMember(){const m=editRows.find(x=>x.id===$('teamMember').value);$('teamSave').disabled=!m;if(m){$('teamGroup').value=m.group_code;$('teamRole').value=m.role}}
async function loadTeam(){
 const generation=++teamGeneration;$('teamStatus').textContent='Chargement…';$('teamEdit').hidden=true;
 const [members,editable]=await Promise.all([request('/rest/v1/rpc/team_directory','POST',{},token),request('/rest/v1/rpc/editable_team_assignments','POST',{},token)]);
 if(generation!==teamGeneration||!token)return;
 teamRows=Array.isArray(members)?members:[];editRows=Array.isArray(editable)?editable:[];
 showTeam();$('teamMember').replaceChildren(...editRows.map(m=>{const o=teamText('option',[niceName(m.first_name),niceName(m.last_name),m.group_code].filter(Boolean).join(' · '));o.value=m.id;return o}));
 $('teamEdit').hidden=true;selectTeamMember();
}
$('teamOpen').onclick=async()=>{if(!token)return;teamSel=null;teamPick=null;$('teamPanel').hidden=false;$('teamSearch').value='';$('teamOpen').disabled=true;try{await loadTeam()}catch{$('teamGroups').replaceChildren();$('teamStatus').textContent='Annuaire indisponible. Reconnecte-toi si nécessaire.'}finally{$('teamOpen').disabled=false}};
$('teamClose').onclick=()=>{teamGeneration++;teamRows=[];editRows=[];$('teamGroups').replaceChildren();$('teamMember').replaceChildren();$('teamEdit').hidden=true;$('teamPanel').hidden=true;$('teamEditStatus').textContent=''};
$('teamSearch').oninput=showTeam;$('teamMember').onchange=selectTeamMember;
$('teamSave').onclick=async()=>{
 if(!token||!adminAllowed||selectedMode!=='admin'||$('teamEdit').hidden)return;
 const m=editRows.find(x=>x.id===$('teamMember').value);if(!m)return;
 const new_group=$('teamGroup').value,new_role=$('teamRole').value;
 if(new_group===m.group_code&&new_role===m.role){$('teamEditStatus').textContent='Aucun changement.';return}
 if(!await askSheet('Enregistrer la nouvelle affectation de ' +niceName(m.first_name)+' ?','Oui, enregistrer'))return;
 $('teamSave').disabled=true;
 try{await request('/rest/v1/rpc/change_team_assignment','POST',{target_id:m.id,new_group,new_role},token);$('teamEditStatus').textContent='Modification enregistrée.';await loadTeam()}
 catch{$('teamEditStatus').textContent='Modification refusée ou connexion expirée.'}
 finally{selectTeamMember()}
};

function chooseMode(mode){if(!adminAllowed)return;selectedMode=mode;try{sessionStorage.setItem('sc.mode'+E.NS,mode)}catch{}$('modeChooser').hidden=true;$('modeSwitch').hidden=false;$('home').hidden=false;$('memberArea').hidden=mode==='admin';$('admin').hidden=mode!=='admin';if(mode==='admin'){adminSpace.open();}else{adminSpace.close();}window.scrollTo(0,0)}
const spAll=[...document.querySelectorAll('.av-wrap')];const spClose=()=>spAll.forEach(w=>{w.querySelector('.av-menu').hidden=true;w.querySelector('.av-dot').setAttribute('aria-expanded','false')});spAll.forEach(w=>{const b=w.querySelector('.av-dot'),mn=w.querySelector('.av-menu');b.onclick=e=>{e.stopPropagation();const o=mn.hidden;spClose();mn.hidden=!o;b.setAttribute('aria-expanded',o?'true':'false')}});document.addEventListener('click',e=>{if(!e.target.closest||!e.target.closest('.av-menu'))spClose()});document.querySelectorAll('.go-member').forEach(b=>b.onclick=()=>{spClose();chooseMode('member')});document.querySelectorAll('.go-admin').forEach(b=>b.onclick=()=>{spClose();chooseMode('admin')});document.querySelectorAll('.go-off').forEach(b=>{b.hidden=!E.IS_TEST;b.onclick=()=>{location.href='espace.html?test=0'}});document.querySelectorAll('.go-test').forEach(b=>b.onclick=()=>{spClose();$('chooseTest').click()});
$('chooseMember').onclick=()=>chooseMode('member');$('chooseAdmin').onclick=()=>chooseMode('admin');$('modeSwitch').onclick=()=>{if(!adminAllowed)return;try{sessionStorage.removeItem('sc.mode'+E.NS)}catch{}adminSpace.close();$('admin').hidden=true;$('home').hidden=true;$('modeSwitch').hidden=true;$('modeChooser').hidden=false;selectedMode='member';};

function progShow(on){$('view-programme').querySelector('h2').hidden=on;$('progExportRoot').hidden=!on;$('progMain').hidden=on}
function initMemberProgramme(){
 const root=$('progList');
 let month,sequence=0;
 function add(parent,tag,value){
  const node=document.createElement(tag);node.textContent=value;parent.append(node);return node;
 }
 function card(title){
  const box=add(root,'article','');box.className='mono-card';add(box,'h3',title);return box;
 }
 /* Cahier (maquette validée le 30/12) : un onglet par dimanche, le verset et les exports sur leur page. */
 let tab=null,data=null;
 const dayDate=(d,o)=>new Date(d+'T12:00:00Z').toLocaleDateString('fr-FR',{...o,timeZone:'UTC'});
 /* Ponctuation automatique à l'affichage ; le texte enregistré ne change pas. */
 function punct(text){
  let t=(text||'').trim().replace(/[ \t]*:[ \t]*(?=\p{L})/gu,' : ').replace(/[ \t]+([,.])/g,'$1').replace(/,(?=\p{L})/gu,', ').replace(/[ \t]{2,}/g,' ');
  if(!t)return '';
  const open=t.split('(').length-t.split(')').length;
  if(open>0)t=t.replace(/[.\s]+$/,'')+')'.repeat(open);
  else if(open<0&&t.endsWith(')'))t=t.slice(0,-1);
  t=t[0].toLocaleUpperCase('fr-FR')+t.slice(1);
  return /[.!?…»"]$/.test(t)?t:t+'.';
 }
 function theme(message){
  const m=(message||'').match(/r[ée]solution pour\s+([^(:]+)/i);
  if(!m)return '';
  const name=m[1].trim(),icon=/c(oe|œ)ur/i.test(name)?'💛':/esprit/i.test(name)?'🕊️':/bouche/i.test(name)?'🗣️':/main/i.test(name)?'🤝':'🌈';
  return icon+' '+name[0].toLocaleUpperCase('fr-FR')+name.slice(1);
 }
 function el(parent,tag,cls,label){const n=add(parent,tag,label??'');n.className=cls;return n}
 function fit(){const book=root.querySelector('.cah');if(book&&book.offsetParent)book.style.height=Math.max(390,innerHeight-book.getBoundingClientRect().top-26)+'px'}
 addEventListener('resize',fit);
 function paint(){
  root.replaceChildren();
  const book=el(root,'div','cah'),tabs=el(book,'div','cah-tabs'),paper=el(book,'section','cah-paper');
  tabs.setAttribute('role','tablist');paper.setAttribute('aria-live','polite');
  const buttons=new Map();
  function head(badge,month,title,sub){
   const h=el(paper,'div','cah-head'),d=el(h,'span','cah-date');el(d,'b','',badge);if(month)el(d,'i','',month);
   const t=el(h,'div','');el(t,'h3','',title);if(sub)el(t,'span','cah-theme',sub);
  }
  function note(cls,label,text){const n=el(paper,'div','cah-note '+cls);if(label)el(n,'strong','',label);el(n,'p','',text)}
  function show(key){
   tab=key;for(const [k,b] of buttons)b.setAttribute('aria-selected',String(k===key));
   paper.replaceChildren();
   if(key==='verse'){
    head('📖','','Verset du mois',$('progMonth').textContent);
    note('cah-verse','',data.verse?.trim()?data.verse.split(/\s*\/\s*/).map(punct).join('\n\n⭐\n\n'):'À venir');
    const tile=$('progExportTile');
    if(tile&&!tile.hidden){const b=el(paper,'button','cah-export','📄 PDF et Excel');b.type='button';b.onclick=()=>tile.click()}
    return;
   }
   const day=data.days.find(d=>d.date===key);
   head(String(+key.slice(8)),dayDate(key,{month:'short'}),'Dimanche',theme(day.message));
   note('cah-am','☀️ Matin · Message',punct(day.message)||'À venir');
   note('cah-pm','🎨 Après-midi · Activité',punct(day.activity)||'À venir');
  }
  function addTab(key,top,bottom,label){
   const b=el(tabs,'button','');b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-label',label);el(b,'b','',top);el(b,'span','',bottom);b.onclick=()=>show(key);buttons.set(key,b);
  }
  addTab('verse','📖','Verset','Verset du mois');
  for(const day of data.days)addTab(day.date,String(+day.date.slice(8)),dayDate(day.date,{month:'short'}),dayDate(day.date,{weekday:'long',day:'numeric',month:'long'}));
  const today=new Date().toLocaleDateString('sv-SE');
  show(buttons.has(tab)?tab:(data.days.find(d=>d.date>=today)?.date??data.days[0]?.date??'verse'));
  requestAnimationFrame(fit);
 }
 async function render(){
  const rev=++sequence,access=token;root.dataset.month=month.toISOString().slice(0,7);
  $('progMonth').textContent=month.toLocaleDateString('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'});
  root.replaceChildren();card('Chargement…');
  try{
   const result=await request('/rest/v1/rpc/member_published_programme','POST',{p_month:month.toISOString().slice(0,10)},access);
   if(rev!==sequence||access!==token)return;
   root.replaceChildren();
   if(!result.has_planning){card('Aucun planning publié pour ce mois.');return}
   data=result;tab=null;paint();
  }catch{
   if(rev!==sequence||access!==token)return;
   root.replaceChildren();add(card('Programme indisponible'),'button','Réessayer').onclick=render;
  }
 }
 document.querySelector('[data-open="programme"]').addEventListener('click',()=>{progShow(false);
  const [m,y]=new Intl.DateTimeFormat('fr-FR',{month:'2-digit',year:'numeric',timeZone:'Europe/Paris'}).format(new Date()).split('/');
  month=new Date(Date.UTC(+y,+m-1,1));render();
 });
 for(const [id,delta] of [['progPrev',-1],['progNext',1]])$(id).onclick=()=>{month.setUTCMonth(month.getUTCMonth()+delta);render()};
}

