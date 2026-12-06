// Session : gardée dans l'onglet ; si « Rester connecté 30 jours » est coché, copie durable valable 30 jours depuis la connexion.
// Deux espaces de stockage : base officielle ('') et base de test ('.test'). Par défaut, celui du mode courant.
const NS0=(window.SC_ENV&&window.SC_ENV.NS)||'';
const K=ns=>'superchurch.auth.tab.v1'+ns,P=ns=>'superchurch.auth.keep.v1'+ns,DAYS=30;
const j=s=>{try{return JSON.parse(s||'null')}catch{return null}};
export function readSession(ns=NS0){
 const KEY=K(ns),PKEY=P(ns);
 try{
  const s=j(sessionStorage.getItem(KEY));if(s?.refresh_token)return s;
  const p=j(localStorage.getItem(PKEY));
  if(p?.refresh_token&&p.exp>Date.now()){sessionStorage.setItem(KEY,JSON.stringify({refresh_token:p.refresh_token}));return {refresh_token:p.refresh_token}}
  localStorage.removeItem(PKEY);
 }catch{}
 return null;
}
export function saveSession(rt,keep,ns=NS0){
 const KEY=K(ns),PKEY=P(ns);
 try{
  sessionStorage.setItem(KEY,JSON.stringify({refresh_token:rt}));
  if(keep)localStorage.setItem(PKEY,JSON.stringify({refresh_token:rt,exp:Date.now()+DAYS*864e5}));
  else{const p=j(localStorage.getItem(PKEY));if(p&&p.exp>Date.now())localStorage.setItem(PKEY,JSON.stringify({refresh_token:rt,exp:p.exp}))}
 }catch{}
}
export function clearSession(){try{for(const ns of ['','.test']){sessionStorage.removeItem(K(ns));localStorage.removeItem(P(ns))}}catch{}}
