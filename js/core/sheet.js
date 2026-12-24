// Panneau de confirmation qui remonte du bas (remplace la boîte grise du téléphone).
let css=false;
function addCss(){if(css)return;css=true;const s=document.createElement('style');s.textContent=`
.sc-veil{position:fixed;inset:0;z-index:9998;background:#3b1f6e55;animation:scf .15s ease}
.sc-sheet{position:fixed;z-index:9999;left:0;right:0;bottom:0;padding:10px 16px calc(18px + env(safe-area-inset-bottom));border-radius:28px 28px 0 0;background:#fffcf8;box-shadow:0 -8px 24px #4b208844;text-align:center;animation:scu .22s ease;max-width:520px;margin:0 auto}
.sc-grab{width:44px;height:5px;border-radius:3px;background:#d4c3ee;margin:0 auto 10px}
.sc-sheet h3{margin:0 0 14px;font:700 18px/1.3 Fredoka,Arial,sans-serif;color:#3e1b68}
.sc-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sc-row button{border:2px solid #fff;border-radius:16px;padding:13px 8px;font:800 14px Nunito,Arial,sans-serif;transition:transform .08s,box-shadow .08s}
.sc-no{background:linear-gradient(180deg,#eadcfa,#d0b4f0);box-shadow:0 3px 0 #b196d8;color:#4a2a7a}
.sc-yes{background:linear-gradient(180deg,#ffdbe9,#f8aacb);box-shadow:0 3px 0 #dc88ad;color:#5a1840}
.sc-row button:active{transform:translateY(3px);box-shadow:0 0 0 #0000}
@keyframes scf{from{opacity:0}to{opacity:1}}@keyframes scu{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}`;document.head.append(s)}
export function askSheet(message,yes){
 addCss();
 return new Promise(res=>{
  const label=yes||(/^supprimer|^retire|^vider|^remplacer/i.test(message)?'Oui, supprimer':'Oui');
  const veil=document.createElement('div');veil.className='sc-veil';
  const sh=document.createElement('div');sh.className='sc-sheet';sh.setAttribute('role','dialog');sh.setAttribute('aria-modal','true');
  const g=document.createElement('div');g.className='sc-grab';const h=document.createElement('h3');h.textContent=message;
  const row=document.createElement('div');row.className='sc-row';
  const no=document.createElement('button');no.type='button';no.className='sc-no';no.textContent='Non, garder';
  const ok=document.createElement('button');ok.type='button';ok.className='sc-yes';ok.textContent=label;
  row.append(no,ok);sh.append(g,h,row);
  const done=v=>{veil.remove();sh.remove();res(v)};
  veil.onclick=()=>done(false);no.onclick=()=>done(false);ok.onclick=()=>done(true);
  document.body.append(veil,sh);no.focus();
 });
}
