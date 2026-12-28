// DEMONSTRATION STRICTEMENT ISOLEE : ce fichier n'est jamais publié sur main.
// Le véritable espace moniteur et ses modules consomment les réponses fictives ci-dessous.
// Aucun appel réseau, compte réel, notification, donnée de mineur ou écriture Supabase.
(function(){
'use strict';
const API='https://superchurch-demo.invalid',NS='.demo';
window.SC_ENV={API,KEY:'DEMO-SANS-CLE',IS_TEST:true,NS,TEST:{API,KEY:'DEMO-SANS-CLE'},REAL_DELIVERY:false};
try{sessionStorage.setItem('superchurch.auth.tab.v1'+NS,JSON.stringify({refresh_token:'demo-only'}))}catch{}
try{Object.defineProperty(window,'Notification',{configurable:true,value:{permission:'denied',requestPermission:async()=>'denied'}})}catch{}
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
const current=new Date(today()+'T12:00:00Z'),ymd=(y,m,d)=>[y,String(m+1).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
const monthKey=(y,m)=>ymd(y,m,1),month0=monthKey(current.getUTCFullYear(),current.getUTCMonth()),next=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+1,1)),months=[month0,monthKey(next.getUTCFullYear(),next.getUTCMonth())];
const person={id:'demo-sarah',auth_user_id:'demo-user',first_name:'Sarah',last_name:'Exemple',gender:'F',group_code:'SK1',role:'Moniteur',active:true,is_admin:false,can_plan:false,can_view_stats:false,can_export:false,notify_absences:false,phone:null,email:'sarah@example.invalid'};
let birth='1990-01-01',absence=[],orders=[],notifs=[],readPosts=new Set(),counter=0;
const directory=[
 ['demo-sarah','Sarah','Exemple','SK1','Moniteur','F'],['demo-lea','Léa','Démo','SK1','Responsable','F'],['demo-david','David','Démo','SK1','Moniteur','H'],
 ['demo-emma','Emma','Démo','BBZ','Responsable','F'],['demo-paul','Paul','Démo','BBZ','Moniteur','H'],
 ['demo-nina','Nina','Démo','SK2/CK','Responsable','F'],['demo-noah','Noah','Démo','SK2/CK','Moniteur','H'],
 ['demo-ines','Inès','Démo','TTF/TTG','Moniteur','F'],['demo-sam','Samuel','Démo','TTF/TTG','Moniteur','H']
].map(([id,first_name,last_name,group_code,role_marker,gender])=>({id,first_name,last_name,group_code,role_marker,gender,phone:null,email:null,birth_date:null}));
const dates=months.flatMap(k=>{const [y,m]=k.split('-').map(Number),a=[];for(let i=1;i<=new Date(Date.UTC(y,m,0)).getUTCDate();i++)if(new Date(Date.UTC(y,m-1,i)).getUTCDay()===0)a.push(ymd(y,m-1,i));return a});
let planning=[];
for(let i=0;i<dates.length;i++){
 const service_date=dates[i],assignSarah=i%2===0||service_date===dates.find(d=>d>=today());
 for(const [slot,sections] of [['morning',[
  ['BabyKidz','BBZ',[['Emma','Responsable',false],['Paul','Moniteur',true]]],
  ['SuperKids 1','SK1',[['Léa','Responsable',false],['David','Moniteur',true],...(assignSarah?[['Sarah','Moniteur',false]]:[])]],
  ['SuperKids 2 / Champions','SK2/CK',[['Nina','Responsable',false],['Noah','Moniteur',true]]],
  ['Top Teens filles','TTF/TTG',[['Inès','Moniteur',true]]],['Top Teens garçons','TTF/TTG',[['Samuel','Moniteur',true]]]
 ]],['afternoon',[
  ['BabyKidz / SuperKids 1','BBZ/SK1',[['Emma','Responsable',false],['David','Moniteur',true]]],
  ['SuperKids 2 / Champions','SK2/CK',[['Nina','Responsable',false],['Noah','Moniteur',true]]]
 ]]]){
  for(const [section,group_code,people] of sections)for(const [first_name,role,teacher] of people)planning.push({service_date,slot,section,group_code,first_name,role,teacher,counter:first_name!=='Sarah'&&teacher,attendance:first_name!=='Sarah'&&teacher});
 }
}
const catalogue=[{id:'p1',name:'Feutres',emoji:'🖍️',category:'Papeterie'},{id:'p2',name:'Papier couleur',emoji:'📄',category:'Papeterie'},{id:'p3',name:'Colle',emoji:'🧴',category:'Papeterie'},{id:'a1',name:'Gobelets',emoji:'🥤',category:'Activités'},{id:'a2',name:'Ballons',emoji:'🎈',category:'Activités'}];
const posts=[{id:'msg-1',kind:'message',title:'Préparer le prochain service',body:'Pensez à consulter les activités et messages du dimanche avant votre service. Merci à toute l’équipe !',audience:'group',group_code:'SK1',author_id:'demo-lea',author_name:'Léa Démo',created_at:today()+'T10:00:00Z',meeting_date:null},{id:'minutes-1',kind:'minutes',title:'Réunion d’équipe — organisation',body:'Nous avons rappelé les consignes d’accueil, la préparation des activités et la communication des absences.',audience:'all',group_code:null,author_id:'demo-lea',author_name:'Léa Démo',created_at:today()+'T10:00:00Z',meeting_date:today()}];
const verse='« Servez l’Éternel avec joie. »\nPsaume 100:2';
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
const refused=()=>response({message:'Action non autorisée dans la démonstration.'},403);
function dateFilter(rows,u,key){
 for(const f of u.searchParams.getAll(key)){
  const [op,v]=[f.slice(0,f.indexOf('.')),f.slice(f.indexOf('.')+1)];
  if(op==='gte')rows=rows.filter(x=>x[key]>=v);
  if(op==='lt')rows=rows.filter(x=>x[key]<v);
  if(op==='lte')rows=rows.filter(x=>x[key]<=v);
 }
 const limit=Number(u.searchParams.get('limit'));return limit>0?rows.slice(0,limit):rows;
}
function dayDifference(a,b){return Math.round((new Date(a+'T12:00:00Z')-new Date(b+'T12:00:00Z'))/86400000);}
async function demoFetch(input,options={}){
 const u=new URL(typeof input==='string'||input instanceof URL?String(input):input.url,location.href);
 // Never delegate to native fetch. All calls outside the invalid demo origin fail closed.
 if(u.origin!==API)return refused();
 const method=String(options.method||'GET').toUpperCase(),path=u.pathname,name=path.split('/').pop();
 let body={};try{body=options.body?JSON.parse(options.body):{}}catch{return response({message:'Requête de démonstration invalide.'},400)}
 if(path==='/auth/v1/token'&&method==='POST')return response({access_token:'demo-only',refresh_token:'demo-only'});
 if(path==='/auth/v1/user'&&method==='GET')return response({id:'demo-user',email:person.email,email_confirmed_at:'2026-01-01'});
 if(path==='/auth/v1/logout')return response({});
 if(path==='/rest/v1/members'&&method==='GET')return response([person]);
 if(path==='/rest/v1/member_personal'&&method==='GET')return response([{birth_date:birth}]);
 if(path==='/rest/v1/planning_services'&&method==='GET')return response(dateFilter(planning.filter(r=>r.first_name==='Sarah').sort((a,b)=>a.service_date.localeCompare(b.service_date)),u,'service_date'));
 if(path==='/rest/v1/absences'&&method==='GET'){
  let a=[...absence];if(u.searchParams.get('cancelled_at')==='is.null')a=a.filter(x=>!x.cancelled_at);
  a=dateFilter(dateFilter(a,u,'date_from'),u,'date_to');return response(a);
 }
 if(path==='/rest/v1/posts'&&method==='GET')return response(posts.filter(p=>u.searchParams.get('kind')==='eq.'+p.kind));
 if(path==='/rest/v1/supply_items'&&method==='GET')return response(catalogue);
 if(path==='/rest/v1/notifications'&&method==='GET')return response(notifs);
 if(path==='/rest/v1/notifications'&&method==='PATCH'){notifs=notifs.map(n=>({...n,read_at:new Date().toISOString()}));return response([])}
 if(path==='/rest/v1/notifications'&&method==='DELETE'){notifs=[];return response([])}
 if(!path.startsWith('/rest/v1/rpc/'))return refused();
 switch(name){
 case 'my_department_permissions':return response({position:null,group_approval:false,final_approval_available:false,publish_targets:[],statistics:false});
 case 'current_published_verse':return response(verse);
 case 'planning_month':return response(planning.filter(x=>x.service_date.startsWith(String(body.p_month||'').slice(0,7))));
 case 'team_directory':return response(directory);
 case 'editable_team_assignments':return response([]);
 case 'contact_report_allowed':case 'effectif_can_manage':case 'effectif_can_select_group':return response(false);
 case 'effectif_generation':return response(1);
 case 'effectif_duties':case 'effectif_allergies':case 'effectif_allergy_fiches':case 'service_gaps_open':return response([]);
 case 'my_service_today':case 'my_open_gap':return response(null);
 case 'member_published_programme':{
  const k=String(body.p_month||'').slice(0,7),ds=dates.filter(d=>d.startsWith(k));return response({has_planning:ds.length>0,verse:ds.length?verse:'',days:ds.map(d=>({date:d,message:'Apprendre à servir avec joie. Échange avec les enfants, histoire et prière de remerciement.',activity:'Fabriquer une carte de gratitude avec du papier couleur et des feutres.'}))});}
 case 'declare_absence':{
  const {p_kind,p_from,p_to}=body;if(!['Vacances','Maladie','Indisponibilité','Imprévu'].includes(p_kind)||!/^\d{4}-\d{2}-\d{2}$/.test(p_from)||!/^\d{4}-\d{2}-\d{2}$/.test(p_to)||p_from<today()||p_to<p_from)return response({message:'Vérifie le type et les dates.'},400);
  const lead_days=dayDifference(p_from,today()),status=lead_days<=7&&p_kind!=='Maladie'?'unjustified':'normal';
  const id='demo-absence-'+(++counter);absence.unshift({id,kind:p_kind,date_from:p_from,date_to:p_to,declared_at:new Date().toISOString(),lead_days,status,cancelled_at:null});
  return response({id,status,notified:0,services:planning.filter(r=>r.first_name==='Sarah'&&r.service_date>=p_from&&r.service_date<=p_to).length});
 }
 case 'cancel_absence':{const a=absence.find(x=>x.id===body.p_id);if(!a)return refused();a.cancelled_at=new Date().toISOString();return response({});}
 case 'mark_posts_read':for(const id of body.p_ids||[])readPosts.add(id);return response({});
 case 'supply_role':return response(null);
 case 'supply_my':return response(orders);
 case 'supply_add_item':{const n=String(body.p_name||'').trim();if(!n||n.length>80)return refused();const it={id:'demo-item-'+(++counter),name:n,emoji:'📦',category:'Ajouts de l’équipe'};catalogue.push(it);return response(it);}
 case 'supply_create':{
  if(!Array.isArray(body.p_items)||!body.p_items.length)return refused();
  const id='demo-materiel-'+(++counter);const items=body.p_items.map(x=>({...x,...catalogue.find(c=>c.id===x.item_id),qty:Number(x.qty)}));
  orders.unshift({id,status:'pending',needed_on:body.p_needed_on,created_at:new Date().toISOString(),items,group_code:'SK1'});return response({id});}
 case 'supply_cancel':orders=orders.filter(x=>x.id!==body.p_id);return response({});
 case 'update_my_profile':person.phone=String(body.p_phone||'')||null;if(body.p_birth)birth=body.p_birth;return response({});
 default:return refused();
 }
}
window.fetch=demoFetch;
window.__SC_DEMO__=Object.freeze({isolated:true,profile:'Moniteur standard',publishedMonths:months.slice()});
document.addEventListener('DOMContentLoaded',()=>{document.title+=' — démonstration';const logout=document.getElementById('logout');if(logout)logout.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();if(confirm('Réinitialiser la démonstration ?'))location.reload()},true)});
})();
