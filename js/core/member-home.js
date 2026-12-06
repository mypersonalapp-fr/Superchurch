import {readSession,saveSession,clearSession} from './session-store.js';
import {loadMemberPlanning} from './member-planning.js';
import {initAdmin} from './admin-space.js';
import './mono-nav.js';
import {initPosts} from './mono-posts.js';
import {initAbsences} from './mono-absences.js';
import {initReceived} from './mono-received.js';
import {initPush} from './mono-push.js';
import {initCounter} from './mono-counter.js';
import {renderStatsTab} from './stats-tab.js';
// Accueil réel isolé des données de démonstration.
const E=window.SC_ENV;
// Planning Studio dans un écran superposé : on ouvre et on ferme sans recharger la page.
const studio={box:null,frame:null,
 make(){if(this.box)return;const b=document.createElement('div');b.id='studioView';b.hidden=true;
  const bk=document.createElement('button');bk.type='button';bk.className='mono-back';bk.textContent='‹ Accueil';bk.onclick=()=>this.close();
  const f=document.createElement('iframe');f.title='Planning Studio';f.setAttribute('loading','eager');
  b.append(bk,f);document.body.append(b);this.box=b;this.frame=f},
 load(){this.make();if(!this.frame.getAttribute('src'))this.frame.setAttribute('src','planning-atelier.html?embed=1')},
 open(){this.load();this.box.hidden=false;document.documentElement.classList.add('studio-open');window.scrollTo(0,0)},
 close(){if(!this.box)return;this.box.hidden=true;document.documentElement.classList.remove('studio-open')}};
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href*="planning-atelier"]');if(a){e.preventDefault();studio.open()}},true);
window.addEventListener('load',()=>setTimeout(()=>{if(adminAllowed||(document.getElementById('studioTile')&&!document.getElementById('studioTile').hidden))studio.load()},2500));
const API=E.API;
const KEY=E.KEY;
const STORE='superchurch.auth.tab.v1'+E.NS;
const $=id=>document.getElementById(id);
let token=null;let adminAllowed=false;let selectedMode="member";
const adminSpace=initAdmin({API,KEY,getToken:()=>token});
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
  const rows=await request('/rest/v1/members?select=id,first_name,last_name,group_code,role,active,is_admin,can_plan,can_view_stats,notify_absences,phone,email'+filter,'GET',null,token);
  if(!Array.isArray(rows)||rows.length!==1||!rows[0].active||rows[0].role==='Formation')throw Error('Non autorisé');
  const personal=await request('/rest/v1/member_personal?select=birth_date&user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
  if(!Array.isArray(personal)||personal.length!==1){await logout();return}
  const m=rows[0];myGroup=m.group_code;$('greeting').textContent='Bonjour '+niceName(m.first_name)+' !';$('group').textContent=m.group_code+' · '+m.role;$('monoAvatar').textContent=(niceName(m.first_name)[0]||'')+(niceName(m.last_name)[0]||'');
  $('fullName').textContent=[m.first_name,m.last_name].filter(Boolean).map(niceName).join(' ');
  $('email').textContent=user.email||'';
  $('phone').textContent=m.phone||'Téléphone non renseigné';
  $('birth').textContent='Date de naissance : '+personal[0].birth_date.split('-').reverse().join('/');
  {const f=$('profForm'),eb=$('profEditBtn'),out=$('pfOut');let birthIso=personal[0].birth_date;
   eb.onclick=()=>{$('pfPhone').value=m.phone||'';$('pfBirth').value=birthIso;$('pfEmail').value=user.email||'';out.textContent='';f.hidden=false;eb.hidden=true};
   $('pfCancel').onclick=()=>{f.hidden=true;eb.hidden=false};
   f.onsubmit=async e=>{e.preventDefault();out.textContent='Enregistrement…';
    try{
     const ph=$('pfPhone').value.trim(),bd=$('pfBirth').value||null,em=$('pfEmail').value.trim().toLowerCase();
     await request('/rest/v1/rpc/update_my_profile','POST',{p_phone:ph,p_birth:bd},token);
     m.phone=ph||null;if(bd)birthIso=bd;$('phone').textContent=m.phone||'Téléphone non renseigné';if(bd)$('birth').textContent='Date de naissance : '+bd.split('-').reverse().join('/');
     let msg='✓ Coordonnées enregistrées.';
     if(em&&em!==(user.email||'').toLowerCase()){
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){out.textContent='Adresse e-mail invalide.';return}
      await request('/auth/v1/user?redirect_to='+encodeURIComponent(location.origin+'/auth'),'PUT',{email:em},token);
      msg+=' Un lien de confirmation a été envoyé à '+em+' : clique dessus pour valider le changement.';
     }
     out.textContent=msg;f.hidden=true;eb.hidden=false;
    }catch{out.textContent='Non enregistré. Vérifie les informations et réessaie.'}
   }}
  adminAllowed=m.is_admin===true;$('admin').hidden=true;let position=null;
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
   $('permissionList').replaceChildren(...labels.map(x=>{const li=document.createElement('li');li.textContent=x;return li}));
   $('permissionStatus').textContent=labels.length?'Droits de coordination du compte':'Accès membre standard';
  }catch{$('permissionStatus').textContent='Droits de coordination indisponibles.'}
{const pp=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit'}).formatToParts(new Date()),mm=pp.find(x=>x.type==='year').value+'-'+pp.find(x=>x.type==='month').value+'-01';request('/rest/v1/monthly_verses?select=text&month_start=eq.'+mm,'GET',null,token).then(r=>{if(r&&r[0]&&r[0].text){$('verseTxt').textContent=r[0].text;$('verseCard').hidden=false}}).catch(()=>{})}
{const privileged=adminAllowed||position==='head'||position==='deputy';initPosts({API,KEY,getToken:()=>token,group:m.group_code,privileged,canWrite:privileged||m.role==='Responsable'});$('studioTile').hidden=!(privileged||m.can_plan===true)}
document.body.dataset.memberId=m.id;initAbsences({API,KEY,getToken:()=>token,memberId:m.id});initPush({API,KEY,getToken:()=>token,memberId:m.id});
{const recv=adminAllowed||position==='head'||position==='deputy'||m.role==='Responsable'||m.can_plan===true||m.notify_absences===true;$('receivedTile').hidden=!recv;if(recv)initReceived({API,KEY,getToken:()=>token})}
{const recv2=adminAllowed||position==='head'||position==='deputy'||m.can_view_stats===true;initCounter({API,KEY,getToken:()=>token,canRead:recv2,canDelete:adminAllowed||position==='head',meName:niceName(($('greeting').textContent||'').replace(/^Bonjour\s+/,'').replace(/\s*!$/,''))});if(recv2){const st=$('statsTile');st.hidden=false;st.addEventListener('click',()=>renderStatsTab($('statsRoot'),{API,KEY,getToken:()=>token}))}}
$('status').hidden=true;if(adminAllowed){let sm=null;try{sm=sessionStorage.getItem('sc.mode'+E.NS)}catch{}if(sm==='admin'||sm==='member')chooseMode(sm);else $('modeChooser').hidden=false;}else{$('home').hidden=false;}
  loadMemberPlanning(request,token).catch(()=>{});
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
function showTeam(){
 const q=searchKey($('teamSearch').value.trim()),root=$('teamGroups');root.replaceChildren();
 const filtered=teamRows.filter(m=>searchKey([m.first_name,m.last_name,m.group_code,teamLabels[m.group_code]].join(' ')).includes(q));
 const mine=document.createElement('section'),others=document.createElement('section');mine.className=others.className='mono-card';
 mine.append(teamText('h3','Mon groupe'));others.append(teamText('h3','Les autres groupes'));
 for(const group of [...Object.keys(teamLabels),...new Set(filtered.map(m=>m.group_code).filter(g=>!Object.hasOwn(teamLabels,g)))]){
 const members=filtered.filter(m=>m.group_code===group).sort((a,b)=>a.first_name.localeCompare(b.first_name,'fr')||String(a.last_name||'').localeCompare(String(b.last_name||''),'fr'));
 if(!members.length)continue;
 const own=group===myGroup;
 const panel=document.createElement('details');panel.className='card';panel.open=!!q||own;panel.style.backgroundColor=teamColors[group]||'';
 panel.append(teamText('summary',(teamLabels[group]||group)+' ('+members.length+')'));
 for(const m of members){
 const item=document.createElement('details');item.className='card';
 const summary=document.createElement('summary');const name=[m.first_name,m.last_name].filter(Boolean).map(niceName).join(' ');
 if(m.role_marker==='Responsable'){summary.append(teamText('strong','👩‍⚖️ '+name))}else summary.textContent=(m.role_marker==='Aide'?'🟣 ':'')+name;
 item.append(summary,teamText('p','Groupe : '+(teamLabels[group]||group)));
 if(m.department_position==='head')item.append(teamText('p','Responsable du département'));
 if(m.department_position==='deputy')item.append(teamText('p','Adjointe du département'));
 contactLine(item,'Téléphone',m.phone,'phone');contactLine(item,'E-mail',m.email,'email');
 if(m.birth_date)item.append(teamText('p','Date de naissance : '+m.birth_date.split('-').reverse().join('/')));
 panel.append(item);
 }
 (own?mine:others).append(panel);
 }
 if(mine.children.length>1)root.append(mine);
 if(others.children.length>1)root.append(others);
 $('teamStatus').textContent=filtered.length+' membre(s) affiché(s) sur '+teamRows.length+'.';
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
$('teamOpen').onclick=async()=>{if(!token)return;$('teamPanel').hidden=false;$('teamSearch').value='';$('teamOpen').disabled=true;try{await loadTeam()}catch{$('teamGroups').replaceChildren();$('teamStatus').textContent='Annuaire indisponible. Reconnecte-toi si nécessaire.'}finally{$('teamOpen').disabled=false}};
$('teamClose').onclick=()=>{teamGeneration++;teamRows=[];editRows=[];$('teamGroups').replaceChildren();$('teamMember').replaceChildren();$('teamEdit').hidden=true;$('teamPanel').hidden=true;$('teamEditStatus').textContent=''};
$('teamSearch').oninput=showTeam;$('teamMember').onchange=selectTeamMember;
$('teamSave').onclick=async()=>{
 if(!token||!adminAllowed||selectedMode!=='admin'||$('teamEdit').hidden)return;
 const m=editRows.find(x=>x.id===$('teamMember').value);if(!m)return;
 const new_group=$('teamGroup').value,new_role=$('teamRole').value;
 if(new_group===m.group_code&&new_role===m.role){$('teamEditStatus').textContent='Aucun changement.';return}
 if(!confirm('Enregistrer la nouvelle affectation de ' +niceName(m.first_name)+' ?'))return;
 $('teamSave').disabled=true;
 try{await request('/rest/v1/rpc/change_team_assignment','POST',{target_id:m.id,new_group,new_role},token);$('teamEditStatus').textContent='Modification enregistrée.';await loadTeam()}
 catch{$('teamEditStatus').textContent='Modification refusée ou connexion expirée.'}
 finally{selectTeamMember()}
};

function chooseMode(mode){if(!adminAllowed)return;selectedMode=mode;try{sessionStorage.setItem('sc.mode'+E.NS,mode)}catch{}$('modeChooser').hidden=true;$('modeSwitch').hidden=false;$('home').hidden=false;$('memberArea').hidden=mode==='admin';$('admin').hidden=mode!=='admin';if(mode==='admin'){adminSpace.open();}else{adminSpace.close();}window.scrollTo(0,0)}
$('chooseMember').onclick=()=>chooseMode('member');$('chooseAdmin').onclick=()=>chooseMode('admin');$('modeSwitch').onclick=()=>{if(!adminAllowed)return;try{sessionStorage.removeItem('sc.mode'+E.NS)}catch{}adminSpace.close();$('admin').hidden=true;$('home').hidden=true;$('modeSwitch').hidden=true;$('modeChooser').hidden=false;selectedMode='member';};
