// Rapports d'effectif : « Tableau de bord », « Par équipe », « À retenir » (PDF) et classeur Excel avec tableaux croisés.
// rows : une ligne par date de service et par équipe {date,team,F,G,N,T}. teams : [{k,n,c,c2}] dans l'ordre d'affichage.
import {PRINT_CSS,printHead,pieSvg,histSvg} from './print-style.js';
import {makeXlsx} from './xlsx-lite.js?v=sc-ops-reports-1';

export const REPORTS=[{k:'bord',n:'Tableau de bord',f:'tableau-de-bord'},{k:'equipe',n:'Par équipe',f:'par-equipe'},{k:'retenir',n:'À retenir',f:'a-retenir'}];
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const jm=d=>d.slice(8,10)+'/'+d.slice(5,7);
const dec=x=>(Math.round(x*10)/10).toFixed(1).replace('.',',');
const pct=(a,b)=>b?Math.round(a/b*100)+' %':'–';

export function summarize(rows,teams){
 const dates=[...new Set(rows.map(r=>r.date))].sort();
 const sum=l=>l.reduce((a,r)=>({F:a.F+r.F,G:a.G+r.G,N:a.N+r.N,T:a.T+r.T}),{F:0,G:0,N:0,T:0});
 const byDate=dates.map(d=>({d,...sum(rows.filter(r=>r.date===d))}));
 const byTeam=teams.map(t=>{const l=rows.filter(r=>r.team===t.k).sort((a,b)=>a.date.localeCompare(b.date));return{t,l,...sum(l),avg:l.length?sum(l).T/l.length:0,at:dates.map(d=>l.find(r=>r.date===d)||null)}}).filter(x=>x.l.length);
 const tot=sum(rows);
 return{dates,byDate,byTeam,tot,avg:dates.length?tot.T/dates.length:0};
}

const CSS=".grid td,.grid th{border:0;border-radius:10px!important;padding:6px 4px;font-size:12px;text-align:center}.grid{border-spacing:3px;table-layout:fixed;margin:0 0 12px}.grid th{background:#efe6fb}.grid td{background:#fff}.grid .t{background:#fff1bd;font-weight:800}h2{font:600 16px Fredoka,Arial,sans-serif;margin:10px 0 6px;text-align:center}.teams{display:grid;grid-template-columns:1fr 1fr;gap:10px}.teams .tm{margin:0;padding:10px}.teams .grid{margin:0}.m{text-align:center;font-weight:800;font-size:12px;margin-top:6px}.page{background:#fff}tr{break-inside:avoid}";
const table=(head,rows,foot)=>'<table class="grid"><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+(foot?'<tr>'+foot.map(x=>'<td class="t">'+esc(x)+'</td>').join('')+'</tr>':'')+'</tbody></table>';
const chip=(v,l,bg)=>'<div class="chip" style="background:'+bg+'"><b>'+esc(v)+'</b><small>'+esc(l)+'</small></div>';

const dataTable=S=>table(['Date','Filles','Garçons','Nouveaux','Total'],S.byDate.map(o=>[jm(o.d),o.F,o.G,o.N,o.T]),['Total',S.tot.F,S.tot.G,S.tot.N,S.tot.T]);
const sexPivot=S=>table(['Équipe','Filles','Garçons','Total','Moyenne'],S.byTeam.map(x=>[x.t.n,x.F,x.G,x.T,dec(x.avg)]),['Total',S.tot.F,S.tot.G,S.tot.T,dec(S.avg)]);
const datePivot=(S,last)=>table(['Équipe',...S.dates.map(jm),'Total',last],S.byTeam.map(x=>[x.t.n,...x.at.map(r=>r?r.T:'–'),x.T,last==='Part'?pct(x.T,S.tot.T):dec(x.avg)]),['Total',...S.byDate.map(o=>o.T),S.tot.T,last==='Part'?pct(S.tot.T,S.tot.T):dec(S.avg)]);

function bord(S){
 const rec=S.byDate.reduce((a,o)=>o.T>a.T?o:a),n=S.byDate.length,d=n>1?S.byDate[n-1].T-S.byDate[n-2].T:null;
 return '<div class="chips">'+chip(S.tot.T,'PRÉSENCES','#fff1bd')+chip(dec(S.avg),'MOYENNE','#d9edf8')+chip(rec.T,'RECORD ('+jm(rec.d)+')','#e8f3bd')+chip(d===null?'–':(d>0?'+':'')+d,d===null?'ÉVOLUTION':'DEPUIS LE '+jm(S.byDate[n-2].d),'#fbe0ea')+'</div>'
  +'<h2>Évolution par date</h2><div style="max-width:120mm;margin:0 auto">'+histSvg(S.byDate.slice(-8).map(o=>jm(o.d)),S.byDate.slice(-8).map(o=>o.T),'#c57ba8',String)+'</div>'
  +'<h2>Données par date</h2>'+dataTable(S)+'<h2>Tableau croisé : équipe × filles / garçons</h2>'+sexPivot(S);
}
function equipe(S){
 return '<div class="teams">'+S.byTeam.map(x=>'<div class="tm" style="background:'+x.t.c+'"><h2 style="margin-top:0">'+esc(x.t.n)+'</h2>'+table(['Date','Filles','Garçons','Total'],x.l.map(r=>[jm(r.date),r.F,r.G,r.T]),['Total',x.F,x.G,x.T])+'<div class="m">Moyenne '+dec(x.avg)+'</div></div>').join('')+'</div>'
  +'<div style="break-inside:avoid"><h2>Tableau croisé : toutes les équipes</h2>'+datePivot(S,'Part')+'<div class="m">Moyenne générale par date : '+dec(S.avg)+'</div></div>';
}
function retenir(S){
 const top=S.byTeam.reduce((a,x)=>x.avg>a.avg?x:a),first=S.byDate[0],last=S.byDate[S.byDate.length-1],F=S.tot.F,G=S.tot.G;
 const trend=S.byDate.length<2?'<b>'+last.T+'</b> enfants le '+jm(last.d):(last.T>first.T?'La fréquentation monte':last.T<first.T?'La fréquentation baisse':'La fréquentation est stable')+' : <b>'+first.T+' → '+last.T+'</b> enfants';
 const box=(h,bg)=>'<div class="chip" style="background:'+bg+';font-size:13px;font-weight:700">'+h+'</div>';
 const bars=S.byTeam.map(x=>'<div style="display:grid;grid-template-columns:32mm 1fr 10mm;gap:6px;align-items:center;font-size:12px;font-weight:700;margin:7px 0"><span>'+esc(x.t.n)+'</span><span style="display:block;height:14px;border-radius:7px;background:'+x.t.c2+';width:'+Math.round(x.avg/(top.avg||1)*100)+'%"></span><span>'+dec(x.avg)+'</span></div>').join('');
 return '<h2>Ce qu’il faut retenir</h2><div class="chips">'+box(trend,'#d9edf8')+(S.byTeam.length>1?box(esc(top.t.n)+' est l’équipe la plus nombreuse : <b>'+dec(top.avg)+'</b> en moyenne','#e8f3bd'):box('Moyenne : <b>'+dec(S.avg)+'</b> enfants','#e8f3bd'))+box('<b>'+S.tot.N+'</b> '+(S.tot.N>1?'nouveaux enfants':'nouvel enfant'),'#fbe0ea')+'</div>'
  +'<div class="ch"><div class="tm" style="background:#f8f5f7;text-align:center"><h2 style="margin-top:0">Filles / garçons</h2>'+pieSvg([F,G],['#c57ba8','#8ecae6'])+'<div class="leg" style="justify-content:center"><span><i style="background:#c57ba8"></i>Filles '+pct(F,F+G)+'</span><span><i style="background:#8ecae6"></i>Garçons '+pct(G,F+G)+'</span></div></div><div class="tm" style="background:#f8f5f7"><h2 style="margin-top:0">Moyenne par équipe</h2>'+bars+'</div></div>'
  +'<h2>Tableau croisé : équipe × date</h2>'+datePivot(S,'Moyenne')+'<h2>Données détaillées</h2>'+dataTable(S);
}

export function reportHtml(kind,rows,teams,label){
 const S=summarize(rows,teams),r=REPORTS.find(x=>x.k===kind),body=!rows.length?'<p>Aucune donnée.</p>':({bord,equipe,retenir})[kind](S);
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>'+esc(r.n+' · '+label)+'</title><style>'+PRINT_CSS+CSS+'</style></head><body><div class="page">'+printHead('Effectifs · '+r.n,esc(label))+body+'<p class="foot">Superchurch · document confidentiel</p></div></body></html>';
}

// Classeur : le rapport choisi donne l'onglet ouvert en premier ; les données et les deux TCD sont toujours présents.
export function reportXlsx(kind,rows,teams,label){
 const S=summarize(rows,teams),name=k=>(teams.find(t=>t.k===k)||{n:k}).n,order=teams.map(t=>t.k);
 const sorted=[...rows].sort((a,b)=>a.date.localeCompare(b.date)||order.indexOf(a.team)-order.indexOf(b.team));
 const data={name:'Données',rows:[['Date','Équipe','Filles','Garçons','Nouveaux','Total'],...sorted.map(r=>[jm(r.date),name(r.team),r.F,r.G,r.N,r.T])],widths:[12,20,10,10,11,9],filter:true};
 const means={name:'Moyennes',rows:[['Équipe','Dates','Total','Moyenne par date'],...S.byTeam.map(x=>[x.t.n,x.l.length,x.T,Math.round(x.avg*100)/100]),['Toutes',S.dates.length,S.tot.T,Math.round(S.avg*100)/100]],widths:[20,9,9,18]};
 if(!rows.length)return makeXlsx([data,means]);
 const dates=S.dates.map(jm),names=S.byTeam.map(x=>x.t.n);
 const p1={name:'TCD par date',rows:[],widths:[20,...dates.map(()=>10),12],pivot:{title:'TCD_Dates',row:1,col:0,items:{0:dates,1:names},values:[{field:5,name:'Enfants'}],
  cells:[['Enfants','Date'],['Équipe',...dates,'Total général'],...S.byTeam.map(x=>[x.t.n,...x.at.map(r=>r?r.T:''),x.T]),['Total général',...S.byDate.map(o=>o.T),S.tot.T]]}};
 const p2={name:'TCD filles garçons',rows:[],widths:[20,11,11,11,13],pivot:{title:'TCD_Equipes',row:1,col:null,items:{1:names},values:[{field:2,name:'Filles (total)'},{field:3,name:'Garçons (total)'},{field:5,name:'Enfants (total)'},{field:5,name:'Moyenne (équipe/date)',average:true}],
  cells:[['Équipe','Filles (total)','Garçons (total)','Enfants (total)','Moyenne (équipe/date)'],...S.byTeam.map(x=>[x.t.n,x.F,x.G,x.T,x.avg]),['Total général',S.tot.F,S.tot.G,S.tot.T,rows.reduce((a,r)=>a+r.T,0)/rows.length]]}};
 const first=kind==='equipe'?[p1,p2,means,data]:kind==='retenir'?[means,p1,p2,data]:[data,p2,p1,means];
 return makeXlsx(first,{source:'Données'});
}
