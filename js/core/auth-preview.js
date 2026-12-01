// Authentification isolée de la démonstration ; aucune inscription publique.
// Clé publiable uniquement. Aucun secret serveur dans le navigateur.
const URL_API='https://ssjtajnqcdyfhzafllwh.supabase.co';
const KEY='sb_publishable_-tOWnKIXv2qKXz0BivcKnw_OnC4cENA';
const $=id=>document.getElementById(id);
let token=null;
const message=t=>{$('message').textContent=t};
const show=mode=>{for(const id of ['login','reset','verified'])$(id).hidden=id!==mode;message('')};
async function request(path,method='GET',body,access){
 const r=await fetch(URL_API+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('Request failed');return r.status===204?null:r.json();
}
async function logout(){const old=token;token=null;try{if(old)await request('/auth/v1/logout','POST',{},old)}catch{}show('login');}
$('login').addEventListener('submit',async e=>{
 e.preventDefault();const button=e.submitter;button.disabled=true;message('Vérification en cours…');
 try{
  const result=await request('/auth/v1/token?grant_type=password','POST',{email:$('email').value.trim(),password:$('password').value});
  token=result.access_token;
  const user=await request('/auth/v1/user','GET',null,token);
  const rows=await request('/rest/v1/members?select=first_name,last_name,group_code,role,active&auth_user_id=eq.'+encodeURIComponent(user.id),'GET',null,token);
  if(!Array.isArray(rows)||rows.length!==1||!rows[0].active||rows[0].role==='Formation'){await logout();message('Accès réservé aux membres autorisés. Contacte ton responsable.');return}
  const m=rows[0];$('memberName').textContent='Bonjour '+m.first_name+' !';$('memberGroup').textContent=m.group_code+' · '+m.role;show('verified');
 }catch{await logout();message('Connexion impossible. Vérifie tes identifiants ou contacte ton responsable.')}
 finally{$('password').value='';button.disabled=false}
});
$('first').onclick=()=>message('Pour activer ton espace, ouvre le lien personnel envoyé par Superchurch. Les inscriptions libres sont interdites.');
$('forgot').onclick=()=>{show('reset');$('resetEmail').value=$('email').value};
$('back').onclick=()=>show('login');
$('logout').onclick=logout;
// Récupération non activée tant que les URL et le parcours de retour ne sont pas configurés.
$('reset').addEventListener('submit',e=>{e.preventDefault();message('La récupération par e-mail sera activée après configuration des liens sécurisés. Contacte ton responsable pour le moment.')});

$('togglePassword').addEventListener('click',()=>{const p=$('password'),b=$('togglePassword');const visible=p.type==='password';p.type=visible?'text':'password';b.setAttribute('aria-pressed',String(visible));b.setAttribute('aria-label',visible?'Masquer le mot de passe':'Afficher le mot de passe');});
