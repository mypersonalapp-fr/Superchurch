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


export async function renderStatsTab(root,{API,KEY,getToken,comptes,canExport=false,canMonitorReport=false,canCommunicationReport=false,canLegacyAllergies=false,renderMaterial=null}){
 let month=today().slice(0,7),scr='hub',team='all',sun=null,doc=0,grp='all',reportScope='children',communicationBusy=false,incTest=false,D=null,err=false,alg='';
 const A=()=>({apikey:KEY,Authorization:'Bearer '+getToken()});
 async function load(){
  D=null;err=false;if(scr!=='mat'&&scr!=='cpt'&&scr!=='eff')paint();
  const f=month+'-01',l=lastDay(month);
  try{
   const pf=shift(month,-5)+'-01',pl=lastDay(shift(month,-1));
   const [a,b,c,pv]=await Promise.all([
    fetch(API+'/rest/v1/sunday_reports?select=id,service_date,slot,section,group_code,present_count,girls,boys,kids,status,comment,is_test,submitted_at&service_date=gte.'+f+'&service_date=lte.'+l+'&order=service_date',{headers:A()}),
    fetch(API+'/rest/v1/rpc/planning_month',{method:'POST',headers:{...A(),'Content-Type':'application/json'},body:JSON.stringify({p_month:f})}),
    fetch(API+'/rest/v1/absences?select=member_id,date_from,date_to,kind,status&cancelled_at=is.null&date_from=lte.'+l+'&date_to=gte.'+f,{headers:A()}),
    fetch(API+'/rest/v1/sunday_reports?select=service_date,present_count,girls,boys,is_test&service_date=gte.'+pf+'&service_date=lte.'+pl+'&order=service_date',{headers:A()})]);
   if(!a.ok)throw Error();
   const rep=await a.json(),plan=b.ok?await b.json():null,abs=c.ok?await c.json():null,prev=pv.ok?await pv.json():null;
   if(!Array.isArray(rep))throw Error('Réponse effectifs invalide');
   D={rep,plan:Array.isArray(plan)?plan:[],abs:Array.isArray(abs)?abs:[],prev:Array.isArray(prev)?prev:[],planAvailable:Array.isArray(plan),absAvailable:Array.isArray(abs),prevAvailable:Array.isArray(prev),fic:[],ficAvailable:false,ficLoaded:false,ficBusy:false};
   const ds=dates();if(sun!=='M'&&!ds.includes(sun))sun=ds.length?ds[ds.length-1]:'M';
  }catch{err=true}
  if(scr!=='mat'&&scr!=='cpt'&&scr!=='eff')paint();
 }
 async function loadAllergies(){
   const current=D;if(!current||current.ficLoaded||current.ficBusy)return;current.ficBusy=true;
   try{
    const fr=await fetch(API+'/rest/v1/rpc/effectif_stats_allergies',{method:'POST',headers:{...A(),'Content-Type':'application/json'},body:'{}'});
    if(fr.ok){const data=await fr.json();if(Array.isArray(data)){current.fic=data;current.ficAvailable=true}}
    if(!current.ficAvailable&&canLegacyAllergies){const old=await fetch(API+'/rest/v1/child_allergies?select=child_name,section,allergens&limit=500',{headers:A()});if(old.ok){const data=await old.json();if(Array.isArray(data)){current.fic=data;current.ficAvailable=true}}}
   }catch{}
   current.ficBusy=false;current.ficLoaded=true;if(D===current&&scr==='ga')paint();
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
 function vOverview(c){
  c.append(title('Vue d’ensemble'));
  const all=[...D.prev,...D.rep].filter(x=>incTest||!x.is_test),ser=[...new Set(all.map(x=>x.service_date))].filter(d=>d<=today()).sort().map(d=>({d,n:all.filter(x=>x.service_date===d).reduce((a,x)=>a+x.present_count,0)}));
  const mser=ser.filter(x=>x.d.startsWith(month)),last=mser.length?mser[mser.length-1]:null,prev=last&&ser.length>1?ser[ser.indexOf(last)-1]:null;
  const P=persStats(),mono=P.filter(x=>x.r==='mono'),mp=mono.reduce((a,x)=>a+x.tot,0),monoPct=mp?Math.round(mono.reduce((a,x)=>a+x.pres,0)/mp*100):0;
  c.append(monthNav());
  if(mser.length){
   const tot=mser.reduce((a,x)=>a+x.n,0),avg=tot/mser.length,mx=Math.max(1,...mser.map(x=>x.n)),t=trend();
   c.append(card(h('p',{class:'st-cap'},'Moyenne par date de service'),h('div',{class:'st-cmp-top'},h('div',{},h('strong',{class:'st-big'},f2(avg)),h('span',{class:'st-bigl'},' enfants'),h('small',{class:'st-sm'},tot+' ÷ '+mser.length+' dates de service')),t&&t.pv?h('div',{class:'st-vs'},delta(t.d),h('small',{},'vs '+mlab(t.pv.k)+' ('+f2(t.pv.avg)+')')):null),
    h('p',{class:'st-cap'},'Date par date'),mser.map(x=>bar(dlong(x.d),x.n/mx*100,x.n,x===last?'#B04CC4':'#C9B4E3')),
    prev?h('p',{class:'ad-hint'},'Dernier service ('+dlong(last.d)+') : '+(last.n>prev.n?'+':'')+(last.n-prev.n)+' enfants par rapport au '+dlong(prev.d)):null),
    h('div',{class:'ad-kpis st-k3'},kpi(mser.length,'dates de service'),kpi(tot,'enfants au total'),kpi(mp&&D.planAvailable&&D.absAvailable?monoPct+' %':'—','monos présents')));
  }else c.append(card(h('p',{class:'ad-hint'},'Aucun effectif transmis ce mois-ci.')));
 }
 function vHub(c){
  const cards=[
   ['stats','Vue d’ensemble','Indicateurs et évolution','ov','#F2E6FF'],
   ['effectif','Enfants','Effectifs par groupe','enf','#D6E9FB'],
   ['presence','Effectifs','Présences · enfants uniques','eff','#E9DDF9'],
   ['team','Moniteurs','Équipe et aides','eq','#DDEFC6'],
   ['alert','Alertes','Bilans et retards','al','#F8D6E6'],
   ['allergy','Allergies','Fiches confidentielles','ga','#FFE3D6'],
   ...(canExport?[['reports','Exports','PDF et Excel','ex','#FFF0C4']]:[]),
   ...(renderMaterial?[['material','Matériel','Dépenses et remboursements','mat','#D6E9FB']]:[]),
   ...(comptes?[['team','Comptes','Actifs et inactifs','cpt','#DDEFC6']]:[])
  ];
  const icons={stats:'statistiques',presence:'comptes-rendus',effectif:'effectif',team:'equipe',alert:'notifications',reports:'rapports',material:'materiel'};
  c.append(h('div',{class:'st-tiles st-hub-tiles'},cards.map(([i,l,sub,k,bg])=>h('button',{type:'button',class:'st-tile st-hub-tile',style:'background:'+bg,'data-stats-page':k,onclick:()=>{scr=k;paint();window.scrollTo(0,0)}},icons[i]?h('img',{src:'assets/icones/'+icons[i]+'.webp',alt:'',class:'st-hub-icon'}):h('span',{class:'st-hub-allergy','aria-hidden':'true'},'🥜'),h('strong',{},l),h('small',{},sub)))));
  if(err)c.append(h('p',{class:'ad-hint',role:'status'},'Les données d’effectifs sont temporairement indisponibles.'),h('button',{type:'button',class:'ad-btn ghost',onclick:load},'Réessayer'));

 }
 const f2=x=>(Math.round(x*100)/100).toFixed(2).replace('.',',');
 function tbl(head,rows,foot,hi){return h('div',{class:'st-tblw'},h('table',{class:'st-tbl'},h('thead',{},h('tr',{},head.map((x,i)=>h('th',{class:i?'n':''},x)))),h('tbody',{},rows.map(r=>h('tr',{class:r.hi?'hi':''},r.c.map((x,i)=>h('td',{class:i?'n':''},x))))),h('tfoot',{},foot.map(r=>h('tr',{},r.map((x,i)=>h('td',{class:i?'n':''},x)))))))}
 function vEnf(c){
  c.append(title('Enfants'),sunChips());
  const ds=dates().filter(d=>R().some(x=>x.service_date===d)),pick=sun==='M'||!sun?ds:ds.filter(d=>d===sun);
  const cnt=(d,k)=>{const s=sumTeam(d,k);return s[0]+s[1]},has=(d,k)=>(k==='all'?R():childR().filter(x=>x.team_key===k)).some(x=>x.service_date===d);
  const sumOver=k=>pick.reduce((a,d)=>{const s=sumTeam(d,k);return[a[0]+s[0],a[1]+s[1]]},[0,0]);
  c.append(h('div',{class:'st-teams'},[{k:'all',s:'Tous',c:'#EADCFA'},...reportTeams()].map(t=>{const v=sumOver(t.k);return h('button',{type:'button',class:'st-team-t'+(team===t.k?' on':''),style:'background:'+t.c,onclick:()=>{team=t.k;paint()}},h('strong',{},String(v[0]+v[1])),h('small',{},t.s))})));
  const newOver=k=>pick.reduce((a,d)=>a+(k==='all'?R():childR().filter(x=>x.team_key===k)).filter(x=>x.service_date===d).reduce((b,x)=>b+presentKids(x).filter(z=>z.new).length,0),0),nNew=newOver(team);const v=sumOver(team),tot=v[0]+v[1],mx=Math.max(1,v[0],v[1]),tt=team==='all'?null:TN[team],nd=pick.filter(d=>has(d,team)).length;
  c.append(card(h('h4',{},(tt?tt.n:'Tous les groupes')+' · '+(sun==='M'?'total du mois':dlong(sun||today()))),bar('👧 Filles',v[0]/mx*100,v[0],tt?tt.c2:'#B04CC4'),bar('👦 Garçons',v[1]/mx*100,v[1],'#6E9BD6'),h('p',{class:'ad-hint'},tot?tot+' enfants'+(sun==='M'&&nd?' sur '+nd+(nd>1?' dates de service':' date de service')+' · moyenne '+f2(tot/nd)+' par date de service':'')+' · '+Math.round(v[0]/tot*100)+' % de filles':'Aucun bilan pour cette période.'),tot?h('p',{class:'ad-hint'},'🆕 Nouveaux enfants : '+nNew+(nNew?'':' (aucun signalé)')):null));
  const ln=legacyNote();if(ln)c.append(ln);
  if(!ds.length)return;
  const rows=ds.map(d=>({hi:d===sun,c:team==='all'?[dlong(d),...reportTeams().map(t=>has(d,t.k)?String(cnt(d,t.k)):'–'),String(cnt(d,'all'))]:[dlong(d),has(d,team)?String(sumTeam(d,team)[0]):'–',has(d,team)?String(sumTeam(d,team)[1]):'–',has(d,team)?String(cnt(d,team)):'–']}));
  let head,foot;
  if(team==='all'){head=['Date',...reportTeams().map(t=>t.s.replace('/Ch.','')),'Total'];const ks=[...reportTeams().map(t=>t.k),'all'],tots=ks.map(k=>ds.reduce((a,d)=>a+cnt(d,k),0)),ns=ks.map(k=>ds.filter(d=>has(d,k)).length);foot=[['Total',...tots.map(String)],['Moyenne',...tots.map((t,i)=>ns[i]?f2(t/ns[i]):'–')]]}
  else{head=['Date','Filles','Garçons','Total'];const F=ds.reduce((a,d)=>a+sumTeam(d,team)[0],0),G=ds.reduce((a,d)=>a+sumTeam(d,team)[1],0),n=ds.filter(d=>has(d,team)).length;foot=[['Total',String(F),String(G),String(F+G)],['Moyenne',n?f2(F/n):'–',n?f2(G/n):'–',n?f2((F+G)/n):'–']]}
  c.append(card(h('h4',{},'Effectif réel, dimanche par date de service'),tbl(head,rows,foot),h('p',{class:'ad-hint'},'« – » : pas d’effectif reçu à cette date. Moyenne = total ÷ nombre de dates avec effectif.')));
  if(team==='all'){const fr2=ds.map(d=>({hi:d===sun,c:[dlong(d),String(sumTeam(d,'all')[0]),String(sumTeam(d,'all')[1]),String(cnt(d,'all'))]})),F=ds.reduce((a,d)=>a+sumTeam(d,'all')[0],0),G=ds.reduce((a,d)=>a+sumTeam(d,'all')[1],0);
   c.append(card(h('h4',{},'Filles et garçons, tous groupes'),tbl(['Date','Filles','Garçons','Total'],fr2,[['Total',String(F),String(G),String(F+G)],['Moyenne',f2(F/ds.length),f2(G/ds.length),f2((F+G)/ds.length)]])))}
  const tr=trend();if(tr&&team==='all'){const mx2=Math.max(1,...tr.ms.map(x=>x.avg));c.append(card(h('div',{class:'st-cmp-top'},h('h4',{},'Mois par mois'),tr.pv?delta(tr.d):null),tr.ms.map(x=>bar(mlab(x.k),x.avg/mx2*100,f2(x.avg),x.k===month?'#B04CC4':'#C9B4E3')),h('p',{class:'ad-hint'},'Moyenne d’enfants par date de service.')))}
 }
 function vEq(c){
  c.append(title('Équipe'));
  const P=persStats(),pc=r=>{const l=P.filter(x=>x.r===r),t=l.reduce((a,x)=>a+x.tot,0);return t?Math.round(l.reduce((a,x)=>a+x.pres,0)/t*100)+' %':'—'};
  if(!P.length){c.append(card(h('p',{class:'ad-hint'},'Aucun service passé dans le planning ce mois-ci.')));return}
  c.append(h('div',{class:'ad-kpis st-k3'},kpi(pc('mono'),'monos'),kpi(pc('aide'),'aides'),kpi(P.reduce((a,x)=>a+x.miss.length,0),'absences')));
  c.append(card(h('h4',{},'Présence par groupe'),TEAMS.map(t=>{const l=P.filter(x=>x.k===t.k);if(!l.length)return null;const T=l.reduce((a,x)=>a+x.tot,0),p=l.reduce((a,x)=>a+x.pres,0);return bar(t.s,p/T*100,p+'/'+T,t.c2)}),h('p',{class:'ad-hint'},'Présents sur le total prévu au planning.')));
  const ab=P.filter(x=>x.miss.length).sort((a,b)=>fr(a.name,b.name));
  c.append(card(h('h4',{},'Absents du mois'),ab.length?ab.map(x=>h('p',{class:'st-line'},x.name+' · '+x.miss.join(', '))):h('p',{class:'ad-hint'},'Aucune absence.')));
 }
 function vEx(c){
  if(!canExport){c.append(title('Exports'),h('p',{class:'ad-hint'},'Export réservé aux personnes habilitées.'));return}
  c.append(title('Exports'),monthNav());
  const scopes=[['children','Enfants'],...(canMonitorReport?[['mono','Moniteurs / aides']]:[]),...(canCommunicationReport?[['communication','Messages, activités et verset']]:[])];
  if(scopes.length>1)c.append(card(h('h4',{},'Quel domaine ?'),h('div',{class:'st-chips'},scopes.map(([k,n])=>chip(n,reportScope===k,()=>{reportScope=k;doc=k==='children'?0:'bord';grp='all';sun='M';paint()})))));
  if(reportScope==='children'){
   c.append(card(h('h4',{},'Quel document ?'),h('div',{class:'st-chips'},chip('Fiche de présence',doc===0,()=>{doc=0;paint()}),chip('Prénoms des enfants',doc===1,()=>{doc=1;paint()}))),
    card(h('h4',{},'Ou quel rapport ?'),h('div',{class:'st-chips'},REPORTS.map(r=>chip(r.n,doc===r.k,()=>{doc=r.k;paint()})))),
    card(h('h4',{},'Quand ?'),sunChips()),card(h('h4',{},'Quel groupe ?'),grpChips()));
  }else if(reportScope==='mono'){
   const gs=monoGroups();if(grp!=='all'&&!gs.some(([k])=>k===grp))grp='all';
   c.append(card(h('h4',{},'Quel rapport ?'),h('div',{class:'st-chips'},OPS_KINDS.map(r=>chip(r.n,doc===r.k,()=>{doc=r.k;paint()})))),
    card(h('h4',{},'Quand ?'),sunChips()),card(h('h4',{},'Quel groupe de service ?'),h('div',{class:'st-chips'},chip('Tous',grp==='all',()=>{grp='all';paint()}),gs.map(([k,n])=>chip(n,grp===k,()=>{grp=k;paint()})))),
    h('p',{class:'ad-hint'},'Les affectations proviennent du planning ; une absence non enregistrée ne confirme pas une présence physique.'));
   if(!reportReady())c.append(h('p',{class:'ad-hint'},'Planning ou absences indisponibles : export bloqué pour éviter des chiffres incomplets.'));
  }else c.append(card(h('h4',{},'Messages, activités et verset du mois'),h('p',{class:'ad-hint'},'Les messages à enseigner le matin et les activités de l’après-midi, classés par date avec le verset biblique du mois. Aucun message de diffusion aux moniteurs.')));
  c.append(h('div',{class:'st-actions'},h('button',{type:'button',class:'ad-btn',disabled:!reportReady(),onclick:doPdf},'🖨 PDF'),h('button',{type:'button',class:'ad-btn',disabled:!reportReady(),onclick:doCsv},'📥 Excel')),
    h('p',{class:'ad-hint'},'PDF : « Enregistrer en PDF » à l’impression. Excel : fichier .xlsx.'));
 }
 function vAl(c){
  c.append(title('Alertes'));const a=alertsData();
  c.append(card(h('h4',{},'⚠️ Services compliqués ('+a.bad.length+')'),a.bad.length?a.bad.map(x=>h('p',{class:'st-warn'},(x.is_test?'🧪 ':'')+dlong(x.service_date)+' · '+TN[teamOf(x.section)].n+' : '+x.comment)):h('p',{class:'ad-hint'},'Aucun.')));
  c.append(card(h('h4',{},D.planAvailable?'📭 Effectifs non reçus ('+a.miss.length+')':'📭 Effectifs non reçus'),!D.planAvailable?h('p',{class:'ad-hint'},'Planning indisponible : nombre de bilans manquants non calculable.'):a.miss.length?a.miss.map(m=>h('p',{class:'st-miss'},m)):h('p',{class:'ad-hint'},'Aucun.')));
  c.append(card(h('h4',{},'⏰ Transmis en retard ('+a.late.length+')'),a.late.length?a.late.map(x=>h('p',{class:'st-miss'},dlong(x.service_date)+' · '+TN[teamOf(x.section)].n+' : '+new Date(x.submitted_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris',weekday:'long',hour:'2-digit',minute:'2-digit'}))):h('p',{class:'ad-hint'},'Aucun.')));
  if(today()>=lastDay(month)){const MR=childR();const tm=new Map();for(const x of MR){const k=x.team_key;if(!tm.has(k))tm.set(k,new Set());tm.get(k).add(x.service_date+'|'+x.slot+'|'+x.section)}
   const cnt=new Map();for(const x of MR)for(const k of presentKids(x)){if(!k.child_id)continue;const key=x.team_key+'|'+k.child_id;const o=cnt.get(key)||{n:k.n,k:x.team_key,services:new Set()};o.services.add(x.service_date+'|'+x.slot+'|'+x.section);cnt.set(key,o)}
   const best=[...cnt.values()].filter(o=>tm.get(o.k).size>=2&&o.services.size===tm.get(o.k).size);
   c.append(card(h('h4',{},'🏅 Toujours présents ce mois'),best.length?h('p',{class:'ad-hint'},best.map(o=>o.n+' ('+TN[o.k].s+')').join(' · ')):h('p',{class:'ad-hint'},'Aucun enfant présent à tous les services.')))}
  else c.append(card(h('h4',{},'🏅 Bilan du mois'),h('p',{class:'ad-hint'},'🔒 Disponible le dernier jour du mois.')));
 }

 const ALG=['Lait','Œuf','Arachide','Fruits à coque','Gluten','Poisson','Autre'];
 const ficTeam=f=>f.section==='BABIES/SK1'?'MIX':teamOf(f.section);
 const ficG=()=>(D.fic||[]).filter(f=>grp==='all'||ficTeam(f)===grp);
 function vGa(c){
  c.append(title('Allergies'));if(!D.ficLoaded){c.append(h('p',{class:'ad-hint'},'Chargement des fiches confidentielles…'));loadAllergies();return}if(!D.ficAvailable){c.append(h('p',{class:'ad-hint'},'Les fiches confidentielles ne sont pas disponibles pour le moment.'));return}c.append(grpChips());
  const L=ficG(),cnt=a=>L.filter(f=>(f.allergens||[]).includes(a)).length;
  c.append(h('div',{class:'st-tiles'},ALG.map(a=>h('button',{type:'button',class:'st-tile',style:'background:#FFE3D6;min-height:96px',onclick:()=>{alg=a;scr='gk';paint()}},h('strong',{},a),h('small',{},cnt(a)+(cnt(a)>1?' enfants':' enfant'))))));
 }
 function vGk(c){
  c.append(h('div',{class:'st-head'},h('button',{type:'button',class:'st-back','aria-label':'Retour',onclick:()=>{scr='ga';paint()}},'‹'),h('h3',{},alg)));
  const l=ficG().filter(f=>(f.allergens||[]).includes(alg)).sort((x,y)=>x.child_name.localeCompare(y.child_name,'fr'));
  if(!l.length){c.append(card(h('p',{class:'ad-hint'},'Aucun enfant.')));return}
  c.append(h('div',{class:'st-tiles'},l.map(f=>h('div',{class:'st-tile',style:'background:#FFE3D6;min-height:84px;cursor:default'},h('strong',{},f.child_name),h('small',{},f.section==='BABIES/SK1'?'BabyKidz / SuperKids 1 (service fusionné)':TN[ficTeam(f)].n)))));
 }
 function renderEffectifSummary(box){
  const initMonth=today().slice(0,7),state={from:initMonth+'-01',to:today(),group:'',slot:'',section:'',sex:'',nov:'',presence:'',period:'day'};
  let view='summary',draft={...state},data=null,busy=false,error='',ti=0;
  const labels=[['from','Du'],['to','Au'],['group','Groupe',[['','Tous'],['BBZ','BabyKidz'],['SK1','SuperKids 1'],['SK2/CK','SuperKids 2 / Champions'],['TTF/TTG','TopTeens']]],['slot','Créneau',[['','Tous'],['morning','Matin'],['afternoon','Après-midi']]],['section','Section',[['','Toutes'],['BABIES','Babies'],['SK1','SuperKids 1'],['BABIES/SK1','Babies / SK1'],['SK2','SuperKids 2'],['CHAMPIONS','Champions'],['SK2/CHAMPIONS','SK2 / Champions'],['TOPTEENS','TopTeens'],['TOPTEENS FILLES','TopTeens filles'],['TOPTEENS GARÇONS','TopTeens garçons']]],['sex','Sexe',[['','Tous'],['F','Filles'],['G','Garçons']]],['nov','Première visite',[['','Tous'],['yes','Nouveaux'],['no','Déjà venus']]],['presence','Présence',[['','Tous'],['present','Présents'],['absent','Absents']]],['period','Regrouper par',[['day','Jour'],['month','Mois'],['year','Année']]]];
  const btn=(t,fn,cls='ad-btn ghost')=>h('button',{type:'button',class:cls,onclick:fn},t);
  const move=v=>{view=v;error='';if(v==='filters')draft={...state};draw()};
  const draw=()=>{
   box.replaceChildren();if(view==='filters'){const fields=h('div',{class:'st-ef-filters'});for(const [k,l,opts] of labels){const i=opts?h('select',{class:'ad-input'},opts.map(([v,t])=>h('option',{value:v},t))):h('input',{class:'ad-input',type:'date'});i.value=draft[k];i.onchange=()=>draft[k]=i.value;fields.append(h('label',{},l,i))}box.append(fields,btn('Appliquer les filtres',()=>{if(!draft.from||!draft.to||draft.from>draft.to){error='Période invalide.';draw();return}Object.assign(state,draft);view='summary';load()}),btn('Annuler',()=>move('summary')));if(error)box.append(h('p',{class:'ad-hint'},error));return}
   box.append(h('p',{class:'st-ef-date'},dfr(state.from)+' – '+dfr(state.to)));
   if(busy){box.append(h('p',{class:'ad-hint'},'Chargement…'));return}
   if(error||!data){box.append(h('p',{class:'ad-hint'},error||'Données indisponibles.'),btn('Réessayer',load));return}
   if(view==='trend'){const t=data.trend?.[ti];if(t)box.append(h('section',{class:'st-ef-surface'},h('strong',{},t.period),h('p',{},'Présences cumulées : '+t.attendance),h('p',{},'Enfants uniques : '+t.unique_children),h('div',{class:'st-ef-actions'},btn('‹',()=>{ti=Math.max(0,ti-1);draw()}),h('span',{},(ti+1)+' / '+data.trend.length),btn('›',()=>{ti=Math.min(data.trend.length-1,ti+1);draw()}))));else box.append(h('p',{class:'ad-hint'},'Aucune présence sur cette période.'));box.append(btn('Retour au bilan',()=>move('summary')));return}
   const ks=[['attendance','Présences cumulées','#E9DDF9','👣'],['unique_children','Enfants uniques','#DFF1DC','👥'],['girls','Présences filles','#FBE1EC','👧'],['boys','Présences garçons','#DDEBFC','👦'],['new_children','Nouveaux enfants','#FFF0CD','🌟'],['absences','Absences cumulées','#FCE3DF','📅']];
   box.append(h('div',{class:'st-ef-kpis'},ks.map(([k,l,bg,e])=>h('div',{class:'st-ef-kpi',style:'background:'+bg},h('span',{},e),h('strong',{},String(data[k])),h('small',{},l)))));
   box.append(h('div',{class:'st-ef-actions'},btn('Filtres',()=>move('filters')),btn('Évolution',()=>{ti=0;move('trend')})),h('details',{class:'st-ef-surface'},h('summary',{},'Informations statistiques'),h('p',{},'Présences cumulées ; enfants uniques : identifiants connus uniquement. Lignes sans identifiant : '+data.unknown_identity+' · Créneaux inconnus : '+data.unknown_slot)));
  };
  async function load(){busy=true;data=null;error='';draw();try{const body={p_from:state.from,p_to:state.to,p_group:state.group||null,p_slot:state.slot||null,p_section:state.section||null,p_sex:state.sex||null,p_new:state.nov||null,p_presence:state.presence||null,p_period:state.period};let res=await fetch(API+'/rest/v1/rpc/effectif_stats_overview',{method:'POST',headers:{...A(),'Content-Type':'application/json'},body:JSON.stringify(body)});if(!res.ok&&canLegacyAllergies)res=await fetch(API+'/rest/v1/rpc/effectif_admin_overview',{method:'POST',headers:{...A(),'Content-Type':'application/json'},body:JSON.stringify(body)});if(!res.ok)throw Error('Statistiques des effectifs indisponibles.');const value=await res.json();if(!value||!['attendance','unique_children','girls','boys','new_children','absences'].every(k=>Number.isFinite(Number(value[k]))))throw Error('Réponse statistique invalide.');data=value}catch(e){error=e.message}finally{busy=false;draw()}}
  load();
 }
 function paint(){
  const c=h('div',{class:'st-body'});root.dataset.statsScreen=scr;root.replaceChildren(c);
  if(scr==='hub'){vHub(c);return}
  if(scr==='eff'){c.append(title('Statistiques des effectifs'));const box=h('section',{class:'st-ef-page'});c.append(box);renderEffectifSummary(box);return}
  if(scr==='mat'&&renderMaterial){c.append(title('Statistiques du matériel'));const box=h('section',{class:'sp-root sp-andrea'});c.append(box);renderMaterial(box);return}
  if(scr==='cpt'&&comptes){c.append(title('Comptes'));const box=h('div',{});c.append(box);comptes(box);return}
  if(err||!D){c.append(title('Statistiques'),h('p',{class:'ad-hint',role:'status'},err?'Données indisponibles.':'Chargement…'));if(err)c.append(h('button',{type:'button',class:'ad-btn ghost',onclick:load},'Réessayer'));return}
  if(scr==='eq'&&(!D.planAvailable||!D.absAvailable)){c.append(title('Équipe'),h('p',{class:'ad-hint'},'Planning ou absences indisponibles. Aucun taux de présence ne peut être calculé.'),h('button',{type:'button',class:'ad-btn ghost',onclick:load},'Réessayer'));return}
  ({ov:vOverview,enf:vEnf,eq:vEq,ex:vEx,al:vAl,ga:vGa,gk:vGk})[scr](c);
 }
 load();
}
