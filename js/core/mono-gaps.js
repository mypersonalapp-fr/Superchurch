// « Signaler un manque » : un mono de service signale qu'une personne de son service n'est pas arrivée.
// Tous les droits sont vérifiés par Supabase (fonctions my_service_today, report_service_gap, justify_service_gap,
// service_gaps_open, gap_candidates, replace_service_gap, my_open_gap).
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const MOTIFS=[['Maladie','Maladie'],['Imprévu','Imprévu'],['Oubli','J’ai oublié'],['Autre','Autre']];
const nice=v=>String(v??'').toLocaleLowerCase('fr-FR').replace(/(^|[\s\-’'])(\p{L})/gu,(_,a,c)=>a+c.toLocaleUpperCase('fr-FR'));
const hhmm=iso=>new Date(iso).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'}).replace(':','h');
const dayLabel=d=>{const [y,m,j]=String(d).split('-').map(Number);return new Date(y,m-1,j).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})};

export function initGaps({API,KEY,getToken}){
 async function rpc(name,body={}){
  const r=await fetch(API+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()},body:JSON.stringify(body)});
  if(!r.ok){let m='';try{m=(await r.json()).message||''}catch{}throw Error(m||'Erreur')}
  const t=await r.text();return t?JSON.parse(t):null;
 }
 const home=$('monoHome'),view=$('view-planning');
 if(!home||!view)return;
 const back=[...view.children].find(c=>c.classList&&c.classList.contains('mono-back'));
 const homeHost=el('div',null,'gp-host');home.prepend(homeHost);
 const planHost=el('div',null,'gp-host');
 const row=el('div',null,'gp-row');
 if(back){back.before(row);row.append(back);row.after(planHost)}else view.prepend(planHost);
 const reportBtn=el('button',null,'gp-report');reportBtn.type='button';reportBtn.hidden=true;
 reportBtn.append(el('b','Signaler un manque'));row.append(reportBtn);

 // État de l'écran (conservé entre deux rafraîchissements)
 const ui={svc:null,mine:null,list:[],reporting:false,pick:null,notice:'',motif:null,comment:'',replaceFor:null,closeFor:null,closeMotif:'',cands:null,candPick:null,candQ:'',repMotif:'',busy:false,error:''};

 reportBtn.onclick=()=>{ui.reporting=!ui.reporting;ui.pick=null;ui.error='';draw()};

 function tile(title,sub,cls,fn){const b=el('button',null,'tm-tile '+(cls||''));b.type='button';b.append(el('b',title));if(sub)b.append(el('small',sub));if(fn)b.onclick=fn;return b}

 function reportPanel(){
  const box=el('div',null,'gp-card gp-neutral');
  box.append(el('h3','Qui manque à ton service ?'));
  const mates=ui.svc?.mates||[];
  if(!mates.length){box.append(el('p','Tu es seul(e) dans ce service : personne d’autre à signaler.'));return box}
  const g=el('div',null,'tm-grid');
  for(const m of mates){
   const t=tile(nice(m.first_name),m.reported?'Déjà signalé':(m.role==='Responsable'?'Responsable':m.role),(ui.pick===m.id?'sel ':'')+(m.reported?'off':''),()=>{if(m.reported)return;ui.pick=m.id;ui.error='';draw()});
   if(m.reported)t.disabled=true;g.append(t);
  }
  box.append(g);
  const pick=mates.find(m=>m.id===ui.pick);
  const ok=el('button',pick?'Prévenir '+nice(pick.first_name)+' et les responsables':'Choisis la personne','ad-btn primary');ok.type='button';ok.disabled=!pick||ui.busy;
  ok.onclick=async()=>{ui.busy=true;ui.error='';draw();
   try{await rpc('report_service_gap',{p_absent:pick.id});ui.notice='Alerte envoyée : '+nice(pick.first_name)+' et les responsables sont prévenus.';ui.reporting=false;ui.pick=null}
   catch(e){ui.error=/Déjà signalé/.test(e.message)?'Cette personne est déjà signalée.':'Alerte non envoyée. Réessaie.'}
   ui.busy=false;await load(true)};
  box.append(ok);
  if(ui.error)box.append(el('p',ui.error,'ad-msg'));
  return box;
 }

 function justifyCard(){
  const g=ui.mine;if(!g)return null;
  if(g.justified){const c=el('div',null,'gp-card gp-yel');c.append(el('h3','Merci, c’est envoyé'),el('p','Ton absence est signalée aux responsables (motif : '+(MOTIFS.find(x=>x[0]===g.reason)?.[1]||g.reason)+').'));return c}
  const c=el('div',null,'gp-card gp-red');
  c.append(el('h3','On t’attend à ton service'),el('p','Ton équipe ('+g.section+') t’attend ce '+dayLabel(g.date)+'. Dis aux responsables pourquoi tu n’es pas là.'));
  const grid=el('div',null,'tm-grid');
  for(const [v,l] of MOTIFS)grid.append(tile(l,'',ui.motif===v?'sel':'',()=>{ui.motif=v;draw()}));
  c.append(grid);
  const ta=el('textarea',null,'ad-input');ta.rows=2;ta.maxLength=300;ta.placeholder='Un mot pour les responsables (facultatif)';ta.value=ui.comment;ta.oninput=()=>{ui.comment=ta.value};c.append(ta);
  const ok=el('button','Envoyer','ad-btn primary');ok.type='button';ok.disabled=!ui.motif||ui.busy;
  ok.onclick=async()=>{ui.busy=true;ui.error='';draw();
   try{await rpc('justify_service_gap',{p_gap:g.id,p_reason:ui.motif,p_comment:ui.comment});ui.motif=null;ui.comment=''}catch{ui.error='Non envoyé. Réessaie.'}
   ui.busy=false;await load(true)};
  c.append(ok);if(ui.error&&!ui.reporting)c.append(el('p',ui.error,'ad-msg'));
  return c;
 }

 async function openReplace(g){
  ui.replaceFor=g.id;ui.cands=null;ui.candPick=null;ui.candQ='';ui.repMotif='Absence de '+g.absent;ui.error='';draw();
  try{ui.cands=await rpc('gap_candidates',{p_gap:g.id})}catch{ui.cands=[];ui.error='Liste indisponible.'}
  draw();
 }
 function gapCard(g){
  const done=!!(g.replacement||g.closed);const st=done?'gp-ok':(g.justified?'gp-yel':'gp-red');
  const c=el('div',null,'gp-card '+st);
  c.append(el('h3','Manque en '+g.section+' : '+g.absent),el('p',dayLabel(g.date)+' · signalé par '+g.reported_by+' à '+hhmm(g.reported_at)+'.'));
  c.append(el('span',g.replacement?g.replacement+' remplace '+g.absent:(g.closed?'Réglé : pas de remplaçant nécessaire':(g.justified?'Absence signalée':'Absence non justifiée')),'gp-chip'));
  if(g.closed&&g.close_reason)c.append(el('p','Motif : '+g.close_reason));
  if(g.justified){c.append(el('p','Motif : '+(MOTIFS.find(x=>x[0]===g.reason)?.[1]||g.reason)+(g.comment?' — « '+g.comment+' »':'')))}
  if(!done){
   if(ui.closeFor===g.id){
    const box=el('div',null,'gp-sub');box.append(el('h4','Pas besoin de remplaçant pour '+g.absent+' ?'));
    const ta=el('textarea',null,'ad-input');ta.rows=2;ta.maxLength=300;ta.placeholder='Un mot (facultatif)';ta.value=ui.closeMotif;ta.oninput=()=>{ui.closeMotif=ta.value};box.append(ta);
    const ok=el('button','Confirmer : pas de remplaçant','ad-btn primary');ok.type='button';ok.disabled=ui.busy;
    ok.onclick=async()=>{ui.busy=true;ui.error='';draw();try{await rpc('close_service_gap',{p_gap:g.id,p_motif:ui.closeMotif});ui.closeFor=null;ui.closeMotif=''}catch{ui.error='Non enregistré. Réessaie.'}ui.busy=false;await load(true)};
    const no=el('button','Annuler','ad-btn ghost');no.type='button';no.onclick=()=>{ui.closeFor=null;draw()};
    box.append(ok,no);if(ui.error)box.append(el('p',ui.error,'ad-msg'));c.append(box);
   }
   else if(ui.replaceFor!==g.id){const b=el('button','Remplacer '+g.absent,'ad-btn primary');b.type='button';b.onclick=()=>{ui.closeFor=null;openReplace(g)};c.append(b);const n=el('button','Pas besoin de remplaçant','ad-btn');n.type='button';n.onclick=()=>{ui.closeFor=g.id;ui.error='';draw()};c.append(n)}
   else{
    const box=el('div',null,'gp-sub');box.append(el('h4','Qui le remplace ?'));
    const q=el('input',null,'ad-input');q.type='search';q.placeholder='Chercher un prénom';q.value=ui.candQ;q.oninput=()=>{ui.candQ=q.value;drawCands()};box.append(q);
    const gridHost=el('div',null,'gp-cands');box.append(gridHost);
    function drawCands(){
     gridHost.replaceChildren();
     if(!ui.cands){gridHost.append(el('p','Chargement…'));return}
     const k=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
     const list=ui.cands.filter(x=>k(x.first_name).includes(k(ui.candQ)));
     const grid=el('div',null,'tm-grid');
     for(const m of list)grid.append(tile(m.first_name,m.group,ui.candPick===m.id?'sel':'',()=>{ui.candPick=m.id;draw()}));
     if(!list.length)gridHost.append(el('p','Personne ne correspond.'));else gridHost.append(grid);
    }
    drawCands();
    box.append(el('h4','Motif du changement'));
    const ta=el('textarea',null,'ad-input');ta.rows=2;ta.maxLength=300;ta.value=ui.repMotif;ta.oninput=()=>{ui.repMotif=ta.value;ok.disabled=!ui.candPick||ui.repMotif.trim().length<3||ui.busy};box.append(ta);
    const ok=el('button','Valider le remplacement','ad-btn primary');ok.type='button';ok.disabled=!ui.candPick||ui.repMotif.trim().length<3||ui.busy;
    ok.onclick=async()=>{ui.busy=true;ui.error='';draw();
     try{await rpc('replace_service_gap',{p_gap:g.id,p_replacement:ui.candPick,p_motif:ui.repMotif});ui.replaceFor=null;ui.cands=null;ui.candPick=null}
     catch(e){ui.error=/Déjà de service/.test(e.message)?'Cette personne est déjà de service ce jour.':'Remplacement non enregistré. Réessaie.'}
     ui.busy=false;await load(true)};
    const cancel=el('button','Annuler','ad-btn ghost');cancel.type='button';cancel.onclick=()=>{ui.replaceFor=null;draw()};
    box.append(ok,cancel);if(ui.error)box.append(el('p',ui.error,'ad-msg'));
    c.append(box);
   }
  }
  return c;
 }

 function fill(host,withReport){
  host.replaceChildren();
  const j=justifyCard();if(j)host.append(j);
  for(const g of ui.list)host.append(gapCard(g));
  if(withReport){
   if(ui.notice&&!ui.reporting){const n=el('div',null,'gp-card gp-ok');n.append(el('h3','Alerte envoyée'),el('p',ui.notice));host.append(n)}
   if(ui.reporting&&ui.svc)host.append(reportPanel());
  }
 }
 function draw(){
  reportBtn.hidden=!ui.svc;
  reportBtn.classList.toggle('on',ui.reporting);
  fill(planHost,true);
  // Accueil : seulement ce qui demande une réponse ou une décision (pas le formulaire de signalement)
  homeHost.replaceChildren();
  const j=justifyCard();if(j&&!ui.mine.justified)homeHost.append(j);
  for(const g of ui.list.filter(x=>!x.replacement&&!x.closed)){
   const c=el('div',null,'gp-card '+(g.justified?'gp-yel':'gp-red'));
   c.append(el('h3','Manque en '+g.section+' : '+g.absent),el('p',g.justified?'Absence signalée. Un remplaçant est à décider.':'Absence non justifiée. Un remplaçant est à décider.'));
   const b=el('button','Ouvrir dans le calendrier','ad-btn');b.type='button';b.onclick=()=>document.querySelector('.mono-tile[data-open=planning]')?.click();c.append(b);homeHost.append(c);
  }
 }

 let loading=false;
 async function load(force){
  if(loading)return;
  const busyInput=!force&&(planHost.contains(document.activeElement)||homeHost.contains(document.activeElement))&&/^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName);
  if(busyInput)return;
  loading=true;
  try{
   const [svc,mine,list]=await Promise.all([rpc('my_service_today').catch(()=>null),rpc('my_open_gap').catch(()=>null),rpc('service_gaps_open').catch(()=>[])]);
   ui.svc=svc;ui.mine=mine;ui.list=Array.isArray(list)?list:[];
   if(!ui.svc)ui.reporting=false;
  }finally{loading=false}
  draw();
 }
 load(true);
 setInterval(()=>{if(!document.hidden)load(false)},30000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)load(false)});
}
