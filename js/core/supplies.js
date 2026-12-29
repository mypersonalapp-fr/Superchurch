import {PRINT_CSS,printHead,pieSvg,histSvg} from './print-style.js';
import {makeXlsx} from './xlsx-lite.js?v=sc-ops-reports-1';
import {OPS_KINDS,expenseRows,opsReportHtml,opsReportXlsx} from './operational-reports.js?v=sc-programme-1';
// Matériel : demande du mono, validation (Andrea puis Afie), achats, dossiers, remboursement, statistiques.
// Les droits, doubles validations de 24 h, prix et clôtures sont vérifiés par Supabase.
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
  if(role){const q=await rpc('supply_queue');n+=q.requests.filter(r=>(r.status==='pending'&&role==='manager')||(r.status==='to_control'&&role==='controller')).length}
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
 if(opts.compact){renderCompactSupplyStats(root,rows);return true;}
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


// Tableau de bord matériel : statistiques organisées en pages, sans listes de barres.
function renderCompactSupplyStats(root,rows){
 const months=[...new Set(rows.map(r=>r.month))].sort().reverse();
 const groupKeys=['BBZ','SK1','SK2/CK','TTF/TTG'];
 const colour=['c1','c4','c5','c6'];
 let period='all',page='overview',kind='bord',group='all';
 const periodLabel=()=>period==='all'?'Depuis le début':mlabel(period);
 const data=()=>rows.filter(r=>period==='all'||r.month===period);
 const button=(label,cls,fn)=>{const b=el('button',label,cls);b.type='button';b.onclick=fn;return b};
 const heading=(t)=>el('h3',t,'sp-andrea-st-title');
 const select=(label,options,value,change)=>{const w=el('label',label,'sp-andrea-st-field');const s=el('select',null,'ad-input');s.setAttribute('aria-label',label);for(const [v,t] of options){const o=el('option',t);o.value=v;s.append(o)}s.value=value;s.onchange=()=>change(s.value);w.append(s);return w};
 const card=(icon,label,value,cls)=>{const t=el('div',null,'sp-tile sp-andrea-st-card '+cls);t.append(el('span',icon,'sp-e'),el('b',value),el('strong',label));return t};
 const move=p=>{page=p;draw();window.scrollTo(0,0)};
 function draw(){
  root.replaceChildren();root.classList.toggle('sp-andrea-report-page',page==='reports');const portfolioTitle=root.closest('.sp-portfolio')?.querySelector('.sp-portfolio-title');if(portfolioTitle)portfolioTitle.textContent=page==='reports'?'Rapports de dépenses':'Statistiques';
  if(page==='reports'){
   root.append(button('‹ Statistiques','sp-small sp-andrea-st-back',()=>move('overview')),heading('Rapports de dépenses'));
   root.append(select('Période',[['all','Depuis le début'],...months.map(m=>[m,mlabel(m)])],period,v=>{period=v;draw()}));
   root.append(el('p','Choisir un rapport','sp-sub'));const choices=el('div',null,'sp-andrea-report-choices');
   const icons=['📊','👥','💡'];const desc=['Vue globale des dépenses','Répartition des dépenses par groupe','Points clés et analyse'];
   for(const [i,r] of OPS_KINDS.entries()){
    const b=button(null,'sp-tile c'+(i===0?3:i===1?4:5)+(kind===r.k?' sel':''),()=>{kind=r.k;draw()});
    b.setAttribute('aria-pressed',String(kind===r.k));b.append(el('span',icons[i],'sp-e'),el('strong',r.n),el('small',desc[i]));choices.append(b)
   }
   root.append(choices,select('Groupe du rapport',[['all','Tous les groupes'],...groupKeys.map(g=>[g,gname(g)])],group,v=>{group=v;draw()}));
   const reportTitle=()=>periodLabel()+' · '+(group==='all'?'Tous les groupes':gname(group));
   const scoped=()=>expenseRows(rows.filter(r=>group==='all'||r.group===group),period);
   const actions=el('div',null,'sp-grid');
   const err=el('p',null,'sp-err');
   const pdf=button('🖨 PDF','sp-small',()=>{try{const html=opsReportHtml('expense',kind,scoped(),reportTitle());const w=window.open('','_blank');if(!w){err.textContent='Autorise les fenêtres pour enregistrer le PDF.';return}w.document.write(html);w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},600)}catch(e){err.textContent=e.message}});
   const excel=button('📥 Excel','sp-small',()=>{try{const blob=opsReportXlsx('expense',kind,scoped(),reportTitle());const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='depenses-materiel-'+OPS_KINDS.find(r=>r.k===kind).f+'-'+(period==='all'?'depuis-le-debut':period)+(group==='all'?'':'-'+group.replace(/[^\w-]/g,'-'))+'.xlsx';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}catch(e){err.textContent=e.message}});
   actions.append(pdf,excel);root.append(actions,err,el('p','Rapports agrégés par groupe, sans détail nominatif.','sp-note'));return;
  }
  root.append(heading('Dépenses de matériel'),select('Période',[['all','Depuis le début'],...months.map(m=>[m,mlabel(m)])],period,v=>{period=v;draw()}));
  const selected=data();const spent=selected.reduce((a,r)=>a+Number(r.spent),0),rb=selected.reduce((a,r)=>a+Number(r.reimbursed),0),n=selected.reduce((a,r)=>a+Number(r.n),0);
  const grid=el('div',null,'sp-grid sp-andrea-st-kpis');
  grid.append(card('💶','Total dépensé',eur(spent),'c3'),card('✅','Déjà remboursé',eur(rb),'c5'),card('⏳','À rembourser',eur(spent-rb),'c1'),card('🛒','Achats',String(n),'c4'));root.append(grid);
  root.append(el('h3','Répartition par groupe','sp-andrea-st-section'));
  if(!selected.length){const empty=el('div',null,'sp-tile c0 sp-w sp-andrea-st-empty');empty.append(el('span','📦','sp-e'),el('strong','Aucune dépense enregistrée'),el('small','Les achats apparaîtront ici au fur et à mesure.'));root.append(empty)}
  else{const by=Object.fromEntries(groupKeys.map(g=>[g,0]));for(const r of selected)by[r.group]=(by[r.group]||0)+Number(r.spent);
   const g=el('div',null,'sp-grid sp-andrea-st-groups');for(const [i,[k,value]] of Object.entries(by).entries()){const t=el('div',null,'sp-tile '+colour[i%4]);t.append(el('strong',gname(k)),el('b',eur(value)),el('small',spent?Math.round(value/spent*100)+' % du total':'0 % du total'));g.append(t)}root.append(g)}
  const report=button(null,'sp-tile c3 sp-w sp-btn-tile sp-andrea-report-open',()=>move('reports'));report.append(el('span','📄','sp-e'),el('strong','Rapports de dépenses'),el('small','PDF ou Excel · Choisir et exporter ›'));root.append(report,el('p','Données agrégées · aucun détail nominatif','sp-note'));
 }
 draw();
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
export function attachSupplyStats(after,ctx){
 if(after.nextElementSibling&&after.nextElementSibling.classList.contains('sp-stats-box'))after.nextElementSibling.remove();
 const box=el('section',null,'sp-card sp-root sp-stats-box');box.hidden=true;after.after(box);
 renderSupplyStats(box,ctx,{quiet:true}).then(ok=>{if(ok)box.hidden=false;else box.remove()});
}

// ---------- Écran Matériel ----------
export function mountSupplies(root,ctx){
 const rpc=makeRpc(ctx);
 const S={catOpen:null,tab:'ask',role:undefined,items:null,sel:{},date:'',cal:false,off:0,step:1,err:'',autre:'',busy:false,
  my:null,got:{},prices:{},bought:null,queue:null,fold:null,openReq:null,openPur:null,hist:{},badge:0,edit:null,why:{},whyOther:{},reopenOpen:null,managerError:'',roleError:''};
 const wrap=el('div',null,'sp-root');root.replaceChildren(wrap);
 const privileged=()=>['manager','controller','admin'].includes(S.role);
 const say=m=>{S.err=m;draw()};
 const mine=r=>(r.status==='pending'&&S.role==='manager')||(r.status==='to_control'&&S.role==='controller');
 const checkRows=()=>S.role==='admin'?(S.queue?.requests||[]).filter(r=>['pending','to_control'].includes(r.status)):(S.queue?.requests||[]).filter(mine);
 const followRows=()=> (S.queue?.requests||[]).filter(r=>['pending','to_control','approved'].includes(r.status)&&!mine(r)&&(S.role!=='admin'||r.status==='approved'));
 async function boot(){
  S.roleError='';S.role=undefined;draw();
  try{
   S.role=await rpc('supply_role');if(S.role!==null&&!privileged())throw Error('Droits non reconnus.');
  }catch(e){S.role=null;S.roleError='Impossible de vérifier les droits. Réessaie dans un instant.';draw();return}
  if(privileged())S.tab='overview';
  try{const res=await fetch(ctx.API+'/rest/v1/supply_items?select=id,name,emoji,category&order=sort,name',{headers:{apikey:ctx.KEY,Authorization:'Bearer '+ctx.getToken()}});if(!res.ok)throw Error('Catalogue indisponible');S.items=await res.json()}catch(e){S.items=[];S.err='Catalogue indisponible. Réessaie.'}
  if(!Array.isArray(S.items))S.items=[];
  if(privileged())await loadQueue();else draw();
 }
 async function loadQueue(){
  if(!privileged())return;
  S.managerError='';
  try{
   const [q,f]=await Promise.all([rpc('supply_queue'),rpc('supply_folders')]);if(!Array.isArray(q?.requests)||!Array.isArray(f?.requests))throw Error('Données indisponibles');
   S.queue=q;S.fold=f;S.badge=q.requests.filter(mine).length;
   const tile=document.getElementById('suppliesTile');tile?.querySelector('.dot-new')?.remove();if(tile&&S.badge)tile.append(el('span',String(S.badge),'dot-new'));
  }catch(e){S.managerError='Impossible de charger les demandes et les dossiers. Réessaie.';S.queue=null;S.fold=null}
  draw();
 }
 async function loadMy(){try{S.my=await rpc('supply_my');if(!Array.isArray(S.my))throw Error('Données indisponibles')}catch(e){S.my=[];S.err=e.message}draw()}
 async function loadFold(){if(!privileged())return;try{S.fold=await rpc('supply_folders');if(!Array.isArray(S.fold?.requests))throw Error('Données indisponibles');S.managerError=''}catch(e){S.fold=null;S.managerError='Impossible de charger les dossiers. Réessaie.'}draw()}
 function setTab(t){
  if(!privileged()&&!['ask','buy'].includes(t))return;
  S.tab=t;S.queuePage=0;S.err='';S.openReq=null;S.openPur=null;S.edit=null;S.reopenOpen=null;
  if(t==='buy'){S.my=null;draw();loadMy()}else if(['check','follow','overview'].includes(t)){draw();loadQueue()}else if(['invoice','reimburse','archive'].includes(t)){draw();loadFold()}else draw();
  if(privileged())window.scrollTo(0,0);
 }
 function tabs(){
  const bar=el('div',null,'sp-tabs two');
  for(const [k,e,t] of [['ask','🛍️','Demander'],['buy','🛒','Mes achats']]){const b=el('button',null,'sp-tab '+(S.tab===k?'on':''));b.type='button';b.append(el('span',e,'sp-te'),el('span',t,'sp-tl'));b.onclick=()=>setTab(k);bar.append(b)}
  return bar;
 }
 // ----- Demander -----
 function qty(id,d){const v=Math.max(0,Math.min(99,(S.sel[id]||0)+d));if(v)S.sel[id]=v;else delete S.sel[id];draw()}
 function itemTile(it){
  const q=S.sel[it.id]||0;
  const t=el('div',null,'sp-tile '+(q?'sel c1':'c0'));
  if(q)t.append(el('span',String(q),'sp-badge'));
  t.append(el('span',it.emoji,'sp-e'),el('strong',it.name));
  const c=el('div',null,'sp-q');
  if(q){const m=el('button','−');m.type='button';m.setAttribute('aria-label','Retirer');m.onclick=()=>qty(it.id,-1);c.append(m,el('span',String(q)))}
  const p=el('button','+');p.type='button';p.setAttribute('aria-label','Ajouter');p.onclick=()=>qty(it.id,1);c.append(p);
  t.append(c);return t;
 }
 function calendar(){
  const t0=today(),base=new Date(Date.UTC(+t0.slice(0,4),+t0.slice(5,7)-1+S.off,1)),y=base.getUTCFullYear(),m=base.getUTCMonth();
  const lead=(base.getUTCDay()+6)%7,nd=new Date(Date.UTC(y,m+1,0)).getUTCDate();
  const box=el('div',null,'sp-card');
  const nav=el('div',null,'sp-calnav');
  const pv=el('button','‹','sp-round');pv.type='button';pv.disabled=S.off<=0;pv.setAttribute('aria-label','Mois précédent');pv.onclick=()=>{S.off--;draw()};
  const nx=el('button','›','sp-round');nx.type='button';nx.setAttribute('aria-label','Mois suivant');nx.onclick=()=>{S.off++;draw()};
  nav.append(pv,el('strong',MONTHS[m]+' '+y),nx);box.append(nav);
  const g=el('div',null,'sp-cal');['L','M','M','J','V','S','D'].forEach(x=>g.append(el('b',x)));
  for(let i=0;i<lead;i++)g.append(el('span'));
  for(let d=1;d<=nd;d++){
   const k=y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0'),b=el('button',String(d));b.type='button';
   if(k<t0)b.disabled=true;
   if(S.date===k)b.className='on';else if(new Date(Date.UTC(y,m,d)).getUTCDay()===0)b.className='sun';
   b.onclick=()=>{S.date=k;S.cal=false;draw()};g.append(b);
  }
  box.append(g,el('p','Les dimanches sont en lavande.','sp-note'));return box;
 }
 function dots(n){const d=el('div',null,'sp-steps');[1,2,3].forEach(i=>d.append(el('i',null,i<=n?'on':'')));return d}
 function viewAsk(){
  const v=el('div');
  if(S.step===1){
   const CE={'Papier & dessin':'📝','Bricolage':'✂️','Peinture':'🎨','Bureau':'📎','Fêtes et goûter':'🎈','Entretien':'🧼','Ajouts de l’équipe':'⭐'};
   const CG={'Papier & dessin':'#efe6fb','Bricolage':'#fbe9d6','Peinture':'#dff0fb','Bureau':'#e6f3d6','Fêtes et goûter':'#fbdde9','Entretien':'#d9f3ee','Ajouts de l’équipe':'#fdf1c9'};
   const nm=c=>c.replace(' & ',' et ');
   const groups={};(S.items||[]).forEach(it=>{const c=it.category||'Ajouts de l’équipe';(groups[c]=groups[c]||[]).push(it)});
   const total=Object.keys(S.sel).length;
   const mine=()=>{const t=el('div',null,'sp-tile c1 sp-w sp-mini');t.append(el('span','🧺','sp-e'),el('strong','Mon choix : '+total+' article'+(total>1?'s':'')));return t};
   if(S.catOpen&&groups[S.catOpen]){
    const c=S.catOpen,list=groups[c];
    const back=()=>{S.catOpen=null;draw();try{wrap.scrollIntoView({block:'start'})}catch{}};
    const b1=el('button','‹ Boutique','sp-small');b1.type='button';b1.onclick=back;
    if(!privileged())v.append(b1);v.append(el('p',(CE[c]||'📦')+' '+nm(c),'sp-sub'),el('p',list.length+' article'+(list.length>1?'s':''),'sp-note'));
    if(total)v.append(mine());
    const g=el('div',null,'sp-grid sp-g4 sp-cg');list.forEach(it=>g.append(itemTile(it)));v.append(g);
    const b2=el('button','Retour à la boutique','sp-btn');b2.type='button';b2.onclick=back;if(!privileged())v.append(b2);
    return v;
   }
   v.append(dots(1),el('p','Choisis dans la boutique','sp-sub'));
   if(total)v.append(mine());
   const gg=el('div',null,'sp-grid sp-cats');
   Object.keys(groups).forEach(c=>{
    const list=groups[c],n=list.filter(i=>S.sel[i.id]).length;
    const h=el('button',null,'sp-tile sp-sq'+(n?' sel':''));h.type='button';h.style.background='linear-gradient(145deg,#fff,'+(CG[c]||'#efe6fb')+')';
    h.append(el('span',CE[c]||'📦','sp-e'),el('strong',nm(c)),el('small',n?n+' choisi'+(n>1?'s':''):list.length+' articles'));
    h.onclick=()=>{S.catOpen=c;draw();try{wrap.scrollIntoView({block:'start'})}catch{}};
    gg.append(h);
   });
   v.append(gg);
   v.append(el('p','Autre chose ?','sp-sub'));
   const row=el('div',null,'sp-add');
   const inp=el('input');inp.placeholder='Ex. : Papier crépon';inp.maxLength=40;inp.value=S.autre;inp.setAttribute('aria-label','Autre matériel');inp.oninput=()=>{S.autre=inp.value};
   const ad=el('button','Ajouter','sp-small');ad.type='button';ad.disabled=S.busy;
   ad.onclick=async()=>{const n=S.autre.trim();if(n.length<2){say('Écris au moins 2 lettres.');return}
    S.busy=true;try{const it=await rpc('supply_add_item',{p_name:n});if(!S.items.some(x=>x.id===it.id))S.items.push(it);S.sel[it.id]=(S.sel[it.id]||0)||1;S.autre='';S.err=''}catch(e){S.err=e.message}S.busy=false;draw()};
   ad.className='sp-small sp-full';row.append(inp,ad);v.append(row,el('p','Ce que tu ajoutes reste dans la liste pour tout le monde.','sp-note'));
   v.append(el('p','Pour quand ?','sp-sub'));
   const dt=el('button',null,'sp-tile c3 sp-w sp-btn-tile');dt.type='button';dt.append(el('span','📅','sp-e'),el('strong',S.date?fr(S.date):'Choisir une date'));dt.onclick=()=>{S.cal=!S.cal;draw()};
   v.append(dt);if(S.cal)v.append(calendar());
   if(S.err)v.append(el('p',S.err,'sp-err'));
   const go=el('button','Valider mon choix','sp-btn');go.type='button';
   go.onclick=()=>{if(!Object.keys(S.sel).length){say('Choisis au moins un matériel.');return}if(!S.date){say('Choisis pour quand.');return}S.err='';S.step=2;draw()};
   v.append(go);
  }else if(S.step===2){
   v.append(dots(2),el('h3','Ma commande','sp-h3 sp-c'),el('p','Vérifie avant d\'envoyer','sp-note'));
   const g=el('div',null,'sp-grid sp-rc');const cl=['c1','c2','c4','c5','c6','c3'];let n=0,tot=0;
   (S.items||[]).filter(i=>S.sel[i.id]).forEach(i=>{const q=S.sel[i.id];tot+=q;const t=el('div',null,'sp-tile sp-big2 '+cl[n++%6]);t.append(el('span','× '+q,'sp-badge'),el('span',i.emoji,'sp-e'),el('strong',i.name));g.append(t)});
   const sm=el('div',null,'sp-tile sp-big2 c5');sm.append(el('b',String(tot)),el('strong','article'+(tot>1?'s':'')+' en tout'));g.append(sm);v.append(g);
   const D=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];const dd=new Date(S.date+'T12:00:00Z');
   const d=el('div',null,'sp-tile c3 sp-w');d.append(el('span','📅','sp-e'),el('small','Je veux le matériel pour le'),el('strong',(D[dd.getUTCDay()]+' '+dd.getUTCDate()+' '+MONTHS[dd.getUTCMonth()].toLowerCase()).replace(/^./,x=>x.toUpperCase())));v.append(d);
   const w=el('div',null,'sp-tile c3 sp-w');w.append(el('span','🔔','sp-e'),el('small','Andrea et Afie vont regarder ta demande. Tu seras prévenu dès que c’est validé.'));v.append(w);
   if(S.err)v.append(el('p',S.err,'sp-err'));
   const ok=el('button',S.busy?'Envoi…':'✅ Valider la commande','sp-btn sp-ok');ok.type='button';ok.disabled=S.busy;
   ok.onclick=async()=>{S.busy=true;draw();try{await rpc('supply_create',{p_needed_on:S.date,p_items:Object.entries(S.sel).map(([id,q])=>({item_id:id,qty:q}))});S.err='';S.step=3;S.my=null}catch(e){S.err=e.message}S.busy=false;draw();if(S.step===3)rain()};
   const md=el('button','✏️ Modifier','sp-small sp-full');md.type='button';md.onclick=()=>{S.step=1;S.err='';draw()};
   v.append(ok,md);
  }else{
   v.append(dots(3),el('div','🎉','sp-big'),el('h3','Demande envoyée !','sp-h3 sp-c'));
   const sd=el('div',null,'sp-sent');
   const t1=el('div',null,'sp-tile sp-big2 c0');t1.append(el('span','👩‍👧','sp-e'),el('strong','Andrea et Afie vont la regarder'));
   const t2=el('div',null,'sp-tile sp-big2 c5');t2.append(el('span','⏰','sp-e'),el('strong','Deux délais de 24 h'),el('small','Andrea, puis Afie. Refus si délai dépassé.'));
   const g=el('div',null,'sp-grid sp-gap');
   const a=el('div',null,'sp-tile sp-big2 c1');a.append(el('span','🔔','sp-e'),el('small','Tu es prévenu dès qu\'elle est validée'));
   const b=el('div',null,'sp-tile sp-big2 c4');b.append(el('span','🛍️','sp-e'),el('small','Ensuite tu retrouves tout dans « Mes achats »'));g.append(a,b);
   sd.append(t1,t2,g);v.append(sd);
   const nw=el('button','Faire une autre demande','sp-btn');nw.type='button';nw.onclick=()=>{S.sel={};S.date='';S.step=1;S.cal=false;S.off=0;draw()};v.append(nw);
  }
  return v;
 }
 function rain(){const E=['🎉','⭐','🎊','✨','💜'];for(let i=0;i<14;i++){const s=el('span',E[i%5],'sp-cf');s.style.left=(Math.random()*92)+'%';s.style.animationDelay=(Math.random()*.6)+'s';wrap.append(s)}setTimeout(()=>wrap.querySelectorAll('.sp-cf').forEach(x=>x.remove()),3200)}

 // ----- éléments communs -----
 function editInit(r){if(!S.edit||S.edit.id!==r.id){const q={},o={},nm={};r.items.forEach(i=>{q[i.item_id]=i.qty;o[i.item_id]=i.qty;nm[i.item_id]=i});S.edit={id:r.id,qty:q,orig:o,info:nm,pick:false}}return S.edit}
 function editChanged(r){const E=editInit(r),a=Object.keys(E.qty),b=Object.keys(E.orig);return a.length!==b.length||a.some(k=>E.qty[k]!==E.orig[k])}
 function editItems(r){
  const E=editInit(r),v=el('div');
  v.append(el('p','Tu peux retirer ou ajouter des articles','sp-note sp-c'));
  const g=el('div',null,'sp-grid sp-gap sp-rc');const cl=['c2','c4','c5','c6','c1','c3'];let n=0;
  Object.keys(E.qty).forEach(id=>{
   const inf=E.info[id]||(S.items||[]).find(x=>x.id===id)||{name:'Article',emoji:'📦'};
   const added=!(id in E.orig),t=el('div',null,'sp-tile sp-big2 sp-et '+(added?'c5 sp-new':cl[n++%6]));
   const x=el('button','✕','sp-x');x.type='button';x.setAttribute('aria-label','Retirer '+inf.name);x.onclick=()=>{delete E.qty[id];draw()};
   t.append(x);if(added)t.append(el('span','Ajouté','sp-badge sp-added'));
   t.append(el('span',inf.emoji,'sp-e'),el('strong',inf.name));
   const c=el('div',null,'sp-q');
   const m=el('button','−');m.type='button';m.setAttribute('aria-label','Moins');m.onclick=()=>{if(E.qty[id]>1){E.qty[id]--;draw()}};
   const p=el('button','+');p.type='button';p.setAttribute('aria-label','Plus');p.onclick=()=>{if(E.qty[id]<99){E.qty[id]++;draw()}};
   c.append(m,el('span',String(E.qty[id])),p);t.append(c);g.append(t);
  });
  const ad=el('button',null,'sp-tile sp-big2 sp-dash');ad.type='button';ad.append(el('b','+'),el('strong','Ajouter un article'));ad.onclick=()=>{E.pick=!E.pick;draw()};g.append(ad);
  v.append(g);
  if(E.pick){
   v.append(el('p','Touche un article pour l’ajouter','sp-sub'));
   const pg=el('div',null,'sp-grid sp-g4');
   (S.items||[]).forEach(it=>{const b=el('button',null,'sp-tile c0'+(E.qty[it.id]?' sel':''));b.type='button';b.append(el('span',it.emoji,'sp-e'),el('strong',it.name));
    b.onclick=()=>{E.qty[it.id]=(E.qty[it.id]||0)+1;E.pick=false;draw()};pg.append(b)});
   v.append(pg);
  }
  return v;
 }

 function bigItems(r){const g=el('div',null,'sp-grid sp-gap sp-rc');const cl=['c2','c4','c5','c6','c1','c3'];let tot=0;r.items.forEach((i,n)=>{tot+=i.qty;const t=el('div',null,'sp-tile sp-big2 '+cl[n%6]);t.append(el('span','× '+i.qty,'sp-badge'),el('span',i.emoji,'sp-e'),el('strong',i.name));g.append(t)});const z=el('div',null,'sp-tile sp-big2 c3');z.append(el('b',String(tot)),el('strong','article'+(tot>1?'s':'')+' en tout'));g.append(z);return g}
 function itemsGrid(r,cls){const g=el('div',null,'sp-grid sp-g3');r.items.forEach(i=>{const t=el('div',null,'sp-tile '+(cls||'c1'));t.append(el('span',i.emoji,'sp-e'),el('strong',i.name),el('small','× '+i.qty));g.append(t)});return g}
 function hoursLeft(r){const limit=Date.parse(r.decision_due_at||'');return Number.isFinite(limit)?Math.max(0,Math.ceil((limit-Date.now())/3600000)):0}
 function deadlineOpen(r){return Number.isFinite(Date.parse(r.decision_due_at||''))&&Date.parse(r.decision_due_at)>Date.now()}
 function hist(r){
  if(!r.events||!r.events.length)return null;
  const d=el('details',null,'sp-hist');d.open=!!S.hist[r.id];d.ontoggle=()=>{S.hist[r.id]=d.open};
  d.append(el('summary','Historique'));
  r.events.forEach(e=>d.append(el('p',new Date(e.at).toLocaleDateString('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'})+' · '+e.text,'sp-ev')));
  return d;
 }
 async function act(fn,after){if(S.busy)return;S.busy=true;S.err='';draw();try{await fn();S.busy=false;if(after)await after();else draw()}catch(e){S.busy=false;S.err=e.message||'Action non enregistrée';draw()}}

 // ----- Mes achats -----
 function priceCents(value){
  const v=String(value??'').trim().replace(',','.');
  if(!/^\d+(?:\.\d{1,2})?$/.test(v))return null;
  const n=Math.round(Number(v)*100);return Number.isSafeInteger(n)&&n>=0&&n<=500000?n:null;
 }
 function cancelOwn(r){
  const b=el('button','Annuler ma demande','sp-small sp-full');b.type='button';b.disabled=S.busy;
  b.onclick=()=>{if(confirm('Annuler cette demande ? Elle sera archivée et Andrea, Afie et l’administration seront informés.'))act(()=>rpc('supply_cancel',{p_id:r.id}),loadMy)};return b;
 }
 function viewBuy(){
  const v=el('div');
  if(S.my==null){v.append(el('p','Chargement…','sp-note'));return v}
  if(S.err)v.append(el('p',S.err,'sp-err'));
  if(S.bought){const r=S.my.find(x=>x.id===S.bought&&x.status==='bought');if(r){
   const a=el('div',null,'sp-tile c5 sp-w pop');a.append(el('span','🛍️','sp-e'),el('strong','Achat enregistré : '+eur(r.amount)),el('small','Andrea est prévenue'));
   const rem=el('div',null,'sp-remind pop');rem.append(el('span','🧾','sp-e'),el('h3','N’oublie pas la facture !'),el('p','Apporte ta facture à Andrea. Facture attendue le '+fr(r.invoice_due)+'. Sans facture, elle pourra refuser le remboursement.'));
   v.append(a,rem);
  }}
  const todo=S.my.filter(r=>r.status==='approved'),wait=S.my.filter(r=>['pending','to_control'].includes(r.status)),run=S.my.filter(r=>r.status==='bought'),done=S.my.filter(r=>['reimbursed','closed','refused','cancelled','refund_refused'].includes(r.status));
  if(!S.my.length)v.append(el('div','Tu n’as pas encore fait de demande. Va dans « Demander » pour commencer.','sp-card sp-note'));
  for(const r of todo){
   const c=el('div',null,'sp-card');
   c.append(el('h3','🛒 Ma liste de courses','sp-h3'),el('small','Pour le '+fr(r.needed_on)+' · indique le prix unitaire de chaque article','sp-small-t'));
   if(r.approval_verified!==true){c.append(el('p','Ancienne autorisation non vérifiable : annule cette demande et recommence pour obtenir les deux validations.','sp-err'),cancelOwn(r));v.append(c);continue}
   if(r.note)c.append(el('p','💬 Remarque : '+r.note,'sp-note'));
   const g=el('div',null,'sp-grid sp-unit-grid'),total=el('b','—'),priceRows=()=>r.items.map(i=>({item_id:i.item_id,unit_price:priceCents(S.prices[r.id+'|'+i.item_id])}));
   const compute=()=>{const rows=priceRows();return rows.some(x=>x.unit_price===null)?null:rows.reduce((sum,x,j)=>sum+x.unit_price*r.items[j].qty,0)};
   const updateTotal=()=>{const n=compute();total.textContent=n==null?'—':eur(n/100)};
   for(const i of r.items){const k=r.id+'|'+i.item_id,t=el('div',null,'sp-tile c0');const check=el('button',S.got[k]?'✓ Dans mon panier':'Ajouter au panier','sp-small');check.type='button';check.setAttribute('aria-pressed',String(!!S.got[k]));check.onclick=()=>{S.got[k]=!S.got[k];draw()};
    const label=el('label','Prix unitaire (€)','sp-unit-field'),input=el('input');input.type='text';input.inputMode='decimal';input.maxLength=8;input.placeholder='0,00';input.value=S.prices[k]??'';input.setAttribute('aria-label','Prix unitaire '+i.name);input.oninput=()=>{S.prices[k]=input.value;updateTotal()};label.append(input);
    t.append(el('span',i.emoji,'sp-e'),el('strong',i.name),el('small','× '+i.qty),check,label);g.append(t)
   }
   const summary=el('div',null,'sp-tile c3 sp-w');summary.setAttribute('aria-live','polite');summary.append(el('small','Total calculé'),total);updateTotal();
   const b=el('button',S.busy?'Envoi…':'✅ Valider mon achat','sp-btn sp-ok');b.type='button';b.disabled=S.busy;
   b.onclick=()=>{const n=compute();if(n==null||n<=0||n>500000){say('Indique un prix valide pour chaque article (total de 0,01 € à 5 000 €).');return}
    const prices=priceRows().map(x=>({item_id:x.item_id,unit_price:x.unit_price/100}));
    act(async()=>{await rpc('supply_buy_priced',{p_id:r.id,p_prices:prices});S.bought=r.id;for(const i of r.items){delete S.got[r.id+'|'+i.item_id];delete S.prices[r.id+'|'+i.item_id]}},loadMy)};
   c.append(g,summary,b,cancelOwn(r));v.append(c);
  }
  if(wait.length){v.append(el('p','En attente de réponse','sp-sub'));const gw=el('div',null,'sp-grid');for(const r of wait){
   const t=el('div',null,'sp-tile c1');t.append(el('span','⏳','sp-e'),el('strong','Pour le '+fr(r.needed_on).slice(0,5)),el('small',r.items.map(i=>i.name+' ×'+i.qty).join(', ')),el('small',(r.status==='pending'?'Andrea doit valider':'Afie doit contrôler')+' · '+(deadlineOpen(r)?'reste '+hoursLeft(r)+' h':'délai dépassé')));
   if(r.note)t.append(el('small','💬 '+r.note));t.append(cancelOwn(r));gw.append(t)}v.append(gw)}
  if(run.length){v.append(el('p','Achats en cours','sp-sub'));const gr=el('div',null,'sp-grid');for(const r of run){
   const t=el('div',null,'sp-tile c4');t.append(el('span','🧾','sp-e'),el('strong',eur(r.amount)),el('small',r.items.map(i=>i.name+' ×'+i.qty).join(', ')),el('small',r.invoice_received?'Facture reçue · remboursement en attente':'Facture attendue le '+fr(r.invoice_due).slice(0,5)));gr.append(t)}v.append(gr)}
  if(done.length){const d=el('details',null,'sp-fold');d.append(el('summary','Terminés ('+done.length+')'));const g=el('div',null,'sp-grid');
   const labels={reimbursed:'Remboursé',closed:'Fermé',refused:'Demande refusée',cancelled:'Demande annulée',refund_refused:'Remboursement refusé'};
   for(const r of done){const t=el('div',null,'sp-tile '+(r.status==='reimbursed'?'c5':'c2'));t.append(el('span',r.status==='reimbursed'?'🎉':'🗂️','sp-e'),el('strong',r.items.map(i=>i.name).join(', ')),el('small',labels[r.status]+(r.amount!=null?' · '+eur(r.amount):'')));if(r.reason)t.append(el('small',r.reason));const h=hist(r);if(h)t.append(h);g.append(t)}d.append(g);v.append(d)}
  return v;
 }
 // ----- À valider : une case par demande, on l'ouvre pour répondre -----
 function caseTile(emoji,lines,cls,fn){const t=el('button',null,'sp-tile sp-btn-tile '+cls);t.type='button';t.append(el('span',emoji,'sp-e'));lines.forEach((x,i)=>t.append(el(i===0?'strong':'small',x)));t.onclick=fn;return t}
 function backBtn(text,fn){const b=el('button','← '+text,'sp-small');b.type='button';b.onclick=fn;return b}
 function viewCheck(){
  const v=el('div');if(S.managerError){v.append(el('p',S.managerError,'sp-err'),backBtn('Réessayer',loadQueue));return v}
  if(S.queue==null){v.append(el('p','Chargement…','sp-note'));return v}
  if(S.err)v.append(el('p',S.err,'sp-err'));
  const list=S.tab==='follow'?followRows():checkRows(),r=S.openReq?list.find(x=>x.id===S.openReq):null;
  if(!r){S.openReq=null;v.append(managerQueueCards(list,S.tab==='follow'));return v}
  const after=async()=>{S.openReq=null;S.edit=null;await loadQueue()};
  const editable=mine(r)&&deadlineOpen(r)&&S.role==='manager'&&!S.busy;
  v.append(el('h3',r.who+' · '+gname(r.group),'sp-h3 sp-c'),el('small','Pour le '+fr(r.needed_on),'sp-small-t sp-c'),el('span',r.status==='approved'?'Achat autorisé':deadlineOpen(r)?(r.status==='to_control'?'Afie : ':'Andrea : ')+hoursLeft(r)+' h restantes':'Délai dépassé · refus automatique en cours','sp-pill sp-mid'),editable?editItems(r):bigItems(r));
  if(r.note)v.append(el('p','💬 Remarque d’Afie : '+r.note,'sp-note'));
  if(S.role==='manager'&&r.status==='pending'&&deadlineOpen(r)){
   const a=el('button','👍 Valider et envoyer à Afie','sp-btn sp-ok'),n=el('button','🚫 Refuser','sp-btn sp-no');a.type=n.type='button';a.disabled=n.disabled=S.busy;
   a.onclick=()=>{const E=S.edit;if(!E||!Object.keys(E.qty).length){say('Garde au moins un article, ou refuse la demande.');return}act(async()=>{if(editChanged(r))await rpc('supply_edit',{p_id:r.id,p_items:Object.entries(E.qty).map(([id,q])=>({item_id:id,qty:q}))});await rpc('supply_decide',{p_id:r.id,p_action:'manager_ok'})},after)};
   n.onclick=()=>{if(confirm('Refuser cette demande ? Le moniteur sera informé.'))act(()=>rpc('supply_decide',{p_id:r.id,p_action:'manager_refuse'}),after)};v.append(a,n)
  }else if(S.role==='controller'&&r.status==='to_control'&&deadlineOpen(r)){
   const a=el('button','✅ Valider la commande','sp-btn sp-ok'),n=el('button','🚫 Refuser la commande','sp-btn sp-no');a.type=n.type='button';a.disabled=n.disabled=S.busy;
   a.onclick=()=>act(()=>rpc('supply_decide',{p_id:r.id,p_action:'controller_ok'}),after);n.onclick=()=>{if(confirm('Refuser cette demande ? Le moniteur sera informé.'))act(()=>rpc('supply_decide',{p_id:r.id,p_action:'controller_refuse'}),after)};v.append(a,n)
  }else{const b=el('div',null,'sp-tile sp-w c4');b.append(el('strong',r.status==='approved'?'Commande validée':r.status==='to_control'?'Avis favorable envoyé à Afie':'Demandes en attente d’Andrea'),el('small',S.role==='admin'?'Consultation uniquement : Andrea et Afie décident.':'Suivi de la demande.'));v.append(b)}
  if(S.role==='manager'){const cancel=el('button','Annuler cette demande','sp-small sp-full');cancel.type='button';cancel.disabled=S.busy;cancel.onclick=()=>{if(confirm('Annuler cette demande ? Le moniteur, Afie et l’administration seront informés.'))act(()=>rpc('supply_cancel_manager',{p_id:r.id}),after)};v.append(cancel)}
  const h=hist(r);if(h)v.append(h);return v;
 }
 const canPay=()=>S.role==='manager';
 function payBtn(r){const ok=r.invoice_received===true,b=el('button',ok?'💶 Clôturer après remboursement':'Remboursement : facture requise','sp-btn '+(ok?'sp-ok':'sp-gy'));b.type='button';b.disabled=!ok||S.busy;
  if(ok)b.onclick=()=>{if(confirm('Confirmer que la facture a été reçue et que le remboursement a réellement été effectué ?'))act(()=>rpc('supply_reimburse',{p_id:r.id}),async()=>{S.tab='archive';await loadFold()})};return b}
 function reopenBox(r){
  const box=el('div',null,'sp-reopen');
  box.append(el('p','Pourquoi rouvrir ?','sp-sub'));
  const g=el('div',null,'sp-grid');
  [['🤒','Mono malade'],['🧾','Facture retrouvée'],['✏️','Autre raison']].forEach(([e,t])=>{const b=el('button',null,'sp-tile sp-btn-tile '+(S.why[r.id]===t?'sel c1':'c0'));b.type='button';b.append(el('span',e,'sp-e'),el('strong',t));b.onclick=()=>{S.why[r.id]=t;draw()};g.append(b)});
  box.append(g);
  if(S.why[r.id]==='Autre raison'){const i=el('input');i.maxLength=100;i.placeholder='Écris la raison';i.value=S.whyOther[r.id]||'';i.oninput=()=>{S.whyOther[r.id]=i.value};box.append(i)}
  const b=el('button','🔓 Rouvrir le dossier','sp-btn sp-no');b.type='button';b.disabled=S.busy;
  b.onclick=()=>{let w=S.why[r.id];if(!w){say('Choisis une raison.');return}if(w==='Autre raison'){w=(S.whyOther[r.id]||'').trim();if(!w){say('Écris la raison.');return}}
   act(()=>rpc('supply_reopen',{p_id:r.id,p_reason:w}),loadFold)};
  box.append(b);return box;
 }
 function purDetail(r,today0){
  const st=r.status,cls=st==='reimbursed'?'c5':st==='closed'?'lk':'c1',d=el('div');
  d.append(el('h3',r.who+' · '+gname(r.group),'sp-h3 sp-c'));
  const stt=el('div',null,'sp-tile sp-w '+cls);
  stt.append(el('span',st==='reimbursed'?'🎉':st==='closed'?'🔒':r.reopened?'🔓':'⏳','sp-e'),el('strong',st==='reimbursed'?'Remboursé : dossier fermé':st==='closed'?'Fermé : facture non remise après le délai':r.reopened?'Dossier rouvert : en attente de remboursement':r.invoice_received?'Facture reçue : remboursement à effectuer':'En attente de la facture papier'));
  d.append(stt);
  const info=el('div',null,'sp-grid sp-g3');
  [['💶',eur(r.amount),'Montant','c3'],['🛍️',fr(r.spent_on).slice(0,5),'Achat fait le','c4'],['🧾',fr(r.invoice_due).slice(0,5),'Facture attendue','c1']].forEach(([e,b,l,c])=>{const t=el('div',null,'sp-tile '+c);t.append(el('span',e,'sp-e'),el('b',b),el('small',l));info.append(t)});
  d.append(info);
  if(st==='bought'||st==='closed'){const t=el('div',null,'sp-tile sp-w c2');t.append(el('small','Date limite conseillée pour la facture'),el('b',fr(r.grace_until)));d.append(t)}
  d.append(el('p','Matériel acheté','sp-sub'),itemsGrid(r));{const detail=el('section',null,'sp-andrea-prices');detail.append(el('h3','Prix renseignés par le moniteur','sp-sub'));const priceGrid=el('div',null,'sp-grid');for(const i of r.items){const tile=el('div',null,'sp-tile c4');tile.append(el('strong',i.name+' × '+i.qty),el('small',i.unit_price==null?'Prix inconnu':eur(i.unit_price)+' / unité'),el('b',i.unit_price==null?'—':eur(i.unit_price*i.qty)));priceGrid.append(tile)}detail.append(priceGrid);const total=el('div',null,'sp-tile c5 sp-w');total.append(el('small',st==='reimbursed'?'Total remboursé':'Montant déclaré'),el('b',eur(r.amount)));detail.append(total);d.append(detail)}
  if(canPay()){
   if(st==='bought'){
    if(r.invoice_received){const t=el('div',null,'sp-tile sp-w c5 sp-sep2');t.append(el('span','🧾','sp-e'),el('strong','Facture reçue'));d.append(t)}
    else{const f=el('button','🧾 J’ai reçu la facture','sp-btn sp-rq');f.type='button';f.disabled=S.busy;f.onclick=()=>act(()=>rpc('supply_invoice_received',{p_id:r.id}),async()=>{S.tab='reimburse';await loadFold()});d.append(f)}
    d.append(payBtn(r));
    if(!r.invoice_received){const no=el('button','Refuser le remboursement · pas de facture','sp-small sp-full');no.type='button';no.disabled=S.busy;no.onclick=()=>{if(confirm('Refuser le remboursement pour absence de facture ? Le moniteur sera informé.'))act(()=>rpc('supply_refuse_refund',{p_id:r.id}),async()=>{S.tab='archive';await loadFold()})};d.append(no)}
   }
   if(st==='closed'){const o=el('button',S.reopenOpen===r.id?'Annuler':'🔓 Rouvrir ce dossier','sp-btn sp-no');o.type='button';o.onclick=()=>{S.reopenOpen=S.reopenOpen===r.id?null:r.id;draw()};d.append(o);if(S.reopenOpen===r.id)d.append(reopenBox(r))}
  }
  const h=hist(r);if(h)d.append(h);
  return d;
 }

 function viewStats(){const v=el('div');renderSupplyStats(v,ctx,{compact:true});return v}
 const titles={overview:'Matériel',ask:'Demander du matériel',buy:'Mes demandes et achats',check:'Demandes à valider',follow:'Commandes en cours',invoice:'Factures à recevoir',reimburse:'Remboursements',archive:'Archives',stats:'Statistiques'};
 const menuItems=()=>{const q=S.queue?.requests||[],f=S.fold?.requests||[],pending=q.filter(r=>r.status==='pending'),waiting=q.filter(r=>r.status==='to_control'),approved=q.filter(r=>r.status==='approved'),inv=f.filter(r=>r.status==='bought'&&!r.invoice_received),rb=f.filter(r=>r.status==='bought'&&r.invoice_received),arc=f.filter(r=>['reimbursed','closed','refused','cancelled','refund_refused'].includes(r.status));return [
  {k:'check',e:'✅',title:S.role==='admin'?'À suivre':'À valider',count:checkRows().length,sub:S.role==='admin'?'Consultation uniquement':checkRows().length?'Réponse sous 24 h':'Tout est à jour',c:'c1'},
  {k:'follow',e:'📦',title:'Commandes',count:followRows().length,sub:S.role==='manager'?waiting.length+' chez Afie · '+approved.length+' à acheter':S.role==='controller'?pending.length+' chez Andrea · '+approved.length+' à acheter':approved.length+' à acheter',c:'c4'},
  {k:'invoice',e:'🧾',title:'Factures',count:inv.length,sub:S.role==='manager'?'À réceptionner':'Suivi des factures',c:'c2'},
  {k:'reimburse',e:'💶',title:'Remboursements',count:rb.length,sub:eur(rb.reduce((a,r)=>a+Number(r.amount),0))+' à rembourser',c:'c5'},
  {k:'archive',e:'🗂️',title:'Archives',count:arc.length,sub:'Dossiers terminés',c:'c6'},
  {k:'stats',e:'📊',title:'Statistiques',sub:'Dépenses et rapports',c:'c3'},
  {k:'ask',e:'🛍️',title:'Demander',sub:'Mon matériel',c:'c3'},
  {k:'buy',e:'🛒',title:'Mes achats',sub:'Mes propres demandes',c:'c0'}
 ]};
 function managerTile(x,step){const b=el('button',null,'sp-tile sp-mgr-tile '+x.c);b.type='button';b.dataset.managerPage=x.k;b.append(el('span',step?String(step):x.e,'sp-mgr-icon'));const words=el('span',null,'sp-mgr-words');words.append(el('strong',x.title),el('small',x.sub));b.append(words);if(x.count!=null)b.append(el('b',String(x.count),'sp-mgr-count'));b.onclick=()=>setTab(x.k);return b}

 function managerDashboard(){
  const v=el('div',null,'sp-mgr-dashboard');
  if(S.managerError){v.append(el('p',S.managerError,'sp-err'),backBtn('Réessayer',loadQueue));return v}
  if(!S.queue||!S.fold){v.append(el('p','Chargement…','sp-note'));return v}
  const items=menuItems(),mgr=items.slice(0,6),ownItems=items.slice(6);
  v.append(el('h3',S.role==='admin'?'À consulter':'À gérer','sp-mgr-heading'));const g=el('div',null,'sp-grid sp-mgr-grid');mgr.forEach(x=>g.append(managerTile(x)));v.append(g,el('h3','Mon espace personnel','sp-mgr-heading'));const own=el('div',null,'sp-grid sp-mgr-grid');ownItems.forEach(x=>own.append(managerTile(x)));v.append(own);return v
 }
 function managerQueueCards(list,following){
  const v=el('div',null,'sp-mgr-list sp-requests-compact');
  const summary=el('div',null,'sp-requests-summary');summary.append(el('strong',String(list.length)+' demande'+(list.length!==1?'s':'')),el('small',following?'Suivi des commandes':S.role==='controller'?'Réponse sous 24 h après Andrea':S.role==='admin'?'Consultation uniquement':'Avis sous 24 h'));v.append(summary);
  if(!list.length){v.append(el('p',following?'Aucune commande en cours.':'Aucune demande à traiter.','sp-note'));return v}
  const pageSize=4,pages=Math.ceil(list.length/pageSize);S.queuePage=Math.max(0,Math.min(S.queuePage||0,pages-1));
  const g=el('div',null,'sp-grid sp-gap sp-mgr-grid sp-requests-grid');
  for(const q of list.slice(S.queuePage*pageSize,(S.queuePage+1)*pageSize)){
   const wait=q.status==='to_control',ok=q.status==='approved',n=q.items.reduce((a,i)=>a+Number(i.qty||0),0);
   const detail=wait?(S.role==='controller'?'À valider · ':'Chez Afie · ')+hoursLeft(q)+' h':ok?'Achat autorisé':(S.role==='manager'?'À traiter · ':'Chez Andrea · ')+hoursLeft(q)+' h';
   const card=caseTile(wait?'⏳':ok?'🛒':'📋',[q.who,gname(q.group),n+' article'+(n!==1?'s':''),detail],wait?'c4':ok?'c5':'c1',()=>{S.openReq=q.id;S.err='';draw();window.scrollTo(0,0)});
   card.dataset.requestId=q.id;g.append(card)
  }v.append(g);
  if(pages>1){const bar=el('div',null,'sp-requests-pager'),prev=el('button','‹'),next=el('button','›');prev.type=next.type='button';prev.disabled=S.queuePage===0;next.disabled=S.queuePage===pages-1;prev.setAttribute('aria-label','Page précédente');next.setAttribute('aria-label','Page suivante');prev.onclick=()=>{S.queuePage--;draw()};next.onclick=()=>{S.queuePage++;draw()};bar.append(prev,el('small',(S.queuePage+1)+' / '+pages),next);v.append(bar)}
  return v
 }
 function managerFolders(){
  const v=el('div',null,'sp-mgr-folders');
  if(S.managerError){v.append(el('p',S.managerError,'sp-err'),backBtn('Réessayer',loadFold));return v}
  if(S.fold==null){v.append(el('p','Chargement…','sp-note'));return v}
  if(S.err)v.append(el('p',S.err,'sp-err'));
  const all=S.fold.requests||[],today0=S.fold.today||today();
  const detail=all.find(r=>r.id===S.openPur);
  if(S.openPur&&detail){
   if(['refused','cancelled','refund_refused'].includes(detail.status)){v.append(el('h3',detail.who+' · '+gname(detail.group),'sp-h3 sp-c'));const state=el('div',null,'sp-tile c2 sp-w');state.append(el('strong',detail.status==='refund_refused'?'Remboursement refusé':detail.status==='cancelled'?'Demande annulée':'Demande refusée'),el('small',detail.reason||'Motif non renseigné'));v.append(state,itemsGrid(detail));if(detail.status==='refund_refused'&&detail.amount!=null){const amount=el('div',null,'sp-tile c2 sp-w');amount.append(el('strong','Montant non remboursé'),el('b',eur(detail.amount)));const prices=el('div',null,'sp-grid');for(const i of detail.items){const t=el('div',null,'sp-tile c4');t.append(el('strong',i.name+' × '+i.qty),el('small',i.unit_price==null?'Prix inconnu':eur(i.unit_price)+' / unité'),el('b',i.unit_price==null?'—':eur(i.unit_price*i.qty)));prices.append(t)}v.append(prices,amount)}const h=hist(detail);if(h)v.append(h)}
   else v.append(purDetail(detail,today0));
   return v
  }
  S.openPur=null;
  const list=all.filter(r=>S.tab==='invoice'?r.status==='bought'&&!r.invoice_received:S.tab==='reimburse'?r.status==='bought'&&r.invoice_received:['reimbursed','closed','refused','cancelled','refund_refused'].includes(r.status));
  const sum=list.reduce((a,r)=>a+Number(r.amount||0),0);
  const summary=el('div',null,'sp-tile sp-w '+(S.tab==='invoice'?'c2':S.tab==='reimburse'?'c5':'c3'));summary.append(el('b',S.tab==='archive'?String(list.length):eur(sum)),el('strong',S.tab==='invoice'?'Achats dont la facture manque':S.tab==='reimburse'?'Prêts à rembourser':'Dossiers archivés'),el('small',list.length+' dossier'+(list.length!==1?'s':'')));v.append(summary);
  const g=el('div',null,'sp-grid sp-gap sp-mgr-grid');
  for(const r of list){const state={bought:S.tab==='invoice'?'Facture attendue':'Facture reçue',reimbursed:'Remboursé',refused:'Demande refusée',cancelled:'Annulée',refund_refused:'Remboursement refusé',closed:'Fermé'}[r.status];g.append(caseTile(S.tab==='invoice'?'🧾':S.tab==='reimburse'?'💶':r.status==='reimbursed'?'✅':'🗂️',[r.who,gname(r.group),r.amount!=null?eur(r.amount):r.items.map(i=>i.name).join(' · '),state],S.tab==='invoice'?'c2':S.tab==='reimburse'?'c5':r.status==='reimbursed'?'c5':'c0',()=>{S.openPur=r.id;draw();window.scrollTo(0,0)}))}
  if(!list.length)v.append(el('p','Aucun dossier dans cette rubrique.','sp-note'));else v.append(g);return v
 }

 function drawDashboard(){
  wrap.replaceChildren();wrap.className='sp-root sp-andrea sp-layout sp-layout-2 sp-portfolio';
  const overview=S.tab==='overview',details=!!(S.openReq||S.openPur);wrap.classList.toggle('sp-layout-detail',details);wrap.classList.toggle('sp-layout-inner',!overview);
  const top=el('div',null,'sp-portfolio-top'),back=el('button','‹','sp-portfolio-back');back.type='button';back.setAttribute('aria-label',overview?'Retour à l’accueil':'Retour');
  back.onclick=()=>{if(S.busy)return;const reportBack=wrap.querySelector('.sp-andrea-report-page .sp-andrea-st-back');if(reportBack){reportBack.click();return}if(S.openReq||S.openPur){S.openReq=S.openPur=null;S.edit=null;S.err='';draw();window.scrollTo(0,0);return}if(S.tab==='ask'){if(S.catOpen){S.catOpen=null;draw();return}if(S.cal){S.cal=false;draw();return}if(S.step===2){S.step=1;S.err='';draw();return}}if(!overview){setTab('overview');return}const out=root.closest('#admin')?document.getElementById('adBack'):document.querySelector('#view-supplies > .mono-back');out?.click()};
  const title=el('h2',S.tab==='check'&&S.role==='admin'?'Demandes à suivre':titles[S.tab]||'Matériel','sp-portfolio-title');top.append(back,title,el('span',null,'sp-portfolio-spacer'));wrap.append(top);
  const shell=el('div',null,'sp-layout-shell'),pane=el('div',null,'sp-layout-pane');shell.append(pane);wrap.append(shell);
  const view=overview?managerDashboard():S.tab==='ask'?viewAsk():S.tab==='buy'?viewBuy():['check','follow'].includes(S.tab)?viewCheck():['invoice','reimburse','archive'].includes(S.tab)?managerFolders():S.tab==='stats'?viewStats():managerDashboard();pane.append(view);
 }
 function draw(){
  if(privileged()){drawDashboard();return}
  wrap.className='sp-root';wrap.replaceChildren();
  if(S.roleError){wrap.append(el('p',S.roleError,'sp-err'),backBtn('Réessayer',boot));return}
  if(S.role===undefined){wrap.append(el('p','Chargement…','sp-note'));return}
  wrap.append(tabs(),S.tab==='buy'?viewBuy():viewAsk());
 }
 boot();
 return {refresh(){if(S.tab==='buy')loadMy();else if(privileged()&&['check','follow','overview'].includes(S.tab))loadQueue();else if(privileged()&&['invoice','reimburse','archive'].includes(S.tab))loadFold();else draw()}};
}
