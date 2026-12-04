import {loadMemberPlanning} from './member-planning.js';
// Accueil réel isolé des données de démonstration.
const API='https://ssjtajnqcdyfhzafllwh.supabase.co';
const KEY='sb_publishable_-tOWnKIXv2qKXz0BivcKnw_OnC4cENA';
const STORE='superchurch.auth.tab.v1';
const $=id=>document.getElementById(id);
let token=null;let adminAllowed=false;let selectedMode="member";
const niceName=v=>String(v??'').toLocaleLowerCase('fr-FR').replace(/(^|[\s\-’'])(\p{L})/gu,(_,sep,c)=>sep+c.toLocaleUpperCase('fr-FR'));
async function request(path,method='GET',body,access){
 const r=await fetch(API+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('Request failed');const raw=await r.text();return raw?JSON.parse(raw):null;
}
function clear(){try{sessionStorage.removeItem(STORE)}catch{}}
function returnToLogin(){clear();location.replace('auth')}
async function logout(){const old=token;token=null;clear();$('home').hidden=true;try{if(old)await request('/auth/v1/logout','POST',{},old)}catch{}location.replace('auth')}
$('logout').onclick=logout;
async function load(){
 try{
  const saved=JSON.parse(sessionStorage.getItem(STORE)||'null');
  if(!saved?.refresh_token){returnToLogin();return}
  const session=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:saved.refresh_token});
  token=session.access_token;
  sessionStorage.setItem(STORE,JSON.stringify({refresh_token:session.refresh_token}));
  const user=await request('/auth/v1/user','GET',null,token);
  if(!user.email_confirmed_at)throw Error('Non confirmé');
  const filter='&auth_user_id=eq.'+encodeURIComponent(user.id);
  const rows=await request('/rest/v1/members?select=first_name,last_name,group_code,role,active,is_admin,phone,email'+filter,'GET',null,token);
  if(!Array.isArray(rows)||rows.length!==1||!rows[0].active||rows[0].role==='Formation')throw Error('Non autorisé');
  const personal=await request('/rest/v1/member_personal?select=birth_date&user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
  if(!Array.isArray(personal)||personal.length!==1){await logout();return}
  const m=rows[0];$('greeting').textContent='Bonjour '+niceName(m.first_name)+' !';$('group').textContent=m.group_code+' · '+m.role;
  $('fullName').textContent=[m.first_name,m.last_name].filter(Boolean).map(niceName).join(' ');
  $('email').textContent=user.email||'';
  $('phone').textContent=m.phone||'Téléphone non renseigné';
  $('birth').textContent='Date de naissance : '+personal[0].birth_date.split('-').reverse().join('/');
  adminAllowed=m.is_admin===true;$('admin').hidden=true;
  try {
   const rights=await request('/rest/v1/rpc/my_department_permissions','POST',{},token);
   const labels=[];
   if(rights?.position==='head')labels.push('Responsable du département');
   if(rights?.position==='deputy')labels.push('Adjointe du département');
   if(rights?.group_approval)labels.push('Première validation : '+(rights.group_approval_targets||[]).join(', '));
   if(rights?.final_approval_available)labels.push('Seconde validation disponible');
   if(rights?.position==='deputy'&&!rights.final_approval_available)labels.push('Seconde validation réservée aux congés de la responsable du département');
   if(rights?.publish_targets?.length)labels.push('Publication : '+rights.publish_targets.map(x=>({all:'Tous',responsables:'Responsables',moniteurs:'Moniteurs',aides:'Aides'}[x]||x)).join(', '));
   if(rights?.statistics)labels.push('Statistiques et exports');
   $('permissionList').replaceChildren(...labels.map(x=>{const li=document.createElement('li');li.textContent=x;return li}));
   $('permissionStatus').textContent=labels.length?'Droits de coordination du compte':'Accès membre standard';
  }catch{$('permissionStatus').textContent='Droits de coordination indisponibles.'}
$('status').hidden=true;if(adminAllowed){$('modeChooser').hidden=false;}else{$('home').hidden=false;}
  loadMemberPlanning(request,token).catch(()=>{});
 }catch{await logout()}
}
window.addEventListener('pageshow',e=>{if(e.persisted){$('home').hidden=true;location.reload()}});
load();

let directory=[];
let adminMode='dashboard';
const adminLabels={members:'Gestion des membres',add:'Ajouter un membre',invites:'Invitations',rights:'Autorisations',stats:'Statistiques des comptes'};
function setAdminMode(mode){
 adminMode=mode;
 const add=mode==='add',stats=mode==='stats',dashboard=mode==='dashboard';
 $('adminPanel').dataset.mode=mode;
 $('adminDashboardBack').hidden=dashboard;
 $('adminDashboard').hidden=!dashboard;
 $('memberCreate').hidden=!add;$('memberList').hidden=add||dashboard;
 $('memberSearch').parentElement.hidden=add||stats||dashboard;
 document.querySelector('label[for="memberSearch"]').hidden=add||stats||dashboard;
 $('addMember').hidden=true;
 $('adminModeHeading').textContent=adminLabels[mode]||'';$('adminModeHeading').hidden=dashboard;
 $('adminStatusFilter').hidden=mode!=='invites';
 for(const el of $('adminNav').querySelectorAll('button'))el.setAttribute('aria-pressed',String(el.dataset.mode===mode));
 renderDirectory();
}
function renderDirectory(){
 const query=searchKey($('memberSearch').value.trim());
 const list=$('memberList');list.replaceChildren();
 if(adminMode==='add'||adminMode==='dashboard')return;
 if(adminMode==='stats'){
 const counts={};for(const m of directory)counts[m.account_status]=(counts[m.account_status]||0)+1;
 for(const label of ['Actif','Activation en attente','Non invité','Adresse manquante','Désactivé']){
 const c=document.createElement('section');c.className='card';c.append(teamText('strong',label),teamText('p',String(counts[label]||0)));list.append(c)}
 return;
 }
 const statusFilter=$('adminStatusFilter').value;
 const filtered=directory.filter(m=>searchKey([m.first_name,m.last_name,m.group_code,m.role,m.account_status,adminMode==='rights'?'':m.email].join(' ')).includes(query)&&(adminMode!=='invites'||!statusFilter||m.account_status===statusFilter));
 for(const m of filtered){
 const card=document.createElement('section');card.className='card';card.dataset.group=m.group_code;
 card.append(teamText('strong',[m.first_name,m.last_name].filter(Boolean).map(niceName).join(' ')),teamText('p',m.group_code+' · '+m.role));
 if(adminMode==='rights'){
 card.append(teamText('p','Statistiques : '+(m.can_view_stats||m.is_admin||m.department_position==='head'?'oui':'non')+' · Export : '+(m.can_export||m.is_admin||m.department_position==='head'?'oui':'non')));
 card.append(makeAdminEditor(m,true));
 }else{
 card.append(teamText('p',m.account_status),teamText('p',m.email||'Adresse e-mail manquante'));
 if(adminMode==='members')card.append(makeAdminEditor(m));
 if(adminMode==='invites'&&m.active&&!m.is_admin&&m.role!=='Formation'&&m.email&&(!m.linked||m.account_status==='Activation en attente')){
 const resend=m.linked;
 const btn=teamText('button',resend?'↻ Relancer l’invitation':'✉ Envoyer une invitation');btn.type='button';btn.className='btn';
 const status=teamText('p','');status.setAttribute('role','status');
 btn.onclick=async()=>{
 if(!token||$('admin').hidden||!confirm((resend?'Relancer ':'Inviter ')+niceName(m.first_name)+' ('+m.email+') ?'))return;
 btn.disabled=true;status.textContent='Envoi en cours…';
 try{
 const response=await fetch(API+'/functions/v1/invite-member',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({member_id:m.id,action:resend?'resend':'invite'})});
 const result=await response.json();if(!response.ok){status.textContent=result.message||'Envoi impossible.';return}
 await $('adminOpen').onclick();$('adminStatus').textContent=result.message||'Envoi confirmé.';
 }catch{status.textContent='Envoi non confirmé. Actualise avant de réessayer.'}finally{btn.disabled=false}
 };card.append(btn,status);
 }
 }
 list.append(card);
 }
 if(!filtered.length)list.textContent='Aucun membre trouvé.';
}
const nav=document.createElement('nav');nav.id='adminNav';nav.setAttribute('aria-label','Rubriques administrateur');
for(const [mode,label] of Object.entries(adminLabels)){const b=document.createElement('button');b.type='button';b.className='admin-secondary';b.dataset.mode=mode;const glyph=teamText('span',({members:'♟',add:'＋',invites:'✉',rights:'⛨',stats:'▥'})[mode]);glyph.className='admin-tile-icon';glyph.setAttribute('aria-hidden','true');b.append(glyph,teamText('span',label),teamText('span','›'));b.onclick=()=>{$('memberSearch').value='';setAdminMode(mode)};nav.append(b)}
const heading=document.createElement('h3');heading.id='adminModeHeading';
const filter=document.createElement('select');filter.id='adminStatusFilter';filter.setAttribute('aria-label','Filtrer les invitations');
for(const label of ['','Non invité','Activation en attente','Actif','Désactivé','Adresse manquante']){const o=document.createElement('option');o.value=label;o.textContent=label||'Tous les statuts';filter.append(o)}
filter.hidden=true;filter.onchange=renderDirectory;
const dashboard=document.createElement('div');dashboard.id='adminDashboard';
const counters=document.createElement('div');counters.className='admin-counters';dashboard.append(counters);
const quick=document.createElement('section');quick.className='admin-quick';quick.append(teamText('h3','Annuaire de l’équipe'));
const q=document.createElement('input');q.type='search';q.placeholder='Rechercher un membre ou un groupe…';q.setAttribute('aria-label','Rechercher un membre ou un groupe');quick.append(q);
const groups=document.createElement('div');quick.append(groups);dashboard.append(quick);
const assign=document.createElement('section');assign.className='admin-quick';assign.append(teamText('h3','Modifier une affectation'));
const go=teamText('button','Choisir un membre ›');go.type='button';go.className='admin-secondary';go.onclick=()=>setAdminMode('rights');assign.append(go);dashboard.append(assign);
function renderAdminDashboard(){
 counters.replaceChildren();
 const data=[['♟','Membres',directory.length],['✉','Invitations',directory.filter(m=>m.account_status==='Activation en attente').length],['▱','Groupes',new Set(directory.filter(m=>m.active&&['BBZ','SK1','SK2/CK','TTF/TTG'].includes(m.group_code)).map(m=>m.group_code)).size],['⛨','Responsables',directory.filter(m=>m.active&&m.role==='Responsable').length]];
 for(const [icon,label,n] of data){const cell=document.createElement('div');cell.append(teamText('span',icon),teamText('small',label),teamText('strong',String(n)));counters.append(cell)}
 renderQuickGroups();
}
function renderQuickGroups(){
 groups.replaceChildren();const term=searchKey(q.value);
 const entries=term?directory.filter(m=>searchKey([m.first_name,m.last_name,m.group_code,teamLabels[m.group_code]].join(' ')).includes(term)).slice(0,12).map(m=>[niceName(m.first_name)+' '+niceName(m.last_name),niceName(m.first_name)+' '+niceName(m.last_name)]):Object.entries(teamLabels).map(([key,label])=>[label,key]);
 for(const [label,value] of entries){const b=teamText('button',label+'  ›');b.type='button';b.onclick=()=>{$('memberSearch').value=value;setAdminMode('members')};groups.append(b)}
}
q.oninput=renderQuickGroups;
$('adminStatus').before(counters,nav,dashboard,heading,filter);
const back=teamText('button','‹ Tableau de bord');back.type='button';back.id='adminDashboardBack';back.className='admin-secondary';back.onclick=()=>setAdminMode('dashboard');nav.before(back);

$('adminOpen').onclick=async()=>{
 if(!token||$('admin').hidden)return;
 $('adminPanel').hidden=false;document.querySelector('.member-space').classList.add('admin-view');$('adminStatus').textContent='Chargement…';
 try{
  const user=await request('/auth/v1/user','GET',null,token);
  const own=await request('/rest/v1/members?select=is_admin,active&auth_user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
  if(own.length!==1||!own[0].active||!own[0].is_admin)throw Error('Non autorisé');
  directory=await request('/rest/v1/rpc/admin_member_list','POST',{},token);
  renderAdminDashboard();setAdminMode(adminMode);$('adminStatus').textContent=directory.length+' membre(s) enregistré(s).';
 }catch{$('memberList').replaceChildren();$('adminStatus').textContent='Accès indisponible ou non autorisé.'}
};
$('adminClose').onclick=()=>{$('adminPanel').hidden=true;document.querySelector('.member-space').classList.remove('admin-view');adminMode='dashboard';directory=[];counters.replaceChildren();groups.replaceChildren();$('memberList').replaceChildren()};
$('memberSearch').oninput=renderDirectory;

$('addMember').onclick=()=>{if(token&&!$('admin').hidden){$('memberCreate').hidden=false;$('memberList').hidden=true;$('addMember').hidden=true;$('addLast').focus()}};
$('addCancel').onclick=()=>{$('memberCreate').reset();$('addStatus').textContent='';setAdminMode('members')};
$('addLast').oninput=e=>{e.target.value=niceName(e.target.value)};
$('addFirst').oninput=e=>{e.target.value=niceName(e.target.value)};
$('memberCreate').addEventListener('submit',async e=>{
 e.preventDefault();if(!token||$('admin').hidden)return;
 const button=e.submitter;button.disabled=true;$('addStatus').textContent='Enregistrement…';
 const data={first_name:$('addFirst').value.trim(),last_name:$('addLast').value.trim(),phone:$('addPhone').value.trim()||null,email:$('addEmail').value.trim().toLowerCase()||null,group_code:$('addGroup').value,role:$('addRole').value};
 try{
  if(!data.first_name||!data.last_name)throw Error('Nom manquant');
  await request('/rest/v1/members','POST',data,token);
  $('memberCreate').reset();adminMode='members';
  await $('adminOpen').onclick();
  $('adminStatus').textContent='Membre enregistré. Aucune invitation envoyée.';
 }catch{$('addStatus').textContent='Enregistrement impossible. Vérifie les informations, les doublons et tes droits.'}
 finally{button.disabled=false}
});

let teamRows=[],editRows=[],teamGeneration=0;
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
 for(const group of [...Object.keys(teamLabels),...new Set(filtered.map(m=>m.group_code).filter(g=>!Object.hasOwn(teamLabels,g)))]){
 const members=filtered.filter(m=>m.group_code===group).sort((a,b)=>a.first_name.localeCompare(b.first_name,'fr')||String(a.last_name||'').localeCompare(String(b.last_name||''),'fr'));
 if(!members.length)continue;
 const panel=document.createElement('details');panel.className='card';panel.open=!!q;panel.style.backgroundColor=teamColors[group]||'';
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
 root.append(panel);
 }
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

function makeAdminEditor(m,rightsOnly=false){
 const panel=document.createElement('details');panel.append(teamText('summary','✎ Modifier la fiche'));
 const form=document.createElement('form');const fields={};const add=(key,label,type,value,options)=>{
 const l=teamText('label',label),el=document.createElement(options?'select':'input');if(options){for(const v of options){const o=teamText('option',v);o.value=v;el.append(o)}}else el.type=type;
 if(type==='checkbox')el.checked=!!value;else el.value=value??'';
 l.append(el);form.append(l);fields[key]=el;return el;
 };
 if(!rightsOnly){
 add('first_name','Prénom','text',niceName(m.first_name)).required=true;
 add('last_name','Nom','text',niceName(m.last_name));
 add('phone','Téléphone','tel',m.phone);
 const email=add('email','E-mail','email',m.email);email.disabled=m.linked;
 if(m.linked)form.append(teamText('p','Adresse de connexion : procédure de changement sécurisé à venir.'));
 if(m.birth_date)add('birth_date','Date de naissance','date',m.birth_date).required=true;
 else form.append(teamText('p','Date de naissance : renseignée à la première connexion.'));
 }
 const protectedRole=m.is_admin||!!m.department_position||m.role==='Administrateur';
 add('group_code','Groupe','text',m.group_code,['BBZ','SK1','SK2/CK','TTF/TTG','Superchurch','Formation','Administration']).disabled=protectedRole;
 add('role','Fonction','text',m.role,['Responsable','Moniteur','Aide','Formation','Administrateur']).disabled=protectedRole;
 if(!rightsOnly)add('active','Membre actif','checkbox',m.active).disabled=m.is_admin||m.role==='Administrateur';
 const save=teamText('button','Enregistrer la fiche');save.type='submit';save.className='btn';const status=teamText('p','');status.setAttribute('role','status');form.append(save,status);
 form.onsubmit=async e=>{e.preventDefault();if(!token||$('admin').hidden)return;
 const changes={};for(const [k,el] of Object.entries(fields)){if(el.disabled)continue;const val=el.type==='checkbox'?el.checked:el.value.trim();const original=['first_name','last_name'].includes(k)?niceName(m[k]):(m[k]??'');if(val!==original)changes[k]=val}
 if(!Object.keys(changes).length){status.textContent='Aucun changement.';return}
 if(!confirm('Enregistrer les modifications de ' +niceName(m.first_name)+' ?'))return;
 save.disabled=true;try{await request('/rest/v1/rpc/admin_edit_member','POST',{target_id:m.id,changes},token);await $('adminOpen').onclick();$('adminStatus').textContent='Fiche enregistrée.'}catch{status.textContent='Modification refusée : vérifie les champs, les doublons ou la connexion.'}finally{save.disabled=false}
 };panel.append(form);return panel;
}

function chooseMode(mode){if(!adminAllowed)return;selectedMode=mode;$('modeChooser').hidden=true;$('modeSwitch').hidden=false;$('home').hidden=false;$('memberArea').hidden=mode==='admin';$('admin').hidden=mode!=='admin';if(mode==='admin'){$('adminOpen').click();}else{$('adminClose').click();}window.scrollTo(0,0)}
$('chooseMember').onclick=()=>chooseMode('member');$('chooseAdmin').onclick=()=>chooseMode('admin');$('modeSwitch').onclick=()=>{if(!adminAllowed)return;$('adminClose').click();$('admin').hidden=true;$('home').hidden=true;$('modeSwitch').hidden=true;$('modeChooser').hidden=false;selectedMode='member';};
