// Onglet « Statistiques » (admin et direction du département) : enfants, monos/aides, fiches de présence imprimables, alertes.
function h(tag,attrs,...kids){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e[k]=v;else if(k==='checked'){e.checked=!!v}else if(v!==false&&v!=null)e.setAttribute(k,v===true?'':v)}for(const c of kids.flat())if(c!=null)e.append(c.nodeType?c:document.createTextNode(c));return e}
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fr=(a,b)=>a.localeCompare(b,'fr');
const TEAMS=[{k:'BBZ',n:'BabyKidz',c:'#FCEBB6'},{k:'SK1',n:'SuperKids 1',c:'#D6E9FB'},{k:'SK2',n:'SK2 / Champions',c:'#DDEFC6'},{k:'TT',n:'TopTeens',c:'#F8D6E6'}];
const teamOf=s=>String(s).startsWith('BABIES')?'BBZ':s==='SK1'?'SK1':s==='TOPTEENS'?'TT':'SK2';
const TN=Object.fromEntries(TEAMS.map(t=>[t.k,t]));
const dfr=d=>d.split('-').reverse().join('/');
const dlong=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
const dfull=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const lastDay=m=>{const [y,mo]=m.split('-').map(Number);return new Date(Date.UTC(y,mo,0)).toISOString().slice(0,10)};
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const shift=(m,n)=>{const [y,mo]=m.split('-').map(Number);return new Date(Date.UTC(y,mo-1+n,1)).toISOString().slice(0,7)};
const csvCell=v=>{v=String(v??'');return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
function download(name,lines){const blob=new Blob(['﻿'+lines.map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
const cap=t=>String(t||'').charAt(0).toUpperCase()+String(t||'').slice(1);
const pname=p=>cap(p.first_name)+(p.last_name?' '+p.last_name.charAt(0).toUpperCase()+'.':'');

export async function renderStatsTab(root,{API,KEY,getToken}){
 let month=today().slice(0,7),tab='E',team='all',sel=null,incTest=true,D=null,err=false;
 const A=()=>({apikey:KEY,Authorization:'Bearer '+getToken()});
 async function load(){
  D=null;err=false;paint();
  const f=month+'-01',l=lastDay(month);
  try{
   const [a,b,c]=await Promise.all([
    fetch(API+'/rest/v1/sunday_reports?select=service_date,slot,section,present_count,girls,boys,kids,status,comment,is_test,submitted_at&service_date=gte.'+f+'&service_date=lte.'+l+'&order=service_date',{headers:A()}),
    fetch(API+'/rest/v1/rpc/planning_month',{method:'POST',headers:{...A(),'Content-Type':'application/json'},body:JSON.stringify({p_month:f})}),
    fetch(API+'/rest/v1/absences?select=member_id,date_from,date_to,kind,status&cancelled_at=is.null&date_from=lte.'+l+'&date_to=gte.'+f,{headers:A()})]);
   if(!a.ok)throw Error();
   D={rep:await a.json(),plan:b.ok?await b.json():[],abs:c.ok?await c.json():[]};
  }catch{err=true}
  paint();
 }
 // ----- calculs -----
 const absent=(id,d)=>D.abs.some(a=>a.member_id===id&&a.date_from<=d&&a.date_to>=d);
 const R=()=>D.rep.filter(x=>incTest||!x.is_test);
 const dates=()=>{const t=today();return [...new Set([...R().map(x=>x.service_date),...D.plan.map(x=>x.service_date)])].filter(d=>d<=t).sort()};
 function people(d,k){
  const seen=new Map();
  for(const p of D.plan)if(p.service_date===d&&teamOf(p.section)===k&&!seen.has(p.member_id))seen.set(p.member_id,p);
  const out={mono:{p:[],a:[]},aide:{p:[],a:[]}};
  for(const p of seen.values()){const r=p.role==='Aide'||p.role==='Formation'?'aide':'mono';out[r][absent(p.member_id,d)?'a':'p'].push(pname(p))}
  for(const r of ['mono','aide'])for(const s of ['p','a'])out[r][s].sort(fr);
  return out;
 }
 function fiche(d){
  return TEAMS.map(t=>{
   const rs=R().filter(x=>x.service_date===d&&teamOf(x.section)===t.k),kids=rs.flatMap(x=>x.kids||[]);
   const ppl=people(d,t.k);
   return{t,rs,F:kids.filter(k=>k.s==='F').map(k=>k.n).sort(fr),G:kids.filter(k=>k.s!=='F').map(k=>k.n).sort(fr),n:rs.reduce((a,x)=>a+x.present_count,0),ppl,bad:rs.filter(x=>x.status==='Compliqué'),test:rs.some(x=>x.is_test)};
  }).filter(f=>f.rs.length||f.ppl.mono.p.length+f.ppl.mono.a.length+f.ppl.aide.p.length+f.ppl.aide.a.length);
 }
 const inTeam=k=>team==='all'||team===k;
 const rowsCsv=ds=>[['Date','Équipe','Catégorie','Prénom','Sexe','Présence'],...ds.flatMap(d=>fiche(d).filter(f=>inTeam(f.t.k)).flatMap(f=>[
  ...f.F.map(n=>[dfr(d),f.t.n,'Enfant',n,'Fille','Présent']),...f.G.map(n=>[dfr(d),f.t.n,'Enfant',n,'Garçon','Présent']),
  ...['mono','aide'].flatMap(r=>[...f.ppl[r].p.map(n=>[dfr(d),f.t.n,r==='mono'?'Moniteur':'Aide',n,'','Présent']),...f.ppl[r].a.map(n=>[dfr(d),f.t.n,r==='mono'?'Moniteur':'Aide',n,'','Absent'])])]))];
 // ----- fiche imprimable (PDF via « Imprimer ») -----
 function sheetHtml(ds,title){
  const list=l=>l.length?l.map(esc).join(', '):'—';
  const page=d=>{const F=fiche(d).filter(f=>inTeam(f.t.k));const tot=F.reduce((a,f)=>a+f.n,0);
   return '<section class="pg"><h2>'+esc(dfull(d))+'</h2><p class="sub">'+tot+' enfants'+(F.some(f=>f.test)?' · <b>essai</b>':'')+'</p>'+F.map(f=>
    '<div class="tm" style="border-top:6px solid '+f.t.c+'"><h3>'+esc(f.t.n)+' <span>'+f.n+' enfants · '+f.F.length+' filles · '+f.G.length+' garçons</span></h3><div class="cols"><div><b>Filles</b><ol>'+(f.F.map(n=>'<li>'+esc(n)+'</li>').join('')||'<li class="no">—</li>')+'</ol></div><div><b>Garçons</b><ol>'+(f.G.map(n=>'<li>'+esc(n)+'</li>').join('')||'<li class="no">—</li>')+'</ol></div></div>'+
    '<p><b>Moniteurs présents :</b> '+list(f.ppl.mono.p)+'<br><b>Moniteurs absents :</b> '+list(f.ppl.mono.a)+'<br><b>Aides présentes :</b> '+list(f.ppl.aide.p)+'<br><b>Aides absentes :</b> '+list(f.ppl.aide.a)+'</p>'+(f.bad.length?'<p class="warn">⚠ '+f.bad.map(x=>esc(x.comment)).join(' · ')+'</p>':'')+'</div>').join('')+(F.length?'':'<p>Aucune donnée.</p>')+'</section>'};
  let sum='';
  if(ds.length>1){const rows=ds.map(d=>{const F=fiche(d).filter(f=>inTeam(f.t.k));const m=F.reduce((a,f)=>[a[0]+f.ppl.mono.p.length+f.ppl.aide.p.length,a[1]+f.ppl.mono.a.length+f.ppl.aide.a.length],[0,0]);return '<tr><td>'+dfr(d)+'</td><td>'+F.reduce((a,f)=>a+f.n,0)+'</td><td>'+F.reduce((a,f)=>a+f.F.length,0)+'</td><td>'+F.reduce((a,f)=>a+f.G.length,0)+'</td><td>'+m[0]+'</td><td>'+m[1]+'</td></tr>'}).join('');
   sum='<section class="pg"><h2>'+esc(title)+'</h2><table><tr><th>Dimanche</th><th>Enfants</th><th>Filles</th><th>Garçons</th><th>Équipe présente</th><th>Équipe absente</th></tr>'+rows+'</table></section>'}
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>@page{size:A4;margin:14mm}body{font-family:Nunito,Arial,sans-serif;color:#2c1a45;margin:0;font-size:13px}.pg{page-break-after:always}h1{font-size:12px;color:#7b2d8e;margin:0 0 4px;letter-spacing:.08em;text-transform:uppercase}h2{margin:0;font-size:22px;text-transform:capitalize}.sub{margin:2px 0 12px;color:#6b5190}.tm{border:1px solid #d9c9ee;border-radius:10px;padding:8px 12px;margin:0 0 10px;break-inside:avoid}h3{margin:0 0 6px;font-size:16px}h3 span{font-size:12px;font-weight:400;color:#6b5190}.cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}ol{margin:2px 0 6px;padding-left:20px;columns:1}li.no{list-style:none;color:#999}.warn{background:#fff3b0;padding:4px 8px;border-radius:6px}table{border-collapse:collapse;width:100%;margin-top:10px}td,th{border:1px solid #d9c9ee;padding:6px 8px;text-align:center}th{background:#f2e6ff}</style></head><body><h1>Superchurch · Fiche de présence</h1>'+sum+ds.map(page).join('')+'</body></html>';
 }
 function printSheet(ds,title){const w=window.open('','_blank');if(!w){alert('Autorise les fenêtres pour imprimer / enregistrer en PDF.');return}w.document.write(sheetHtml(ds,title));w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},500)}
 // ----- affichage -----
 const kpi=(v,l)=>h('div',{class:'ad-kpi'},h('strong',{},String(v)),h('small',{},l));
 const bar=(l,p,v,c)=>h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},l),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:'+Math.max(0,Math.min(100,Math.round(p)))+'%;background:'+c})),h('span',{class:'ad-bar-n'},String(v)));
 const chip=(l,on,fn)=>h('button',{type:'button',class:'st-chip'+(on?' on':''),onclick:fn},l);
 function viewE(c){
  const r=R().filter(x=>inTeam(teamOf(x.section)));
  if(!r.length){c.append(h('p',{class:'ad-hint'},'Aucun bilan transmis ce mois-ci.'));return}
  const ds=[...new Set(r.map(x=>x.service_date))].sort(),per=ds.map(d=>{const l=r.filter(x=>x.service_date===d);return{d,n:l.reduce((a,x)=>a+x.present_count,0)}});
  const tot=per.reduce((a,x)=>a+x.n,0),f=r.reduce((a,x)=>a+x.girls,0),g=r.reduce((a,x)=>a+x.boys,0),best=per.reduce((m,x)=>x.n>m.n?x:m,per[0]),mx=Math.max(1,...per.map(x=>x.n));
  c.append(h('div',{class:'ad-kpis'},kpi(tot,'enfants'),kpi(ds.length,ds.length>1?'dimanches':'dimanche'),kpi(Math.round(tot/ds.length*10)/10,'moyenne'),kpi(best.n,'record')));
  const pf=tot?Math.round(f/tot*100):0;
  c.append(h('h4',{},'Filles / garçons'),h('div',{class:'st-fg'},h('span',{style:'width:'+pf+'%;background:#B04CC4'}),h('span',{style:'width:'+(100-pf)+'%;background:#6E9BD6'})),h('p',{class:'ad-hint'},f+' filles ('+pf+' %) · '+g+' garçons ('+(100-pf)+' %)'));
  c.append(h('h4',{},'Évolution par dimanche'));for(const x of per)c.append(bar(dlong(x.d),x.n/mx*100,x.n,'#B04CC4'));
  if(team==='all'){c.append(h('h4',{},'Moyenne par équipe'));const av=TEAMS.map(t=>{const l=r.filter(x=>teamOf(x.section)===t.k);return{t,a:l.length?l.reduce((a,x)=>a+x.present_count,0)/new Set(l.map(x=>x.service_date)).size:0}}).filter(x=>x.a),m2=Math.max(1,...av.map(x=>x.a));for(const x of av)c.append(bar(x.t.n,x.a/m2*100,Math.round(x.a*10)/10,x.t.c))}
 }
 function persStats(){
  const ds=dates(),m=new Map();
  for(const d of ds)for(const t of TEAMS){const seen=new Set();for(const p of D.plan)if(p.service_date===d&&teamOf(p.section)===t.k&&!seen.has(p.member_id)){seen.add(p.member_id);const key=p.member_id+'|'+t.k;const o=m.get(key)||{name:pname(p),k:t.k,r:p.role==='Aide'||p.role==='Formation'?'aide':'mono',tot:0,pres:0,miss:[]};o.tot++;if(absent(p.member_id,d))o.miss.push(dlong(d));else o.pres++;m.set(key,o)}}
  return [...m.values()];
 }
 function viewQ(c){
  const P=persStats().filter(x=>inTeam(x.k));
  if(!P.length){c.append(h('p',{class:'ad-hint'},'Aucun service passé dans le planning ce mois-ci.'));return}
  const pct=r=>{const l=P.filter(x=>x.r===r),t=l.reduce((a,x)=>a+x.tot,0);return t?Math.round(l.reduce((a,x)=>a+x.pres,0)/t*100):0};
  const nAbs=P.reduce((a,x)=>a+x.miss.length,0);
  c.append(h('div',{class:'ad-kpis'},kpi(pct('mono')+' %','monos présents'),kpi(pct('aide')+' %','aides présentes'),kpi(nAbs,'absences')));
  for(const t of TEAMS.filter(t=>inTeam(t.k))){
   const l=P.filter(x=>x.k===t.k);if(!l.length)continue;
   const rs=r=>{const q=l.filter(x=>x.r===r),T=q.reduce((a,x)=>a+x.tot,0);return q.length?Math.round(q.reduce((a,x)=>a+x.pres,0)/T*100)+' %':'—'};
   const d=h('details',{class:'st-acc',style:'border-left:8px solid '+t.c},h('summary',{},h('strong',{},t.n),h('span',{},'Monos '+rs('mono')+' · Aides '+rs('aide'))));
   if(team!=='all')d.open=true;
   for(const r of ['mono','aide']){const L=l.filter(x=>x.r===r).sort((a,b)=>fr(a.name,b.name));if(!L.length)continue;
    d.append(h('p',{class:'ad-hint'},r==='mono'?'Moniteurs':'Aides'),h('div',{class:'st-pills'},L.map(x=>h('span',{class:'st-pill'+(x.miss.length?' no':'')},x.name+' '+x.pres+'/'+x.tot+(x.miss.length?' · abs. '+x.miss.join(', '):'')))))}
   c.append(d)}
 }
 function viewF(c){
  const ds=dates();
  const nm=new Date(month+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  c.append(h('div',{class:'st-actions'},
   h('button',{type:'button',class:'ad-btn',onclick:()=>printSheet(ds,'Présences · '+nm)},'🖨 Fiche du mois (PDF)'),
   h('button',{type:'button',class:'ad-btn',onclick:()=>download('presences-'+month+'.csv',rowsCsv(ds))},'📥 Excel du mois')));
  if(!ds.length){c.append(h('p',{class:'ad-hint'},'Aucun dimanche passé ce mois-ci.'));return}
  c.append(h('p',{class:'ad-hint'},'Touche un dimanche pour lire les prénoms et exporter sa fiche.'));
  for(const d of ds){
   const F=fiche(d).filter(f=>inTeam(f.t.k)),n=F.reduce((a,f)=>a+f.n,0),open=sel===d;
   c.append(h('button',{type:'button',class:'st-day'+(open?' on':''),onclick:()=>{sel=open?null:d;paint()}},h('strong',{},dfull(d).replace(/ \d{4}$/,'')),h('span',{},n+' enfants'+(F.some(f=>f.bad.length)?' ⚠️':''))));
   if(open){
    c.append(h('div',{class:'st-actions'},h('button',{type:'button',class:'ad-btn',onclick:()=>printSheet([d],'Fiche du '+dfr(d))},'🖨 Fiche du jour (PDF)'),h('button',{type:'button',class:'ad-btn',onclick:()=>download('presences-'+d+'.csv',rowsCsv([d]))},'📥 Excel du jour')));
    if(!F.length)c.append(h('p',{class:'ad-hint'},'Aucune donnée ce jour-là.'));
    for(const f of F){
     const lst=(t,a)=>h('div',{},h('b',{},t+' ('+a.length+')'),a.length?h('ul',{},a.map(n=>h('li',{},n))):h('p',{class:'ad-hint'},'—'));
     c.append(h('div',{class:'st-team',style:'border-top:6px solid '+f.t.c},h('h5',{},f.t.n,h('small',{},' · '+f.n+' enfants'+(f.test?' 🧪':''))),h('div',{class:'st-cols'},lst('Filles',f.F),lst('Garçons',f.G)),
      h('p',{class:'ad-hint'},'Moniteurs : '+(f.ppl.mono.p.join(', ')||'—')+(f.ppl.mono.a.length?' · absents : '+f.ppl.mono.a.join(', '):'')),
      h('p',{class:'ad-hint'},'Aides : '+(f.ppl.aide.p.join(', ')||'—')+(f.ppl.aide.a.length?' · absentes : '+f.ppl.aide.a.join(', '):'')),
      f.bad.length?h('p',{class:'st-warn'},'⚠️ '+f.bad.map(x=>x.comment).join(' · ')):null))}
   }
  }
 }
 function viewA(c){
  const r=R(),t=today();
  const bad=r.filter(x=>x.status==='Compliqué');
  c.append(h('h4',{},'⚠️ Dimanches compliqués ('+bad.length+')'));
  if(!bad.length)c.append(h('p',{class:'ad-hint'},'Aucun ce mois-ci.'));
  for(const x of bad)c.append(h('p',{class:'st-warn'},(x.is_test?'🧪 ':'')+dlong(x.service_date)+' · '+TN[teamOf(x.section)].n+' : '+x.comment));
  const miss=[];for(const d of dates())if(d<t)for(const tm of TEAMS)if(D.plan.some(p=>p.service_date===d&&teamOf(p.section)===tm.k)&&!D.rep.some(x=>!x.is_test&&x.service_date===d&&teamOf(x.section)===tm.k))miss.push(dlong(d)+' · '+tm.n);
  c.append(h('h4',{},'📭 Effectifs non reçus ('+miss.length+')'));
  if(!miss.length)c.append(h('p',{class:'ad-hint'},'Aucun manquant.'));
  for(const m of miss)c.append(h('p',{class:'st-miss'},m));
  const late=D.rep.filter(x=>!x.is_test&&x.submitted_at&&new Date(x.submitted_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})>x.service_date);
  if(late.length)c.append(h('p',{class:'ad-hint'},late.length+' bilan(s) transmis après le dimanche.'));
  c.append(h('h4',{},'🏅 Bilan du mois'));
  if(t<lastDay(month)){c.append(h('p',{class:'ad-hint'},'🔒 Disponible le dernier jour du mois : enfants et équipe les plus réguliers.'));return}
  const MR=r.filter(x=>inTeam(teamOf(x.section))),tm=new Map();for(const x of MR){const k=teamOf(x.section);if(!tm.has(k))tm.set(k,new Set());tm.get(k).add(x.service_date)}
  const cnt=new Map();for(const x of MR)for(const k of (x.kids||[])){const key=teamOf(x.section)+'|'+k.n.toLowerCase()+'|'+k.s;const o=cnt.get(key)||{n:k.n,s:k.s,k:teamOf(x.section),c:0};o.c++;cnt.set(key,o)}
  const al=[...cnt.values()].filter(o=>tm.get(o.k).size>=2&&o.c===tm.get(o.k).size).sort((a,b)=>fr(a.k,b.k)||fr(a.n,b.n));
  c.append(h('p',{class:'ad-hint'},'Enfants toujours présents :'));
  if(al.length)for(const o of al)c.append(bar(o.n+' ('+o.s+')',100,o.c+'/'+o.c,TN[o.k].c));else c.append(h('p',{class:'ad-hint'},'Aucun enfant présent à tous les dimanches.'));
  const al2=persStats().filter(x=>inTeam(x.k)&&x.tot>=2&&x.pres===x.tot);
  c.append(h('p',{class:'ad-hint'},'Équipe toujours présente : '+(al2.map(x=>x.name).join(', ')||'—')));
 }
 function paint(){
  const nm=new Date(month+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  const c=h('div',{class:'st-body'});
  const top=h('div',{class:'st-top'},h('button',{type:'button',class:'st-nav','aria-label':'Mois précédent',onclick:()=>{month=shift(month,-1);sel=null;load()}},'‹'),h('strong',{},nm),h('button',{type:'button',class:'st-nav','aria-label':'Mois suivant',disabled:month>=today().slice(0,7),onclick:()=>{month=shift(month,1);sel=null;load()}},'›'));
  const seg=h('div',{class:'st-seg'},[['E','👧 Enfants'],['Q','🧑‍🏫 Équipe'],['F','📋 Fiches'],['A','⚠️ Alertes']].map(([k,l])=>h('button',{type:'button',class:tab===k?'on':'',onclick:()=>{tab=k;paint()}},l)));
  const chips=h('div',{class:'st-chips'},chip('Toutes',team==='all',()=>{team='all';paint()}),TEAMS.map(t=>chip(t.n,team===t.k,()=>{team=t.k;paint()})));
  const tg=h('label',{class:'ad-check'},h('input',{type:'checkbox',checked:incTest,onchange:e=>{incTest=e.target.checked;paint()}}),' Inclure les essais 🧪');
  root.replaceChildren(h('h3',{},'Statistiques'),top,seg,chips,tg,c);
  if(err){c.append(h('p',{class:'ad-hint'},'Statistiques indisponibles.'));return}
  if(!D){c.append(h('p',{class:'ad-hint'},'Chargement…'));return}
  ({E:viewE,Q:viewQ,F:viewF,A:viewA})[tab](c);
 }
 load();
}
