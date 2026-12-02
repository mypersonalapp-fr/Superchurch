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
 const filtered=directory.filter(m=>[m.first_name,m.last_name,m.group_code,m.role].join(' ').toLocaleLowerCase('fr').includes(query));
 for(const m of filtered){
  const card=document.createElement('section');card.className='card';card.dataset.group=m.group_code;
  const name=document.createElement('strong');name.textContent=[m.last_name,m.first_name].filter(Boolean).join(' ');
  const info=document.createElement('p');info.textContent=m.group_code+' · '+m.role;
  const state=document.createElement('p');state.textContent=!m.active?'Désactivé':m.auth_user_id?'Compte associé — activation à vérifier':'Non invité';
  const rights=document.createElement('p');rights.textContent='Statistiques : '+(m.can_view_stats?'oui':'non')+' · Export : '+(m.can_export?'oui':'non');
  card.append(name,info,state,rights);list.append(card);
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
  directory=await request('/rest/v1/members?select=first_name,last_name,group_code,role,active,auth_user_id,can_view_stats,can_export&order=first_name.asc','GET',null,token);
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
