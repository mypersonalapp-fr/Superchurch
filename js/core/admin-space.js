// Espace Administration : rubriques courtes (accueil, membres, fiche, ajout, annuaire, responsables, statistiques).
// Les droits sont contrôlés par Supabase ; cette page ne fait qu'afficher et appeler les fonctions serveur.
const GROUPS=[['BBZ','BabyKidz','#ffe59c'],['SK1','SuperKids 1','#cce5ff'],['SK2/CK','SuperKids 2 / Champions','#d9efbf'],['TTF/TTG','TopTeens','#f8cfe4'],['Superchurch','Direction','#e8d8fb']];
const OTHER=['Autres','#e9e4ef'];
const groupInfo=c=>GROUPS.find(g=>g[0]===c)||[c,OTHER[0],OTHER[1]];
const ROLES=['Responsable','Moniteur','Aide','Formation','Administrateur'];
const ALL_GROUPS=['BBZ','SK1','SK2/CK','TTF/TTG','Superchurch','Formation','Administration'];
const $=id=>document.getElementById(id);
const nice=v=>String(v??'').toLocaleLowerCase('fr-FR').replace(/(^|[\s\-’'])(\p{L})/gu,(_,a,c)=>a+c.toLocaleUpperCase('fr-FR'));
const key=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
function h(tag,attrs,...kids){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e[k]=v;else if(v!==false&&v!=null)e.setAttribute(k,v===true?'':v)}for(const c of kids.flat())if(c!=null)e.append(c.nodeType?c:document.createTextNode(c));return e}
const fullName=m=>[m.first_name,m.last_name].filter(Boolean).map(nice).join(' ');
const initials=m=>(nice(m.first_name)[0]||'')+(nice(m.last_name)[0]||'');
const isActive=m=>m.account_status==='Actif';
const reason=m=>({'Activation en attente':'Invitation envoyée','Non invité':'Non invité','Adresse manquante':'E-mail manquant','Désactivé':'Fiche désactivée'}[m.account_status]||'');
function badge(m){const on=isActive(m);return h('span',{class:'ad-badge '+(on?'on':'off')},on?'● Actif':'● Inactif')}
function avatar(m){const [,,c]=groupInfo(m.group_code);const a=h('span',{class:'ad-avatar',style:'background:'+c},initials(m));return a}

export function initAdmin({API,KEY,getToken}){
 let dir=[],view='home',param=null,filters={q:'',group:'all',status:'all',shown:12},openGroup=null,flash='';
 async function call(path,method='GET',body){
  const r=await fetch(API+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()},...(body?{body:JSON.stringify(body)}:{})});
  const raw=await r.text();let data=null;try{data=raw?JSON.parse(raw):null}catch{}
  if(!r.ok)throw Error(data?.message||data?.error||('Erreur '+r.status));
  return data;
 }
 async function load(){dir=await call('/rest/v1/rpc/admin_member_list','POST',{})}
 const root=()=>$('adView');
 const titles={home:'Administration',members:'Membres',fiche:'Fiche membre',add:'Ajouter un membre',annuaire:'Annuaire',leaders:'Responsables',stats:'Statistiques'};
 function go(v,p=null,msg=''){view=v;param=p;flash=msg;render();window.scrollTo(0,0)}
 function render(){
  $('adTitle').textContent=titles[view]||'Administration';
  $('adBack').hidden=view==='home';
  $('adStatus').textContent=flash;$('adStatus').hidden=!flash;
  const r=root();r.replaceChildren();
  ({home:renderHome,members:renderMembers,fiche:renderFiche,add:renderAdd,annuaire:renderAnnuaire,leaders:renderLeaders,stats:renderStats}[view]||renderHome)(r);
 }
 $('adBack').onclick=()=>go(view==='fiche'?'members':'home');

 // ---------- Accueil ----------
 function renderHome(r){
  const pending=dir.filter(m=>m.account_status==='Activation en attente').length;
  const counters=[['👥','Membres',dir.length,()=>go('members')],['✉️','En attente',pending,()=>{filters={q:'',group:'all',status:'pending',shown:12};go('members')}],['▱','Groupes',new Set(dir.filter(m=>m.active&&GROUPS.some(g=>g[0]===m.group_code&&g[0]!=='Superchurch')).map(m=>m.group_code)).size,()=>go('annuaire')],['⛨','Responsables',dir.filter(m=>m.active&&m.role==='Responsable').length,()=>go('leaders')]];
  r.append(h('div',{class:'ad-counters'},counters.map(([i,l,n,f])=>h('button',{type:'button',class:'ad-counter',onclick:f},h('span',{class:'ad-ico'},i),h('small',{},l),h('strong',{},String(n))))));
  const tiles=[['👥','Membres','Fiches, modifier, inviter','members','t1'],['➕','Ajouter','Nouveau membre','add','t2'],['📖','Annuaire','Par groupe','annuaire','t3'],['⛨','Responsables','Rôles importants','leaders','t4'],['📊','Statistiques','Comptes et groupes','stats','t5']];
  const grid=h('div',{class:'ad-tiles'},tiles.map(([i,t,s,v,c])=>h('button',{type:'button',class:'ad-tile '+c,onclick:()=>{if(v==='members')filters={q:'',group:'all',status:'all',shown:12};go(v)}},h('span',{class:'ad-ico'},i),h('strong',{},t),h('small',{},s),h('span',{class:'ad-chev'},'›'))));
  grid.append(h('a',{class:'ad-tile t6',href:'planning-atelier.html'},h('span',{class:'ad-ico'},'📅'),h('strong',{},'Planning Studio'),h('small',{},'Importer · Créer · Publier'),h('span',{class:'ad-chev'},'›')));
  r.append(grid);
 }

 // ---------- Membres ----------
 function renderMembers(r){
  const search=h('input',{type:'search',class:'ad-input',placeholder:'Rechercher un nom, un groupe…','aria-label':'Rechercher un membre',value:filters.q});
  const sel=h('select',{class:'ad-input','aria-label':'Filtrer par groupe'},h('option',{value:'all'},'Tous les groupes'),GROUPS.map(g=>h('option',{value:g[0]},g[1])),h('option',{value:'other'},'Autres'));
  sel.value=filters.group;
  const chips=h('div',{class:'ad-chips'});
  const list=h('div',{class:'ad-list'});
  const count=h('p',{class:'ad-count'});
  const inGroup=m=>filters.group==='all'||(filters.group==='other'?!GROUPS.some(g=>g[0]===m.group_code):m.group_code===filters.group);
  const st={all:()=>true,on:isActive,off:m=>!isActive(m),pending:m=>m.account_status==='Activation en attente'};
  function paint(){
   const base=dir.filter(m=>inGroup(m)&&key([m.first_name,m.last_name,m.group_code,groupInfo(m.group_code)[1],m.role].join(' ')).includes(key(filters.q.trim())));
   const defs=[['all','Tous'],['on','Actifs'],['off','Inactifs'],['pending','En attente']];
   chips.replaceChildren(...defs.map(([k,l])=>h('button',{type:'button',class:'ad-chip'+(filters.status===k?' sel':''),onclick:()=>{filters.status=k;filters.shown=12;paint()}},l+' '+base.filter(st[k]).length)));
   const rows=base.filter(st[filters.status]);
   list.replaceChildren(...rows.slice(0,filters.shown).map(m=>h('button',{type:'button',class:'ad-row',onclick:()=>go('fiche',m.id)},avatar(m),h('span',{class:'ad-main'},h('strong',{},fullName(m)),h('small',{},groupInfo(m.group_code)[1]+' · '+m.role)),badge(m))));
   if(!rows.length)list.append(h('p',{class:'ad-empty'},'Aucun membre trouvé.'));
   if(rows.length>filters.shown)list.append(h('button',{type:'button',class:'ad-more',onclick:()=>{filters.shown+=12;paint()}},'Voir plus ('+(rows.length-filters.shown)+')'));
   count.textContent=rows.length+' membre'+(rows.length>1?'s':'');
  }
  search.oninput=()=>{filters.q=search.value;filters.shown=12;paint()};
  sel.onchange=()=>{filters.group=sel.value;filters.shown=12;paint()};
  r.append(h('div',{class:'ad-bar'},search,sel),chips,count,list);paint();
 }

 // ---------- Fiche ----------
 function renderFiche(r){
  const m=dir.find(x=>x.id===param);if(!m){r.append(h('p',{},'Fiche introuvable.'));return}
  const protectedRole=m.is_admin||!!m.department_position||m.role==='Administrateur';
  r.append(h('div',{class:'ad-fiche-head'},avatar(m),h('div',{},h('h3',{},fullName(m)),h('p',{},groupInfo(m.group_code)[1]+' · '+m.role)),badge(m)));
  if(!isActive(m))r.append(h('p',{class:'ad-note off'},'Compte non créé : '+(reason(m)||'inactif')+'.'));
  const contact=h('p',{class:'ad-contact'});
  if(m.phone)contact.append(h('a',{href:'tel:'+m.phone.replace(/[^+0-9]/g,'')},'📞 '+m.phone),' ');
  if(m.email)contact.append(h('a',{href:'mailto:'+m.email},'✉️ '+m.email));
  if(!m.phone&&!m.email)contact.textContent='Aucune coordonnée enregistrée.';
  r.append(contact);
  // Invitation, directement dans la fiche
  const canInvite=m.active&&!m.is_admin&&m.role!=='Formation'&&(!m.linked||m.account_status==='Activation en attente');
  if(canInvite){
   const box=h('div',{class:'ad-invite'});
   if(!m.email)box.append(h('p',{},'Ajoute une adresse e-mail ci-dessous pour pouvoir envoyer l’invitation.'));
   else{
    const resend=m.linked,out=h('p',{class:'ad-msg',role:'status'});
    const btn=h('button',{type:'button',class:'ad-btn'},resend?'↻ Relancer l’invitation':'✉️ Envoyer l’invitation');
    btn.onclick=()=>{
     box.replaceChildren(h('p',{},(resend?'Relancer ':'Inviter ')+nice(m.first_name)+' à '+m.email+' ?'),h('div',{class:'ad-two'},
      h('button',{type:'button',class:'ad-btn',onclick:()=>send(resend,m,box)},'Oui, envoyer'),h('button',{type:'button',class:'ad-btn ghost',onclick:()=>render()},'Annuler')));
    };
    box.append(btn,out,h('small',{},'Elle reçoit un lien par e-mail pour créer son espace.'));
   }
   r.append(box);
  }
  // Modification
  const f={};const field=(k,label,type,val,opts)=>{const el=opts?h('select',{class:'ad-input'},opts.map(o=>h('option',{value:o},o))):h('input',{class:'ad-input',type});if(!opts)el.value=val??'';else el.value=val;f[k]=el;return h('label',{class:'ad-field'},label,el)};
  const form=h('form',{class:'ad-form'},
   field('first_name','Prénom','text',nice(m.first_name)),field('last_name','Nom','text',nice(m.last_name)),
   field('phone','Téléphone','tel',m.phone),field('email','E-mail','email',m.email),
   field('group_code','Groupe',null,m.group_code,ALL_GROUPS),field('role','Fonction',null,m.role,ROLES));
  f.first_name.required=true;f.email.disabled=!!m.linked;f.group_code.disabled=protectedRole;f.role.disabled=protectedRole;
  const act=h('input',{type:'checkbox'});act.checked=!!m.active;act.disabled=m.is_admin||m.role==='Administrateur';
  form.append(h('label',{class:'ad-check'},act,' Fiche active'));
  if(m.linked)form.append(h('p',{class:'ad-hint'},'L’adresse de connexion ne se change pas ici (compte déjà créé).'));
  if(protectedRole)form.append(h('p',{class:'ad-hint'},'Affectation protégée (direction ou administration).'));
  const out=h('p',{class:'ad-msg',role:'status'});const save=h('button',{type:'submit',class:'ad-btn primary'},'Enregistrer la fiche');
  form.append(save,out);
  form.onsubmit=async e=>{
   e.preventDefault();const changes={};
   for(const [k,el] of Object.entries(f)){if(el.disabled)continue;const v=el.value.trim();const o=['first_name','last_name'].includes(k)?nice(m[k]):(m[k]??'');if(v!==o)changes[k]=v}
   if(!act.disabled&&act.checked!==m.active)changes.active=act.checked;
   if(!Object.keys(changes).length){out.textContent='Aucun changement à enregistrer.';return}
   save.disabled=true;out.textContent='Enregistrement…';
   try{await call('/rest/v1/rpc/admin_edit_member','POST',{target_id:m.id,changes});await load();go('fiche',m.id,'✓ Fiche enregistrée.')}
   catch(err){out.textContent='Non enregistré : '+err.message}finally{save.disabled=false}
  };
  r.append(h('details',{class:'ad-edit',open:true},h('summary',{},'✎ Modifier la fiche'),form));
 }
 async function send(resend,m,box){
  box.replaceChildren(h('p',{role:'status'},'Envoi en cours…'));
  try{
   const r=await fetch(API+'/functions/v1/invite-member',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+getToken(),'Content-Type':'application/json'},body:JSON.stringify({member_id:m.id,action:resend?'resend':'invite'})});
   const res=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(res.message||'Envoi impossible');
   await load();go('fiche',m.id,'✓ '+(res.message||'Invitation envoyée.'));
  }catch(err){box.replaceChildren(h('p',{class:'ad-msg'},'Non envoyé : '+err.message),h('button',{type:'button',class:'ad-btn ghost',onclick:()=>render()},'Fermer'))}
 }

 // ---------- Ajouter ----------
 function renderAdd(r){
  const f={};const field=(k,label,type,opts,extra={})=>{const el=opts?h('select',{class:'ad-input'},h('option',{value:''},'Choisir'),opts.map(o=>h('option',{value:o},o))):h('input',{class:'ad-input',type,...extra});f[k]=el;return h('label',{class:'ad-field'},label,el)};
  const out=h('p',{class:'ad-msg',role:'status'});
  const form=h('form',{class:'ad-form'},field('first_name','Prénom','text',null,{required:true,maxlength:100}),field('last_name','Nom','text',null,{required:true,maxlength:100}),field('phone','Téléphone','tel',null,{maxlength:30}),field('email','E-mail','email',null,{maxlength:254,autocapitalize:'none'}),field('group_code','Groupe',null,['BBZ','SK1','SK2/CK','TTF/TTG']),field('role','Fonction',null,['Responsable','Moniteur','Aide']));
  f.group_code.required=true;f.role.required=true;
  f.first_name.oninput=()=>{f.first_name.value=nice(f.first_name.value)};f.last_name.oninput=()=>{f.last_name.value=nice(f.last_name.value)};
  const save=h('button',{type:'submit',class:'ad-btn primary'},'Enregistrer le membre');
  form.append(save,out,h('p',{class:'ad-hint'},'Il apparaît aussitôt dans son groupe. L’invitation s’envoie ensuite depuis sa fiche.'));
  form.onsubmit=async e=>{
   e.preventDefault();save.disabled=true;out.textContent='Enregistrement…';
   const data={first_name:f.first_name.value.trim(),last_name:f.last_name.value.trim(),phone:f.phone.value.trim()||null,email:f.email.value.trim().toLowerCase()||null,group_code:f.group_code.value,role:f.role.value};
   try{
    await call('/rest/v1/members','POST',data);await load();
    const created=dir.find(m=>key(m.first_name)===key(data.first_name)&&key(m.last_name)===key(data.last_name)&&m.group_code===data.group_code);
    r.replaceChildren(h('div',{class:'ad-done'},h('div',{class:'ad-big'},'✓'),h('h3',{},nice(data.first_name)+' '+nice(data.last_name)+' ajouté(e)'),h('p',{},'Groupe : '+groupInfo(data.group_code)[1]+' · '+data.role),
     h('p',{},data.email?'Prochaine étape : envoyer l’invitation pour qu’elle crée son espace.':'Ajoute son e-mail dans la fiche pour pouvoir l’inviter.'),
     created?h('button',{type:'button',class:'ad-btn primary',onclick:()=>go('fiche',created.id)},data.email?'✉️ Ouvrir la fiche et inviter':'Ouvrir la fiche'):null,
     h('button',{type:'button',class:'ad-btn ghost',onclick:()=>go('add')},'Ajouter un autre membre')));
   }catch(err){out.textContent='Non enregistré : '+err.message;save.disabled=false}
  };
  r.append(form);
 }

 // ---------- Annuaire ----------
 function renderAnnuaire(r){
  const groups=[...GROUPS.map(g=>g[0]),'__other'];
  const search=h('input',{type:'search',class:'ad-input',placeholder:'Rechercher un membre…','aria-label':'Rechercher dans l’annuaire'});
  const box=h('div',{class:'ad-acc'});
  function paint(){
   const q=key(search.value.trim());box.replaceChildren();
   for(const g of groups){
    const info=g==='__other'?['__other',OTHER[0],OTHER[1]]:groupInfo(g);
    const members=dir.filter(m=>(g==='__other'?!GROUPS.some(x=>x[0]===m.group_code):m.group_code===g)&&m.active&&key([m.first_name,m.last_name].join(' ')).includes(q)).sort((a,b)=>(b.role==='Responsable')-(a.role==='Responsable')||a.first_name.localeCompare(b.first_name,'fr'));
    if(!members.length)continue;
    const open=q?true:openGroup===g;
    const head=h('button',{type:'button',class:'ad-acc-head','aria-expanded':String(open),style:'background:'+info[2],onclick:()=>{openGroup=openGroup===g?null:g;paint()}},h('strong',{},info[1]),h('span',{class:'ad-pill'},String(members.length)),h('span',{},open?'⌃':'⌄'));
    const card=h('section',{class:'ad-acc-item'},head);
    if(open)card.append(h('div',{class:'ad-acc-body'},members.map(m=>h('div',{class:'ad-person'},avatar(m),h('button',{type:'button',class:'ad-linkname',onclick:()=>go('fiche',m.id)},h('strong',{},fullName(m)),h('small',{},(m.role==='Responsable'?'👩‍⚖️ Responsable':m.role==='Aide'?'🟣 Aide':m.role))),
      h('span',{class:'ad-quick'},m.phone?h('a',{href:'tel:'+m.phone.replace(/[^+0-9]/g,''),'aria-label':'Appeler '+nice(m.first_name)},'📞'):null,m.email?h('a',{href:'mailto:'+m.email,'aria-label':'Écrire à '+nice(m.first_name)},'✉️'):null)))));
    box.append(card);
   }
   if(!box.children.length)box.append(h('p',{class:'ad-empty'},'Aucun membre trouvé.'));
  }
  search.oninput=paint;r.append(search,box);paint();
 }

 // ---------- Responsables ----------
 function renderLeaders(r){
  const important=dir.filter(m=>m.active&&(m.role==='Responsable'||m.role==='Administrateur'||m.is_admin||m.department_position)).sort((a,b)=>(!!b.department_position-!!a.department_position)||groupInfo(a.group_code)[1].localeCompare(groupInfo(b.group_code)[1],'fr')||a.first_name.localeCompare(b.first_name,'fr'));
  r.append(h('p',{class:'ad-count'},important.length+' personnes avec un rôle important'));
  r.append(h('div',{class:'ad-list'},important.map(m=>{
   const tags=[];
   if(m.department_position==='head')tags.push(['Resp. du département','t']);
   if(m.department_position==='deputy')tags.push(['Adjointe','t']);
   if(m.is_admin||m.role==='Administrateur')tags.push(['Admin','a']);
   if(m.role==='Responsable'&&!m.department_position)tags.push(['Responsable','r']);
   if(m.can_view_stats||m.is_admin||m.department_position==='head')tags.push(['Stats','s']);
   if(m.can_export||m.is_admin||m.department_position==='head')tags.push(['Export','s']);
   return h('button',{type:'button',class:'ad-row tall',onclick:()=>go('fiche',m.id)},avatar(m),h('span',{class:'ad-main'},h('strong',{},fullName(m)),h('small',{},groupInfo(m.group_code)[1]),h('span',{class:'ad-tags'},tags.map(([t,c])=>h('span',{class:'ad-tag '+c},t)))),badge(m));
  })));
 }

 // ---------- Statistiques ----------
 function renderStats(r){
  const total=dir.length,actifs=dir.filter(isActive).length,inactifs=total-actifs,pending=dir.filter(m=>m.account_status==='Activation en attente').length;
  const pct=total?Math.round(actifs/total*100):0;const C=2*Math.PI*42;
  const svgNS='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(svgNS,'svg');svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('class','ad-donut');svg.setAttribute('role','img');svg.setAttribute('aria-label',pct+' % de comptes actifs');
  const circ=(cls,dash)=>{const c=document.createElementNS(svgNS,'circle');c.setAttribute('cx','50');c.setAttribute('cy','50');c.setAttribute('r','42');c.setAttribute('fill','none');c.setAttribute('stroke-width','12');c.setAttribute('class',cls);if(dash!=null){c.setAttribute('stroke-dasharray',dash+' '+C);c.setAttribute('transform','rotate(-90 50 50)');c.setAttribute('stroke-linecap','round')}return c};
  svg.append(circ('ad-ring-off'),circ('ad-ring-on',C*pct/100));
  const t=document.createElementNS(svgNS,'text');t.setAttribute('x','50');t.setAttribute('y','56');t.setAttribute('text-anchor','middle');t.setAttribute('class','ad-donut-text');t.textContent=pct+'%';svg.append(t);
  r.append(h('section',{class:'ad-card ad-hero'},svg,h('div',{class:'ad-legend'},h('p',{},h('span',{class:'dot on'}),h('strong',{},String(actifs)),' comptes actifs'),h('p',{},h('span',{class:'dot off'}),h('strong',{},String(inactifs)),' inactifs'),h('p',{},h('span',{class:'dot wait'}),h('strong',{},String(pending)),' invitations en attente'))));
  const roles=['Responsable','Moniteur','Aide','Formation'];
  r.append(h('div',{class:'ad-kpis'},roles.map(x=>h('div',{class:'ad-kpi'},h('strong',{},String(dir.filter(m=>m.active&&m.role===x).length)),h('small',{},x==='Aide'?'Aides':x+'s')))));
  const bars=h('section',{class:'ad-card'},h('h3',{},'Membres par groupe'));
  const max=Math.max(1,...GROUPS.map(g=>dir.filter(m=>m.group_code===g[0]).length));
  for(const g of GROUPS){const all=dir.filter(m=>m.group_code===g[0]),on=all.filter(isActive).length;
   bars.append(h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},g[1]),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:'+Math.round(all.length/max*100)+'%;background:'+g[2]},h('span',{class:'ad-bar-on',style:'width:'+(all.length?Math.round(on/all.length*100):0)+'%'}))),h('span',{class:'ad-bar-n'},on+'/'+all.length)));}
  bars.append(h('p',{class:'ad-hint'},'Barre foncée : comptes actifs sur le total du groupe.'));
  r.append(bars);
  const rep=h('section',{class:'ad-card'});r.append(rep);renderEffectifs(rep);
 }


 // ---------- Statistiques d'effectif ----------
 const SEC={BABIES:'BabyKidz','BABIES/SK1':'BabyKidz / SK1',SK1:'SuperKids 1',SK2:'SuperKids 2',CHAMPIONS:'Champions','SK2/CHAMPIONS':'SK2 / Champions',TOPTEENS:'TopTeens'};
 const COL={BABIES:'#FCEBB6','BABIES/SK1':'#FCEBB6',SK1:'#D6E9FB',SK2:'#DDEFC6',CHAMPIONS:'#E9F3CF','SK2/CHAMPIONS':'#DDEFC6',TOPTEENS:'#F8D6E6'};
 const dlong=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
 async function renderEffectifs(rep){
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
   rep.replaceChildren(head(),tg);
   if(!R.length){rep.append(h('p',{class:'ad-hint'},'Aucun bilan transmis pour l’instant.'));return}
   const dates=[...new Set(R.map(x=>x.service_date))].sort();
   const tot=R.reduce((a,x)=>a+x.present_count,0),f=R.reduce((a,x)=>a+x.girls,0),g=R.reduce((a,x)=>a+x.boys,0);
   const per=dates.map(d=>{const l=R.filter(x=>x.service_date===d);return{d,n:l.reduce((a,x)=>a+x.present_count,0),f:l.reduce((a,x)=>a+x.girls,0),g:l.reduce((a,x)=>a+x.boys,0)}});
   const avg=Math.round(tot/dates.length*10)/10,best=per.reduce((m,x)=>x.n>m.n?x:m,per[0]);
   const kpi=(v,l)=>h('div',{class:'ad-kpi'},h('strong',{},String(v)),h('small',{},l));
   rep.append(h('div',{class:'ad-kpis'},kpi(tot,'enfants comptés'),kpi(dates.length,dates.length>1?'dimanches':'dimanche'),kpi(avg,'moyenne / dimanche'),kpi(best.n,'record ('+dlong(best.d)+')')));
   // Filles / garçons
   const pf=tot?Math.round(f/tot*100):0;
   rep.append(h('h4',{},'Filles / garçons'),h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-track',style:'flex:1;display:flex;height:22px'},h('span',{style:'width:'+pf+'%;background:#B04CC4'}),h('span',{style:'width:'+(100-pf)+'%;background:#6E9BD6'}))),h('p',{class:'ad-hint'},f+' filles ('+pf+' %) · '+g+' garçons ('+(100-pf)+' %)'));
   // Évolution par dimanche
   const mx=Math.max(1,...per.map(x=>x.n));
   rep.append(h('h4',{},'Évolution'));
   for(const x of per.slice(-8))rep.append(h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},dlong(x.d)),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:'+Math.round(x.n/mx*100)+'%;background:#B04CC4'})),h('span',{class:'ad-bar-n'},String(x.n))));
   // Par équipe (moyenne par dimanche)
   const secs=[...new Set(R.map(x=>x.section))];
   const avgs=secs.map(sc=>{const l=R.filter(x=>x.section===sc);return{sc,avg:l.reduce((a,x)=>a+x.present_count,0)/l.length,n:l.length,f:l.reduce((a,x)=>a+x.girls,0),g:l.reduce((a,x)=>a+x.boys,0)}}).sort((a,b)=>b.avg-a.avg);
   const m2=Math.max(1,...avgs.map(x=>x.avg));
   rep.append(h('h4',{},'Par équipe (moyenne par dimanche)'));
   for(const x of avgs)rep.append(h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},SEC[x.sc]||x.sc),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:'+Math.round(x.avg/m2*100)+'%;background:'+(COL[x.sc]||'#ddd')})),h('span',{class:'ad-bar-n'},(Math.round(x.avg*10)/10)+' · '+x.f+'F '+x.g+'G')));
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
    if(always.length){rep.append(h('p',{class:'ad-hint'},'🏅 Toujours présents ce mois-ci :'));for(const o of always)rep.append(h('div',{class:'ad-bar-row'},h('span',{class:'ad-bar-label'},o.n+' ('+o.s+')'),h('span',{class:'ad-bar-track'},h('span',{class:'ad-bar-fill',style:'width:100%;background:'+(COL[o.sec]||'#B04CC4')})),h('span',{class:'ad-bar-n'},o.c+'/'+o.t+' · '+(SEC[o.sec]||o.sec))))}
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

 async function open(){
  document.querySelector('.member-space').classList.add('admin-view');
  $('adStatus').hidden=false;$('adStatus').textContent='Chargement…';root().replaceChildren();
  try{await load();flash='';go('home')}catch(err){$('adStatus').textContent='Accès indisponible ou non autorisé.'}
 }
 function close(){document.querySelector('.member-space').classList.remove('admin-view');dir=[];root().replaceChildren();view='home'}
 return {open,close};
}
