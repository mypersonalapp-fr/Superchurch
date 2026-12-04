// Notifications push : abonnement du téléphone (clé publique VAPID uniquement, la clé privée reste côté serveur).
const PUB='BOXCgK9N6u-MhqqUdqEtjwrA72_7vDSaQJmE7rYR5yG3CUfF24FZLi4DzgrwDq5WkbyrWvadDhe2CdVlbqr8Olg';
const b64=s=>{const p='='.repeat((4-s.length%4)%4),r=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from([...r].map(c=>c.charCodeAt(0)))};
export function initPush({API,KEY,getToken,memberId}){
 const box=document.getElementById('pushBox');if(!box)return;
 const btn=document.getElementById('pushBtn'),msg=document.getElementById('pushMsg');
 const H=()=>({apikey:KEY,Authorization:'Bearer '+getToken(),'Content-Type':'application/json'});
 const ios=/iphone|ipad|ipod/i.test(navigator.userAgent),standalone=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
 const ok='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 const say=t=>{msg.textContent=t};
 async function current(){const reg=await navigator.serviceWorker.ready;return {reg,sub:await reg.pushManager.getSubscription()}}
 async function paint(){
  if(!ok||(ios&&!standalone)){btn.hidden=true;say(ios&&!standalone?'Pour recevoir les notifications sur iPhone : ouvre le menu Partager de Safari, choisis « Sur l’écran d’accueil », puis rouvre Superchurch depuis l’icône.':'Ce navigateur ne gère pas les notifications.');return}
  if(Notification.permission==='denied'){btn.hidden=true;say('Les notifications sont bloquées pour Superchurch dans les réglages du téléphone.');return}
  const {sub}=await current();btn.hidden=false;
  btn.textContent=sub?'Désactiver sur ce téléphone':'🔔 Activer les notifications';btn.dataset.on=sub?'1':'';
  say(sub?'Activées sur ce téléphone.':'Reçois le planning, les absences et les messages même quand l’appli est fermée.');
 }
 btn.onclick=async()=>{
  btn.disabled=true;
  try{
   const {reg,sub}=await current();
   if(sub){await fetch(API+'/rest/v1/push_subscriptions?endpoint=eq.'+encodeURIComponent(sub.endpoint),{method:'DELETE',headers:H()});await sub.unsubscribe();}
   else{
    if(await Notification.requestPermission()!=='granted')throw Error('Autorisation refusée.');
    const s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(PUB)});
    const j=s.toJSON();
    const r=await fetch(API+'/rest/v1/push_subscriptions?on_conflict=endpoint',{method:'POST',headers:{...H(),Prefer:'resolution=merge-duplicates'},body:JSON.stringify({member_id:memberId,endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth})});
    if(!r.ok)throw Error('Enregistrement refusé.');
    await fetch(API+'/rest/v1/rpc/send_test_notification',{method:'POST',headers:H(),body:'{}'});
   }
   await paint();
  }catch(e){say(e.message||'Impossible pour le moment.')}finally{btn.disabled=false}
 };
 paint().catch(()=>{});
}
