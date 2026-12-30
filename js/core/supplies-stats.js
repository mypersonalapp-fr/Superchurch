// Statistiques d'achats du carnet Matériel : histogramme, détail par mois / semaine / groupe, comparaison, matériel acheté.
// Source : les dossiers déjà reçus par le carnet (achats déclarés ou remboursés).
import {expenseRows,opsReportHtml,opsReportXlsx} from './operational-reports.js?v=sc-programme-1';
const ML=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const MS=['Janv.','Févr.','Mars','Avr.','Mai','Juin','Juil.','Août','Sept.','Oct.','Nov.','Déc.'];
const GROUPS=[['BBZ','BBK','#fdedbb'],['SK1','SK1','#dbecfc'],['SK2/CK','SK2/Ch.','#e2f1d5'],['TTF/TTG','TopT.','#f8dcea']];
const eur=n=>n.toFixed(2).replace('.',',')+' €';
const total=a=>a.reduce((s,r)=>s+Number(r.amount||0),0);
const h=(tag,attrs,...kids)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(attrs||{}))k==='onclick'?e.onclick=v:e.setAttribute(k,v);e.append(...kids.flat().filter(v=>v!==null&&v!==undefined&&v!==false));return e};
const btn=(label,on,action,style)=>h('button',{type:'button',class:'ms-btn'+(on?' on':''),'aria-pressed':String(!!on),onclick:action,...(style&&!on?{style}:{})},label);
const box=(value,label,color)=>h('div',{class:'ms-box',...(color?{style:'background:'+color}:{})},h('b',{},value),h('small',{},label));
const grid=(n,kids,extra='')=>h('div',{class:'ms-g ms-g'+n+extra},kids);

export function makeStatsState(){
 const t=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}),key=t.slice(0,7);
 return {detail:false,per:'mois',month:key,week:Math.ceil(+t.slice(8)/7)-1,grp:null,now:key};
}
const shift=(key,d)=>{const x=new Date(Date.UTC(+key.slice(0,4),+key.slice(5,7)-1+d,1));return x.toISOString().slice(0,7)};
const months=st=>[-5,-4,-3,-2,-1,0].map(d=>shift(st.now,d));
const weekOf=r=>Math.ceil(+r.spent_on.slice(8,10)/7)-1;
const weeksIn=key=>Math.ceil(new Date(Date.UTC(+key.slice(0,4),+key.slice(5,7),0)).getUTCDate()/7);
const bought=list=>(list||[]).filter(r=>r.spent_on&&(r.status==='bought'||r.status==='reimbursed'));
const inPeriod=(rows,per,month,week)=>rows.filter(r=>r.spent_on.slice(0,7)===month&&(per==='mois'||weekOf(r)===week));
const mName=k=>ML[+k.slice(5)-1]+(k.slice(0,4)===new Date().getFullYear().toString()?'':' '+k.slice(0,4));
const pName=(per,month,week)=>per==='mois'?mName(month):'Sem. '+(week+1)+' '+MS[+month.slice(5)-1];

function chart(st,rows,redraw){
 const bars=st.per==='mois'?months(st).map(k=>({label:MS[+k.slice(5)-1],v:total(inPeriod(rows,'mois',k)),on:k===st.month,pick:()=>st.month=k}))
  :Array.from({length:weeksIn(st.month)},(_,i)=>({label:'Sem. '+(i+1),v:total(inPeriod(rows,'sem',st.month,i)),on:i===st.week,pick:()=>st.week=i}));
 const max=Math.max(...bars.map(b=>b.v),1);
 return h('div',{class:'ms-chart'},bars.map(b=>h('button',{type:'button',class:b.on?'on':'','aria-label':b.label+' : '+eur(b.v),onclick:()=>{b.pick();redraw()}},h('span',{},Math.round(b.v)+' €'),h('i',{style:'height:'+(b.v/max*70)+'%'}),h('span',{},b.label))));
}

export function statsSummary(st,list,redraw){
 st.per='mois';st.grp=null;
 const all=bought(list),cur=inPeriod(all,'mois',st.month),six=months(st).flatMap(k=>inPeriod(all,'mois',k));
 return h('div',{class:'ms'},box(eur(total(cur)),'Acheté en '+mName(st.month).toLowerCase()),
  grid(2,[box(eur(total(six)),'sur 6 mois','#e2f1d5'),box(String(cur.length),cur.length>1?'achats ce mois':'achat ce mois','#fdedbb')]),
  chart(st,all,redraw),btn('📊 Voir le détail',false,()=>{st.detail=true;redraw()}));
}

function exportRows(rows){
 const by=new Map();
 for(const r of rows){const k=r.spent_on.slice(0,7)+'|'+(r.group||'?'),o=by.get(k)||{month:r.spent_on.slice(0,7),group:r.group||'?',spent:0,reimbursed:0,n:0};o.spent+=Number(r.amount||0);if(r.status==='reimbursed')o.reimbursed+=Number(r.amount||0);o.n++;by.set(k,o)}
 return expenseRows([...by.values()]);
}

export function statsDetail(st,list,redraw){
 const all=bought(list),groups=[...GROUPS];
 if(all.some(r=>!GROUPS.some(g=>g[0]===r.group)))groups.push(['Superchurch','Direction','#e9d8fc']);
 const rows=st.grp?all.filter(r=>r.group===st.grp):all;
 if(st.week>=weeksIn(st.month))st.week=weeksIn(st.month)-1;
 const cur=inPeriod(rows,st.per,st.month,st.week);
 let pm=st.month,pw=st.week;
 if(st.per==='mois')pm=shift(st.month,-1);else if(st.week>0)pw--;else{pm=shift(st.month,-1);pw=weeksIn(pm)-1}
 const prev=inPeriod(rows,st.per,pm,pw),diff=Math.round((total(cur)-total(prev))*100)/100;
 const items=new Map();
 for(const r of cur)for(const i of r.items||[]){const o=items.get(i.item_id)||{name:i.name,emoji:i.emoji,qty:0,sum:0};o.qty+=Number(i.qty||0);o.sum+=Number(i.qty||0)*Number(i.unit_price||0);items.set(i.item_id,o)}
 const label=pName(st.per,st.month,st.week)+' · '+(st.grp?groups.find(g=>g[0]===st.grp)[1]:'tous les groupes');
 const msg=h('p',{class:'ms-x'});
 const pdf=()=>{let html;try{html=opsReportHtml('expense','bord',exportRows(cur),label)}catch(e){msg.textContent=e.message;return}const w=window.open('','_blank');if(!w){alert('Autorise les fenêtres pour enregistrer en PDF.');return}w.document.write(html);w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},600)};
 const xls=()=>{try{const a=document.createElement('a');a.href=URL.createObjectURL(opsReportXlsx('expense','bord',exportRows(cur),label));a.download='achats-materiel-'+st.month+(st.per==='sem'?'-semaine-'+(st.week+1):'')+'.xlsx';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}catch(e){msg.textContent=e.message}};
 return h('div',{class:'ms ms-full'},
  grid(3,[btn('‹ Carnet',false,()=>{st.detail=false;redraw()}),btn('Par mois',st.per==='mois',()=>{st.per='mois';redraw()}),btn('Par semaine',st.per==='sem',()=>{st.per='sem';redraw()})]),
  st.per==='sem'?grid(6,months(st).map(k=>btn(MS[+k.slice(5)-1],k===st.month,()=>{st.month=k;redraw()}))):null,
  grid(groups.length,groups.map(g=>btn(g[1],st.grp===g[0],()=>{st.grp=st.grp===g[0]?null:g[0];redraw()},'background:'+g[2]))),
  box(eur(total(cur)),label),
  chart(st,rows,redraw),
  grid(groups.length,groups.map(g=>box(Math.round(total(inPeriod(all,st.per,st.month,st.week).filter(r=>r.group===g[0])))+' €',g[1],g[2]))),
  h('h4',{},'Comparaison'),
  grid(3,[box(eur(total(prev)),pName(st.per,pm,pw)),box(eur(total(cur)),pName(st.per,st.month,st.week)),box((diff>0?'+':diff<0?'−':'')+eur(Math.abs(diff)),diff>0?'de plus':diff<0?'de moins':'identique',diff>0?'#f8dcea':'#e2f1d5')]),
  h('h4',{},'Déjà acheté'),
  items.size?grid(3,[...items.values()].map(i=>box((i.emoji||'🛍️')+' × '+i.qty,i.name+' · '+eur(i.sum)))):h('p',{class:'ms-x'},'Aucun achat'),
  grid(2,[btn('🖨 PDF',false,pdf),btn('📥 Excel',false,xls)]),msg);
}
