import {renderStatsTab} from './stats-tab.js?v=sc-stats-hub-1';
import {PRINT_CSS,printHead} from './print-style.js';
import {mountSupplies,renderSupplyStats} from './supplies.js?v=sc-demandes-cases-2';
import {askSheet} from './sheet.js';
// Espace Administration : rubriques courtes (accueil, membres, fiche, ajout, annuaire, responsables, statistiques).
// Les droits sont contrôlés par Supabase ; cette page ne fait qu'afficher et appeler les fonctions serveur.
const GROUPS=[['BBZ','BabyKidz','#ffe59c'],['SK1','SuperKids 1','#cce5ff'],['SK2/CK','SuperKids 2 / Champions','#d9efbf'],['TTF/TTG','TopTeens','#f8cfe4'],['Superchurch','Direction','#e8d8fb']];
const OTHER=['Autres','#e9e4ef'];
const groupInfo=c=>GROUPS.find(g=>g[0]===c)||[c,OTHER[0],OTHER[1]];
const genderField=(f,val)=>{const el=h('select',{class:'ad-input'},[['','À préciser'],['F','Femme'],['H','Homme']].map(([v,t])=>h('option',{value:v},t)));el.value=val||'';f.gender=el;return h('label',{class:'ad-field'},'Femme ou homme',el)};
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

export function renderContactReport(r,{API,KEY,getToken}){
 r.replaceChildren(h('p',{class:'ad-count'},'Chargement…'));
 const req=()=>fetch(API+'/rest/v1/rpc/contact_report',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+getToken(),'Content-Type':'application/json'},body:'{}'}).then(x=>{if(!x.ok)throw Error('Accès indisponible');return x.json()});
 req().then(data=>{
 r.replaceChildren();let filter='all';const opened={};
 const has=m=>!!String(m.email||'').trim(),rows=()=>data.filter(m=>filter==='all'||(filter==='valid'?has(m):!has(m)));
 const stat=(cls,id,l)=>h('div',{class:'rp-t '+cls},h('strong',{id},'0'),h('small',{},l));
 const nTot=stat('rp-w','rpN1','Membres'),nOk=stat('rp-g','rpN2','Renseignés'),nNo=stat('rp-p','rpN3','Manquants');
 const counts=h('div',{class:'rp-row3'},nTot,nOk,nNo),list=h('div',{class:'rp-list'}),msg=h('p',{class:'ad-count',role:'status'}),modes=h('div',{class:'rp-row3'});
 const colors=['rp-y','rp-bl','rp-v','rp-p','rp-g'];
 function paint(){
  const ko=data.filter(m=>!has(m)).length;nTot.firstChild.textContent=String(data.length);nOk.firstChild.textContent=String(data.length-ko);nNo.firstChild.textContent=String(ko);
  const groups=[...new Set(data.map(m=>m.group_code||'-'))];
  list.replaceChildren(...groups.map((g,i)=>{
   const all=data.filter(m=>(m.group_code||'-')===g),ms=rows().filter(m=>(m.group_code||'-')===g);if(!ms.length)return null;
   const miss=all.filter(m=>!has(m)).length,box=h('div',{class:'rp-fold '+colors[i%colors.length]+(opened[g]?' open':'')});
   const head=h('button',{type:'button',class:'rp-head',onclick:()=>{opened[g]=!opened[g];box.classList.toggle('open',opened[g])}},h('span',{class:'rp-name'},g==='-'?'Autres':groupInfo(g)[1]),h('span',{class:'rp-meta'},ms.length+' pers.',miss&&filter!=='valid'?h('span',{class:'rp-badge'},'⚠ '+miss):'',h('span',{class:'rp-ar'},'▾')));
   box.append(head,h('div',{class:'rp-body'},ms.map(m=>h('div',{class:'rp-m'+(has(m)?'':' no')},h('strong',{},fullName(m)),h('small',{},has(m)?m.email:'E-mail manquant')))));return box;
  }).filter(Boolean));
  if(!list.children.length)list.append(h('p',{class:'ad-empty'},'Aucune personne'));
 }
 for(const [v,t,c] of [['all','Tous','rp-v'],['valid','Avec e-mail','rp-g'],['missing','Sans e-mail','rp-p']])modes.append(h('button',{type:'button',class:'rp-t '+c+(v==='all'?' on':''),onclick:e=>{filter=v;for(const k of modes.children)k.classList.toggle('on',k===e.currentTarget);paint()}},t));
 const csv=()=>{const cell=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';const body='\ufeffNom;Prénom;Groupe;E-mail\r\n'+rows().map(m=>[m.last_name,m.first_name,m.group_code,m.email].map(cell).join(';')).join('\r\n');const u=URL.createObjectURL(new Blob([body],{type:'text/csv;charset=utf-8'}));const a=h('a',{href:u,download:'superchurch-contacts.csv'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)};
 const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const printReport=()=>{
  const ms=rows(),gs=[...new Set(ms.map(m=>m.group_code||'-'))],cols=['#fff3b8','#d3eefd','#eadcfa','#ffdbe9','#e2f6c8'];
  const ko=ms.filter(m=>!has(m)).length,lab=filter==='all'?'tous les membres':filter==='valid'?'avec e-mail':'sans e-mail';
  const html='<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Adresses e-mail</title><style>'+PRINT_CSS+'</style></head><body><div class="page">'+printHead('Adresses e-mail','Rapport confidentiel · '+lab)
   +'<div class="chips"><div class="chip"><b>'+ms.length+'</b><small>Membres</small></div><div class="chip"><b>'+(ms.length-ko)+'</b><small>Renseignés</small></div><div class="chip"><b>'+ko+'</b><small>Manquants</small></div></div>'
   +gs.map((g,i)=>{const l=ms.filter(m=>(m.group_code||'-')===g);return '<div class="tm" style="background:linear-gradient(145deg,#fff,'+cols[i%cols.length]+')"><h3>'+esc(g==='-'?'Autres':groupInfo(g)[1])+'<span>'+l.length+' pers.</span></h3><div class="ppl">'+l.map(m=>'<div><small>'+esc(fullName(m))+'</small>'+(has(m)?esc(m.email):'<span style="color:#b3261e">E-mail manquant</span>')+'</div>').join('')+'</div></div>'}).join('')
   +'<p class="foot">Superchurch · document confidentiel</p></div></body></html>';
  const w=window.open('','_blank');
  if(w){w.document.write(html);w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},500);return}
  const f=document.createElement('iframe');f.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0';f.srcdoc=html;f.onload=()=>{setTimeout(()=>{try{f.contentWindow.focus();f.contentWindow.print()}catch{}setTimeout(()=>f.remove(),60000)},500)};document.body.append(f);
 };
 const exp=h('div',{class:'rp-row3'},h('button',{type:'button',class:'rp-t rp-bl',onclick:csv},'📊',h('small',{},'Excel / CSV')),h('button',{type:'button',class:'rp-t rp-v',onclick:async()=>{try{await navigator.clipboard.writeText([...new Set(rows().filter(has).map(m=>m.email.trim()))].join('; '));msg.textContent='Adresses copiées.'}catch{msg.textContent='Copie indisponible.'}}},'📋',h('small',{},'Copier les e-mails')),h('button',{type:'button',class:'rp-t rp-y',onclick:printReport},'📄',h('small',{},'Imprimer / PDF')));
 r.append(h('p',{class:'rp-sub'},'✉️ Adresses e-mail · confidentiel · Administrateur et Afie'),counts,h('p',{class:'rp-lab'},'Voir'),modes,h('p',{class:'rp-lab'},'Exporter'),exp,msg,h('p',{class:'rp-lab'},'Groupes'),list);paint();
 }).catch(()=>r.replaceChildren(h('p',{class:'ad-empty'},'Rapport indisponible ou accès non autorisé.')));
}

export function initAdmin({API,KEY,getToken,openEffectif,closeEffectif}){
 let dir=[],view='home',param=null,filters={q:'',group:'all',status:'all',shown:12},openGroup=null,flash='';
 async function call(path,method='GET',body){
  const r=await fetch(API+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()},...(body?{body:JSON.stringify(body)}:{})});
  const raw=await r.text();let data=null;try{data=raw?JSON.parse(raw):null}catch{}
  if(!r.ok)throw Error(data?.message||data?.error||('Erreur '+r.status));
  return data;
 }
 async function load(){dir=await call('/rest/v1/rpc/admin_member_list','POST',{})}
 const root=()=>$('adView');
 const titles={home:'Administration',teamMenu:'Membres et équipes',effectifMenu:'Effectifs',members:'Membres',fiche:'Fiche membre',add:'Ajouter un membre',annuaire:'Annuaire',leaders:'Responsables',stats:'Statistiques',reports:'Rapports',supplies:'Matériel',effectifReset:'Réinitialiser les effectifs',effectif:'Effectif'};
 function go(v,p=null,msg=''){view=v;param=p;flash=msg;render();window.scrollTo(0,0)}
 function render(){
  $('adTitle').textContent=titles[view]||'Administration';
  $('adBack').hidden=view==='home';
  $('adStatus').textContent=flash;$('adStatus').hidden=!flash;
  const r=root();closeEffectif?.();r.replaceChildren();
  ({home:renderHome,teamMenu:renderTeamMenu,effectifMenu:renderEffectifMenu,members:renderMembers,fiche:renderFiche,add:renderAdd,annuaire:renderAnnuaire,leaders:renderLeaders,stats:renderStats,reports:r=>renderContactReport(r,{API,KEY,getToken}),supplies:renderSupplies,effectifReset:renderEffectifReset,effectif:r=>openEffectif?.(r)}[view]||renderHome)(r);
 }
 $('adBack').onclick=()=>go(view==='fiche'?'members':['members','add','annuaire','leaders'].includes(view)?'teamMenu':['effectif','effectifReset'].includes(view)?'effectifMenu':'home');

 // ---------- Accueil ----------
 const adminIcons={team:'equipe',plan:'planning-studio',material:'materiel',effectif:'effectif',stats:'statistiques',reports:'rapports',pending:'notifications'};
 function adminTile({title,sub,icon,color,action,href,badge}){
  const attrs={class:'ad-tile ad-menu-tile '+color,...(href?{href}:{type:'button',onclick:action})};
  return h(href?'a':'button',attrs,h('img',{src:'assets/icones/'+adminIcons[icon]+'.webp',alt:'',class:'ad-menu-icon'}),h('strong',{},title),h('small',{},sub),badge!==undefined?h('span',{class:'ad-menu-badge'},String(badge)):null);
 }
 function adminMenu(r,tiles){r.append(h('div',{class:'ad-tiles ad-menu-cards'},tiles.map(adminTile)))}
 function renderHome(r){
  const tiles=[
   {title:'Membres et équipes',sub:'Annuaire · Responsables',icon:'team',color:'t1',action:()=>go('teamMenu')},
   {title:'Planning Studio',sub:'Importer · Publier',icon:'plan',color:'t6',href:'planning-atelier.html'},
   {title:'Matériel',sub:'Demandes · Achats',icon:'material',color:'t2',action:()=>go('supplies')},
   {title:'Effectifs',sub:'Saisie · Registre',icon:'effectif',color:'t3',action:()=>go('effectifMenu')},
   {title:'Statistiques',sub:'Comptes · Groupes',icon:'stats',color:'t5',action:()=>go('stats')},
   {title:'Rapports',sub:'Contacts · Exports',icon:'reports',color:'t4',action:()=>go('reports')}
  ];
  adminMenu(r,tiles.filter(t=>t.icon!=='effectif'||!!openEffectif));
 }
 function renderTeamMenu(r){
  const pending=dir.filter(m=>m.account_status==='Activation en attente').length;
  adminMenu(r,[
   {title:'Membres',sub:'Fiches · Modifier',icon:'team',color:'t1',badge:dir.length,action:()=>{filters={q:'',group:'all',status:'all',shown:12};go('members')}},
   {title:'Ajouter',sub:'Nouveau membre',icon:'team',color:'t2',action:()=>go('add')},
   {title:'Annuaire',sub:'Par équipe',icon:'team',color:'t3',badge:new Set(dir.filter(m=>m.active&&GROUPS.some(g=>g[0]===m.group_code&&g[0]!=='Superchurch')).map(m=>m.group_code)).size,action:()=>go('annuaire')},
   {title:'Responsables',sub:'Rôles et affectations',icon:'team',color:'t4',badge:dir.filter(m=>m.active&&m.role==='Responsable').length,action:()=>go('leaders')},
   {title:'Activations en attente',sub:'Suivre les invitations',icon:'pending',color:'t5',badge:pending,action:()=>{filters={q:'',group:'all',status:'pending',shown:12};go('members')}}
  ]);
 }
 function renderEffectifMenu(r){
  adminMenu(r,[
   {title:'Gérer les effectifs',sub:'Appel · Bilans · Registre',icon:'effectif',color:'t3',action:()=>go('effectif')},
   {title:'Réinitialisation',sub:'Outil réservé à l’admin',icon:'stats',color:'t5',action:()=>go('effectifReset')}
  ]);
 }
 function renderEffectifReset(r){
  const card=h('section',{class:'ad-card'},h('h3',{},'Réinitialisation des effectifs'),h('p',{class:'ad-hint'},'Réservé à l’administrateur. Une sauvegarde confidentielle est conservée 7 jours pour permettre une restauration technique. Aucun planning, membre ou dossier d’absence ne sera modifié.'));
  const panel=h('section',{class:'ad-card'}), status=h('p',{class:'ad-hint',role:'status','aria-live':'polite'});
  let seq=0, busy=false;
  async function pick(scope){
   if(busy)return;const request=++seq, full=scope==='all', phrase=full?'TOUT EFFACER':'EFFACER LES BILANS';
   panel.replaceChildren(h('p',{},'Calcul des données concernées…'));status.textContent='';
   try{
    const preview=await call('/rest/v1/rpc/effectif_reset_preview','POST',{p_scope:scope});if(request!==seq||!panel.isConnected)return;
    const c=preview.counts, operationId=crypto.randomUUID();
    const counts=[['Bilans',c.reports],['Présences et absences',c.attendance],['Corrections historiques',c.corrections],['Notifications de bilan',c.notifications],['Reçus de transmission',c.receipts],...(full?[['Fiches enfants',c.children],['Fiches allergie',c.allergies],['Historiques individuels',c.registry_history+c.group_history+c.allergy_history]]:[])];
    const reason=h('input',{class:'ad-input',type:'text',maxlength:'150',placeholder:'Motif obligatoire (sans nom d’enfant)','aria-label':'Motif de la réinitialisation'});
    const check=h('input',{type:'checkbox','aria-label':'J’ai compris les conséquences'});
    const typed=h('input',{class:'ad-input',type:'text',autocomplete:'off',spellcheck:'false',placeholder:phrase,'aria-label':'Saisir '+phrase});
    const run=h('button',{class:'ad-btn',type:'button',style:'color:#922b36;border:2px solid #c86a73;min-height:44px'},full?'Effacer tout le module Effectif':'Effacer appels et bilans');
    const cancel=h('button',{class:'ad-btn ghost',type:'button',onclick:()=>{if(!busy){++seq;panel.replaceChildren();status.textContent='Opération annulée.'}}},'Annuler');
    const error=h('p',{class:'ad-hint',role:'alert'});
    const nonempty=Object.values(c).some(n=>n>0);
    const validate=()=>{run.disabled=busy||!nonempty||!check.checked||typed.value!==phrase||reason.value.trim().length<3};
    check.onchange=validate;typed.oninput=validate;reason.oninput=validate;
    run.onclick=async()=>{
      if(run.disabled)return;busy=true;validate();cancel.disabled=true;reason.disabled=typed.disabled=check.disabled=true;error.textContent='Enregistrement sécurisé…';
      try{
       const result=await call('/rest/v1/rpc/effectif_reset_execute','POST',{p_scope:scope,p_fingerprint:preview.fingerprint,p_confirmation:phrase,p_reason:reason.value.trim(),p_operation_id:operationId});
       panel.replaceChildren(h('h3',{},'Réinitialisation terminée'),h('p',{},'Les données sélectionnées ont été effacées. Référence de sauvegarde : '+result.backup_id),h('p',{class:'ad-hint',style:'overflow-wrap:anywhere'},'Sauvegarde jusqu’au '+new Date(result.expires_at).toLocaleString('fr-FR')),h('button',{type:'button',class:'ad-btn primary',onclick:()=>location.reload()},'Actualiser Superchurch'));
       status.textContent='Opération confirmée par le serveur.';
      }catch(e){error.textContent='Non confirmée : '+e.message+' Si le réseau a coupé, réessaie sans modifier le motif ; si les données ont changé, annule et relance le récapitulatif.';reason.disabled=typed.disabled=check.disabled=false;cancel.disabled=false;}
      finally{busy=false;validate();}
    };
    panel.replaceChildren(h('h3',{},full?'Tout le module Effectif':'Appels et bilans uniquement'),h('p',{},full?'Le registre, les allergies et les historiques individuels seront également effacés.':'Les fiches des enfants, les allergies, les dates de première visite et les historiques individuels sont conservés.'),h('ul',{},counts.map(([label,n])=>h('li',{},label+' : '+n))),h('label',{class:'ad-field'},'Motif',reason),h('label',{class:'ad-field',style:'display:flex;align-items:center;gap:8px;min-height:44px'},check,'J’ai compris les conséquences de cette opération.'),h('label',{class:'ad-field'},'Pour confirmer, écrire : '+phrase,typed),run,cancel,error);
    if(!nonempty)error.textContent='Aucune donnée à effacer.';validate();
   }catch(e){if(request===seq)panel.replaceChildren(h('p',{role:'alert'},'Réinitialisation indisponible : '+e.message))}
  }
  card.append(h('button',{type:'button',class:'ad-btn',onclick:()=>pick('attendance')},'Effacer uniquement les appels et bilans'),h('button',{type:'button',class:'ad-btn',style:'color:#922b36;border:2px solid #c86a73',onclick:()=>pick('all')},'Tout effacer, registre compris'));
  r.append(card,panel,status);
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
   field('group_code','Groupe',null,m.group_code,ALL_GROUPS),field('role','Fonction',null,m.role,ROLES),genderField(f,m.gender));
  f.first_name.required=true;const mailOk=!m.linked||m.account_status==='Activation en attente';f.email.disabled=!mailOk;f.group_code.disabled=protectedRole;f.role.disabled=protectedRole;
  const act=h('input',{type:'checkbox'});act.checked=!!m.active;act.disabled=m.is_admin||m.role==='Administrateur';
  form.append(h('label',{class:'ad-check'},act,' Fiche active'));
  if(m.linked&&mailOk)form.append(h('p',{class:'ad-hint'},'Tu peux changer l’adresse tant que le compte n’est pas activé. Pense ensuite à relancer l’invitation.'));
  if(m.linked&&!mailOk)form.append(h('p',{class:'ad-hint'},'L’adresse de connexion ne se change plus ici (compte déjà activé).'));
  if(protectedRole)form.append(h('p',{class:'ad-hint'},'Affectation protégée (direction ou administration).'));
  const out=h('p',{class:'ad-msg',role:'status'});const save=h('button',{type:'submit',class:'ad-btn primary'},'Enregistrer la fiche');
  form.append(save,out);
  form.onsubmit=async e=>{
   e.preventDefault();const changes={};
   for(const [k,el] of Object.entries(f)){if(el.disabled)continue;const v=el.value.trim();const o=['first_name','last_name'].includes(k)?nice(m[k]):(m[k]??'');if(v!==o)changes[k]=v}
   if(!act.disabled&&act.checked!==m.active)changes.active=act.checked;
   if(!Object.keys(changes).length){out.textContent='Aucun changement à enregistrer.';return}
   save.disabled=true;out.textContent='Enregistrement…';
   try{
    if(m.linked&&changes.email!==undefined){
     const r=await fetch(API+'/functions/v1/invite-member',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+getToken(),'Content-Type':'application/json'},body:JSON.stringify({member_id:m.id,action:'change_email',email:changes.email})});
     const res=await r.json().catch(()=>({}));
     if(!r.ok)throw Error(res.message||'Adresse non modifiée');
     delete changes.email;
    }
    if(Object.keys(changes).length)await call('/rest/v1/rpc/admin_edit_member','POST',{target_id:m.id,changes});
    await load();go('fiche',m.id,'✓ Fiche enregistrée.')}
   catch(err){out.textContent='Non enregistré : '+err.message}finally{save.disabled=false}
  };
  r.append(h('details',{class:'ad-edit',open:true},h('summary',{},'✎ Modifier la fiche'),form));
  if(!m.is_admin&&m.role!=='Administrateur'&&!m.linked){
   const dmsg=h('p',{class:'ad-msg',role:'status'});
   const del=h('button',{type:'button',class:'ad-btn ghost'},'🗑 Supprimer cette fiche');
   del.onclick=async()=>{
    if(!await askSheet('Supprimer définitivement '+fullName(m)+' ? Cette action est irréversible.'))return;
    del.disabled=true;dmsg.textContent='Suppression…';
    try{await call('/rest/v1/rpc/admin_delete_member','POST',{target_id:m.id});await load();go('members')}
    catch(err){dmsg.textContent='Non supprimé : '+err.message;del.disabled=false}
   };
   r.append(h('div',{class:'ad-danger'},del,dmsg));
  }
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
  const form=h('form',{class:'ad-form'},field('first_name','Prénom','text',null,{required:true,maxlength:100}),field('last_name','Nom','text',null,{required:true,maxlength:100}),field('phone','Téléphone','tel',null,{maxlength:30}),field('email','E-mail','email',null,{maxlength:254,autocapitalize:'none'}),field('group_code','Groupe',null,['BBZ','SK1','SK2/CK','TTF/TTG']),field('role','Fonction',null,['Responsable','Moniteur','Aide']),genderField(f,''));
  f.group_code.required=true;f.role.required=true;f.gender.required=true;
  f.first_name.oninput=()=>{f.first_name.value=nice(f.first_name.value)};f.last_name.oninput=()=>{f.last_name.value=nice(f.last_name.value)};
  const save=h('button',{type:'submit',class:'ad-btn primary'},'Enregistrer le membre');
  form.append(save,out,h('p',{class:'ad-hint'},'Il apparaît aussitôt dans son groupe. L’invitation s’envoie ensuite depuis sa fiche.'));
  form.onsubmit=async e=>{
   e.preventDefault();save.disabled=true;out.textContent='Enregistrement…';
   const data={first_name:f.first_name.value.trim(),last_name:f.last_name.value.trim(),phone:f.phone.value.trim()||null,email:f.email.value.trim().toLowerCase()||null,group_code:f.group_code.value,role:f.role.value,gender:f.gender.value};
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
 function renderComptes(r){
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
 }
 function renderStats(r){const rep=h('section',{class:'ad-stats-shared'});r.append(rep);const ctx={API,KEY,getToken};renderStatsTab(rep,{...ctx,comptes:renderComptes,canExport:true,canMonitorReport:true,canCommunicationReport:true,canLegacyAllergies:true,renderMaterial:box=>renderSupplyStats(box,ctx,{compact:true})})}
 function renderSupplies(r){const box=h('div',{class:'sp-box'});r.append(box);mountSupplies(box,{API,KEY,getToken})}


 async function open(){
  document.querySelector('.member-space').classList.add('admin-view');
  $('adStatus').hidden=false;$('adStatus').textContent='Chargement…';closeEffectif?.();root().replaceChildren();
  try{await load();flash='';go('home')}catch(err){$('adStatus').textContent='Accès indisponible ou non autorisé.'}
 }
 function close(){closeEffectif?.();document.querySelector('.member-space').classList.remove('admin-view');dir=[];root().replaceChildren();view='home'}
 return {open,close};
}
