// Effectif › Statistiques : par mois ou par dimanche, par groupe, avec comparaison et PDF / Excel.
import {renderStatsTab,splitEffectifReport} from './stats-tab.js?v=sc-enf-1';
import {PRINT_CSS,printHead,histSvg} from './print-style.js';
import {makeXlsx} from './xlsx-lite.js?v=sc-ops-reports-1';

const G=[['BBZ','BBK','#fcebb6','#e5be4a'],['SK1','SK1','#d6e9fb','#7fb2e4'],['SK2','SK2/Ch.','#ddefc6','#93c760'],['TT','TopT.','#f8d6e6','#e58ab5']];
function h(tag,attrs,...kids){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(v===false||v==null)continue;if(k==='class')e.className=v;else if(k.startsWith('on'))e[k]=v;else e.setAttribute(k,v===true?'':v)}for(const c of kids.flat())if(c!=null&&c!==false)e.append(c.nodeType?c:document.createTextNode(String(c)));return e}
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const shift=(m,n)=>{const [y,o]=m.split('-').map(Number);return new Date(Date.UTC(y,o-1+n,1)).toISOString().slice(0,7)};
const lastDay=m=>{const [y,o]=m.split('-').map(Number);return new Date(Date.UTC(y,o,0)).toISOString().slice(0,10)};
const day=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
const mlong=m=>{const t=new Date(m+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});return t[0].toUpperCase()+t.slice(1)};
const mshort=m=>new Date(m+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'short'});
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

export function mountStatsEnfants(root,{API,KEY,getToken,canExport=false,back,title}){
 const now=today().slice(0,7);
 let month=now,sel=null,open=null,cmp=false,unit='d',pa=null,pb=null,sheet=null,range=null,all=null,err=false,exp=null,expKey='',busy=false;
 const box=h('div',{class:'se'});root.append(box);
 const home=back.onclick;
 back.onclick=()=>{if(sheet){sheet=null;paint()}else if(cmp){cmp=false;go()}else if(open!=null){open=null;go()}else if(range){range=null;load()}else home()};

 async function load(){
  all=null;err=false;paint();
  const from=range?range[0]:shift(month,-5)+'-01',to=range?range[1]:lastDay(month);
  try{
   const res=await fetch(API+'/rest/v1/sunday_reports?select=id,service_date,slot,section,group_code,present_count,girls,boys,kids,is_test&service_date=gte.'+from+'&service_date=lte.'+to+'&order=service_date&limit=2000',{headers:{apikey:KEY,Authorization:'Bearer '+getToken()}});
   if(!res.ok)throw Error();
   all=(await res.json()).filter(r=>!r.is_test&&r.service_date<=today()).flatMap(splitEffectifReport);
  }catch{err=true}
  paint();prepare();
 }
 // Les PDF et Excel sont préparés à l'avance : le téléphone n'autorise l'impression qu'au moment du toucher.
 async function prepare(){
  if(!canExport||!all)return;
  const from=range?range[0]:month+'-01',to=range?range[1]:lastDay(month);
  if(expKey===from+to)return;expKey=from+to;exp=null;
  const e=await renderStatsTab(document.createElement('div'),{API,KEY,getToken,canExport:true,only:'export'});
  const ok=await e.period(from,to);if(expKey!==from+to)return;if(ok)exp=e;else expKey='';
 }

 const rowsOf=()=>range?all:all.filter(r=>r.service_date.startsWith(month));
 const datesOf=l=>[...new Set(l.map(r=>r.service_date))].sort();
 function sum(list,key){
  const l=key?list.filter(r=>r.team_key===key):list;
  const kids=l.flatMap(r=>(r.kids||[]).filter(k=>k.present!==false));
  return{t:l.reduce((a,r)=>a+(r.present_count||0),0),f:l.reduce((a,r)=>a+(r.girls||0),0),g:l.reduce((a,r)=>a+(r.boys||0),0),n:kids.filter(k=>k.new).length,kids};
 }
 // Moyenne par dimanche : total des présents divisé par le nombre de dimanches reçus.
 const avg=(list,key,nd)=>Math.round(sum(list,key).t/Math.max(1,nd));

 const btn=(label,on,fn,extra)=>h('button',{type:'button',class:'se-key'+(on?' on':''),onclick:fn,...extra},label);
 const card=(...k)=>h('div',{class:'se-box'},...k);
 const grid=(n,...k)=>h('div',{class:'se-g se-g'+n},...k);
 const ring=(pc,col,txt)=>h('div',{class:'se-ring',style:'background:conic-gradient('+col+' '+pc+'%,#eee6f8 0)'},h('span',{},txt));
 const trio=(f,g,n)=>grid(3,...[[f,'👧 filles','#f8e0ef'],[g,'👦 garçons','#dceefc'],[n,n>1?'🆕 nouveaux':'🆕 nouveau','#fff0c4']].map(([v,l,c])=>h('div',{class:'se-box se-kpi',style:'background:'+c},h('b',{},v),h('small',{},l))));
 const bars=(items)=>{const max=Math.max(1,...items.map(x=>x.v));return h('div',{class:'se-bars'},items.map(x=>h(x.fn?'button':'div',{type:x.fn?'button':null,class:'se-col',onclick:x.fn},h('b',{},x.v),h('i',{style:'height:'+Math.round(x.v/max*70)+'%'+(x.c?';background:'+x.c:'')}),h('small',{},x.l))))};
 const periodName=()=>range?'du '+day(range[0])+' au '+day(range[1]):mlong(month);

 const monthNav=()=>range?h('div',{class:'se-per'},h('span',{}),h('strong',{},periodName()),h('span',{})):h('div',{class:'se-per'},
  btn('‹',false,()=>{month=shift(month,-1);sel=null;pa=pb=null;load()},{'aria-label':'Mois précédent'}),h('strong',{},mlong(month)),
  btn('›',false,()=>{month=shift(month,1);sel=null;pa=pb=null;load()},{'aria-label':'Mois suivant',disabled:month>=now}));
 const dayKeys=ds=>{const keys=h('div',{class:'se-days'},btn(range?'Tout':'Mois',sel==null,()=>{sel=null;go()}),ds.map(d=>btn(day(d),sel===d,()=>{sel=d;go()})));
  return ds.length>5?h('details',{class:'sp-fold'},h('summary',{},sel?'Dimanche '+day(sel):'Choisir un dimanche'),keys):keys};
 const foot=()=>grid(2,canExport?btn('🖨 PDF',false,()=>{sheet='PDF';paint()}):null,canExport?btn('📥 Excel',false,()=>{sheet='Excel';paint()}):null,
  btn('📅 Période',false,()=>{sheet='period';paint()}),btn('📈 Comparer',false,()=>{cmp=true;unit='d';pa=pb=null;sheet=null;if(range){range=null;load()}else go()}));

 function main(){
  const rows=rowsOf(),ds=datesOf(rows);if(sel&&!ds.includes(sel))sel=null;
  const list=sel?rows.filter(r=>r.service_date===sel):rows,nd=sel?1:ds.length;
  const when=sel?'présents le '+day(sel):'présents en moyenne par dimanche';
  const g=open!=null?G[open]:null,key=g?g[0]:null,s=sum(list,key),q=Math.max(1,nd);
  const out=[monthNav(),dayKeys(ds)];
  if(!ds.length)return [...out,card(h('h3',{},'Aucun effectif reçu'),h('small',{},'Les chiffres apparaissent dès qu’un effectif du dimanche est envoyé.')),foot()];
  if(!g){
   const tot=avg(list,null,nd),mix=avg(list,'MIX',nd);
   out.push(card(h('b',{class:'se-big'},tot),h('small',{},'enfants '+when)),trio(Math.round(s.f/q),Math.round(s.g/q),s.n),
    h('div',{class:'se-g se-g2 se-grow'},G.map(([k,name,bg,col],i)=>{const v=avg(list,k,nd),pc=tot?Math.round(v/tot*100):0;return h('button',{type:'button',class:'se-box',style:'background:'+bg,onclick:()=>{open=i;go()}},h('h3',{},name),ring(pc,col,v),h('small',{},pc+' % des enfants'))})));
   if(mix)out.push(card(h('small',{},'Fusion BBK / SK1, groupe d’origine inconnu : '+mix)));
  }else if(!sel){
   out.push(h('div',{class:'se-box',style:'background:'+g[2]},h('h3',{},g[1]),h('b',{class:'se-big'},avg(list,key,nd)),h('small',{},when)),trio(Math.round(s.f/q),Math.round(s.g/q),s.n),
    h('div',{class:'se-box se-grow'},h('h3',{},'Les dimanches : touchez-en un'),bars(ds.map(d=>({l:day(d),v:sum(rows.filter(r=>r.service_date===d),key).t,fn:()=>{sel=d;go()}})))));
  }else{
   const seen=new Map();for(const k of s.kids)seen.set(k.child_id||k.n+'|'+k.s,k);
   const kids=[...seen.values()].sort((a,b)=>(a.s==='F'?0:1)-(b.s==='F'?0:1)||String(a.n).localeCompare(String(b.n),'fr'));
   out.push(h('div',{class:'se-box',style:'background:'+g[2]},h('h3',{},g[1]+' : '+s.t+' '+when),h('small',{},'👧 '+s.f+' filles · 👦 '+s.g+' garçons · 🆕 '+s.n+(s.n>1?' nouveaux':' nouveau'))),
    h('div',{class:'se-names'},kids.map(k=>h('div',{style:'background:'+(k.s==='F'?'#f8d6e6':'#d6e9fb')},(k.new?'🆕 ':'')+k.n,h('small',{},k.s==='F'?'présente':'présent')))));
   if(s.t>kids.length)out.push(card(h('small',{},(s.t-kids.length)+' présent(s) sans prénom dans l’effectif reçu')));
  }
  out.push(foot());return out;
 }

 function series(){
  if(unit==='d'){const rows=rowsOf();return datesOf(rows).map(d=>({l:day(d),list:rows.filter(r=>r.service_date===d),nd:1}))}
  return [-5,-4,-3,-2,-1,0].map(n=>shift(month,n)).map(m=>{const list=all.filter(r=>r.service_date.startsWith(m));return{l:mshort(m),long:mlong(m),list,nd:datesOf(list).length}}).filter(x=>x.nd);
 }
 function picked(){const L=series();if(L.length<2)return null;if(pa==null||pa>=L.length)pa=L.length-2;if(pb==null||pb>=L.length||pb===pa)pb=pa===L.length-1?L.length-2:L.length-1;return{L,x:L[Math.min(pa,pb)],y:L[Math.max(pa,pb)]}}
 const gap=(a,b)=>b>a?'▲ +'+(b-a):b<a?'▼ -'+(a-b):'=';
 const phrase=(x,y)=>{const d=avg(y.list,null,y.nd)-avg(x.list,null,x.nd),n=Math.abs(d),end=unit==='d'?'le '+y.l+' que le '+x.l:'en '+y.l+' qu’en '+x.l;return (n?n+' enfant'+(n>1?'s':'')+' de '+(d>0?'plus':'moins'):'Autant d’enfants')+' '+end};
 function compare(){
  const head=grid(2,btn('Dimanches',unit==='d',()=>{unit='d';pa=pb=null;go()}),btn('Mois',unit==='m',()=>{unit='m';pa=pb=null;go()}));
  const p=picked();
  if(!p)return [head,monthNav(),card(h('h3',{},unit==='d'?'Il faut deux dimanches':'Il faut deux mois'),h('small',{},'La comparaison apparaît dès que deux '+(unit==='d'?'dimanches':'mois')+' ont des effectifs.'))];
  const {L,x,y}=p,va=avg(x.list,null,x.nd),vb=avg(y.list,null,y.nd),ix=L.indexOf(x),iy=L.indexOf(y);
  const duo=(it,i,col)=>h('button',{type:'button',class:'se-box se-vs',style:'border-color:'+col,onclick:()=>{sheet=i===pa?'A':'B';paint()}},h('h3',{},it.l),h('b',{},avg(it.list,null,it.nd)),h('small',{},'enfants'),h('em',{},'changer ▾'));
  return [head,monthNav(),h('div',{class:'se-duel'},duo(x,ix,'#63379b'),duo(y,iy,'#e5be4a'),h('span',{},gap(va,vb))),h('div',{class:'se-box se-phrase'},phrase(x,y)),
   h('div',{class:'se-box se-grow'},h('h3',{},unit==='d'?'Tous les dimanches':'Les mois (moyenne par dimanche)'),bars(L.map((it,i)=>({l:it.l,v:avg(it.list,null,it.nd),c:i===ix?'#63379b':i===iy?'#e5be4a':'#c9b0ea'})))),
   grid(4,G.map(([k,name,bg])=>{const a=avg(x.list,k,x.nd),b=avg(y.list,k,y.nd);return h('div',{class:'se-box se-kpi',style:'background:'+bg},h('b',{},gap(a,b)),h('small',{},name),h('small',{},a+' → '+b))})),
   canExport?grid(2,btn('🖨 PDF',false,cmpPdf),btn('📥 Excel',false,cmpExcel)):null];
 }
 const cmpRows=()=>{const {x,y}=picked();return [['Groupe',x.long||x.l,y.long||y.l,'Écart'],...[[null,'Tous'],...G.map(g=>[g[0],g[1]])].map(([k,n])=>{const a=avg(x.list,k,x.nd),b=avg(y.list,k,y.nd);return [n,a,b,b-a]})]};
 function cmpPdf(){
  const {L,x,y}=picked(),rows=cmpRows(),w=window.open('','_blank');if(!w){alert('Autorise les fenêtres pour enregistrer en PDF.');return}
  w.document.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Comparaison</title><style>'+PRINT_CSS+'</style></head><body><div class="page">'+printHead('Comparaison des présences',esc(phrase(x,y)))+histSvg(L.map(i=>i.l),L.map(i=>avg(i.list,null,i.nd)),'#a77bd8',v=>String(v))+'<table>'+rows.map((r,i)=>'<tr>'+r.map(c=>i?'<td>'+esc(c)+'</td>':'<th>'+esc(c)+'</th>').join('')+'</tr>').join('')+'</table><p class="foot">Superchurch · document confidentiel</p></div></body></html>');
  w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},500);
 }
 function cmpExcel(){
  const {L}=picked();
  const blob=makeXlsx([{name:'Comparaison',rows:cmpRows(),widths:[14,18,18,9]},{name:unit==='d'?'Dimanches':'Mois',rows:[[unit==='d'?'Dimanche':'Mois','Enfants'],...L.map(i=>[i.long||i.l,avg(i.list,null,i.nd)])],widths:[18,10]}]);
  const a=h('a',{href:URL.createObjectURL(blob),download:'comparaison-'+month+'.xlsx'});document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500);
 }

 function panel(){
  const close=btn('Fermer',false,()=>{sheet=null;paint()});let body;
  if(sheet==='A'||sheet==='B'){const L=series(),cur=sheet==='A'?pa:pb,other=sheet==='A'?pb:pa;body=[h('h3',{},unit==='d'?'Choisir le dimanche':'Choisir le mois'),grid(2,L.map((it,i)=>btn(it.l,i===cur,()=>{if(sheet==='A')pa=i;else pb=i;sheet=null;go()},{disabled:i===other})))]}
  else if(sheet==='period'){
   const set=r=>{range=r;sel=null;open=null;sheet=null;load()};
   const a=h('input',{type:'date',max:today(),value:month+'-01'}),b=h('input',{type:'date',max:today(),value:lastDay(month)<today()?lastDay(month):today()});
   body=[h('h3',{},'Quelle période ?'),grid(2,btn('Ce mois',false,()=>{month=now;set(null)}),btn('3 derniers mois',false,()=>set([shift(now,-2)+'-01',today()])),btn('Cette année',false,()=>set([now.slice(0,4)+'-01-01',today()]))),
    grid(2,h('label',{},'Du',a),h('label',{},'Au',b)),btn('Voir ces dates',false,()=>{if(a.value&&b.value&&a.value<=b.value)set([a.value,b.value])})];
  }else{
   const kind=sheet,name=open!=null?G[open][1]:'Tous les groupes';
   const doc=(label,k)=>btn(label,false,()=>{if(!exp){note.textContent='Préparation en cours, touchez à nouveau dans un instant.';prepare();return}exp.run(kind,k,sel,open!=null?G[open][0]:'all')});
   const note=h('small',{},periodName()+(sel?' · '+day(sel):''));
   body=[h('h3',{},name+' : quel document en '+kind+' ?'),note,grid(2,doc('Résumé avec graphiques','bord'),doc('Fiche de présence',0),doc('Prénoms des enfants',1),doc('À retenir','retenir'))];
  }
  return h('div',{class:'se-sheet'},h('div',{class:'se-panel'},body,close));
 }

 let timer;
 function go(){box.classList.add('off');clearTimeout(timer);timer=setTimeout(()=>{paint();box.classList.remove('off')},130)}
 function paint(){
  title.textContent=cmp?'Comparer':'Statistiques';
  if(err){box.replaceChildren(card(h('h3',{},'Statistiques indisponibles'),btn('Réessayer',false,load)));return}
  if(!all){box.replaceChildren(card(h('small',{},'Chargement…')));return}
  box.replaceChildren(...(cmp?compare():main()).filter(Boolean),...(sheet?[panel()]:[]));
 }
 load();
}
