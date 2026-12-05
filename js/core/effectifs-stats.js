// Statistiques et export des effectifs du dimanche (admin et direction du département, droits vérifiés par Supabase).
function h(tag,attrs,...kids){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e[k]=v;else if(k==='checked'){e.checked=!!v}else if(v!==false&&v!=null)e.setAttribute(k,v===true?'':v)}for(const c of kids.flat())if(c!=null)e.append(c.nodeType?c:document.createTextNode(c));return e}

 const csvCell=v=>{v=String(v??'');return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
 function download(name,lines){const blob=new Blob(['﻿'+lines.map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
 const dfr=d=>d.split('-').reverse().join('/');
 const sexe=x=>x==='F'?'Fille':'Garçon';
 // ---------- Statistiques d'effectif ----------
 const SEC={BABIES:'BabyKidz','BABIES/SK1':'BabyKidz / SK1',SK1:'SuperKids 1',SK2:'SuperKids 2',CHAMPIONS:'Champions','SK2/CHAMPIONS':'SK2 / Champions',TOPTEENS:'TopTeens'};
 const COL={BABIES:'#FCEBB6','BABIES/SK1':'#FCEBB6',SK1:'#D6E9FB',SK2:'#DDEFC6',CHAMPIONS:'#E9F3CF','SK2/CHAMPIONS':'#DDEFC6',TOPTEENS:'#F8D6E6'};
 const dlong=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
 export async function renderEffectifs(rep,{API,KEY,getToken}){
  let incTest=true,rows=null,exp=[];
  const head=()=>h('h3',{},'Effectifs du dimanche');
  rep.replaceChildren(head(),h('p',{class:'ad-hint'},'Chargement…'));
  const A={headers:{apikey:KEY,Authorization:'Bearer '+getToken()}};
  try{
   const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
   const [a,b]=await Promise.all([fetch(API+'/rest/v1/sunday_reports?select=service_date,slot,section,group_code,present_count,girls,boys,kids,status,comment,is_test,submitted_at&order=service_date.desc&limit=400',A),fetch(API+'/rest/v1/planning_services?select=service_date,slot,section&counter=eq.true&service_date=lte.'+today,A)]);
   if(!a.ok)throw Error();rows=await a.json();exp=b.ok?await b.json():[];
  }catch{rep.replaceChildren(head(),h('p',{class:'ad-hint'},'Statistiques indisponibles.'));return}
  const draw=()=>{
   const R=rows.filter(x=>incTest||!x.is_test);
   const kids=[];
   const tg=h('label',{class:'ad-check'},h('input',{type:'checkbox',checked:incTest,onchange:e=>{incTest=e.target.checked;draw()}}),' Inclure les essais 🧪');
   const ex1=h('button',{type:'button',class:'ad-btn',onclick:()=>download('effectifs-bilans.csv',[['Date','Créneau','Équipe','Présents','Filles','Garçons','Statut','Commentaire','Essai','Transmis le'],...R.slice().sort((x,y)=>x.service_date.localeCompare(y.service_date)).map(x=>[dfr(x.service_date),x.slot==='afternoon'?'Après-midi':'Matin',SEC[x.section]||x.section,x.present_count,x.girls,x.boys,x.status,x.comment||'',x.is_test?'oui':'non',x.submitted_at?new Date(x.submitted_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris'}):''])])},'📥 Exporter les bilans (Excel)');
   const ex2=h('button',{type:'button',class:'ad-btn',onclick:()=>download('effectifs-enfants.csv',[['Date','Équipe','Prénom','Sexe','Essai'],...R.slice().sort((x,y)=>x.service_date.localeCompare(y.service_date)).flatMap(x=>(x.kids||[]).map(k=>[dfr(x.service_date),SEC[x.section]||x.section,k.n,sexe(k.s),x.is_test?'oui':'non']))])},'📥 Exporter le détail des enfants (Excel)');
   rep.replaceChildren(head(),tg,ex1,ex2);
   if(!R.length){rep.append(h('p',{class:'ad-hint'},'Aucun bilan transmis pour l’instant.'));return}
   const dates=[...new Set(R.map(x=>x.service_date))].sort();
   const tot=R.reduce((a,x)=>a+x.present_count,0),f=R.reduce((a,x)=>a+x.girls,0),g=R.reduce((a,x)=>a+x.boys,0);
   const per=dates.map(d=>{const l=R.filter(x=>x.service_date===d);return{d,n:l.reduce((a,x)=>a+x.present_count,0),f:l.reduce((a,x)=>a+x.girls,0),g:l.reduce((a,x)=>a+x.boys,0)}});
   const avg=Math.round(tot/dates.length*10)/10,best=per.reduce((m,x)=>x.n>m.n?x:m,per[0]);
   const kpi=(v,l)=>h('div',{class:'ad-kpi'},h('strong',{},String(v)),h('small',{},l));
   rep.append(h('div',{class:'ad-kpis'},kpi(tot,'enfants comptés'),kpi(dates.length,dates.length>1?'dimanches':'dimanche'),kpi(avg,'moyenne / dimanche'),kpi(best.n,'record ('+dlong(best.d)+')')));
   // Filles / garçons
   const pf=tot?Math.round(f/tot*100):0;
   rep.append(h('h4',{},'Filles / garçons'),h('div',{style:'display:flex;height:22px;border-radius:11px;overflow:hidden;width:100%'},h('span',{style:'width:'+pf+'%;background:#B04CC4'}),h('span',{style:'width:'+(100-pf)+'%;background:#6E9BD6'})),h('p',{class:'ad-hint'},f+' filles ('+pf+' %) · '+g+' garçons ('+(100-pf)+' %)'));
   // Évolution par dimanche
   const mx=Math.max(1,...per.map(x=>x.n));
   rep.append(h('h4',{},'Évolution'));
   for(const x of per.slice(-8))rep.append(h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},dlong(x.d)),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:'+Math.round(x.n/mx*100)+'%;background:#B04CC4'})),h('span',{class:'ad-bar-n'},String(x.n))));
   // Par équipe (moyenne par dimanche)
   const secs=[...new Set(R.map(x=>x.section))];
   const avgs=secs.map(sc=>{const l=R.filter(x=>x.section===sc);return{sc,avg:l.reduce((a,x)=>a+x.present_count,0)/l.length,n:l.length,f:l.reduce((a,x)=>a+x.girls,0),g:l.reduce((a,x)=>a+x.boys,0)}}).sort((a,b)=>b.avg-a.avg);
   const m2=Math.max(1,...avgs.map(x=>x.avg));
   rep.append(h('h4',{},'Par équipe (moyenne par dimanche)'));
   for(const x of avgs)rep.append(h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},SEC[x.sc]||x.sc),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:'+Math.round(x.avg/m2*100)+'%;background:'+(COL[x.sc]||'#ddd')})),h('span',{class:'ad-bar-n'},String(Math.round(x.avg*10)/10))));
   rep.append(h('p',{class:'ad-hint'},avgs.map(x=>(SEC[x.sc]||x.sc)+' : '+x.f+' F · '+x.g+' G').join(' — ')));
   // Suivi des transmissions (vrais bilans uniquement)
   const real=rows.filter(x=>!x.is_test),expN=exp.length,done=exp.filter(e=>real.some(x=>x.service_date===e.service_date&&x.slot===e.slot&&x.section===e.section)).length;
   const late=real.filter(x=>x.submitted_at&&new Date(x.submitted_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})>x.service_date).length;
   rep.append(h('h4',{},'Suivi des bilans'),h('p',{class:'ad-hint'},expN?(done+' / '+expN+' bilans reçus pour les effectifs désignés ('+Math.round(done/expN*100)+' %)'+(late?' · '+late+' transmis le lundi':'')+(expN-done?' · '+(expN-done)+' manquant(s)':'')):'Aucun effectif désigné et passé pour le moment.'));
   // Bilan du mois : seulement quand le dernier jour du mois est atteint
   const todayP=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
   const lastDay=ym=>{const [y,m]=ym.split('-').map(Number);return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)};
   const months=[...new Set(R.map(x=>x.service_date.slice(0,7)))].sort().reverse();
   const done_m=months.find(m=>todayP>=lastDay(m));
   if(done_m){
    const MR=R.filter(x=>x.service_date.startsWith(done_m));
    const nm=new Date(done_m+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
    rep.append(h('h4',{},'Bilan de '+nm+' · enfants les plus réguliers'));
    const secDates=new Map();for(const x of MR){if(!secDates.has(x.section))secDates.set(x.section,new Set());secDates.get(x.section).add(x.service_date)}
    const cnt=new Map();for(const x of MR)for(const k of (x.kids||[])){const key=x.section+'|'+k.n.toLowerCase()+'|'+k.s;const o=cnt.get(key)||{n:k.n,s:k.s,sec:x.section,c:0};o.c++;cnt.set(key,o)}
    const all=[...cnt.values()].map(o=>({...o,t:secDates.get(o.sec).size}));
    const always=all.filter(o=>o.t>=2&&o.c===o.t).sort((a,b)=>a.sec.localeCompare(b.sec)||a.n.localeCompare(b.n,'fr'));
    if(always.length){rep.append(h('p',{class:'ad-hint'},'🏅 Toujours présents ce mois-ci :'));for(const o of always)rep.append(h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},o.n+' ('+o.s+') · '+(SEC[o.sec]||o.sec)),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:100%;background:'+(COL[o.sec]||'#B04CC4')})),h('span',{class:'ad-bar-n'},o.c+'/'+o.t)))}
    else rep.append(h('p',{class:'ad-hint'},'Aucun enfant présent à tous les dimanches de ce mois.'));
    const near=all.filter(o=>o.t>=2&&o.c<o.t&&o.c/o.t>=0.75).sort((a,b)=>b.c/b.t-a.c/a.t||a.n.localeCompare(b.n,'fr')).slice(0,8);
    if(near.length)rep.append(h('p',{class:'ad-hint'},'Presque toujours : '+near.map(o=>o.n+' '+o.c+'/'+o.t).join(' · ')));
    rep.append(h('p',{class:'ad-hint'},'Enfants différents vus dans le mois : '+all.length));
   }else rep.append(h('h4',{},'Bilan du mois'),h('p',{class:'ad-hint'},'🔒 Disponible le dernier jour du mois : enfants les plus réguliers, toujours présents.'));
   // Alertes
   const bad=R.filter(x=>x.status==='Compliqué');
   rep.append(h('h4',{},'Dimanches compliqués : '+bad.length));
   for(const x of bad.slice(0,6))rep.append(h('p',{class:'ad-hint'},'⚠️ '+(x.is_test?'🧪 ':'')+dlong(x.service_date)+' · '+(SEC[x.section]||x.section)+' : '+x.comment));
  };
  draw();
 }

