import {mountSupplyCarnet} from './supplies-carnet.js?v=sc-mat-liste-1';
import {PRINT_CSS,printHead,pieSvg,histSvg} from './print-style.js';
import {makeXlsx} from './xlsx-lite.js?v=sc-ops-reports-1';
import {OPS_KINDS,expenseRows,opsReportHtml,opsReportXlsx} from './operational-reports.js?v=sc-programme-1';
// Matériel : demande du mono, validation (Andrea puis Afie), achats, dossiers, remboursement, statistiques.
// Tous les droits et toutes les règles (48 h, dimanche, semaine de délai, clôture) sont décidés par Supabase.
const el=(t,text,cls)=>{const e=document.createElement(t);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const GN={BBZ:'BabyKidz',SK1:'SuperKids 1','SK2/CK':'SuperKids 2 / Champions','TTF/TTG':'TopTeens',Superchurch:'Direction'};
const MONTHS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const fr=s=>s?s.split('-').reverse().join('/'):'';
const eur=n=>Number(n||0).toFixed(2).replace('.',',')+' €';
const mlabel=k=>MONTHS[+k.slice(5,7)-1]+' '+k.slice(0,4);
const toD=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(Date.UTC(y,m-1,d))};
const nextSunday=s=>{const d=toD(s),k=(7-d.getUTCDay())%7;return new Date(d.getTime()+k*86400000).toISOString().slice(0,10)};
const gname=g=>GN[g]||'Autre groupe';
const COLORS=['c1','c2','c3','c4','c5','c6'];

export function makeRpc({API,KEY,getToken}){
 return async function rpc(name,body){
  const r=await fetch(API+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()},body:JSON.stringify(body||{})});
  const raw=await r.text();let d=null;try{d=raw?JSON.parse(raw):null}catch{}
  if(!r.ok)throw Error(d?.message||'Erreur '+r.status);
  return d;
 };
}

// Nombre à afficher sur la case Matériel de l'accueil : achats à faire + demandes à traiter.
export async function supplyBadge(ctx){
 const rpc=makeRpc(ctx);let n=0;
 try{n+=(await rpc('supply_my')).filter(r=>r.status==='approved').length}catch{}
 try{
  const role=await rpc('supply_role');
  if(role==='manager'||role==='controller'){const q=await rpc('supply_queue');n+=q.requests.filter(r=>(r.status==='pending'&&role==='manager')||(r.status==='to_control'&&role==='controller')).length}
  if(role==='manager'){const f=await rpc('supply_folders');n+=f.requests.filter(r=>r.status==='bought').length}
 }catch{}
 return n;
}

// ---------- Statistiques de dépenses (total Superchurch et par groupe, jamais par personne) ----------
export async function renderSupplyStats(root,ctx,opts={}){
 const rpc=makeRpc(ctx);
 root.replaceChildren(el('p','Chargement…','sp-note'));
 let rows;
 try{rows=await rpc('supply_stats')}catch{
  if(opts.quiet){root.replaceChildren();return false}
  root.replaceChildren(el('p','Statistiques réservées à Andrea, Afie et aux admins.','sp-note'));return false;
 }
 const months=[...new Set(rows.map(r=>r.month))].sort().reverse();
 let cur='all',shown=false,reportKind='bord',reportGroup='all';
 function draw(){
  root.replaceChildren();
  const hd=el('button',null,'sp-tile c3 sp-w sp-cat2'+(shown?' sp-op':''));hd.type='button';hd.setAttribute('aria-expanded',shown?'true':'false');
  const tx=el('span',null,'sp-ct');tx.append(el('strong','Dépenses de matériel'),el('small',shown?'Touche pour masquer':'Touche pour afficher'));
  hd.append(el('span','💶','sp-e'),tx,el('span',shown?'▲':'▼','sp-ar'));hd.onclick=()=>{shown=!shown;draw()};
  root.append(hd);
  if(!shown)return;
  root.append(el('p','Réservé à Andrea, Afie et aux admins','sp-note'));
  const seg=el('div',null,'sp-chips');
  [['all','Depuis le début'],...months.slice(0,6).map(m=>[m,mlabel(m)])].forEach(([k,t])=>{const b=el('button',t,'sp-chip'+(cur===k?' on':''));b.type='button';b.onclick=()=>{cur=k;draw()};seg.append(b)});
  root.append(seg);
  const sel=rows.filter(r=>cur==='all'||r.month===cur);
  const spent=sel.reduce((s,r)=>s+Number(r.spent),0),rb=sel.reduce((s,r)=>s+Number(r.reimbursed),0),n=sel.reduce((s,r)=>s+r.n,0);
  const big=el('div',null,'sp-tile c3 sp-w');big.append(el('small','Toute la Superchurch · '+(cur==='all'?'depuis le début':mlabel(cur))),el('b',eur(spent)));
  const g=el('div',null,'sp-grid');
  const t1=el('div',null,'sp-tile c5');t1.append(el('b',eur(rb)),el('small','déjà remboursé'));
  const t2=el('div',null,'sp-tile c1');t2.append(el('b',eur(spent-rb)),el('small','encore à rembourser'));
  const t3=el('div',null,'sp-tile c4 sp-w');t3.append(el('b',String(n)),el('small','achats sur la période'));
  g.append(t1,t2,t3);root.append(big,g);
  const card=el('div',null,'sp-card');card.append(el('h3','Par groupe','sp-h3'));
  const by={};['BBZ','SK1','SK2/CK','TTF/TTG'].forEach(k=>by[k]=0);
  sel.forEach(r=>{by[r.group]=(by[r.group]||0)+Number(r.spent)});
  const mx=Math.max(...Object.values(by),0.01),COL={BBZ:'#fbe08a',SK1:'#b9d8f7','SK2/CK':'#c9e6a8','TTF/TTG':'#f4bfd9'};
  Object.entries(by).forEach(([k,v])=>{
   const row=el('div',null,'sp-row');row.append(el('span',gname(k)),el('span',eur(v)));
   const bar=el('div',null,'sp-bar'),i=el('i');i.style.width=Math.round(v/mx*100)+'%';i.style.background=COL[k]||'#e8d8fb';bar.append(i);
   card.append(row,bar);
  });
  const reportBox=el('section',null,'sp-card');reportBox.append(el('h3','Rapports de dépenses','sp-h3'));
  const opts=el('div',null,'sp-chips');for(const r of OPS_KINDS){const b=el('button',r.n,'sp-chip'+(reportKind===r.k?' on':''));b.type='button';b.setAttribute('aria-pressed',String(reportKind===r.k));b.onclick=()=>{reportKind=r.k;draw()};opts.append(b)}reportBox.append(opts);
  const groups=[...new Set(sel.map(r=>r.group||'?'))];if(reportGroup!=='all'&&!groups.includes(reportGroup))reportGroup='all';
  const label=el('label','Groupe du rapport :','sp-note'),select=el('select',null,'ad-input');select.setAttribute('aria-label','Groupe du rapport');for(const [v,n] of [['all','Tous les groupes'],...groups.map(g=>[g,gname(g)])]){const o=el('option',n);o.value=v;select.append(o)}select.value=reportGroup;select.onchange=()=>{reportGroup=select.value};label.append(select);reportBox.append(label);
  const scoped=()=>expenseRows(rows.filter(r=>reportGroup==='all'||(r.group||'?')===reportGroup),cur);
  const reportLabel=()=> (cur==='all'?'Depuis le début':mlabel(cur))+' · '+(reportGroup==='all'?'Tous les groupes':gname(reportGroup));
  const acts=el('div',null,'sp-grid');
  const err=el('p',null,'sp-note');
  const b1=el('button','🖨 PDF','sp-small');b1.type='button';b1.onclick=()=>{let html;try{html=opsReportHtml('expense',reportKind,scoped(),reportLabel())}catch(e){err.textContent=e.message;return}const w=window.open('','_blank');if(!w){alert('Autorise les fenêtres pour enregistrer en PDF.');return}w.document.write(html);w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},600)};
  const b2=el('button','📥 Excel','sp-small');b2.type='button';b2.onclick=()=>{try{const blob=opsReportXlsx('expense',reportKind,scoped(),reportLabel());const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='depenses-materiel-'+OPS_KINDS.find(r=>r.k===reportKind).f+'-'+(cur==='all'?'depuis-le-debut':cur)+(reportGroup==='all'?'':'-'+reportGroup.replace(/[^\w-]/g,'-'))+'.xlsx';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}catch(e){err.textContent=e.message}};
  acts.append(b1,b2);reportBox.append(acts,err);
  root.append(card,reportBox,el('p','Aucun détail par personne : seulement le total et les groupes.','sp-note'));
  if(!rows.length)root.append(el('p','Aucune dépense pour le moment.','sp-note'));
 }
 draw();return true;
}


// ---------- Rapport des dépenses (PDF avec camembert, histogramme et analyse ; Excel) ----------
const GCOL={BBZ:'#e5be4a',SK1:'#7fb2e4','SK2/CK':'#93c760','TTF/TTG':'#e08db5'};
function depStats(rows,cur){
 const sel=rows.filter(r=>cur==='all'||r.month===cur);
 const by={};['BBZ','SK1','SK2/CK','TTF/TTG'].forEach(k=>by[k]=0);sel.forEach(r=>{by[r.group]=(by[r.group]||0)+Number(r.spent)});
 const mm={};sel.forEach(r=>{mm[r.month]=(mm[r.month]||0)+Number(r.spent)});
 const spent=sel.reduce((a,r)=>a+Number(r.spent),0),rb=sel.reduce((a,r)=>a+Number(r.reimbursed),0),n=sel.reduce((a,r)=>a+r.n,0);
 return {sel,by,mm,spent,rb,n};
}
function depensesHtml(rows,cur){
 const {by,mm,spent,rb,n}=depStats(rows,cur),lab=cur==='all'?'depuis le début':mlabel(cur);
 const months=Object.keys(mm).sort().slice(-6),keys=Object.keys(by);
 const e0=v=>Math.round(v)+' €';
 const best=keys.slice().sort((a,b)=>by[b]-by[a])[0],bm=months.slice().sort((a,b)=>mm[b]-mm[a])[0];
 const ana=[];
 if(spent>0){ana.push(gname(best)+' représente le plus gros budget : '+Math.round(by[best]/spent*100)+' % des dépenses.');
  if(months.length>1)ana.push(mlabel(bm)+' est le mois le plus cher : '+e0(mm[bm])+'.');
  if(n)ana.push('Panier moyen : '+eur(spent/n)+' par achat.');
  ana.push(Math.round(rb/spent*100)+' % des dépenses sont déjà remboursées.')}else ana.push('Aucune dépense sur la période.');
 const chip=(a,b)=>'<div class="chip"><b>'+a+'</b><small>'+b+'</small></div>';
 const leg=keys.map(k=>'<span><i style="background:'+GCOL[k]+'"></i>'+gname(k)+(spent?' '+Math.round(by[k]/spent*100)+' %':'')+'</span>').join('');
 const body='<div class="big"><small>TOUTE LA SUPERCHURCH · '+lab.toUpperCase()+'</small><b>'+eur(spent)+'</b></div><div class="g3">'+chip(eur(rb),'DÉJÀ REMBOURSÉ')+chip(eur(spent-rb),'ENCORE À REMBOURSER')+chip(n,'ACHATS')+'</div>'
  +'<div class="ch"><div class="tm" style="background:linear-gradient(145deg,#fff,#efe6fb)"><h3>Répartition par groupe</h3><div style="text-align:center">'+pieSvg(keys.map(k=>by[k]),keys.map(k=>GCOL[k]))+'</div><div class="leg">'+leg+'</div></div>'
  +'<div class="tm" style="background:linear-gradient(145deg,#fff,#fdf1c9)"><h3>Dépenses par mois</h3>'+(months.length?histSvg(months.map(m=>MONTHS[+m.slice(5,7)-1].slice(0,4)),months.map(m=>mm[m]),'#e5be4a',e0):'<p class="cnt">Aucune donnée</p>')+'</div></div>'
  +'<div class="tm" style="background:linear-gradient(145deg,#fff,#d9f3ee)"><h3>Ce qu’il faut retenir</h3><div class="ana">'+ana.map(x=>'• '+x).join('<br>')+'</div></div>';
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Dépenses de matériel</title><style>'+PRINT_CSS+'</style></head><body><div class="page">'+printHead('Dépenses de matériel',lab.charAt(0).toUpperCase()+lab.slice(1))+body+'<p class="foot">Aucun détail par personne : seulement le total et les groupes · Superchurch · document confidentiel</p></div></body></html>';
}
function depensesXlsx(rows,cur){
 const {by,mm,spent,rb,n}=depStats(rows,cur);
 const sheets=[{name:'Récap',rows:[['Indicateur','Valeur'],['Total dépensé (€)',+spent.toFixed(2)],['Déjà remboursé (€)',+rb.toFixed(2)],['Encore à rembourser (€)',+(spent-rb).toFixed(2)],['Nombre d’achats',n]],widths:[28,14]},
  {name:'Par groupe',rows:[['Groupe','Dépensé (€)'],...Object.keys(by).map(k=>[gname(k),+by[k].toFixed(2)])],widths:[26,14]},
  {name:'Par mois',rows:[['Mois','Dépensé (€)'],...Object.keys(mm).sort().map(m=>[mlabel(m),+mm[m].toFixed(2)])],widths:[20,14]}];
 const a=document.createElement('a');a.href=URL.createObjectURL(makeXlsx(sheets));a.download='depenses-materiel-'+(cur==='all'?'depuis-le-debut':cur)+'.xlsx';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500);
}

// Carte « Dépenses de matériel » ajoutée sous les statistiques, uniquement pour Andrea, Afie et les admins.
// La case « Dépenses » se range parmi les cases des statistiques ; le détail s'ouvre en dessous.
let tileWatch;
export function attachSupplyStats(after,ctx){
 tileWatch?.disconnect();
 if(after.nextElementSibling&&after.nextElementSibling.classList.contains('sp-stats-box'))after.nextElementSibling.remove();
 const box=el('section',null,'sp-card sp-root sp-stats-box');box.hidden=true;after.after(box);
 let open=false;
 const tile=el('button',null,'st-tile sp-money');tile.type='button';tile.style.background='#DDEFC6';
 tile.append(el('span','💶','st-ti'),el('strong','Dépenses'),el('small','Matériel'));
 const place=()=>{
  const grid=after.querySelector('.st-tiles');
  if(grid&&tile.parentNode!==grid)grid.append(tile);
  const hide=!grid||!open;if(box.hidden!==hide)box.hidden=hide;
  tile.setAttribute('aria-expanded',String(open));
 };
 tile.onclick=()=>{const head=box.querySelector('.sp-cat2');if(!head)return;head.click();open=!open;place();if(open)box.scrollIntoView({behavior:'smooth',block:'nearest'})};
 renderSupplyStats(box,ctx,{quiet:true}).then(ok=>{
  if(!ok){box.remove();return}
  tileWatch=new MutationObserver(place);tileWatch.observe(after,{childList:true,subtree:true});place();
 });
}

// ---------- Écran Matériel ----------
export function mountSupplies(root,ctx){
 return mountSupplyCarnet(root,ctx,makeRpc,renderSupplyStats);
}
