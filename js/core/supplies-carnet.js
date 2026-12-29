/* SC-MAT-FACT-001 — carnet commun; authorization and price totals come from Supabase. */
const money=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(Number(n)||0);
const formatDate=d=>d?new Date(String(d).length===10?d+'T12:00:00':d).toLocaleDateString('fr-FR'):'';
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const text=(tag,value,cls)=>{let e=document.createElement(tag);if(value!==null&&value!==undefined)e.textContent=String(value);if(cls)e.className=cls;return e};
const btn=(label,action,cls='',disabled=false)=>{let b=text('button',label,'mc-btn '+cls);b.type='button';b.disabled=disabled;b.onclick=action;return b};
const managerRoles=['manager','controller','admin'];
const statusNames={pending:'Avis Andrea attendu',to_control:'Accord Afie attendu',approved:'Achat autorisé',bought:'Achat déclaré',reimbursed:'Remboursé et archivé',closed:'Dossier clos',refused:'Demande refusée',cancelled:'Demande annulée',refund_refused:'Remboursement refusé'};
const terminal=r=>['reimbursed','closed','refused','cancelled','refund_refused'].includes(r.status);
const tabs=[['demander','＋','Demander'],['mes','🛒','Mes demandes'],['validations','✓','Validations'],['commandes','🛍️','Commandes'],['factures','📄','Factures'],['remboursements','€','Remboursements'],['archives','🗂️','Archives'],['stats','📊','Statistiques']];
const colors=['#f1e2fc','#e6eaf9','#ffe9a7','#d6eafa','#ffdec0','#ddefce','#f7d8e9','#e9d8fc'];
export async function encodeReceipt(file){
 if(!file||!file.type.startsWith('image/')||file.size>25*1024*1024)throw Error('Choisis une photo de facture de moins de 25 Mo.');
 let url=URL.createObjectURL(file),img;
 try{img=await new Promise((ok,no)=>{const a=new Image();a.onload=()=>ok(a);a.onerror=()=>no(Error('Photo illisible. Essaie un fichier JPEG ou PNG.'));a.src=url});
 const canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));
 canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(img,0,0,canvas.width,canvas.height);
 for(const quality of [.88,.78,.68,.58]){const data=canvas.toDataURL('image/jpeg',quality),base=data.split(',')[1];if(base&&Math.ceil(base.length*3/4)<=1000000)return base;}
 throw Error('Photo trop lourde après compression : rapproche-toi de la facture et reprends une photo.');
 }finally{URL.revokeObjectURL(url)}
}
export function mountSupplyCarnet(root,ctx,makeRpc,renderSupplyStats){
 const rpc=makeRpc(ctx),wrap=text('section',null,'sc-mat-carnet');root.replaceChildren(wrap);
 const S={role:undefined,my:[],queue:[],folders:[],catalog:[],stats:[],tab:'mes',busy:false,error:'',notice:'',selected:null,listPage:0,pricePage:0,catalogPage:0,picked:[],date:today(),qty:{},prices:{},photo:{},scope:'perso',askStep:0,buyStep:0};
 const canManage=()=>managerRoles.includes(S.role),isManager=()=>S.role==='manager',isController=()=>S.role==='controller';
 const allRequests=()=>[...new Map([...S.my,...S.queue,...S.folders].map(r=>[r.id,r])).values()];
 const owned=r=>S.my.some(x=>x.id===r.id),rows=()=>allRequests();
 const validRoleTabs=()=>tabs.filter(([k])=>canManage()||['demander','mes','archives'].includes(k));
 let overlay=null,objectUrl=null;
 function closePhoto(){if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null}overlay?.remove();overlay=null}
 function setTab(k){if(!validRoleTabs().some(t=>t[0]===k))return;closePhoto();S.tab=k;S.selected=null;S.listPage=0;S.pricePage=0;S.buyStep=0;S.notice='';S.error='';draw()}
 function summary(n,label){let d=text('div',null,'mc-summary');d.append(text('strong',n),text('small',label));return d}
 function note(t,cls=''){return text('p',t,'mc-note '+cls)}
 function card(t,sub){let d=text('article',null,'mc-card');d.append(text('strong',t),text('small',sub));return d}
 function detail(r){let d=card((owned(r)?'Ma demande':r.who)+' · '+formatDate(r.needed_on),statusNames[r.status]||r.status);let g=text('div',null,'mc-items');for(let i of (r.items||[]).slice(S.pricePage*3,S.pricePage*3+3)){let b=text('div',null,'mc-item');b.append(text('b',i.name),text('small','×'+i.qty+(i.unit_price!=null?' · '+money(Number(i.qty)*Number(i.unit_price)):'')));g.append(b)}if((r.items||[]).length>3)g.append(pager(S.pricePage,Math.ceil(r.items.length/3),n=>{S.pricePage=n;draw()}));d.append(g);if(r.amount!=null)d.append(text('strong',money(r.amount),'mc-amount'));return d}
 function listPage(list,cb,label,pageSize=2){
  let d=text('div',null,'mc-list');if(!list.length){d.append(note(label||'Aucun dossier.'));return d}
  S.listPage=Math.max(0,Math.min(S.listPage,Math.ceil(list.length/pageSize)-1));
  d.append(summary(String(list.length),list.length>1?'Dossiers':'Dossier'));
  for(let r of list.slice(S.listPage*pageSize,S.listPage*pageSize+pageSize)){let b=btn('',()=>{S.selected=r.id;S.pricePage=0;S.buyStep=0;draw()},'mc-tile');b.append(text('strong',(owned(r)?'Ma demande':r.who)+' · '+formatDate(r.needed_on)),text('small',statusNames[r.status]||r.status));if(r.amount!=null)b.append(text('b',money(r.amount)));d.append(b)}
  if(list.length>pageSize)d.append(pager(S.listPage,Math.ceil(list.length/pageSize),n=>{S.listPage=n;draw()}));return d;
 }
 function pager(page,count,go){let p=text('div',null,'mc-pager');p.append(btn('‹',()=>go(page-1),'mc-alt',page<=0),text('span',(page+1)+' / '+count),btn('›',()=>go(page+1),'mc-alt',page+1>=count));return p}
 function drawTabs(){let nav=text('nav',null,'mc-tabs');nav.setAttribute('aria-label','Rubriques matériel');
  for(let [k,i,t] of validRoleTabs()){let b=btn('',()=>setTab(k),(S.tab===k?'mc-on':''));b.style.setProperty('--tab-color',colors[tabs.findIndex(x=>x[0]===k)]);b.dataset.matTab=k;b.setAttribute('aria-pressed',String(S.tab===k));b.append(text('span',i,'mc-icon'),text('span',t,'mc-tab-label'));
   let count=k==='mes'?S.my.filter(r=>r.status==='approved').length:k==='validations'?S.queue.filter(r=>isManager()&&r.status==='pending'||isController()&&r.status==='to_control').length:k==='factures'&&isManager()?S.folders.filter(r=>r.status==='bought'&&!r.invoice_received).length:k==='remboursements'&&isManager()?S.folders.filter(r=>r.status==='bought'&&r.invoice_received).length:0;
   if(count){let dot=text('span',count,'mc-badge');dot.setAttribute('aria-hidden','true');b.append(dot);b.setAttribute('aria-label',t+' · '+count+' action(s) à faire')}
   nav.append(b)
  }return nav
 }
 async function refresh(){try{S.role=await rpc('supply_role');S.my=await rpc('supply_my');if(!Array.isArray(S.my))throw Error('Demandes indisponibles');if(canManage()){let q=await rpc('supply_queue'),f=await rpc('supply_folders');S.queue=q.requests||[];S.folders=f.requests||[];S.stats=await rpc('supply_stats');}else{S.queue=[];S.folders=[];S.stats=[]}S.error=''}catch(e){S.error=e.message||'Impossible de charger le matériel.';if(S.role===undefined)S.role=null}draw()}
 async function act(fn,message){if(S.busy)return;S.busy=true;S.error='';S.notice='';draw();
  try{await fn();S.selected=null;await refresh();if(!S.error)S.notice=message||'Action enregistrée.';}catch(e){S.error=e.message||'Action non enregistrée.'}finally{S.busy=false;draw()}}
 async function loadCatalog(){try{let r=await fetch(ctx.API+'/rest/v1/supply_items?select=id,name,emoji,category&order=sort,name',{headers:{apikey:ctx.KEY,Authorization:'Bearer '+ctx.getToken()}});if(!r.ok)throw Error('Catalogue indisponible');S.catalog=await r.json()}catch(e){S.error=e.message;S.catalog=[]}}
 function ask(){let v=text('div',null,'mc-content');v.append(note(S.askStep===0?'1 / 2 · Sélectionne tes articles.':'2 / 2 · Confirme ta demande.'));let date=document.createElement('input');date.type='date';date.min=today();date.value=S.date;date.setAttribute('aria-label','Date souhaitée');date.onchange=()=>S.date=date.value;if(S.askStep===1)v.append(date);
  let input=document.createElement('select');input.className='mc-select';input.setAttribute('aria-label','Chercher un article');input.append(new Option('Chercher un article',''));
  {let groups={};for(let x of S.catalog)(groups[x.category||'Ajouts de l’équipe']??=[]).push(x);for(let[name,list]of Object.entries(groups)){let g=document.createElement('optgroup');g.label=name;for(let x of list)g.append(new Option((x.emoji||'')+' '+x.name,String(x.id)));input.append(g)}}
  input.value='';if(S.askStep===0)v.append(input);
  let grid=text('div',null,'mc-catalog'),total=text('p','','mc-note');
  const count=()=>total.textContent=Object.values(S.qty).reduce((a,b)=>a+b,0)+' article(s) sélectionné(s)';
  const paint=()=>{grid.replaceChildren();let chosen=S.picked.map(id=>S.catalog.find(x=>String(x.id)===id)).filter(x=>x&&S.qty[x.id]);S.catalogPage=Math.max(0,Math.min(S.catalogPage,Math.ceil(chosen.length/2)-1));
   for(let it of chosen.slice(S.catalogPage*2,S.catalogPage*2+2)){let c=card((it.emoji||'')+' '+it.name,'Quantité');let f=document.createElement('input');f.type='number';f.inputMode='numeric';f.min='0';f.max='99';f.value=String(S.qty[it.id]);f.setAttribute('aria-label','Quantité '+it.name);f.oninput=()=>{let n=Number(f.value);if(Number.isInteger(n)&&n>=0&&n<=99){if(n)S.qty[it.id]=n;else delete S.qty[it.id]}count()};f.onchange=()=>{if(!S.qty[it.id])paint()};c.append(f);grid.append(c)}
   if(chosen.length>2)grid.append(pager(S.catalogPage,Math.ceil(chosen.length/2),n=>{S.catalogPage=n;paint()}));if(!chosen.length)grid.append(note('Choisis un article dans le menu.'));count();
  };input.onchange=()=>{let id=input.value;input.value='';if(!id)return;S.qty[id]??=1;S.picked=[id,...S.picked.filter(x=>x!==id)];S.catalogPage=0;paint()};paint();if(S.askStep===0)v.append(grid);v.append(total);
  let wish=document.createElement('input');wish.placeholder='Autre matériel (facultatif)';wish.maxLength=40;wish.setAttribute('aria-label','Autre matériel');if(S.askStep===1)v.append(wish,btn('Ajouter au catalogue',()=>{let n=wish.value.trim();if(n.length<2){S.error='Précise le matériel souhaité.';draw();return}act(async()=>{let it=await rpc('supply_add_item',{p_name:n});await loadCatalog();S.qty[it.id]=1;S.picked=[String(it.id),...S.picked];S.tab='demander';S.askStep=0},'Article ajouté à ta demande.')},'mc-alt',S.busy));
  if(S.askStep===0){v.append(btn('Suivant · Date et envoi',()=>{S.askStep=1;draw()}));return v}
  v.append(btn('‹ Modifier les articles',()=>{S.askStep=0;draw()},'mc-alt'),btn('Envoyer ma demande',()=>{let it=Object.entries(S.qty).map(([item_id,qty])=>({item_id,qty}));if(!it.length||it.some(x=>x.qty<1||x.qty>99)||!S.date||S.date<today()){S.error='Indique une date valable et au moins un article.';draw();return}act(async()=>{await rpc('supply_create',{p_needed_on:S.date,p_items:it});S.qty={};S.picked=[];S.tab='mes';S.askStep=0},'Demande envoyée.')},'',S.busy));return v
 }
 function showReceipt(r,base){
  closePhoto();overlay=text('div',null,'mc-overlay');overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Photo de facture');let box=text('section',null,'mc-photo-box');box.append(text('h3','Photo de facture'),note('Document privé · '+(r.receipt_expires_at?'jusqu’au '+formatDate(r.receipt_expires_at):'conservé 30 jours après clôture')));
  let frame=text('img');frame.alt='Photo de la facture';let bytes=Uint8Array.from(atob(base),c=>c.charCodeAt(0));objectUrl=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));frame.src=objectUrl;box.append(frame,btn('Fermer',closePhoto,'mc-alt'));overlay.append(box);wrap.append(overlay);box.querySelector('button').focus();
 }
 function proof(r){let b=text('div');if(r.receipt_available)b.append(btn('📷 Photo jointe · Ouvrir',async()=>{try{let x=await rpc('supply_receipt',{p_id:r.id});if(!x?.available){S.notice='La photo n’est plus disponible.';await refresh();return}showReceipt(r,x.base64)}catch(e){S.error=e.message;draw()}},'mc-alt',S.busy));else if(r.receipt_deleted_at||r.receipt_attached_at)b.append(note('Photo supprimée · dossier conservé.'));return b}
 const parsePrice=v=>/^\d{1,4}(?:[.,]\d{1,2})?$/.test(String(v||'').trim())&&Number(String(v).replace(',','.'))<=5000?Math.round(Number(String(v).replace(',','.'))*100):null;
 function buyView(r){
  let v=text('div',null,'mc-content');v.append(note(S.buyStep===0?'1 / 2 · Saisis les prix unitaires.':'2 / 2 · Joins la photo de la facture.'));let prices=S.prices[r.id]??={};
  let list=r.items||[],count=Math.max(1,Math.ceil(list.length/2));S.pricePage=Math.min(S.pricePage,count-1);
  let priceGrid=text('div',null,'mc-price-grid'),total=text('strong','','mc-total');
  function paintTotal(){let cents=0,ok=true;for(let i of list){let n=parsePrice(prices[i.item_id]);if(n===null)ok=false;else cents+=n*Number(i.qty)}total.textContent=(ok?'Total : ':'Total provisoire : ')+money(cents/100);return ok}
  for(let i of list.slice(S.pricePage*2,S.pricePage*2+2)){let c=card(i.name,'Quantité ×'+i.qty);let f=document.createElement('input');f.type='text';f.inputMode='decimal';f.placeholder='0,00';f.value=prices[i.item_id]??'';f.setAttribute('aria-label','Prix unitaire '+i.name);f.oninput=()=>{prices[i.item_id]=f.value;paintTotal()};c.append(f);priceGrid.append(c)}
  if(S.buyStep===0){v.append(priceGrid);if(count>1)v.append(pager(S.pricePage,count,n=>{S.pricePage=n;draw()}));paintTotal();v.append(total,btn('Suivant · Photo',()=>{if(!paintTotal()){S.error='Indique chaque prix unitaire.';draw();return}S.error='';S.buyStep=1;draw()}));return v;}paintTotal();v.append(total,btn('‹ Modifier les prix',()=>{S.buyStep=0;draw()},'mc-alt'));
  let input=document.createElement('input');input.type='file';input.accept='image/*';input.setAttribute('capture','environment');input.setAttribute('aria-label','Photographier la facture');input.hidden=true;input.onchange=async()=>{try{let file=input.files[0];if(!file)return;S.busy=true;S.notice='';S.error='';const b=await encodeReceipt(file);S.photo[r.id]=b;S.notice='Photo prête à envoyer.';}catch(e){S.error=e.message}finally{S.busy=false;draw()}};v.append(input,btn(S.photo[r.id]?'✓ Photo prête · Remplacer':'📷 Prendre ou joindre la photo',()=>input.click(),'mc-alt',S.busy));
  if(S.photo[r.id])v.append(btn('Voir ma photo',()=>showReceipt(r,S.photo[r.id]),'mc-alt',S.busy));
  v.append(btn('Valider mes achats',()=>{if(!paintTotal()||!S.photo[r.id]){S.error='Indique chaque prix et joins la photo avant de valider.';draw();return}let pp=list.map(i=>({item_id:i.item_id,unit_price:parsePrice(prices[i.item_id])/100}));act(async()=>{await rpc('supply_buy_with_receipt',{p_id:r.id,p_prices:pp,p_jpeg_base64:S.photo[r.id]});delete S.photo[r.id];delete S.prices[r.id]},'Achats transmis à Andrea. Apporte l’original papier.')},'',S.busy));return v
 }
 function requestDetail(r){let v=text('div',null,'mc-content');if(!r)return v;
  v.append(btn('‹ Retour aux dossiers',()=>{S.selected=null;S.pricePage=0;draw()},'mc-alt',S.busy));
  if(S.tab==='mes'&&owned(r)&&r.status==='approved'){if(r.approval_verified===false){v.append(note('Validation complète requise. Contacte Afie.'));}else{v.append(buyView(r));}v.append(btn('Annuler ma demande',()=>{if(confirm('Annuler cette demande ?'))act(()=>rpc('supply_cancel',{p_id:r.id}),'Demande annulée.')},'mc-danger',S.busy));return v}
  v.append(detail(r),proof(r));
  if(r.reason)v.append(note(r.reason));
  if(['pending','to_control'].includes(r.status)&&r.decision_due_at)v.append(note('Échéance : '+new Date(r.decision_due_at).toLocaleString('fr-FR')));
  if(S.tab==='validations'&&(isManager()&&r.status==='pending'||isController()&&r.status==='to_control')){
   const pre=isManager()?'manager':'controller';
   v.append(btn('Valider',()=>act(()=>rpc('supply_decide',{p_id:r.id,p_action:pre+'_ok'}),'Validation enregistrée.'),'',S.busy),
            btn('Refuser',()=>{if(confirm('Refuser cette demande ?'))act(()=>rpc('supply_decide',{p_id:r.id,p_action:pre+'_refuse'}),'Demande refusée.')},'mc-danger',S.busy));
  }
  if(isManager()&&['validations','commandes'].includes(S.tab)&&['pending','to_control','approved'].includes(r.status))v.append(btn('Annuler le dossier',()=>{if(confirm('Annuler cette demande et notifier le moniteur ?'))act(()=>rpc('supply_cancel_manager',{p_id:r.id}),'Dossier annulé.')},'mc-danger',S.busy));
  if(S.tab==='mes'&&owned(r)&&['pending','to_control','approved'].includes(r.status))v.append(btn('Annuler ma demande',()=>{if(confirm('Annuler cette demande ?'))act(()=>rpc('supply_cancel',{p_id:r.id}),'Demande annulée.')},'mc-danger',S.busy));
  if(S.tab==='factures'&&isManager()&&r.status==='bought'&&!r.invoice_received){
   v.append(btn('Original papier reçu',()=>act(()=>rpc('supply_invoice_received',{p_id:r.id}),'Original confirmé. Remboursement à effectuer.'),'',S.busy),btn('Refuser sans original',()=>{if(confirm('Confirmer le refus de remboursement : original non remis ?'))act(()=>rpc('supply_refuse_refund',{p_id:r.id}),'Remboursement refusé.')},'mc-danger',S.busy));
  }
  if(S.tab==='remboursements'&&isManager()&&r.status==='bought'&&r.invoice_received)v.append(btn('Remboursé · Clôturer',()=>{if(confirm('Confirmer que le remboursement réel a déjà été effectué ?'))act(()=>rpc('supply_reimburse',{p_id:r.id}),'Dossier archivé et statistiques actualisées.')},'',S.busy));
  if(owned(r)&&r.status==='bought')v.append(note('Apporte l’original papier à Andrea.'));
  if(S.tab==='archives'&&r.receipt_expires_at)v.append(note('Photo conservée jusqu’au '+formatDate(r.receipt_expires_at)+'.'));
  return v
 }
 function statsView(){let v=text('div',null,'mc-content');let total=(S.stats||[]).reduce((s,r)=>s+Number(r.reimbursed||0),0),count=(S.stats||[]).reduce((s,r)=>s+Number(r.n||0),0);
  v.append(summary(money(total),'Remboursements clôturés'),card(String(count),'Dossiers remboursés'));
  v.append(btn('Détail et exports',()=>{let p=text('div',null,'mc-report');p.append(btn('‹ Retour au carnet',()=>draw(),'mc-alt'));wrap.replaceChildren(p);let inner=text('div',null,'sp-root');p.append(inner);renderSupplyStats(inner,ctx)},'mc-alt'));
  return v
 }
 function draw(){closePhoto();wrap.replaceChildren();if(S.role===undefined){wrap.append(note('Chargement du matériel…'));return}let book=text('section',null,'mc-book'),nav=drawTabs(),paper=text('article',null,'mc-paper');book.append(nav,paper);wrap.append(book);if(wrap.closest('#view-supplies')){const fit=()=>{if(!book.isConnected||!book.offsetParent)return;const h=Math.max(400,Math.round(innerHeight-book.getBoundingClientRect().top-scrollY-24))+'px';if(book.style.getPropertyValue('--mc-h')!==h)book.style.setProperty('--mc-h',h)};requestAnimationFrame(fit);setTimeout(fit,350);if(window.ResizeObserver)new ResizeObserver(fit).observe(book)}paper.append(text('h3',tabs.find(x=>x[0]===S.tab)?.[2]||'Matériel','mc-title'));
  if(S.error)paper.append(note(S.error,'mc-error'));if(S.notice)paper.append(note(S.notice,'mc-success'));if(S.busy){paper.append(note('Traitement en cours…'));return}
  if(S.tab==='demander'){paper.append(ask());return}
  if(S.tab==='stats'){paper.append(statsView());return}
  let list=S.tab==='mes'?S.my.filter(r=>!terminal(r)):S.tab==='validations'?S.queue.filter(r=>['pending','to_control'].includes(r.status)):S.tab==='commandes'?rows().filter(r=>r.status==='approved'):S.tab==='factures'?rows().filter(r=>r.status==='bought'&&!r.invoice_received):S.tab==='remboursements'?rows().filter(r=>r.status==='bought'&&r.invoice_received):S.tab==='archives'?rows().filter(r=>terminal(r)&&(S.scope==='team'&&canManage()||owned(r))):[];
  if(S.tab==='archives'&&canManage()&&!S.selected){let g=text('div',null,'mc-pager');g.append(btn('Mes dossiers',()=>{S.scope='perso';S.listPage=0;draw()},S.scope==='perso'?'':'mc-alt'),btn('Équipe',()=>{S.scope='team';S.listPage=0;draw()},S.scope==='team'?'':'mc-alt'));g.classList.add('mc-archive-toggle');paper.append(g)}
  let r=list.find(x=>x.id===S.selected);paper.append(r?requestDetail(r):listPage(list,()=>{},'Aucun dossier dans cette rubrique.'));
 }
 Promise.all([loadCatalog(),refresh()]).then(()=>{S.tab=canManage()?'validations':'mes';draw()}).catch(e=>{S.error=e.message;draw()});
 return{refresh};
}
