import {PRINT_CSS,printHead,pieSvg,histSvg} from './print-style.js';
import {makeXlsx} from './xlsx-lite.js?v=sc-ops-reports-1';
import {REPORTS,reportHtml,reportXlsx} from './reports.js?v=sc-ops-reports-1';
import {OPS_KINDS,monitorRows,opsReportHtml,opsReportXlsx,monthlyTeaching,teachingHtml,teachingXlsx} from './operational-reports.js?v=sc-programme-1';
// Onglet « Statistiques » (admin et direction du département) : enfants, monos/aides, fiches de présence imprimables, alertes.
function h(tag,attrs,...kids){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e[k]=v;else if(k==='checked'){e.checked=!!v}else if(v!==false&&v!=null)e.setAttribute(k,v===true?'':v)}for(const c of kids.flat())if(c!=null)e.append(c.nodeType?c:document.createTextNode(c));return e}
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fr=(a,b)=>a.localeCompare(b,'fr');
const TEAMS=[{k:'BBZ',n:'BabyKidz',s:'BBK',c:'#FCEBB6',c2:'#E5BE4A'},{k:'SK1',n:'SuperKids 1',s:'SK1',c:'#D6E9FB',c2:'#7FB2E4'},{k:'SK2',n:'SK2 / Champions',s:'SK2/Ch.',c:'#DDEFC6',c2:'#93C760'},{k:'TT',n:'TopTeens',s:'TopT.',c:'#F8D6E6',c2:'#E08DB5'}];
const teamOf=s=>String(s).startsWith('BABIES')?'BBZ':s==='SK1'?'SK1':String(s).startsWith('TOPTEENS')?'TT':'SK2';
const UNKNOWN={k:'MIX',n:'Fusion · origine inconnue',s:'Inconnu',c:'#F1EBF8',c2:'#A895BF'};
const TN=Object.fromEntries([...TEAMS,UNKNOWN].map(t=>[t.k,t]));
const originTeam=k=>({BBZ:'BBZ',SK1:'SK1','SK2/CK':'SK2','TTF/TTG':'TT'})[k.group_code]||null;
const presentKids=r=>(r.kids||[]).filter(k=>k.present!==false);
const reportTeam=(r,k)=>originTeam(k)||(r.section==='BABIES/SK1'?'MIX':teamOf(r.section));
export function splitEffectifReport(r){
 const slices=new Map(),add=k=>{if(!slices.has(k))slices.set(k,{...r,team_key:k,kids:[],girls:0,boys:0,present_count:0});return slices.get(k)};
 const fallback=r.section==='BABIES/SK1'?'MIX':teamOf(r.section);
 for(const k of (r.kids||[])){const x=add(reportTeam(r,k));x.kids.push(k);if(k.present===false)continue;if(k.s==='F')x.girls++;else if(k.s==='G')x.boys++;x.present_count++}
 if(!slices.size)add(fallback);
 const sum=field=>[...slices.values()].reduce((a,x)=>a+x[field],0);
 // Legacy reports may have totals without identified names. Keep the totals and mark merged origin unknown.
 const missingF=Math.max(0,Number(r.girls||0)-sum('girls')),missingG=Math.max(0,Number(r.boys||0)-sum('boys'));
 if(missingF||missingG){const x=add(fallback);x.girls+=missingF;x.boys+=missingG;x.present_count+=missingF+missingG}
 return [...slices.values()]
}
export function legacyIdentityKey(k,r,i){return k.child_id?'id|'+k.child_id:'legacy|'+(r.id||[r.service_date,r.slot,r.section].join('|'))+'|'+i}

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


export async function renderStatsTab(root,{API,KEY,getToken,comptes,canExport=false,canMonitorReport=false,canCommunicationReport=false}){
 let month=today().slice(0,7),scr='hub',team='all',sun=null,doc=0,grp='all',reportScope='children',communicationBusy=false,incTest=false,D=null,err=false,alg='';
 const A=()=>({apikey:KEY,Authorization:'Bearer '+getToken()});
 async function load(){
  D=null;err=false;paint();
  const f=month+'-01',l=lastDay(month);
  try{
   const pf=shift(month,-5)+'-01',pl=lastDay(shift(month,-1));
   const [a,b,c,pv]=await Promise.all([
    fetch(API+'/rest/v1/sunday_reports?select=id,service_date,slot,section,group_code,present_count,girls,boys,kids,status,comment,is_test,submitted_at&service_date=gte.'+f+'&service_date=lte.'+l+'&order=service_date',{headers:A()}),
    fetch(API+'/rest/v1/rpc/planning_month',{method:'POST',headers:{...A(),'Content-Type':'application/json'},body:JSON.stringify({p_month:f})}),
    fetch(API+'/rest/v1/absences?select=member_id,date_from,date_to,kind,status&cancelled_at=is.null&date_from=lte.'+l+'&date_to=gte.'+f,{headers:A()}),
    fetch(API+'/rest/v1/sunday_reports?select=service_date,present_count,girls,boys,is_test&service_date=gte.'+pf+'&service_date=lte.'+pl+'&order=service_date',{headers:A()})]);
   if(!a.ok)throw Error();
   D={rep:await a.json(),plan:b.ok?await b.json():[],abs:c.ok?await c.json():[],prev:pv.ok?await pv.json():[],planAvailable:b.ok,absAvailable:c.ok};
   try{const fr=await fetch(API+'/rest/v1/child_allergies?select=child_name,section,allergens&limit=500',{headers:A()});D.fic=fr.ok?await fr.json():[]}catch{D.fic=[]}
   const ds=dates();if(sun!=='M'&&!ds.includes(sun))sun=ds.length?ds[ds.length-1]:'M';
  }catch{err=true}
  paint();
 }
 const absent=(id,d)=>D.abs.some(a=>a.member_id===id&&a.date_from<=d&&a.date_to>=d);
 const absKind=(id,d)=>(D.abs.find(a=>a.member_id===id&&a.date_from<=d&&a.date_to>=d)||{}).kind||'';
 const R=()=>D.rep.filter(x=>incTest||!x.is_test);
 const childR=()=>R().flatMap(splitEffectifReport);
 const reportTeams=()=>childR().some(x=>x.team_key==='MIX')||D.fic?.some(f=>f.section==='BABIES/SK1')?[...TEAMS,UNKNOWN]:TEAMS;
 const legacyNote=()=>R().some(r=>presentKids(r).some(k=>!k.child_id)||presentKids(r).length!==r.present_count)?h('p',{class:'ad-hint'},'Anciennes présences : identifiants ou prénoms manquants ; le nombre d’enfants uniques ne peut pas être reconstitué.'):null;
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
  return reportTeams().map(t=>{
   const rs=childR().filter(x=>x.service_date===d&&x.team_key===t.k),kids=rs.flatMap(presentKids);
   const ppl=people(d,t.k);
   return{t,rs,F:kids.filter(k=>k.s==='F').sort((a,b)=>fr(a.n,b.n)).map(k=>(k.new?'🆕 ':'')+k.n),G:kids.filter(k=>k.s!=='F').sort((a,b)=>fr(a.n,b.n)).map(k=>(k.new?'🆕 ':'')+k.n),nn:kids.filter(k=>k.new).length,n:rs.reduce((a,x)=>a+x.present_count,0),ppl,bad:rs.filter(x=>x.status==='Compliqué'),test:rs.some(x=>x.is_test)};
  }).filter(f=>f.rs.length||f.ppl.mono.p.length+f.ppl.mono.a.length+f.ppl.aide.p.length+f.ppl.aide.a.length);
 }
 const inTeam=k=>team==='all'||team===k;
 const sunDates=()=>sun==='M'||!sun?dates():[sun];
 const rowsCsv=ds=>[['Date','Équipe','Catégorie','Prénom','Sexe','Présence'],...ds.flatMap(d=>fiche(d).filter(f=>inTeam(f.t.k)).flatMap(f=>[
  ...f.F.map(n=>[dfr(d),f.t.n,'Enfant',n,'Fille','Présent']),...f.G.map(n=>[dfr(d),f.t.n,'Enfant',n,'Garçon','Présent']),
  ...['mono','aide'].flatMap(r=>[...f.ppl[r].p.map(n=>[dfr(d),f.t.n,r==='mono'?'Moniteur':'Aide',n,'','Présent']),...f.ppl[r].a.map(n=>[dfr(d),f.t.n,r==='mono'?'Moniteur':'Aide',n,'','Absent'])])]))];
 function sheetHtml(ds,title){
  const list=l=>l.length?l.map(esc).join(', '):'—';
  const page=d=>{const F=fiche(d).filter(f=>inTeam(f.t.k));const tot=F.reduce((a,f)=>a+f.n,0),gi=F.reduce((a,f)=>a+f.F.length,0),bo=F.reduce((a,f)=>a+f.G.length,0),eq=F.reduce((a,f)=>a+f.ppl.mono.p.length+f.ppl.aide.p.length,0);
   const chip=(n,l)=>'<div class="chip"><b>'+n+'</b><small>'+l+'</small></div>';
   return '<div class="page">'+printHead('Fiche de présence',esc(dfull(d))+(F.some(f=>f.test)?' · essai':''))+'<div class="chips">'+chip(tot,'ENFANTS')+chip(gi,'FILLES')+chip(bo,'GARÇONS')+chip(eq,'ÉQUIPE PRÉSENTE')+'</div>'+F.map(f=>
    '<div class="tm" style="background:linear-gradient(145deg,#fff,'+f.t.c+')"><h3>'+esc(f.t.n)+'<span>'+f.n+' enfants'+(f.nn?' · '+f.nn+' nouveau'+(f.nn>1?'x':''):'')+'</span></h3><div class="cols"><div class="box"><b>👧 Filles ('+f.F.length+')</b><ol>'+(f.F.map(n=>'<li>'+esc(n)+'</li>').join('')||'<li class="no">—</li>')+'</ol></div><div class="box"><b>👦 Garçons ('+f.G.length+')</b><ol>'+(f.G.map(n=>'<li>'+esc(n)+'</li>').join('')||'<li class="no">—</li>')+'</ol></div></div>'+
    '<div class="ppl"><div><small>Moniteurs présents</small>'+list(f.ppl.mono.p)+'</div><div><small>Moniteurs absents</small>'+list(f.ppl.mono.a)+'</div><div><small>Aides présentes</small>'+list(f.ppl.aide.p)+'</div><div><small>Aides absentes</small>'+list(f.ppl.aide.a)+'</div></div>'+(f.bad.length?'<p class="warn">⚠ '+f.bad.map(x=>esc(x.comment)).join(' · ')+'</p>':'')+'</div>').join('')+(F.length?'':'<p>Aucune donnée.</p>')+'<p class="foot">Superchurch · document confidentiel</p></div>'};
  let sum='';
  if(ds.length>1){const rows=ds.map(d=>{const F=fiche(d).filter(f=>inTeam(f.t.k));const m=F.reduce((a,f)=>[a[0]+f.ppl.mono.p.length+f.ppl.aide.p.length,a[1]+f.ppl.mono.a.length+f.ppl.aide.a.length],[0,0]);return '<tr><td>'+dfr(d)+'</td><td>'+F.reduce((a,f)=>a+f.n,0)+'</td><td>'+F.reduce((a,f)=>a+f.F.length,0)+'</td><td>'+F.reduce((a,f)=>a+f.G.length,0)+'</td><td>'+m[0]+'</td><td>'+m[1]+'</td></tr>'}).join('');
   const tt=ds.map(d=>{const F=fiche(d).filter(f=>inTeam(f.t.k));return{d,n:F.reduce((x,f)=>x+f.n,0),g:F.reduce((x,f)=>x+f.F.length,0),b:F.reduce((x,f)=>x+f.G.length,0)}});
   const Tg=tt.reduce((x,o)=>x+o.g,0),Tb=tt.reduce((x,o)=>x+o.b,0),avg=tt.reduce((x,o)=>x+o.n,0)/tt.length,top=tt.slice().sort((x,y)=>y.n-x.n)[0],last=tt[tt.length-1],prev=tt[tt.length-2];
   const ana=['Moyenne sur '+tt.length+' dates de service : '+Math.round(avg)+' enfants.','Meilleure présence : '+dfr(top.d)+' ('+top.n+' enfants).','Dernier service : '+last.n+' enfants'+(prev?' ('+(last.n-prev.n>=0?'+':'')+(last.n-prev.n)+' par rapport au précédent)':'')+'.'];
   if(Tg+Tb)ana.push(Tg>=Tb?'Les filles sont un peu plus nombreuses ('+Math.round(Tg/(Tg+Tb)*100)+' %).':'Les garçons sont un peu plus nombreux ('+Math.round(Tb/(Tg+Tb)*100)+' %).');
   const graph='<div class="ch"><div class="tm" style="background:linear-gradient(145deg,#fff,#efe6fb)"><h3>Filles et garçons</h3><div style="text-align:center">'+pieSvg([Tg,Tb],['#e08db5','#7fb2e4'])+'</div><div class="leg"><span><i style="background:#e08db5"></i>Filles'+(Tg+Tb?' '+Math.round(Tg/(Tg+Tb)*100)+' %':'')+'</span><span><i style="background:#7fb2e4"></i>Garçons'+(Tg+Tb?' '+Math.round(Tb/(Tg+Tb)*100)+' %':'')+'</span></div></div><div class="tm" style="background:linear-gradient(145deg,#fff,#fdf1c9)"><h3>Enfants par date de service</h3>'+histSvg(tt.slice(-8).map(o=>dfr(o.d).slice(0,5)),tt.slice(-8).map(o=>o.n),'#e5be4a',String)+'</div></div><div class="tm" style="background:linear-gradient(145deg,#fff,#d9f3ee)"><h3>Ce qu’il faut retenir</h3><div class="ana">'+ana.map(x=>'• '+esc(x)).join('<br>')+'</div></div>';
   sum='<div class="page">'+printHead('Fiche de présence · bilan',esc(title))+graph+'<table><tr><th>Date</th><th>Enfants</th><th>Filles</th><th>Garçons</th><th>Équipe présente</th><th>Équipe absente</th></tr>'+rows+'</table><p class="foot">Superchurch · document confidentiel</p></div>'}
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+PRINT_CSS+'</style></head><body>'+sum+ds.map(page).join('')+'</body></html>';
 }
 function printSheet(ds,title){const w=window.open('','_blank');if(!w){alert('Autorise les fenêtres pour imprimer / enregistrer en PDF.');return}w.document.write(sheetHtml(ds,title));w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},500)}

 // ----- liste des prénoms (présences sur la période) -----
 function namesData(ds){
  return reportTeams().filter(t=>inTeam(t.k)).map(t=>{
   const rs=childR().filter(x=>ds.includes(x.service_date)&&x.team_key===t.k),m=new Map();
   for(const x of rs){for(const [i,k] of presentKids(x).entries()){const key=legacyIdentityKey(k,x,i);const o=m.get(key)||{n:k.n,s:k.s==='F'?'F':'G',c:0,nw:false};o.c++;if(k.new)o.nw=true;m.set(key,o)}}
   const L=[...m.values()];
   return{t,total:new Set(rs.map(x=>x.service_date+'|'+x.slot+'|'+x.section)).size,F:L.filter(o=>o.s==='F').sort((a,b)=>fr(a.n,b.n)),G:L.filter(o=>o.s==='G').sort((a,b)=>fr(a.n,b.n))};
  }).filter(x=>x.F.length+x.G.length);
 }
 function namesHtml(ds,title){
  const li=(l,tot,multi)=>l.map(o=>'<li>'+(o.nw?'🆕 ':'')+esc(o.n)+(multi?' <span class="cnt">'+o.c+'/'+tot+'</span>':'')+'</li>').join('')||'<li class="no">—</li>';
  const multi=ds.length>1;
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+PRINT_CSS+'</style></head><body><div class="page">'+printHead('Prénoms des enfants',esc(title)+' · '+(multi?'présences par service':'date seule'))
   +namesData(ds).map(x=>'<div class="tm" style="background:linear-gradient(145deg,#fff,'+x.t.c+')"><h3>'+esc(x.t.n)+'<span>'+(x.F.length+x.G.length)+' enfants</span></h3><div class="cols"><div class="box"><b>👧 Filles ('+x.F.length+')</b><ol>'+li(x.F,x.total,multi)+'</ol></div><div class="box"><b>👦 Garçons ('+x.G.length+')</b><ol>'+li(x.G,x.total,multi)+'</ol></div></div></div>').join('')+'<p class="foot">Superchurch · document confidentiel · Les anciennes lignes sans identifiant ne sont pas fusionnées.</p></div></body></html>';
 }
 function openHtml(html){const w=window.open('','_blank');if(!w){alert('Autorise les fenêtres pour imprimer / enregistrer en PDF.');return}w.document.write(html);w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},500)}
 const withGrp=fn=>{const t0=team;team=grp;try{return fn()}finally{team=t0}};
  // Rapports : une ligne par date et par équipe, à partir des effectifs reçus.
 const reportRows=ds=>ds.flatMap(d=>reportTeams().filter(t=>inTeam(t.k)).flatMap(t=>{const rs=childR().filter(x=>x.service_date===d&&x.team_key===t.k);if(!rs.length)return[];const s=f=>rs.reduce((a,x)=>a+f(x),0);return[{date:d,team:t.k,F:s(x=>x.girls),G:s(x=>x.boys),N:s(x=>presentKids(x).filter(k=>k.new).length),T:s(x=>x.present_count)}]}));
 const periodLabel=()=>sun==='M'||!sun?new Date(month+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'}):dfull(sun);
 const grpName=()=>grp==='all'?'Tous les groupes':TN[grp]?.n||grp;
 const monoData=()=>monitorRows(D.plan,D.abs,sunDates(),grp,today());
 const monoGroups=()=>[...new Map(monitorRows(D.plan,D.abs,dates(),'all',today()).map(r=>[r.team,r.name]))].sort((a,b)=>fr(a[1],b[1]));
 const monoLabel=()=>periodLabel()+' · '+(grp==='all'?'Tous les groupes':monoGroups().find(x=>x[0]===grp)?.[1]||grp);
 const commLabel=()=>new Date(month+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
 const reportReady=()=>reportScope!=='mono'||(D.planAvailable&&D.absAvailable&&canMonitorReport);
 async function doPdf(){if(!canExport||!reportReady())return;
 if(reportScope==='communication'){if(!canCommunicationReport||communicationBusy)return;const w=window.open('','_blank');if(!w){alert('Autorise les fenêtres pour enregistrer en PDF.');return}communicationBusy=true;const chosenMonth=month,chosenLabel=commLabel();try{const data=await monthlyTeaching({API,KEY,getToken},chosenMonth);w.document.write(teachingHtml(data,chosenLabel));w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},500)}catch(e){w.close();alert(e.message)}finally{communicationBusy=false}return}
 if(reportScope==='mono'){openHtml(opsReportHtml('mono',doc,monoData(),monoLabel()));return}
 withGrp(()=>{const ds=sunDates();if(typeof doc==='string'){openHtml(reportHtml(doc,reportRows(ds),reportTeams(),periodLabel()+' · '+grpName()));return}if(doc===0)openHtml(sheetHtml(ds,'Présences · '+periodLabel()+' · '+grpName()).replace('</body>','<script>setTimeout(function(){},0)</script></body>'));else openHtml(namesHtml(ds,periodLabel()+' · '+grpName()))})}
 function saveBlob(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
 async function doCsv(){if(!canExport||!reportReady())return;
 if(reportScope==='communication'){if(!canCommunicationReport||communicationBusy)return;communicationBusy=true;const chosenMonth=month,chosenLabel=commLabel();try{const data=await monthlyTeaching({API,KEY,getToken},chosenMonth);saveBlob('messages-activites-verset-'+chosenMonth+'.xlsx',teachingXlsx(data,chosenLabel))}catch(e){alert(e.message)}finally{communicationBusy=false}return}
 if(reportScope==='mono'){saveBlob('effectifs-moniteurs-'+OPS_KINDS.find(r=>r.k===doc).f+'-'+(sun==='M'||!sun?month:sun)+(grp==='all'?'':'-'+grp.replace(/[^\w-]/g,'-'))+'.xlsx',opsReportXlsx('mono',doc,monoData(),monoLabel()));return}
 withGrp(()=>{const ds=sunDates();const tag=(sun==='M'||!sun?month:sun)+(grp==='all'?'':'-'+grp);let sheets;
  if(typeof doc==='string'){saveBlob(REPORTS.find(r=>r.k===doc).f+'-'+tag+'.xlsx',reportXlsx(doc,reportRows(ds),reportTeams()));return}
  if(doc===0){
   const rec=[['Date','Équipe','Enfants','Filles','Garçons','Monos présents','Monos absents','Aides présentes','Aides absentes'],...ds.flatMap(d=>fiche(d).filter(f=>inTeam(f.t.k)).map(f=>[dfr(d),f.t.n,f.n,f.F.length,f.G.length,f.ppl.mono.p.length,f.ppl.mono.a.length,f.ppl.aide.p.length,f.ppl.aide.a.length]))];
   sheets=[{name:'Récap',rows:rec,widths:[13,18,10,9,10,15,14,15,14],filter:true},{name:'Détail',rows:rowsCsv(ds),widths:[13,18,13,18,10,11],filter:true}];
  }else{
   const nd=namesData(ds);
   sheets=[{name:'Prénoms',rows:[['Équipe','Sexe','Prénom','Présences','Sur'],...nd.flatMap(x=>[...x.F.map(o=>[x.t.n,'Fille',o.n,o.c,x.total]),...x.G.map(o=>[x.t.n,'Garçon',o.n,o.c,x.total])])],widths:[18,10,18,11,6],filter:true},{name:'Récap',rows:[['Équipe','Filles','Garçons','Total'],...nd.map(x=>[x.t.n,x.F.length,x.G.length,x.F.length+x.G.length])],widths:[18,9,10,9]}];
  }
  saveBlob((doc===0?'presences-':'prenoms-')+tag+'.xlsx',makeXlsx(sheets))})}
 // ----- calculs -----
 function persStats(){
  const ds=dates(),m=new Map();
  for(const d of ds)for(const t of TEAMS){const seen=new Set();for(const p of D.plan)if(p.service_date===d&&teamOf(p.section)===t.k&&!seen.has(p.member_id)){seen.add(p.member_id);const key=p.member_id+'|'+t.k;const o=m.get(key)||{name:pname(p),k:t.k,r:p.role==='Aide'||p.role==='Formation'?'aide':'mono',tot:0,pres:0,miss:[]};o.tot++;if(absent(p.member_id,d))o.miss.push(dlong(d)+(absKind(p.member_id,d)?' · '+absKind(p.member_id,d).toLowerCase():''));else o.pres++;m.set(key,o)}}
  return [...m.values()];
 }
 const sumTeam=(d,k)=>(k==='all'?R():childR().filter(x=>x.team_key===k)).filter(x=>x.service_date===d).reduce((a,x)=>[a[0]+x.girls,a[1]+x.boys],[0,0]);
 const avgTeam=k=>{const ds=sun==='M'?[...new Set((k==='all'?R():childR().filter(x=>x.team_key===k)).map(x=>x.service_date))]:[sun];const n=Math.max(1,ds.length);const v=ds.reduce((a,d)=>{const s=sumTeam(d,k);return[a[0]+s[0],a[1]+s[1]]},[0,0]);return[v[0]/n,v[1]/n]};
 const fmt=x=>Number.isInteger(x)?String(x):String(Math.round(x*10)/10).replace('.',',');

 const monthly=()=>{const all=[...D.prev,...D.rep].filter(x=>incTest||!x.is_test),m=new Map();for(const x of all){if(x.service_date>today())continue;const k=x.service_date.slice(0,7),o=m.get(k)||new Map();o.set(x.service_date,(o.get(x.service_date)||0)+x.present_count);m.set(k,o)}return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,o])=>({k,avg:[...o.values()].reduce((a,b)=>a+b,0)/o.size}))};
 const mlab=k=>new Date(k+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'short'}).replace('.','');
 const trend=()=>{const ms=monthly(),i=ms.findIndex(x=>x.k===month);if(i<0)return null;const cur=ms[i],pv=i>0&&ms[i-1].k===shift(month,-1)?ms[i-1]:null;return{ms:ms.slice(-6),cur,pv,d:pv?cur.avg-pv.avg:null}};
 const delta=d=>h('span',{class:'st-delta '+(d>0.05?'up':d<-0.05?'down':'eq')},d>0.05?'▲ +'+fmt(Math.round(d*10)/10):d<-0.05?'▼ '+fmt(Math.round(d*10)/10):'= stable');
 const alertsData=()=>{
  const r=R(),t=today(),bad=r.filter(x=>x.status==='Compliqué'),miss=[];
  const scheduled=new Map(D.plan.filter(p=>p.service_date<t).map(p=>[[p.service_date,p.slot,p.section].join('|'),p]));for(const p of scheduled.values())if(!D.rep.some(x=>!x.is_test&&x.service_date===p.service_date&&x.slot===p.slot&&x.section===p.section))miss.push(dlong(p.service_date)+' · '+p.section+' · '+(p.slot==='afternoon'?'après-midi':'matin'));
  const late=D.rep.filter(x=>!x.is_test&&x.submitted_at&&new Date(x.submitted_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})>new Date(Date.parse(x.service_date+'T12:00:00Z')+86400000).toISOString().slice(0,10));
  return{bad,miss,late};
 };
 // ----- affichage -----
 const kpi=(v,l)=>h('div',{class:'ad-kpi'},h('strong',{},String(v)),h('small',{},l));
 const bar=(l,p,v,c,dark)=>h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},l),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:'+Math.max(0,Math.min(100,Math.round(p)))+'%;background:'+c+(dark?';opacity:.95':'')})),h('span',{class:'ad-bar-n'},String(v)));
 const chip=(l,on,fn)=>h('button',{type:'button',class:'st-chip'+(on?' on':''),onclick:fn},l);
 const card=(...k)=>h('section',{class:'ad-card st-card'},...k);
 const back=()=>h('button',{type:'button',class:'st-back','aria-label':'Retour',onclick:()=>{scr='hub';paint()}},'‹');
 const title=t=>h('div',{class:'st-head'},back(),h('h3',{},t));
 const monthNav=()=>{const nm=new Date(month+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});return h('div',{class:'st-top'},h('button',{type:'button',class:'st-nav','aria-label':'Mois précédent',onclick:()=>{month=shift(month,-1);load()}},'‹'),h('strong',{},nm),h('button',{type:'button',class:'st-nav','aria-label':'Mois suivant',disabled:month>=today().slice(0,7),onclick:()=>{month=shift(month,1);load()}},'›'))};
 const sunChips=()=>h('div',{class:'st-chips'},dates().map(d=>chip(dlong(d),sun===d,()=>{sun=d;paint()})),chip('Mois',sun==='M',()=>{sun='M';paint()}));
 const grpChips=()=>h('div',{class:'st-chips'},chip('Tous',grp==='all',()=>{grp='all';paint()}),reportTeams().map(t=>chip(t.s,grp===t.k,()=>{grp=t.k;paint()})));
 function ring(pct){const NS='http://www.w3.org/2000/svg',C=2*Math.PI*42;const svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('class','st-ring');svg.setAttribute('role','img');svg.setAttribute('aria-label',pct+' %');
  const c=(col,dash)=>{const e=document.createElementNS(NS,'circle');for(const [k,v] of Object.entries({cx:50,cy:50,r:42,fill:'none','stroke-width':12,stroke:col,'stroke-linecap':'round'}))e.setAttribute(k,v);if(dash!=null){e.setAttribute('stroke-dasharray',dash+' 999');e.setAttribute('transform','rotate(-90 50 50)')}return e};
  svg.append(c('#F3D6D6'),c('#4CAF7A',(C*pct/100).toFixed(1)));const t=document.createElementNS(NS,'text');t.setAttribute('x',50);t.setAttribute('y',57);t.setAttribute('text-anchor','middle');t.setAttribute('class','st-ring-t');t.textContent=pct+' %';svg.append(t);return svg}
 function vHub(c){
  const all=[...D.prev,...D.rep].filter(x=>incTest||!x.is_test),ser=[...new Set(all.map(x=>x.service_date))].filter(d=>d<=today()).sort().map(d=>({d,n:all.filter(x=>x.service_date===d).reduce((a,x)=>a+x.present_count,0)}));
  const mser=ser.filter(x=>x.d.startsWith(month)),last=mser.length?mser[mser.length-1]:null,prev=last&&ser.length>1?ser[ser.indexOf(last)-1]:null;
  const P=persStats(),mono=P.filter(x=>x.r==='mono'),mp=mono.reduce((a,x)=>a+x.tot,0),monoPct=mp?Math.round(mono.reduce((a,x)=>a+x.pres,0)/mp*100):0;
  c.append(monthNav());
  if(mser.length){
   const tot=mser.reduce((a,x)=>a+x.n,0),avg=tot/mser.length;
   c.append(grid(2,sbox(f2(avg),'enfants par date','c3'),sbox(tot,'enfants au total','c5'),sbox(mser.length,mser.length>1?'dates de service':'date de service','c1'),sbox(monoPct+' %','monos présents','c4')));
  }else c.append(grid(2,sbox('0','aucun service passé ce mois-ci','c3')));
  const al=alertsData(),nal=al.bad.length+al.miss.length+al.late.length;
  const tile=(i,l,s,k,bg,fn)=>h('button',{type:'button',class:'st-tile','data-k':k,style:'background:'+bg,onclick:fn||(()=>{scr=k;if(k==='enf'){doc=0;reportScope='children'}if(k==='eq'){doc='bord';reportScope='mono'}paint()})},h('span',{class:'st-ti'},i),h('strong',{},l),h('small',{},s));
  c.append(h('div',{class:'st-tiles'},tile('👧','Enfants','Filles, garçons, groupes','enf','#F2E6FF'),tile('🧑‍🏫','Équipe','Monos et aides','eq','#D6E9FB'),tile('🥜','Allergies',((D.fic||[]).length)+' fiches','ga','#FFE3D6'),tile('⚠️','Alertes',nal?nal+' à voir':'Rien à signaler','al','#F8D6E6'),canExport&&canCommunicationReport?tile('📖','Activités','PDF et Excel','com','#FFE680'):null,comptes?tile('👥','Comptes','Actifs, inactifs','cpt','#DDEFC6'):null));
 }
 const f2=x=>(Math.round(x*100)/100).toFixed(2).replace('.',',');
 function tbl(head,rows,foot,hi){return h('div',{class:'st-tblw'},h('table',{class:'st-tbl'},h('thead',{},h('tr',{},head.map((x,i)=>h('th',{class:i?'n':''},x)))),h('tbody',{},rows.map(r=>h('tr',{class:r.hi?'hi':''},r.c.map((x,i)=>h('td',{class:i?'n':''},x))))),h('tfoot',{},foot.map(r=>h('tr',{},r.map((x,i)=>h('td',{class:i?'n':''},x)))))))}
 // ----- écrans en cases -----
 const sbox=(v,l,cls,fn,on)=>h(fn?'button':'div',{type:fn?'button':null,class:'sp-dbox '+(cls||'')+(on?' on':''),'aria-pressed':fn?String(!!on):null,onclick:fn},h('b',{},String(v)),l?h('small',{},l):null);
 const grid=(n,...k)=>h('div',{class:'sp-d'+n},...k);
 const key=(l,on,fn,off)=>h('button',{type:'button',class:'sp-dkey'+(on?' on':''),disabled:off,onclick:fn},l);
 const head=t=>h('div',{class:'st-head'},back(),h('h3',{},t));
 const exportKeys=()=>grid(2,key('🖨 PDF',false,doPdf,!reportReady()),key('📥 Excel',false,doCsv,!reportReady()));
 const teamBoxes=(sel,pick,value)=>grid(5,[{k:'all',s:'Tous',c:'#EADCFA'},...reportTeams()].map(t=>{const e=sbox(value?value(t.k):t.s,value?t.s:null,'',()=>pick(t.k),sel===t.k);e.style.background=t.c;return e}));
 function vEnf(c){
  const ds=dates().filter(d=>R().some(x=>x.service_date===d)),pick=sun==='M'||!sun?ds:ds.filter(d=>d===sun);
  const sumOver=(k,l=pick)=>l.reduce((a,d)=>{const s=sumTeam(d,k);return[a[0]+s[0],a[1]+s[1]]},[0,0]);
  const v=sumOver(team),tot=v[0]+v[1];
  const nNew=pick.reduce((a,d)=>a+(team==='all'?R():childR().filter(x=>x.team_key===team)).filter(x=>x.service_date===d).reduce((b,x)=>b+presentKids(x).filter(z=>z.new).length,0),0);
  c.append(head('Enfants'),monthNav(),
   grid(3,dates().map(d=>{const t=sumOver(team,[d]);return sbox(dlong(d),(t[0]+t[1])+' enfants','',()=>{sun=d;paint()},sun===d)}),sbox('Mois','total','',()=>{sun='M';paint()},sun==='M')),
   teamBoxes(team,k=>{team=k;paint()},k=>{const t=sumOver(k);return t[0]+t[1]}),
   grid(3,sbox(v[0],'👧 filles','c6'),sbox(v[1],'👦 garçons','c4'),sbox(nNew,'🆕 nouveaux','c1')),
   grid(2,sbox(tot,'enfants au total','c3'),sbox(pick.length?f2(tot/pick.length):'0','moyenne par date','c5')));
  const ln=legacyNote();if(ln)c.append(ln);
  if(!canExport)return;
  reportScope='children';grp=team;if(!sun)sun='M';
  c.append(grid(2,key('Fiche de présence',doc===0,()=>{doc=0;paint()}),key('Prénoms des enfants',doc===1,()=>{doc=1;paint()})),
   grid(3,REPORTS.map(r=>key(r.n,doc===r.k,()=>{doc=r.k;paint()}))),exportKeys());
 }
 function vEq(c){
  const P=persStats(),pc=r=>{const l=P.filter(x=>x.r===r),t=l.reduce((a,x)=>a+x.tot,0);return t?Math.round(l.reduce((a,x)=>a+x.pres,0)/t*100)+' %':'0 %'};
  c.append(head('Équipe'),monthNav(),grid(3,sbox(pc('mono'),'monos présents','c3'),sbox(pc('aide'),'aides présentes','c4'),sbox(P.reduce((a,x)=>a+x.miss.length,0),'absences','c6')),
   grid(2,TEAMS.map(t=>{const l=P.filter(x=>x.k===t.k),T=l.reduce((a,x)=>a+x.tot,0),p=l.reduce((a,x)=>a+x.pres,0);const e=sbox(p+' / '+T,t.n+' · présents / prévus');e.style.background=t.c;return e})));
  const ab=P.filter(x=>x.miss.length).sort((a,b)=>fr(a.name,b.name));
  if(ab.length)c.append(grid(2,ab.map(x=>sbox(x.name,x.miss.join(', '),'c2'))));
  if(!canExport||!canMonitorReport)return;
  reportScope='mono';grp='all';sun='M';
  c.append(grid(3,OPS_KINDS.map(r=>key(r.n,doc===r.k,()=>{doc=r.k;paint()}))),exportKeys());
 }
 function vCom(c){
  reportScope='communication';
  c.append(head('Messages et activités'),monthNav(),grid(2,sbox('📖','Messages à enseigner, activités et verset du mois','c3')),exportKeys());
 }
 let alk='';
 function vAl(c){
  const a=alertsData(),end=today()>=lastDay(month);let best=[];
  if(end){const MR=childR(),tm=new Map(),cnt=new Map(),id=x=>x.service_date+'|'+x.slot+'|'+x.section;
   for(const x of MR){if(!tm.has(x.team_key))tm.set(x.team_key,new Set());tm.get(x.team_key).add(id(x))}
   for(const x of MR)for(const k of presentKids(x)){if(!k.child_id)continue;const m=x.team_key+'|'+k.child_id,o=cnt.get(m)||{n:k.n,k:x.team_key,services:new Set()};o.services.add(id(x));cnt.set(m,o)}
   best=[...cnt.values()].filter(o=>tm.get(o.k).size>=2&&o.services.size===tm.get(o.k).size)}
  const card4=(k,v,l,cls)=>sbox(v,l,cls,()=>{alk=alk===k?'':k;paint()},alk===k);
  c.append(head('Alertes'),monthNav(),grid(2,card4('bad',a.bad.length,'⚠️ services compliqués','c2'),card4('miss',a.miss.length,'📭 effectifs non reçus','c1'),card4('late',a.late.length,'⏰ transmis en retard','c6'),card4('best',end?best.length:'🔒',end?'🏅 toujours présents':'🏅 bilan le dernier jour du mois','c5')));
  const list={bad:a.bad.map(x=>[dlong(x.service_date)+' · '+TN[teamOf(x.section)].n,(x.is_test?'🧪 ':'')+(x.comment||'')]),
   miss:a.miss.map(m=>{const i=m.indexOf(' · ');return[m.slice(0,i),m.slice(i+3)]}),
   late:a.late.map(x=>[dlong(x.service_date)+' · '+TN[teamOf(x.section)].n,new Date(x.submitted_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris',weekday:'long',hour:'2-digit',minute:'2-digit'})]),
   best:best.map(o=>[o.n,TN[o.k].s])}[alk];
  if(list)c.append(list.length?grid(2,list.map(([t,d])=>sbox(t,d))):grid(2,sbox('Rien','à signaler')));
 }

 const ALG=['Lait','Œuf','Arachide','Fruits à coque','Gluten','Poisson','Autre'];
 const ficTeam=f=>f.section==='BABIES/SK1'?'MIX':teamOf(f.section);
 const ficG=()=>(D.fic||[]).filter(f=>grp==='all'||ficTeam(f)===grp);
 function vGa(c){
  c.append(head('Allergies'),teamBoxes(grp,k=>{grp=k;paint()}));
  const L=ficG(),cnt=a=>L.filter(f=>(f.allergens||[]).includes(a)).length;
  c.append(h('div',{class:'st-tiles'},ALG.map(a=>h('button',{type:'button',class:'st-tile',style:'background:#FFE3D6;min-height:96px',onclick:()=>{alg=a;scr='gk';paint()}},h('strong',{},a),h('small',{},cnt(a)+(cnt(a)>1?' enfants':' enfant'))))));
 }
 function vGk(c){
  c.append(h('div',{class:'st-head'},h('button',{type:'button',class:'st-back','aria-label':'Retour',onclick:()=>{scr='ga';paint()}},'‹'),h('h3',{},alg)));
  const l=ficG().filter(f=>(f.allergens||[]).includes(alg)).sort((x,y)=>x.child_name.localeCompare(y.child_name,'fr'));
  if(!l.length){c.append(card(h('p',{class:'ad-hint'},'Aucun enfant.')));return}
  c.append(h('div',{class:'st-tiles'},l.map(f=>h('div',{class:'st-tile',style:'background:#FFE3D6;min-height:84px;cursor:default'},h('strong',{},f.child_name),h('small',{},f.section==='BABIES/SK1'?'BabyKidz / SuperKids 1 (service fusionné)':TN[ficTeam(f)].n)))));
 }
 function paint(){
  const c=h('div',{class:'st-body'});
  if(scr==='hub')root.replaceChildren(h('h3',{class:'st-title'},'Statistiques'),c);else root.replaceChildren(c);
  if(err){c.append(h('p',{class:'ad-hint'},'Statistiques indisponibles.'));return}
  if(scr==='cpt'&&comptes){c.append(title('Comptes'));const box=h('div',{});c.append(box);comptes(box);return}
  if(!D){c.append(h('p',{class:'ad-hint'},'Chargement…'));return}
  ({hub:vHub,enf:vEnf,eq:vEq,com:vCom,al:vAl,ga:vGa,gk:vGk})[scr](c);
 }
 load();
}
