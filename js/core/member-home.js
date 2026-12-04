// Accueil réel isolé des données de démonstration.
const API='https://ssjtajnqcdyfhzafllwh.supabase.co';
const KEY='sb_publishable_-tOWnKIXv2qKXz0BivcKnw_OnC4cENA';
const STORE='superchurch.auth.tab.v1';
const $=id=>document.getElementById(id);
let token=null;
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
  const m=rows[0];$('greeting').textContent='Bonjour '+m.first_name+' !';$('group').textContent=m.group_code+' · '+m.role;
  $('fullName').textContent=[m.last_name,m.first_name].filter(Boolean).join(' ');
  $('email').textContent=user.email||'';
  $('phone').textContent=m.phone||'Téléphone non renseigné';
  $('birth').textContent='Date de naissance : '+personal[0].birth_date.split('-').reverse().join('/');
  $('admin').hidden=!m.is_admin;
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
$('status').hidden=true;$('home').hidden=false;
 }catch{await logout()}
}
window.addEventListener('pageshow',e=>{if(e.persisted){$('home').hidden=true;location.reload()}});
load();

let directory=[];
function renderDirectory(){
 const query=$('memberSearch').value.trim().toLocaleLowerCase('fr');
 const list=$('memberList');list.replaceChildren();
 const filtered=directory.filter(m=>[m.first_name,m.last_name,m.group_code,m.role,m.account_status,m.email].join(' ').toLocaleLowerCase('fr').includes(query));
 for(const m of filtered){
  const card=document.createElement('section');card.className='card';card.dataset.group=m.group_code;
  const name=document.createElement('strong');name.textContent=[m.last_name,m.first_name].filter(Boolean).join(' ');
  const info=document.createElement('p');info.textContent=m.group_code+' · '+m.role;
  const state=document.createElement('p');state.textContent=m.account_status;
  const rights=document.createElement('p');rights.textContent='Statistiques : '+(m.can_view_stats?'oui':'non')+' · Export : '+(m.can_export?'oui':'non');
  card.append(name,info,state,rights);
  const email=document.createElement('p');email.textContent=m.email||'Adresse e-mail manquante';card.append(email);
  if(m.active&&!m.is_admin&&m.role!=='Formation'&&!m.linked&&m.email){
   const b=document.createElement('button');b.type='button';b.className='btn';b.textContent='✉ Envoyer une invitation';
   const status=document.createElement('p');status.setAttribute('role','status');
   b.onclick=async()=>{
    if(!token||$('admin').hidden||!confirm('Envoyer une invitation à '+m.first_name+' ('+m.email+') ?'))return;
    b.disabled=true;status.textContent='Envoi en cours…';
    try{const response=await fetch(API+'/functions/v1/invite-member',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({member_id:m.id})});const result=await response.json();if(!response.ok){status.textContent=result.message||'Envoi impossible.';return}await $('adminOpen').onclick();$('adminStatus').textContent=result.message||'Invitation envoyée.'}
    catch{status.textContent='Envoi non confirmé. Vérifie la connexion et actualise la liste avant de réessayer.'}finally{b.disabled=false}
   };card.append(b,status);
  }
  card.append(makeAdminEditor(m));list.append(card);
 }
 if(!filtered.length)list.textContent='Aucun membre trouvé.';
}
$('adminOpen').onclick=async()=>{
 if(!token||$('admin').hidden)return;
 $('adminPanel').hidden=false;$('adminStatus').textContent='Chargement…';
 try{
  const user=await request('/auth/v1/user','GET',null,token);
  const own=await request('/rest/v1/members?select=is_admin,active&auth_user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
  if(own.length!==1||!own[0].active||!own[0].is_admin)throw Error('Non autorisé');
  directory=await request('/rest/v1/rpc/admin_member_list','POST',{},token);
  renderDirectory();$('adminStatus').textContent=directory.length+' membre(s) enregistré(s).';
 }catch{$('memberList').replaceChildren();$('adminStatus').textContent='Accès indisponible ou non autorisé.'}
};
$('adminClose').onclick=()=>{$('adminPanel').hidden=true;directory=[];$('memberList').replaceChildren()};
$('memberSearch').oninput=renderDirectory;

$('addMember').onclick=()=>{if(token&&!$('admin').hidden){$('memberCreate').hidden=false;$('memberList').hidden=true;$('addMember').hidden=true;$('addLast').focus()}};
$('addCancel').onclick=()=>{$('memberCreate').reset();$('addStatus').textContent='';$('memberCreate').hidden=true;$('memberList').hidden=false;$('addMember').hidden=false};
$('addLast').oninput=e=>{e.target.value=e.target.value.toLocaleUpperCase('fr-FR')};
$('addFirst').oninput=e=>{e.target.value=e.target.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z ]/g,'')};
$('memberCreate').addEventListener('submit',async e=>{
 e.preventDefault();if(!token||$('admin').hidden)return;
 const button=e.submitter;button.disabled=true;$('addStatus').textContent='Enregistrement…';
 const data={first_name:$('addFirst').value.trim(),last_name:$('addLast').value.trim(),phone:$('addPhone').value.trim()||null,email:$('addEmail').value.trim().toLowerCase()||null,group_code:$('addGroup').value,role:$('addRole').value};
 try{
  if(!data.first_name||!data.last_name)throw Error('Nom manquant');
  await request('/rest/v1/members','POST',data,token);
  $('memberCreate').reset();$('memberCreate').hidden=true;$('memberList').hidden=false;$('addMember').hidden=false;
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
 const summary=document.createElement('summary');const name=[m.first_name,m.last_name].filter(Boolean).join(' ');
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
 showTeam();$('teamMember').replaceChildren(...editRows.map(m=>{const o=teamText('option',[m.first_name,m.last_name,m.group_code].filter(Boolean).join(' · '));o.value=m.id;return o}));
 $('teamEdit').hidden=!editRows.length;selectTeamMember();
}
$('teamOpen').onclick=async()=>{if(!token)return;$('teamPanel').hidden=false;$('teamSearch').value='';$('teamOpen').disabled=true;try{await loadTeam()}catch{$('teamGroups').replaceChildren();$('teamStatus').textContent='Annuaire indisponible. Reconnecte-toi si nécessaire.'}finally{$('teamOpen').disabled=false}};
$('teamClose').onclick=()=>{teamGeneration++;teamRows=[];editRows=[];$('teamGroups').replaceChildren();$('teamMember').replaceChildren();$('teamEdit').hidden=true;$('teamPanel').hidden=true;$('teamEditStatus').textContent=''};
$('teamSearch').oninput=showTeam;$('teamMember').onchange=selectTeamMember;
$('teamSave').onclick=async()=>{
 if(!token||$('teamEdit').hidden)return;
 const m=editRows.find(x=>x.id===$('teamMember').value);if(!m)return;
 const new_group=$('teamGroup').value,new_role=$('teamRole').value;
 if(new_group===m.group_code&&new_role===m.role){$('teamEditStatus').textContent='Aucun changement.';return}
 if(!confirm('Enregistrer la nouvelle affectation de '+m.first_name+' ?'))return;
 $('teamSave').disabled=true;
 try{await request('/rest/v1/rpc/change_team_assignment','POST',{target_id:m.id,new_group,new_role},token);$('teamEditStatus').textContent='Modification enregistrée.';await loadTeam()}
 catch{$('teamEditStatus').textContent='Modification refusée ou connexion expirée.'}
 finally{selectTeamMember()}
};

function makeAdminEditor(m){
 const panel=document.createElement('details');panel.append(teamText('summary','✎ Modifier la fiche'));
 const form=document.createElement('form');const fields={};const add=(key,label,type,value,options)=>{
 const l=teamText('label',label),el=document.createElement(options?'select':'input');if(options){for(const v of options){const o=teamText('option',v);o.value=v;el.append(o)}}else el.type=type;
 if(type==='checkbox')el.checked=!!value;else el.value=value??'';
 l.append(el);form.append(l);fields[key]=el;return el;
 };
 add('first_name','Prénom','text',m.first_name).required=true;
 add('last_name','Nom','text',m.last_name);
 add('phone','Téléphone','tel',m.phone);
 const email=add('email','E-mail','email',m.email);email.disabled=m.linked;
 if(m.linked)form.append(teamText('p','Adresse de connexion : procédure de changement sécurisé à venir.'));
 if(m.birth_date)add('birth_date','Date de naissance','date',m.birth_date).required=true;
 else form.append(teamText('p','Date de naissance : renseignée à la première connexion.'));
 const protectedRole=m.is_admin||!!m.department_position||m.role==='Administrateur';
 add('group_code','Groupe','text',m.group_code,['BBZ','SK1','SK2/CK','TTF/TTG','Superchurch','Formation','Administration']).disabled=protectedRole;
 add('role','Fonction','text',m.role,['Responsable','Moniteur','Aide','Formation','Administrateur']).disabled=protectedRole;
 add('active','Membre actif','checkbox',m.active).disabled=m.is_admin||m.role==='Administrateur';
 const save=teamText('button','Enregistrer la fiche');save.type='submit';save.className='btn';const status=teamText('p','');status.setAttribute('role','status');form.append(save,status);
 form.onsubmit=async e=>{e.preventDefault();if(!token||$('admin').hidden)return;
 const changes={};for(const [k,el] of Object.entries(fields)){if(el.disabled)continue;const val=el.type==='checkbox'?el.checked:el.value.trim();if(val!==(m[k]??''))changes[k]=val}
 if(!Object.keys(changes).length){status.textContent='Aucun changement.';return}
 if(!confirm('Enregistrer les modifications de '+m.first_name+' ?'))return;
 save.disabled=true;try{await request('/rest/v1/rpc/admin_edit_member','POST',{target_id:m.id,changes},token);await $('adminOpen').onclick();$('adminStatus').textContent='Fiche enregistrée.'}catch{status.textContent='Modification refusée : vérifie les champs, les doublons ou la connexion.'}finally{save.disabled=false}
 };panel.append(form);return panel;
}
