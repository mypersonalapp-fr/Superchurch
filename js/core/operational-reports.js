// Rapports opérationnels : même présentation que les rapports enfants.
// Données agrégées uniquement, sans noms de moniteurs ni acheteurs.
import {PRINT_CSS,printHead,pieSvg,histSvg} from './print-style.js';
import {makeXlsx} from './xlsx-lite.js?v=sc-ops-reports-1';
export const OPS_KINDS=[{k:'bord',n:'Tableau de bord',f:'tableau-de-bord'},{k:'equipe',n:'Par équipe',f:'par-equipe'},{k:'retenir',n:'À retenir',f:'a-retenir'}];
const esc=v=>String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const cents=v=>{const n=Number(v);if(!Number.isFinite(n)||n<0)throw Error('Montant invalide dans les données');return Math.round(n*100)};
const cnt=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error('Quantité invalide dans les données');return n};
const money=v=>(v/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
const fmt=v=>Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2});
const percent=(n,d)=>d?Math.round(n/d*100)+' %':'–';
const palette=[['#FCEBB6','#E5BE4A'],['#D6E9FB','#7FB2E4'],['#DDEFC6','#93C760'],['#F8D6E6','#E08DB5'],['#EDE3F8','#A58BC1'],['#D9F3EE','#76B9AA']];
const sections={BABIES:'BabyKidz',SK1:'SuperKids 1',SK2:'SuperKids 2',CHAMPIONS:'Champions','BABIES/SK1':'BabyKidz / SuperKids 1','SK2/CHAMPIONS':'SuperKids 2 / Champions',TOPTEENS:'Top Teens','TOPTEENS FILLES':'Top Teens filles','TOPTEENS GARÇONS':'Top Teens garçons'};
const groups={BBZ:'BabyKidz',SK1:'SuperKids 1','SK2/CK':'SuperKids 2 / Champions','TTF/TTG':'Top Teens',Superchurch:'Direction','?':'Groupe inconnu'};
const metrics={
 expense:[{k:'spent',n:'Dépenses (€)',short:'Dépensé',cash:true},{k:'rb',n:'Remboursé (€)',short:'Remboursé',cash:true},{k:'due',n:'À rembourser (€)',short:'À rembourser',cash:true},{k:'n',n:'Achats',short:'Achats'}],
 mono:[{k:'planned',n:'Affectations prévues',short:'Prévues'},{k:'mono',n:'Moniteurs prévus',short:'Moniteurs'},{k:'aide',n:'Aides / formation prévues',short:'Aides'},{k:'ok',n:'Sans absence enregistrée',short:'Sans absence'},{k:'ann',n:'Absences annoncées',short:'Abs. annoncées'},{k:'unjust',n:'Absences injustifiées',short:'Abs. injustifiées'}]};
const meta={expense:{title:'Dépenses de matériel',note:'Achats enregistrés dans le suivi matériel (achetés ou remboursés). Les montants ne sont pas des budgets prévisionnels. Aucun détail par personne.',unit:'mois'},mono:{title:'Effectifs des moniteurs',note:'Données du planning publié et des absences enregistrées. « Sans absence enregistrée » ne signifie pas présence physiquement confirmée. Chaque affectation est comptée une fois par personne, date, créneau et groupe de service.',unit:'date'}};
const labelPeriod=(p,type)=>type==='expense'?p.slice(5,7)+'/'+p.slice(0,4):p.slice(8,10)+'/'+p.slice(5,7);
const normalize=(type,rows)=>{const map=new Map(),ms=metrics[type];for(const r of rows){const key=r.period+'|'+r.team;let x=map.get(key);if(!x){x={period:r.period,team:r.team,name:r.name};for(const m of ms)x[m.k]=0;map.set(key,x)}for(const m of ms)x[m.k]+=r[m.k]}return [...map.values()].sort((a,b)=>a.period.localeCompare(b.period)||a.name.localeCompare(b.name,'fr'))};
export function expenseRows(rows,period='all'){
 return normalize('expense',rows.filter(r=>period==='all'||r.month===period).map(r=>{const spent=cents(r.spent),rb=cents(r.reimbursed);if(rb>spent)throw Error('Remboursement supérieur aux dépenses');return{period:r.month,team:r.group||'?',name:groups[r.group]||String(r.group||'Groupe inconnu'),spent,rb,due:spent-rb,n:cnt(r.n)}}));
}
export function monitorRows(plan,absences,dates,group='all',today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})){
 const seen=new Set(),ds=new Set(dates),rows=[];
 for(const p of plan){if(!p.member_id||!p.service_date||!ds.has(p.service_date)||p.service_date>today)continue;
  const team=p.section||p.group_code||'?',name=sections[team]||groups[team]||team;if(group!=='all'&&group!==team)continue;
  const key=[p.member_id,p.service_date,p.slot||'inconnu',team].join('|');if(seen.has(key))continue;seen.add(key);
  const a=absences.filter(x=>x.member_id===p.member_id&&x.date_from<=p.service_date&&x.date_to>=p.service_date&&!x.cancelled_at);
  const unjust=a.some(x=>x.status==='unjustified'),ann=!unjust&&a.some(x=>x.status==='announced');const aid=p.role==='Aide'||p.role==='Formation';
  rows.push({period:p.service_date,team,name,planned:1,mono:aid?0:1,aide:aid?1:0,ok:a.length?0:1,ann:ann?1:0,unjust:unjust?1:0});
 }
 return normalize('mono',rows);
}
export function summarizeOps(type,rows){
 const ms=metrics[type],sum=a=>Object.fromEntries(ms.map(m=>[m.k,a.reduce((s,r)=>s+r[m.k],0)]));
 const periods=[...new Set(rows.map(r=>r.period))].sort(),teams=[...new Map(rows.map(r=>[r.team,r.name]))].sort((a,b)=>a[1].localeCompare(b[1],'fr'));
 const byPeriod=periods.map(period=>({period,...sum(rows.filter(r=>r.period===period))}));
 const byTeam=teams.map(([team,name],i)=>{const list=rows.filter(r=>r.team===team);return{team,name,list,colors:palette[i%palette.length],...sum(list),at:periods.map(p=>list.find(r=>r.period===p)||null)}});return{type,rows,ms,periods,byPeriod,byTeam,total:sum(rows),primary:ms[0].k};
}
const display=(m,v)=>m.cash?money(v):fmt(v);
const numeric=(m,v)=>m.cash?v/100:v;
const CSS=".grid{border-spacing:3px;table-layout:fixed;margin:0 0 12px}.grid td,.grid th{border:0;border-radius:9px!important;padding:5px 3px;font-size:10px;text-align:center;overflow-wrap:anywhere;line-height:1.2}.grid th{background:#efe6fb}.grid td{background:#fff}.grid .t{background:#fff1bd;font-weight:800}h2{font:600 16px Fredoka,Arial,sans-serif;margin:10px 0 6px;text-align:center}.teams{display:grid;grid-template-columns:1fr 1fr;gap:10px}.teams .tm{margin:0;padding:10px;break-inside:avoid}.teams .grid{margin:0}.m{text-align:center;font-weight:800;font-size:12px;margin:6px 0}.page{background:#fff}.note{font-size:10px;color:#6b5382;line-height:1.4;margin:8px 0}.msg-body{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:1.45}tr{break-inside:avoid}@media print{@page{size:A4;margin:14mm}.page{width:auto;min-height:0;padding:0;page-break-after:auto}.com-page .tm{break-inside:auto}.com-page .tm h3{break-after:avoid}.msg-body{orphans:3;widows:3}}";
const table=(head,rows,foot)=>'<table class="grid"><thead><tr>'+head.map(s=>'<th>'+esc(s)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(s=>'<td>'+esc(s)+'</td>').join('')+'</tr>').join('')+(foot?'<tr>'+foot.map(s=>'<td class="t">'+esc(s)+'</td>').join('')+'</tr>':'')+'</tbody></table>';
const chip=(v,l,bg)=>'<div class="chip" style="background:'+bg+'"><b>'+esc(v)+'</b><small>'+esc(l)+'</small></div>';
const blocks=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));
const kpi=(S)=>{const colors=['#fff1bd','#d9edf8','#e8f3bd','#fbe0ea'];if(S.type==='mono'){const t=S.total;return '<div class="chips">'+[[t.planned,'AFFECTATIONS'],[t.mono,'MONITEURS'],[t.aide,'AIDES / FORMATION'],[t.ann+t.unjust,'ABSENCES']].map(([v,l],i)=>chip(fmt(v),l,colors[i])).join('')+'</div>'}return '<div class="chips">'+['spent','rb','due','n'].map((k,i)=>{const m=S.ms.find(x=>x.k===k);return chip(display(m,S.total[k]),m.short.toUpperCase(),colors[i])}).join('')+'</div>'};
const dateTable=S=>table([S.type==='expense'?'Mois':'Date',...S.ms.map(m=>m.short)],S.byPeriod.map(r=>[labelPeriod(r.period,S.type),...S.ms.map(m=>display(m,r[m.k]))]),['Total',...S.ms.map(m=>display(m,S.total[m.k]))]);
const teamTable=S=>table(['Équipe',...S.ms.map(m=>m.short)],S.byTeam.map(r=>[r.name,...S.ms.map(m=>display(m,r[m.k]))]),['Total',...S.ms.map(m=>display(m,S.total[m.k]))]);
const pivot=S=>blocks(S.periods,6).map(ps=>table(['Équipe',...ps.map(p=>labelPeriod(p,S.type)),'Total période'],S.byTeam.map(t=>[t.name,...ps.map(p=>{const a=t.list.find(r=>r.period===p);return a?display(S.ms[0],a[S.primary]):'–'}),display(S.ms[0],t.list.filter(r=>ps.includes(r.period)).reduce((n,r)=>n+r[S.primary],0))]),['Total',...ps.map(p=>display(S.ms[0],S.byPeriod.find(x=>x.period===p)[S.primary])),display(S.ms[0],S.byPeriod.filter(r=>ps.includes(r.period)).reduce((n,r)=>n+r[S.primary],0))])).join('');
function overview(S){const last=S.byPeriod.slice(-8);return kpi(S)+'<h2>Évolution par '+meta[S.type].unit+'</h2><div style="max-width:130mm;margin:auto">'+histSvg(last.map(r=>labelPeriod(r.period,S.type)),last.map(r=>numeric(S.ms[0],r[S.primary])),'#c57ba8',v=>S.ms[0].cash?Number(v).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}):fmt(v))+'</div><h2>Données par '+meta[S.type].unit+'</h2>'+dateTable(S)+'<h2>Tableau croisé par équipe</h2>'+teamTable(S)}
function perTeam(S){const show=S.type==='expense'?S.ms:S.ms.filter(m=>['planned','ok','ann','unjust'].includes(m.k));return '<div class="teams">'+S.byTeam.map(t=>blocks(t.list,12).map((part,i)=>'<div class="tm" style="background:'+t.colors[0]+'"><h2 style="margin-top:0">'+esc(t.name)+(i?' (suite)':'')+'</h2>'+table([S.type==='expense'?'Mois':'Date',...show.map(m=>S.type==='expense'?({rb:'Remb.',due:'Reste dû'}[m.k]||m.short):m.short)],part.map(r=>[labelPeriod(r.period,S.type),...show.map(m=>display(m,r[m.k]))]),['Total',...show.map(m=>display(m,part.reduce((a,r)=>a+r[m.k],0)))])+'</div>').join('')).join('')+'</div><h2>Tableau croisé : équipe × '+meta[S.type].unit+'</h2>'+pivot(S)}
function highlights(S){const t=S.total,m=S.ms[0],top=S.byTeam.slice().sort((a,b)=>b[S.primary]-a[S.primary])[0];let labels,values,notes;
 if(S.type==='expense'){labels=['Remboursé','À rembourser'];values=[t.rb,t.due];notes=[['Total dépensé',money(t.spent)],['Équipe la plus dépensière',top.name+' · '+money(top.spent)],['Panier moyen',t.n?money(Math.round(t.spent/t.n)):'–']]}
 else{labels=['Sans absence enregistrée','Abs. annoncées','Abs. injustifiées'];values=[t.ok,t.ann,t.unjust];notes=[['Affectations prévues',fmt(t.planned)],['Équipe la plus mobilisée',top.name+' · '+fmt(top.planned)],['Sans absence enregistrée',percent(t.ok,t.planned)]]}
 const tied=S.byTeam.filter(t=>t[S.primary]===top[S.primary]);if(tied.length>1)notes[1]=['Ex æquo : '+tied.map(t=>t.name).join(' · '),tied.length+' équipes · '+display(m,top[S.primary])];
 const colors=['#76B9AA','#E5BE4A','#E08DB5'];
 const bars=S.byTeam.map(x=>'<div style="display:grid;grid-template-columns:34mm 1fr 18mm;gap:4px;align-items:center;font-size:10px;margin:6px 0"><span>'+esc(x.name)+'</span><span style="display:block;height:12px;border-radius:7px;background:'+x.colors[1]+';width:'+Math.round(x[S.primary]/(top[S.primary]||1)*100)+'%"></span><span>'+esc(display(m,x[S.primary]))+'</span></div>').join('');
 return '<h2>Ce qu’il faut retenir</h2><div class="chips">'+notes.map(([l,v],i)=>chip(v,l,['#d9edf8','#e8f3bd','#fbe0ea'][i])).join('')+'</div><div class="ch"><div class="tm" style="background:#f8f5f7;text-align:center"><h2>Répartition</h2>'+pieSvg(values,colors)+'<div class="leg">'+labels.map((l,i)=>'<span><i style="background:'+colors[i]+'"></i>'+esc(l)+' '+percent(values[i],values.reduce((a,b)=>a+b,0))+'</span>').join('')+'</div></div><div class="tm" style="background:#f8f5f7"><h2>Par équipe</h2>'+bars+'</div></div><h2>Tableau croisé</h2>'+pivot(S)+'<h2>Données détaillées</h2>'+dateTable(S)}
export function opsReportHtml(type,kind,rows,label){const S=summarizeOps(type,rows),r=OPS_KINDS.find(x=>x.k===kind);if(!r)throw Error('Rapport inconnu');const body=rows.length?({bord:overview,equipe:perTeam,retenir:highlights})[kind](S):'<p>Aucune donnée enregistrée sur cette période.</p>';return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>'+esc(meta[type].title+' · '+r.n)+'</title><style>'+PRINT_CSS+CSS+'</style></head><body><div class="page">'+printHead(meta[type].title+' · '+r.n,esc(label))+'<p class="note">'+esc(meta[type].note)+'</p>'+body+'<p class="foot">Superchurch · document confidentiel</p></div></body></html>'}
export function opsReportXlsx(type,kind,rows,label){const S=summarizeOps(type,rows),ms=S.ms,primary=S.primary,periods=S.periods.map(p=>labelPeriod(p,type)),names=S.byTeam.map(t=>t.name);
 const data={name:'Données',rows:[[type==='expense'?'Mois':'Date','Équipe',...ms.map(m=>m.n)],...S.rows.map(r=>[labelPeriod(r.period,type),r.name,...ms.map(m=>numeric(m,r[m.k]))])],widths:[12,28,...ms.map(()=>22)],filter:true};
 const recap={name:'Récap',rows:[['Indicateur','Valeur'],['Période',label],...ms.map(m=>[m.n,numeric(m,S.total[m.k])]),['Source',meta[type].note]],widths:[32,60]};
 if(!rows.length)return makeXlsx([data,recap]);
 const p1={name:type==='expense'?'TCD par mois':'TCD par date',rows:[],widths:[28,...periods.map(()=>14),16],pivot:{title:'TCD_Periodes',row:1,col:0,items:{0:periods,1:names},values:[{field:2,name:ms[0].n}],cells:[[ms[0].n,type==='expense'?'Mois':'Date'],['Équipe',...periods,'Total général'],...S.byTeam.map(t=>[t.name,...t.at.map(r=>r?numeric(ms[0],r[primary]):''),numeric(ms[0],t[primary])]),['Total général',...S.byPeriod.map(r=>numeric(ms[0],r[primary])),numeric(ms[0],S.total[primary])]]}};
 const p2={name:'TCD par équipe',rows:[],widths:[28,...ms.map(()=>22)],pivot:{title:'TCD_Equipes',row:1,col:null,items:{1:names},values:ms.map((m,i)=>({field:i+2,name:m.n+' (total)'})),cells:[['Équipe',...ms.map(m=>m.n)],...S.byTeam.map(r=>[r.name,...ms.map(m=>numeric(m,r[m.k]))]),['Total général',...ms.map(m=>numeric(m,S.total[m.k]))]]}};
 return makeXlsx(kind==='equipe'?[p1,p2,recap,data]:kind==='retenir'?[recap,p1,p2,data]:[data,p2,p1,recap],{source:'Données'});
}
// Rapport pédagogique mensuel : données du module Messages & Activités, pas des annonces.
const teachingDate=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
export function teachingRows(entries,month){return entries.filter(e=>typeof e.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)&&e.date.startsWith(month+'-')).sort((a,b)=>a.date.localeCompare(b.date)).map(e=>({date:e.date,message:String(e.message||''),activity:String(e.activity||'')}))}
export async function monthlyTeaching({API,KEY,getToken},month){
 const headers={apikey:KEY,Authorization:'Bearer '+getToken(),'Content-Type':'application/json'};
 const res=await fetch(API+'/rest/v1/rpc/planning_programme',{method:'POST',headers,body:JSON.stringify({p_month:month+'-01'})});
 if(!res.ok)throw Error('Programme pédagogique indisponible.');
 const published=await res.json();if(!Array.isArray(published.days))throw Error('Réponse pédagogique invalide');
 if(published.has_planning||API!=='https://vetbicbysoguqasxuoff.supabase.co')return{days:teachingRows(published.days,month),verse:published.verse||''};
 // The legacy simulation programme is available only on the same TEST database.
 const [p,v]=await Promise.all([fetch(API+'/rest/v1/rpc/sc_test_api',{method:'POST',headers,body:JSON.stringify({action:'state',data:{month}})}),fetch(API+'/rest/v1/monthly_verses?select=text&month_start=eq.'+month+'-01',{headers})]);
 if(!p.ok||!v.ok)throw Error('Programme pédagogique ou verset indisponible.');
 const state=await p.json(),verses=await v.json();
 if(!Array.isArray(state.days)||!Array.isArray(verses))throw Error('Réponse pédagogique invalide');
 return{days:teachingRows(state.days,month),verse:verses[0]?.text||''};
}
export function teachingHtml({days,verse},label){
 const text=v=>esc(v||'Non renseigné');
 const body='<div class="tm" style="background:#efe6fb"><h2>Verset biblique du mois</h2><div class="msg-body">'+text(verse||'Aucun verset enregistré pour ce mois.')+'</div></div><h2>Programme pédagogique · '+days.length+' date'+(days.length===1?'':'s')+'</h2>'+days.map(p=>'<div class="tm" style="background:#fff"><h3>'+esc(teachingDate(p.date))+'</h3><div class="cols"><div class="box" style="background:#fbe9d6"><b>☀ Message du matin · Enseignement</b><div class="msg-body">'+text(p.message)+'</div></div><div class="box" style="background:#d9edf8"><b>Activité de l’après-midi</b><div class="msg-body">'+text(p.activity)+'</div></div></div></div>').join('')+(days.length?'':'<p>Aucun programme pédagogique enregistré pour ce mois.</p>');
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Messages, activités et verset du mois</title><style>'+PRINT_CSS+CSS+'</style></head><body><div class="page com-page">'+printHead('Messages, activités et verset du mois',esc(label))+body+'<p class="foot">Superchurch · document confidentiel</p></div></body></html>';
}
export function teachingXlsx({days,verse},label){return makeXlsx([{name:'Verset du mois',rows:[['Mois','Verset'],[label,verse||'Aucun verset enregistré']],widths:[22,85],wrap:[1]},{name:'Programme pédagogique',rows:[['Date','Message du matin à enseigner','Activité de l’après-midi'],...days.map(p=>[p.date,p.message||'',p.activity||''])],widths:[18,65,65],wrap:[1,2],filter:true}])}
