import {readSession,saveSession,clearSession} from './session-store.js';
// Authentification isolée de la démonstration ; aucune inscription publique.
// Clé publiable uniquement. Aucun secret serveur dans le navigateur.
const E=window.SC_ENV;
const URL_API=E.API;
const KEY=E.KEY;
const $=id=>document.getElementById(id);
let token=null;
const SESSION_KEY='superchurch.auth.tab.v1'+E.NS;
function rememberSession(result,keep){saveSession(result.refresh_token,keep)}
const message=t=>{$('message').textContent=t};
const show=mode=>{for(const id of ['login','activate','reset','verified'])$(id).hidden=id!==mode;$('heading').textContent=mode==='activate'?'Créer mon espace':mode==='reset'?'Mot de passe oublié ?':'Bienvenue !';message('')};
async function request(path,method='GET',body,access){
 const r=await fetch(URL_API+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('Request failed');const raw=await r.text();return raw?JSON.parse(raw):null;
}
async function logout(){const old=token;token=null;clearSession();try{if(old)await request('/auth/v1/logout','POST',{},old)}catch{}show('login');}
$('login').addEventListener('submit',async e=>{
 e.preventDefault();const button=e.submitter;button.disabled=true;message('Vérification en cours…');
 try{
  const loginEmail=$('email').value.trim(),loginPassword=$('password').value;const result=await request('/auth/v1/token?grant_type=password','POST',{email:loginEmail,password:loginPassword});
  token=result.access_token;
  const user=await request('/auth/v1/user','GET',null,token);
  const rows=await request('/rest/v1/members?select=first_name,last_name,group_code,role,active,is_admin&auth_user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
  if(!Array.isArray(rows)||rows.length!==1||!rows[0].active||rows[0].role==='Formation'){await logout();message('Accès réservé aux membres autorisés. Contacte ton responsable.');return}
  const personal=await request('/rest/v1/member_personal?select=user_id&user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);if(personal.length!==1){await logout();message('Termine ta première connexion avec ton lien personnel.');return}{const k=!!($('keep')&&$('keep').checked);try{localStorage.setItem('superchurch.keep.pref',k?'1':'0')}catch{}rememberSession(result,k);if(!E.IS_TEST&&rows[0].is_admin===true){try{const tr=await fetch(E.TEST.API+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:E.TEST.KEY,'Content-Type':'application/json'},body:JSON.stringify({email:loginEmail,password:loginPassword})});if(tr.ok){const tj=await tr.json();if(tj.refresh_token)saveSession(tj.refresh_token,k,'.test')}}catch{}}}location.replace('espace');
 }catch{await logout();message('Connexion impossible. Vérifie tes identifiants ou contacte ton responsable.')}
 finally{$('password').value='';button.disabled=false}
});
$('first').onclick=()=>{show('activate');message('Ouvre ton lien personnel reçu par e-mail pour activer le formulaire.')};
$('forgot').onclick=()=>{show('reset');$('resetEmail').value=$('email').value};
$('back').onclick=()=>show('login');
$('logout').onclick=logout;
// Récupération non activée tant que les URL et le parcours de retour ne sont pas configurés.
$('reset').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{await request('/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+'/auth'),'POST',{email:$('resetEmail').value.trim()});message('Si cette adresse est associée à un compte, un lien de récupération sera envoyé.')}catch{message('Si cette adresse est associée à un compte, un lien de récupération peut être envoyé. Réessaie plus tard si nécessaire.')}finally{button.disabled=false}});

$('togglePassword').addEventListener('click',()=>{const p=$('password'),b=$('togglePassword');const visible=p.type==='password';p.type=visible?'text':'password';b.setAttribute('aria-pressed',String(visible));b.setAttribute('aria-label',visible?'Masquer le mot de passe':'Afficher le mot de passe');});

 // Validation de la saisie avant transmission des données personnelles protégées.
 const normalizeFirst=v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z ]/g,'');
 $('family').addEventListener('input',e=>{e.target.value=e.target.value.toLocaleUpperCase('fr-FR')});
 $('given').addEventListener('input',e=>{e.target.value=normalizeFirst(e.target.value)});
 const today=new Date();$('birth').max=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
 function checkPassword(){const p=$('newPassword').value;const rules={length:p.length>=12,upper:/[A-Z]/.test(p),lower:/[a-z]/.test(p),digit:/[0-9]/.test(p),symbol:/[^a-zA-Z0-9\s]/.test(p)};for(const el of document.querySelectorAll('[data-rule]'))el.classList.toggle('met',rules[el.dataset.rule]);const same=p.length>0&&p===$('confirmPassword').value;$('matchPassword').textContent=$('confirmPassword').value?(same?'Les mots de passe correspondent.':'Les mots de passe ne correspondent pas.') : '';$('matchPassword').classList.toggle('met',same)}
 $('newPassword').addEventListener('input',checkPassword);$('confirmPassword').addEventListener('input',checkPassword);
 for(const b of document.querySelectorAll('[data-password]'))b.onclick=()=>{const p=$(b.dataset.password),v=p.type==='password';p.type=v?'text':'password';b.setAttribute('aria-pressed',String(v));b.setAttribute('aria-label',v?'Masquer le mot de passe':'Afficher le mot de passe')};
 $('activationBack').onclick=async()=>{$('activate').reset();checkPassword();$('activateSubmit').disabled=true;activationMember=null;await logout()};


 // Session d'invitation ou de récupération reçue de Supabase.
 // Le type du lien n'accorde aucun droit : seul le compte vérifié et sa fiche font foi.
 let activationMember=null;
 const cleanName=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 async function startActivation(){
  const fragment=new URLSearchParams(location.hash.slice(1));
  if(!fragment.has('access_token')&&!fragment.has('error'))return false;
  clearSession();
  history.replaceState(null,'',location.pathname);
  if(fragment.has('error')){message('Lien expiré ou invalide. Demande un nouveau lien.');return true}
  token=fragment.get('access_token');
  try{
   const user=await request('/auth/v1/user','GET',null,token);
   if(!user.email_confirmed_at||!user.email)throw Error('Email non confirmé');
   const rows=await request('/rest/v1/members?select=first_name,last_name,group_code,role,active,is_admin&auth_user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
   if(!Array.isArray(rows)||rows.length!==1||!rows[0].active||rows[0].role==='Formation')throw Error('Fiche non autorisée');
   activationMember={...rows[0],email:user.email,userId:user.id};
   const personal=await request('/rest/v1/member_personal?select=user_id&user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
   activationMember.hasPersonal=personal.length===1;
   for(const id of ['birth','secretQuestion','secretAnswer']){$(id).disabled=activationMember.hasPersonal;$(id).required=!activationMember.hasPersonal;$(id).closest(id==='secretQuestion'?'select':'.field').hidden=activationMember.hasPersonal;document.querySelector('label[for="'+id+'"]').hidden=activationMember.hasPersonal;}

   show('activate');$('activationEmail').value=user.email;$('activateSubmit').disabled=false;
   message('Lien vérifié. Confirme ton nom et crée ton mot de passe.');
  }catch{await logout();message('Lien invalide, expiré ou fiche non autorisée. Contacte ton responsable.')}
  return true;
 }
 $('activate').addEventListener('submit',async e=>{
  e.preventDefault();if(!activationMember||!token)return;
  const p=$('newPassword').value,m=activationMember;
  if(cleanName($('family').value)!==cleanName(m.last_name)||cleanName($('given').value)!==cleanName(m.first_name)){message('Le nom ou le prénom ne correspond pas à ta fiche. Contacte ton responsable.');return}
  if(p.length<12||!/[A-Z]/.test(p)||!/[a-z]/.test(p)||!/[0-9]/.test(p)||! /[^a-zA-Z0-9\s]/.test(p)||p!==$('confirmPassword').value){message('Vérifie tous les critères du mot de passe et sa confirmation.');return}
  $('activateSubmit').disabled=true;
  try{
   if(!m.hasPersonal){
    const answer=$('secretAnswer').value.trim();
    if(answer.length<3||new TextEncoder().encode(answer).length>72)throw Error('Réponse invalide');
    await request('/rest/v1/member_personal','POST',{user_id:m.userId,birth_date:$('birth').value,question_code:$('secretQuestion').value,answer_hash:answer},token);
    m.hasPersonal=true;
   }
   await request('/auth/v1/user','PUT',{password:p},token);
   activationMember=null;$('activate').reset();checkPassword();await logout();message('Mot de passe enregistré. Connecte-toi avec ton adresse e-mail et ton nouveau mot de passe.');
  }catch{message('Le mot de passe n’a pas pu être enregistré. Vérifie le lien et les critères de sécurité.');$('activateSubmit').disabled=false}
 });
 async function restoreSession(){
  try{
   const stored=readSession();
   if(!stored?.refresh_token)return;
   const result=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:stored.refresh_token});
   token=result.access_token;
   const user=await request('/auth/v1/user','GET',null,token);
   const rows=await request('/rest/v1/members?select=first_name,group_code,role,active&auth_user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
   if(rows.length!==1||!rows[0].active||rows[0].role==='Formation')throw Error('Non autorisé');
   const personal=await request('/rest/v1/member_personal?select=user_id&user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);if(personal.length!==1){await logout();message('Termine ta première connexion avec ton lien personnel.');return}rememberSession(result);location.replace('espace');
  }catch{await logout();message('Session expirée. Connecte-toi de nouveau.')}
 }
 (async()=>{if(!await startActivation())await restoreSession()})();


try{if($('keep')&&localStorage.getItem('superchurch.keep.pref')==='1')$('keep').checked=true}catch{}
