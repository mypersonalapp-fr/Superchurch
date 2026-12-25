import {askSheet} from './sheet.js';
// Effectif du dimanche : le moniteur désigné note les enfants (prénom + F/G), le bilan part directement aux responsables et à l'admin.
const $=id=>document.getElementById(id);
const el=(t,text,cls)=>{const e=document.createElement(t);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const GN={BBZ:'BabyKidz',SK1:'SuperKids 1','SK2/CK':'SuperKids 2 / Champions','TTF/TTG':'TopTeens'};
const MAXC=100;
const UNLOCKED=true; // déverrouillage temporaire pour les essais : mettre false pour réserver à la personne de service
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const HK=sec=>'sc_kids_'+sec;
const hist=sec=>{try{return JSON.parse(localStorage.getItem(HK(sec))||'[]')}catch{return[]}};
const remember=(sec,names)=>{try{const m=new Map();for(const n of [...hist(sec),...names]){const k=norm(n);if(k&&!m.has(k))m.set(k,n)}localStorage.setItem(HK(sec),JSON.stringify([...m.values()].slice(-300)))}catch{}};
const nkey=(sx,n)=>sx+'|'+norm(n);
const cap=s=>{s=s.trim();return s.charAt(0).toLocaleUpperCase('fr-FR')+s.slice(1).toLocaleLowerCase('fr-FR')};
const dfmt=s=>new Date(s+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
export function initCounter({API,KEY,getToken,canRead,canDelete,meName}){
 const root=$('cntRoot'),tile=$('counterTile');if(!root||!tile)return;
 const H=()=>({apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()});
 const rpc=async(n,b)=>{const r=await fetch(API+'/rest/v1/rpc/'+n,{method:'POST',headers:H(),body:JSON.stringify(b||{})});if(!r.ok){let m='';try{m=(await r.json()).message}catch{}throw Error(m||'Erreur')}return r.json()};
 let al=false,alSel=new Set(),alTxt='',alOpen=new Set(),fiches=new Map(),nw=false,isNew=new Set(),why='',duties=[],cur=null,girls=[],boys=[],nm='',st='RAS',cm='',msg='',busy=false;
 const me=meName||'la direction';
 const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
 async function loadFiches(){try{const r=await fetch(API+'/rest/v1/child_allergies?select=id,section,child_key,child_name,allergens,instructions&limit=500',{headers:H()});if(r.ok){fiches=new Map((await r.json()).map(x=>[x.section+'|'+x.child_key,x]));if(cur)draw2()}}catch{}}
 let isAdm=false;
 async function load(){loadFiches();if(!isAdm)try{const r=await fetch(API+'/rest/v1/members?select=is_admin&is_admin=eq.true&limit=1',{headers:H()});if(r.ok){isAdm=(await r.json()).length>0;if(isAdm)draw()}}catch{}
  try{duties=await rpc('counter_duties_v2')}catch{try{duties=await rpc('counter_duties')}catch{duties=[]}}
  const open=duties.some(d=>!d.submitted&&d.service_date<=today()&&d.can_edit!==false);
  /* déverrouillage temporaire pour les essais : mettre false pour réserver à la personne de service */tile.disabled=!(UNLOCKED||open||canRead);tile.classList.toggle('locked',tile.disabled);
  const nt=$('counterNote');if(nt)nt.textContent=open?'À remplir aujourd’hui':canRead?'Bilans et fiches allergie':'🔒 Réservé à la personne de service';
  draw();
 }
 /* Plus de page d'accueil intermédiaire : on arrive directement sur le formulaire d'effectif */
 tile.addEventListener('click',()=>setTimeout(()=>{
  cur=null;alView=false;
  const d=duties.find(x=>!x.submitted&&x.service_date<=today()&&x.can_edit!==false);
  if(d)openForm(d);
  else if(UNLOCKED&&isAdm)openForm({demo:true,service_date:today(),slot:'morning',section:'SK1',group_code:'SK1'});
  else draw();
 },0));
 function draw(){
  root.replaceChildren();
  if(cur){form();return}
  if(alView){alScreen();return}
  const mine=el('section',null,'mono-card');mine.append(el('h3','Mon effectif'));
  const open=duties.filter(d=>!d.submitted);
  if(!duties.length)mine.append(el('p','Tu n’es désigné(e) pour aucun effectif prochainement.'));
  for(const d of duties){
   const b=el('button',null,'cnt-duty');b.type='button';
   const late=d.service_date>today();
   b.textContent=dfmt(d.service_date)+' · '+(d.slot==='afternoon'?'après-midi':'matin')+' · '+d.section+(d.submitted?(d.can_edit?' ✓ transmis · modifier':' ✓ transmis')+(d.corrected_by_name?' (corrigé par '+d.corrected_by_name+')':''):late?' (à venir)':d.can_edit===false?' · délai dépassé':' → remplir');
   b.disabled=late||(d.submitted&&!d.can_edit)||(!d.submitted&&d.can_edit===false);b.onclick=()=>openForm(d);mine.append(b);
  }
  if(UNLOCKED&&isAdm){const t=el('button','🧪 Faire un faux effectif (marqué essai, visible des destinataires)','cnt-duty');t.type='button';t.onclick=()=>openForm({demo:true,service_date:today(),slot:'morning',section:'SK1',group_code:'SK1'});mine.append(t)}
  root.append(mine);
  if(canDelete)alerts();
  if(canRead)reports();
 }
 let K=null,tmpN=0,openAdd=false;
 async function openForm(d){cur=d;K=null;why='';msg='';nm='';nw=false;al=false;alSel=new Set();alTxt='';st=d.status==='Compliqué'?'H':'RAS';cm=d.comment||'';openAdd=false;draw();window.scrollTo(0,0);
  try{const r=await rpc('effectif_list',{p_section:d.section,p_date:d.service_date,p_slot:d.slot});
   K=(r.kids||[]).map(k=>{const m=(r.marks||{})[k.id];return {id:k.id,n:k.n,s:k.s,p:m?m.p:undefined,nw:!!(m&&m.new)}});
   if(!K.length)openAdd=true;draw()}catch(e){msg=e.message;K=[];draw()}}
 function form(){
  const c=el('div',null,'cf-wrap');
  c.append(el('div',cur.demo?'🧪 ESSAI · '+dfmt(cur.service_date):dfmt(cur.service_date)+' · '+(cur.slot==='afternoon'?'après-midi':'matin')+' · '+cur.section,'cf-intro'));
  if(cur.demo){const sel=el('select',null,'cf-input');sel.setAttribute('aria-label','Équipe de l’essai');for(const [v,l] of [['BABIES','BabyKidz'],['SK1','SuperKids 1'],['SK2','SuperKids 2'],['CHAMPIONS','Champions'],['TOPTEENS','TopTeens']]){const o=el('option',l);o.value=v;sel.append(o)}sel.value=cur.section;sel.onchange=()=>{cur.section=sel.value;openForm(cur)};c.append(sel)}
  const back=el('button','‹ Accueil','cf-back');back.type='button';back.onclick=()=>{cur=null;K=null;why='';const bk=document.querySelector('#view-counter .mono-back');if(bk)bk.click();else draw()};
  if(K===null){c.append(el('p','Chargement de la liste…','cf-note'),back);root.append(c);return}
  const nP=K.filter(k=>k.p===true).length,nT=K.filter(k=>k.p===undefined).length;
  const cn=el('div',null,'cf-cnt');const t1=el('div',null,'cf-c cf-v'),t2=el('div',null,'cf-c '+(nT?'cf-y':'cf-g'));
  t1.append(el('b',String(nP)),document.createTextNode('présents'));t2.append(el('b',String(nT)),document.createTextNode(nT?'à cocher':'tout est coché'));cn.append(t1,t2);c.append(cn);
  c.append(el('p',K.length?'Liste reprise des dimanches précédents. Coche Présent ou Absent pour chaque enfant.':'Première fois : ajoute les enfants présents. La liste sera proposée automatiquement la prochaine fois.','cf-note'));
  const cols=el('div',null,'cf-cols');
  for(const [t,sx,cl] of [['Filles','F','cf-pk'],['Garçons','G','cf-bl']]){const ks=K.filter(k=>k.s===sx).sort((x,y)=>x.n.localeCompare(y.n,'fr'));const d=el('div',null,'cf-col '+cl);d.append(el('h4',t+' · '+ks.filter(k=>k.p===true).length+' / '+ks.length));
   for(const k of ks){const x=el('div',null,'cf-kid'+(k.p===undefined?' todo':'')+(k.p===false?' abs':''));
    x.append(el('b',(k.nw?'🆕 ':'')+(fiches.has(cur.section+'|'+norm(k.n))?'⚠️ ':'')+k.n));
    const pa=el('div',null,'cf-pa');
    for(const [v,l,cc] of [[true,'✔ Présent','p'],[false,'✕ Absent','a']]){const b=el('button',l,cc+(k.p===v?' on':''));b.type='button';b.setAttribute('aria-pressed',String(k.p===v));b.onclick=()=>{k.p=v;draw2()};pa.append(b)}
    x.append(pa);
    const rm=el('button','Retirer de la liste','cf-rm');rm.type='button';rm.onclick=async()=>{if(!await askSheet('Retirer '+k.n+' de la liste ?'))return;try{if(k.id)await rpc('effectif_remove_kid',{p_id:k.id});K=K.filter(z=>z!==k);draw2()}catch(e){msg=e.message;draw2()}};x.append(rm);d.append(x)}
   cols.append(d)}
  if(K.length)c.append(cols);
  const dt=el('details',null,'cf-add');dt.open=openAdd;dt.ontoggle=()=>{openAdd=dt.open};dt.append(el('summary','+ Ajouter un enfant pas dans la liste ▾'));const bx=el('div');
  const inp=el('input');inp.placeholder='Écris le prénom…';inp.maxLength=40;inp.value=nm;inp.setAttribute('aria-label','Prénom de l’enfant');inp.oninput=()=>{nm=inp.value};
  const dup=el('p',null,'ad-msg');dup.hidden=true;let pend='';
  const tg=el('button',nw?'🆕 Nouvel enfant ✓':'🆕 Nouvel enfant ?','cf-new'+(nw?' on':''));tg.type='button';tg.setAttribute('aria-pressed',String(nw));tg.onclick=()=>{nw=!nw;openAdd=true;draw2()};
  const alq=el('div','Allergie ?','cf-q');const ab=el('div',null,'cf-r');
  for(const [v,l] of [[false,'Non'],[true,'Oui']]){const b=el('button',l,al===v?'on':'');b.type='button';b.setAttribute('aria-pressed',String(al===v));b.onclick=()=>{al=v;openAdd=true;draw2()};ab.append(b)}
  const mk=(txt,sx,cc)=>{const b=el('button',txt,cc);b.type='button';b.onclick=()=>{if(!nm.trim()){inp.focus();return}const k=norm(nm),n=cap(nm);const ex=K.filter(x=>norm(x.n)===k).length;if(ex&&pend!==k+txt){pend=k+txt;dup.textContent='« '+n+' » est déjà dans la liste ('+ex+'). Appuie encore pour en ajouter un autre (ex. deux enfants du même prénom).';dup.hidden=false;return}pend='';
    if(al){if(!alSel.size&&!alTxt.trim()){dup.textContent='Précise l’allergie (choisis ou écris-la).';dup.hidden=false;return}const fk=cur.section+'|'+k;fiches.set(fk,{section:cur.section,child_key:k,child_name:n,allergens:[...alSel],instructions:alTxt.trim()});rpc('save_child_allergy',{p_section:cur.section,p_name:n,p_allergens:[...alSel],p_instructions:alTxt.trim()||null}).catch(e=>{dup.textContent='Fiche allergie non enregistrée : '+e.message;dup.hidden=false});al=false;alSel=new Set();alTxt=''}
    K.push({key:'t'+(++tmpN),n,s:sx,p:true,nw});nw=false;nm='';openAdd=true;draw2()};return b};
  bx.append(inp,tg,alq,ab);
  if(al){const fb=el('div',null,'cnt-alf');fb.append(el('strong','⚠️ Fiche allergie'+(nm.trim()?' de '+cap(nm):'')));const ch=el('div',null,'cnt-alchips');
   for(const a of ['Arachide','Fruits à coque','Lait','Œuf','Gluten','Poisson','Autre']){const b=el('button',a);b.type='button';b.setAttribute('aria-pressed',String(alSel.has(a)));if(alSel.has(a))b.classList.add('on');b.onclick=()=>{alSel.has(a)?alSel.delete(a):alSel.add(a);openAdd=true;draw2()};ch.append(b)}
   const t=el('input');t.placeholder='Quoi faire ? (ex. EpiPen dans son sac, appeler le 15)';t.maxLength=300;t.value=alTxt;t.setAttribute('aria-label','Quoi faire en cas de réaction');t.oninput=()=>{alTxt=t.value};
   fb.append(ch,t,el('small','Visible par les monos de tous les groupes'));bx.append(fb)}
  const ad=el('div',null,'cf-r');ad.append(mk('+ Fille','F','cf-pk'),mk('+ Garçon','G','cf-bl'));bx.append(ad,dup);dt.append(bx);c.append(dt);
  const s=el('div',null,'cf-r');
  for(const [v,l,cc] of [['RAS','RAS','cf-g'],['H','Compliqué','cf-y']]){const b=el('button',l,st===v?'on '+cc:'');b.type='button';b.onclick=()=>{st=v;draw2()};s.append(b)}
  c.append(s);
  if(st==='H'){const w=el('div',null,'cf-com');const t=el('textarea');t.rows=2;t.maxLength=MAXC;t.placeholder='Explique en '+MAXC+' caractères max…';t.value=cm;t.setAttribute('aria-label','Ce qui était compliqué');const n=el('small',cm.length+' / '+MAXC);t.oninput=()=>{cm=t.value.slice(0,MAXC);n.textContent=cm.length+' / '+MAXC;send.disabled=!ok()};w.append(t,n);c.append(w)}
  if(cur.corr){const w=el('div',null,'cf-com');const t=el('textarea');t.rows=2;t.maxLength=MAXC;t.placeholder='Motif de la correction (obligatoire)…';t.value=why;t.setAttribute('aria-label','Motif de la correction');t.oninput=()=>{why=t.value.slice(0,MAXC);send.disabled=!ok()};w.append(t);c.append(w)}
  const send=el('button',nT?'Il reste '+nT+(nT>1?' enfants':' enfant')+' à cocher':cur.corr?'Enregistrer la correction (corrigé par '+me+')':cur.submitted?'Enregistrer les modifications':'Transmettre le bilan','cf-send');send.type='button';
  const ok=()=>!busy&&K.length>0&&nT===0&&(st==='RAS'||cm.trim().length>0)&&(!cur.corr||why.trim().length>0);send.disabled=!ok();
  send.onclick=async()=>{if(!ok())return;busy=true;send.disabled=true;
   try{const marks=K.map(k=>{const o={n:k.n,s:k.s,p:k.p===true};if(k.id)o.id=k.id;if(k.nw)o.new=true;if(fiches.has(cur.section+'|'+norm(k.n)))o.al=true;return o});
    const stt=st==='H'?'Compliqué':'RAS',com=st==='H'?cm.trim():null;
    if(cur.corr)await rpc('effectif_correct',{p_id:cur.id,p_marks:marks,p_status:stt,p_comment:com,p_reason:why.trim()});else await rpc('effectif_submit',{p_date:cur.service_date,p_slot:cur.slot,p_section:cur.section,p_marks:marks,p_status:stt,p_comment:com,p_test:!!cur.demo});
    const wasDemo=cur.demo,cur0=cur;cur=null;K=null;msg=wasDemo?'Faux bilan envoyé (essai). Regarde Statistiques et les notifications de l’admin et d’Afie.':cur0.corr?'Correction enregistrée, avec la mention « corrigé par '+me+' ».':cur0.submitted?'Bilan modifié, la direction est prévenue.':'Bilan transmis à l’admin et à la direction.';busy=false;await load();root.prepend(el('p',msg,'ad-msg'));
   }catch(e){busy=false;msg=e.message;draw2()}};
  c.append(send);if(msg)c.append(el('p',msg,'ad-msg'));c.append(back);
  root.append(c);
 }

 const GRP=[['BBZ','BABIES'],['SK1','SK1'],['SK2/CK','SK2'],['TTF/TTG','TOPTEENS']];
 const grpOf=sec=>sec==='BABIES'||sec==='BABIES/SK1'?'BBZ':sec==='SK1'?'SK1':sec==='SK2'||sec==='CHAMPIONS'||sec==='SK2/CHAMPIONS'?'SK2/CK':sec==='TOPTEENS'?'TTF/TTG':sec;
 let alView=false,alGrp='',alQ='';
 function alerts(){
  const b=el('button',null,'cnt-altile');b.type='button';b.append(el('span','Fiches allergie','cnt-altitle'),el('span',String(fiches.size),'cnt-alnum'),el('small','Touche pour ouvrir'));
  b.onclick=()=>{alView=true;window.scrollTo(0,0);draw()};root.append(b);
 }
 function alScreen(){
  const bk=el('button','‹ Effectifs','ad-btn ghost cnt-alback');bk.type='button';bk.onclick=()=>{alView=false;alQ='';draw()};root.append(bk);
  root.append(el('h3','Fiches allergie','cnt-alh'));
  const all=[...fiches.values()],cnt=g=>all.filter(f=>grpOf(f.section)===g).length;
  if(!alGrp)alGrp=(GRP.find(([g])=>cnt(g))||GRP[0])[0];
  const gt=el('div',null,'cnt-algrid4');
  for(const [g] of GRP){const t=el('button',null,'cnt-algt'+(g===alGrp?' on':''));t.type='button';t.append(el('b',g.replace('/CK','').replace('/TTG','')),el('small',String(cnt(g))));t.onclick=()=>{alGrp=g;draw2()};gt.append(t)}
  root.append(gt);
  const q=el('input','', 'ad-input cnt-alsearch');q.type='search';q.placeholder='Chercher un enfant…';q.value=alQ;q.setAttribute('aria-label','Chercher un enfant');
  q.oninput=()=>{alQ=q.value;drawKids()};root.append(q);
  const grid=el('div',null,'cnt-alkids');root.append(grid);
  function drawKids(){
   grid.replaceChildren();
   const nq=norm(alQ),list=all.filter(f=>grpOf(f.section)===alGrp&&(!nq||norm(f.child_name).includes(nq))).sort((x,y)=>x.child_name.localeCompare(y.child_name,'fr'));
   if(!list.length){grid.append(el('p','Aucune fiche dans ce groupe.','cnt-alnone'));return}
   for(const f of list){
    const c=el('div',null,'cnt-alkid');c.append(el('b',f.child_name));
    const ch=el('div',null,'cnt-alchips2');for(const a of (f.allergens||[]))ch.append(el('span',a));c.append(ch);
    if(f.instructions)c.append(el('small',f.instructions));
    const d=el('button','Supprimer','cnt-aldel');d.type='button';
    d.onclick=async()=>{if(!await askSheet('Supprimer la fiche allergie de '+f.child_name+' ?'))return;d.disabled=true;try{await rpc('delete_child_allergy',{p_id:f.id});fiches.delete(f.section+'|'+f.child_key);draw2()}catch(e){d.disabled=false;c.append(el('small','Non supprimée : '+e.message,'ad-msg'))}};
    c.append(d);grid.append(c)}
  }
  drawKids();
 }
 function draw2(){const y=window.scrollY;draw();window.scrollTo(0,y)}
 async function reports(){
    const sec=el('section',null,'mono-card');sec.append(el('h3','Bilans reçus'));root.append(sec);
  try{
   const r=await fetch(API+'/rest/v1/sunday_reports?select=id,service_date,slot,section,group_code,present_count,girls,boys,kids,status,comment,is_test,corrected_at,correction_reason,corrector:members!corrected_by(first_name)&order=service_date.desc&limit=30',{headers:H()});
   const rows=r.ok?await r.json():[];
   if(UNLOCKED&&rows.some(x=>x.is_test)){const cl=el('button','🗑 Supprimer tous les essais','ad-btn ghost');cl.type='button';cl.onclick=async()=>{if(!await askSheet('Supprimer tous les faux bilans et leurs notifications ?'))return;try{await rpc('clear_test_reports');await load()}catch(e){cl.textContent='Refusé : '+e.message}};sec.append(cl)}
   if(!rows.length)sec.append(el('p','Aucun bilan pour l’instant.'));
   for(const x of rows){const d=el('div',null,'cnt-rep'+(x.status==='Compliqué'?' hard':''));d.append(el('strong',(x.is_test?'🧪 Essai · ':'')+dfmt(x.service_date)+' · '+x.section),el('div',x.present_count+' présents · '+x.girls+' F · '+x.boys+' G · '+x.status));if(x.comment)d.append(el('div','« '+x.comment+' »'));
    if(x.corrected_at)d.append(el('div','✏️ Corrigé'+(x.corrector&&x.corrector.first_name?' par '+x.corrector.first_name.charAt(0).toUpperCase()+x.corrector.first_name.slice(1).toLowerCase():'')+' le '+new Date(x.corrected_at).toLocaleDateString('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'})+(x.correction_reason?' · '+x.correction_reason:''),'ad-note'));
    if(!x.is_test){const cb=el('button','✏️ Corriger','ad-btn ghost');cb.type='button';cb.onclick=()=>openForm({corr:true,submitted:true,id:x.id,service_date:x.service_date,slot:x.slot,section:x.section,status:x.status,comment:x.comment});d.append(cb)}
    sec.append(d)}
  }catch{sec.append(el('p','Bilans indisponibles.'))}
 }
 load();
}
