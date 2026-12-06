// Session : gardée dans l'onglet ; si « Rester connecté 30 jours » est coché, copie durable valable 30 jours depuis la connexion.
const NS=(window.SC_ENV&&window.SC_ENV.NS)||'';
const KEY='superchurch.auth.tab.v1'+NS,PKEY='superchurch.auth.keep.v1'+NS,DAYS=30;
const j=s=>{try{return JSON.parse(s||'null')}catch{return null}};
export function readSession(){
 try{
  const s=j(sessionStorage.getItem(KEY));if(s?.refresh_token)return s;
  const p=j(localStorage.getItem(PKEY));
  if(p?.refresh_token&&p.exp>Date.now()){sessionStorage.setItem(KEY,JSON.stringify({refresh_token:p.refresh_token}));return {refresh_token:p.refresh_token}}
  localStorage.removeItem(PKEY);
 }catch{}
 return null;
}
export function saveSession(rt,keep){
 try{
  sessionStorage.setItem(KEY,JSON.stringify({refresh_token:rt}));
  if(keep)localStorage.setItem(PKEY,JSON.stringify({refresh_token:rt,exp:Date.now()+DAYS*864e5}));
  else{const p=j(localStorage.getItem(PKEY));if(p&&p.exp>Date.now())localStorage.setItem(PKEY,JSON.stringify({refresh_token:rt,exp:p.exp}))}
 }catch{}
}
export function clearSession(){try{sessionStorage.removeItem(KEY);localStorage.removeItem(PKEY)}catch{}}
