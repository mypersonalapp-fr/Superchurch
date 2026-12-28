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
const demoParams=new URLSearchParams(location.search);const demoProfile=demoParams.get('profil');const andreaScenario=demoProfile==='andrea',afieScenario=demoProfile==='afie',adminScenario=demoProfile==='admin',materialScenario=andreaScenario||afieScenario||adminScenario;const materialRole=andreaScenario?'manager':afieScenario?'controller':adminScenario?'admin':null;const effectifScenario=!materialScenario&&demoParams.get('effectif')==='1';
const sunday=new Date(today()+'T12:00:00Z');sunday.setUTCDate(sunday.getUTCDate()-sunday.getUTCDay());const serviceDate=sunday.toISOString().slice(0,10);
const current=new Date(today()+'T12:00:00Z'),ymd=(y,m,d)=>[y,String(m+1).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
const monthKey=(y,m)=>ymd(y,m,1),month0=monthKey(current.getUTCFullYear(),current.getUTCMonth()),next=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+1,1)),prev=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()-1,1)),months=[monthKey(prev.getUTCFullYear(),prev.getUTCMonth()),month0,monthKey(next.getUTCFullYear(),next.getUTCMonth())];
const person={id:'demo-sarah',auth_user_id:'demo-user',first_name:'Sarah',last_name:'Exemple',gender:'F',group_code:'SK1',role:'Moniteur',active:true,is_admin:false,can_plan:false,can_view_stats:false,can_export:false,notify_absences:false,phone:null,email:'sarah@example.invalid'};
if(andreaScenario)Object.assign(person,{id:'demo-andrea',first_name:'Andrea',email:'andrea@example.invalid'});if(afieScenario)Object.assign(person,{id:'demo-afie',first_name:'Afie',email:'afie@example.invalid',can_plan:true,can_view_stats:true,can_export:true,notify_absences:true});if(adminScenario)Object.assign(person,{id:'demo-admin',first_name:'Ashley',email:'admin@example.invalid',is_admin:true,can_plan:true,can_view_stats:true,can_export:true,notify_absences:true});
let birth='1990-01-01',absence=[],orders=[],notifs=[],readPosts=new Set(),counter=0;
const directory=[
 ['demo-sarah','Sarah','Exemple','SK1','Moniteur','F'],['demo-lea','Léa','Démo','SK1','Responsable','F'],['demo-david','David','Démo','SK1','Moniteur','H'],
 ['demo-emma','Emma','Démo','BBZ','Responsable','F'],['demo-paul','Paul','Démo','BBZ','Moniteur','H'],
 ['demo-nina','Nina','Démo','SK2/CK','Responsable','F'],['demo-noah','Noah','Démo','SK2/CK','Moniteur','H'],
 ['demo-ines','Inès','Démo','TTF/TTG','Moniteur','F'],['demo-sam','Samuel','Démo','TTF/TTG','Moniteur','H']
].map(([id,first_name,last_name,group_code,role_marker,gender])=>({id,first_name,last_name,group_code,role_marker,gender,phone:null,email:null,birth_date:null}));
if(materialScenario)directory.push({id:person.id,first_name:person.first_name,last_name:'Exemple',group_code:'SK1',role_marker:'Moniteur',gender:'F',phone:null,email:null,birth_date:null});
const dates=months.flatMap(k=>{const [y,m]=k.split('-').map(Number),a=[];for(let i=1;i<=new Date(Date.UTC(y,m,0)).getUTCDate();i++)if(new Date(Date.UTC(y,m-1,i)).getUTCDay()===0)a.push(ymd(y,m-1,i));return a});
let planning=[];
for(let i=0;i<dates.length;i++){
 const service_date=dates[i],assignSarah=i%2===0||service_date===dates.find(d=>d>=today())||(effectifScenario&&service_date===serviceDate);
 for(const [slot,sections] of [['morning',[
  ['BabyKidz','BBZ',[['Emma','Responsable',false],['Paul','Moniteur',true]]],
  ['SuperKids 1','SK1',[['Léa','Responsable',false],['David','Moniteur',true],...(assignSarah?[['Sarah','Moniteur',false]]:[])]],
  ['SuperKids 2 / Champions','SK2/CK',[['Nina','Responsable',false],['Noah','Moniteur',true]]],
  ['Top Teens filles','TTF/TTG',[['Inès','Moniteur',true]]],['Top Teens garçons','TTF/TTG',[['Samuel','Moniteur',true]]]
 ]],['afternoon',[
  ['BabyKidz / SuperKids 1','BBZ/SK1',[['Emma','Responsable',false],['David','Moniteur',true]]],
  ['SuperKids 2 / Champions','SK2/CK',[['Nina','Responsable',false],['Noah','Moniteur',true]]]
 ]]]){
  for(const [section,group_code,people] of sections)for(const [first_name,role,teacher] of people)planning.push({service_date,slot,section,group_code,first_name,role,teacher,counter:first_name==='Sarah'?(effectifScenario&&service_date===serviceDate&&slot==='morning'):teacher&&!(effectifScenario&&service_date===serviceDate&&slot==='morning'&&group_code==='SK1'),attendance:first_name==='Sarah'?(effectifScenario&&service_date===serviceDate&&slot==='morning'):teacher&&!(effectifScenario&&service_date===serviceDate&&slot==='morning'&&group_code==='SK1')});
 }
}
// Jeu de données intégralement fictif ; aucun nom réel ni donnée médicale.
const duty={service_date:serviceDate,slot:'morning',section:'SK1',group_code:'SK1',can_edit:true,read_only:false,submitted:false,kids:[],revision:null};
let registry=[['Lina','F',6],['Maya','F',7],['Noémie','F',6],['Adam','G',7],['Éli','G',6]].map(([n,s,declared_age],i)=>({child_id:'demo-child-'+(i+1),n,s,declared_age,group_code:'SK1',home_section:'SK1',last_name:null,present:null,can_mark_first_visit:false}));
const operations=new Map();
const allowedDuty=b=>effectifScenario&&b.p_date===serviceDate&&b.p_slot==='morning'&&b.p_section==='SK1';
const catalogue=[{"id":"demo-catalog-1","name":"Feuilles blanches","emoji":"📄","category":"Papier & dessin","sort":1001},{"id":"demo-catalog-2","name":"Feutres","emoji":"🖍️","category":"Papier & dessin","sort":1002},{"id":"demo-catalog-3","name":"Crayons de couleur","emoji":"✏️","category":"Papier & dessin","sort":1003},{"id":"demo-catalog-4","name":"Taille-crayon","emoji":"🔧","category":"Papier & dessin","sort":1004},{"id":"demo-catalog-5","name":"Feuilles de couleur","emoji":"📃","category":"Papier & dessin","sort":1011},{"id":"demo-catalog-6","name":"Papier cartonné","emoji":"🗂️","category":"Papier & dessin","sort":1012},{"id":"demo-catalog-7","name":"Papier crépon","emoji":"🎀","category":"Papier & dessin","sort":1013},{"id":"demo-catalog-8","name":"Cahiers de dessin","emoji":"📓","category":"Papier & dessin","sort":1014},{"id":"demo-catalog-9","name":"Crayons à papier","emoji":"📝","category":"Papier & dessin","sort":1015},{"id":"demo-catalog-10","name":"Gommes","emoji":"🧽","category":"Papier & dessin","sort":1016},{"id":"demo-catalog-11","name":"Marqueurs","emoji":"🖊️","category":"Papier & dessin","sort":1017},{"id":"demo-catalog-12","name":"Craies","emoji":"⚪","category":"Papier & dessin","sort":1018},{"id":"demo-catalog-13","name":"Règles","emoji":"📏","category":"Papier & dessin","sort":1019},{"id":"demo-catalog-14","name":"Stylos","emoji":"🖋️","category":"Papier & dessin","sort":1020},{"id":"demo-catalog-15","name":"Papier kraft","emoji":"📜","category":"Papier & dessin","sort":1101},{"id":"demo-catalog-16","name":"Feuilles à dessin épaisses","emoji":"🖼️","category":"Papier & dessin","sort":1104},{"id":"demo-catalog-17","name":"Colle","emoji":"🧴","category":"Bricolage","sort":2005},{"id":"demo-catalog-18","name":"Ciseaux","emoji":"✂️","category":"Bricolage","sort":2006},{"id":"demo-catalog-19","name":"Scotch","emoji":"📎","category":"Bricolage","sort":2009},{"id":"demo-catalog-20","name":"Gommettes","emoji":"⭐","category":"Bricolage","sort":2010},{"id":"demo-catalog-21","name":"Colle en bâton","emoji":"🧷","category":"Bricolage","sort":2021},{"id":"demo-catalog-22","name":"Ruban adhésif double face","emoji":"🎞️","category":"Bricolage","sort":2022},{"id":"demo-catalog-23","name":"Pâte à modeler","emoji":"🟠","category":"Bricolage","sort":2023},{"id":"demo-catalog-24","name":"Cure-pipes","emoji":"🧶","category":"Bricolage","sort":2024},{"id":"demo-catalog-25","name":"Pompons","emoji":"🔴","category":"Bricolage","sort":2025},{"id":"demo-catalog-26","name":"Yeux mobiles","emoji":"👀","category":"Bricolage","sort":2026},{"id":"demo-catalog-27","name":"Paillettes","emoji":"✨","category":"Bricolage","sort":2027},{"id":"demo-catalog-28","name":"Perles","emoji":"📿","category":"Bricolage","sort":2028},{"id":"demo-catalog-29","name":"Ficelle","emoji":"🪢","category":"Bricolage","sort":2029},{"id":"demo-catalog-30","name":"Bâtonnets en bois","emoji":"🪵","category":"Bricolage","sort":2032},{"id":"demo-catalog-31","name":"Recharges colle chaude","emoji":"🔥","category":"Bricolage","sort":2033},{"id":"demo-catalog-32","name":"Feutrine","emoji":"🟫","category":"Bricolage","sort":2101},{"id":"demo-catalog-33","name":"Plumes","emoji":"🪶","category":"Bricolage","sort":2102},{"id":"demo-catalog-34","name":"Coton","emoji":"🤍","category":"Bricolage","sort":2103},{"id":"demo-catalog-35","name":"Laine","emoji":"🧶","category":"Bricolage","sort":2106},{"id":"demo-catalog-36","name":"Pâte autodurcissante","emoji":"🟤","category":"Bricolage","sort":2108},{"id":"demo-catalog-37","name":"Pistolet à colle","emoji":"🔫","category":"Bricolage","sort":2109},{"id":"demo-catalog-38","name":"Autocollants","emoji":"🏷️","category":"Bricolage","sort":2111},{"id":"demo-catalog-39","name":"Rubans","emoji":"🎗️","category":"Bricolage","sort":2113},{"id":"demo-catalog-40","name":"Boîtes en carton","emoji":"📦","category":"Bricolage","sort":2114},{"id":"demo-catalog-41","name":"Pots vides","emoji":"🫙","category":"Bricolage","sort":2115},{"id":"demo-catalog-42","name":"Bouteilles en plastique","emoji":"🍼","category":"Bricolage","sort":2116},{"id":"demo-catalog-43","name":"Rouleaux de papier toilette","emoji":"🧻","category":"Bricolage","sort":2117},{"id":"demo-catalog-44","name":"Peinture","emoji":"🎨","category":"Peinture","sort":3007},{"id":"demo-catalog-45","name":"Pinceaux","emoji":"🖌️","category":"Peinture","sort":3008},{"id":"demo-catalog-46","name":"Éponges","emoji":"🧽","category":"Peinture","sort":3041},{"id":"demo-catalog-47","name":"Gobelets pour l'eau","emoji":"🥤","category":"Peinture","sort":3042},{"id":"demo-catalog-48","name":"Palettes","emoji":"🎨","category":"Peinture","sort":3043},{"id":"demo-catalog-49","name":"Tabliers jetables","emoji":"🥼","category":"Peinture","sort":3044},{"id":"demo-catalog-50","name":"Gouache","emoji":"🖌️","category":"Peinture","sort":3101},{"id":"demo-catalog-51","name":"Aquarelles","emoji":"💧","category":"Peinture","sort":3102},{"id":"demo-catalog-52","name":"Peinture au doigt","emoji":"👆","category":"Peinture","sort":3106},{"id":"demo-catalog-53","name":"Agrafeuse","emoji":"📌","category":"Bureau","sort":4051},{"id":"demo-catalog-54","name":"Agrafes","emoji":"📌","category":"Bureau","sort":4052},{"id":"demo-catalog-55","name":"Trombones","emoji":"📎","category":"Bureau","sort":4053},{"id":"demo-catalog-56","name":"Pochettes plastiques","emoji":"📁","category":"Bureau","sort":4054},{"id":"demo-catalog-57","name":"Étiquettes","emoji":"🏷️","category":"Bureau","sort":4055},{"id":"demo-catalog-58","name":"Punaises","emoji":"📍","category":"Bureau","sort":4056},{"id":"demo-catalog-59","name":"Patafix","emoji":"🩹","category":"Bureau","sort":4057},{"id":"demo-catalog-60","name":"Post-it","emoji":"🗒️","category":"Bureau","sort":4104},{"id":"demo-catalog-61","name":"Scotch large","emoji":"📼","category":"Bureau","sort":4105},{"id":"demo-catalog-62","name":"Enveloppes","emoji":"✉️","category":"Bureau","sort":4106},{"id":"demo-catalog-63","name":"Feuilles A4 imprimante","emoji":"🖨️","category":"Papier & dessin","sort":4108},{"id":"demo-catalog-64","name":"Ballons","emoji":"🎈","category":"Fêtes et goûter","sort":5061},{"id":"demo-catalog-65","name":"Guirlandes","emoji":"🎊","category":"Fêtes et goûter","sort":5062},{"id":"demo-catalog-66","name":"Gobelets en carton","emoji":"☕","category":"Fêtes et goûter","sort":5063},{"id":"demo-catalog-67","name":"Assiettes en carton","emoji":"🍽️","category":"Fêtes et goûter","sort":5064},{"id":"demo-catalog-68","name":"Serviettes en papier","emoji":"🧻","category":"Fêtes et goûter","sort":5065},{"id":"demo-catalog-69","name":"Nappes en papier","emoji":"🛍️","category":"Fêtes et goûter","sort":5066},{"id":"demo-catalog-70","name":"Biscuits","emoji":"🍪","category":"Fêtes et goûter","sort":5067},{"id":"demo-catalog-71","name":"Jus de fruits","emoji":"🧃","category":"Fêtes et goûter","sort":5068},{"id":"demo-catalog-72","name":"Petits cadeaux","emoji":"🎁","category":"Fêtes et goûter","sort":5069},{"id":"demo-catalog-73","name":"Diplômes","emoji":"🏅","category":"Fêtes et goûter","sort":5070},{"id":"demo-catalog-74","name":"Bougies","emoji":"🕯️","category":"Fêtes et goûter","sort":5101},{"id":"demo-catalog-75","name":"Confettis","emoji":"🎉","category":"Fêtes et goûter","sort":5102},{"id":"demo-catalog-76","name":"Chapeaux de fête","emoji":"🥳","category":"Fêtes et goûter","sort":5103},{"id":"demo-catalog-77","name":"Pailles","emoji":"🥤","category":"Fêtes et goûter","sort":5104},{"id":"demo-catalog-78","name":"Couverts jetables","emoji":"🍴","category":"Fêtes et goûter","sort":5105},{"id":"demo-catalog-79","name":"Sucettes","emoji":"🍭","category":"Fêtes et goûter","sort":5106},{"id":"demo-catalog-80","name":"Bonbons","emoji":"🍬","category":"Fêtes et goûter","sort":5107},{"id":"demo-catalog-81","name":"Chocolats","emoji":"🍫","category":"Fêtes et goûter","sort":5108},{"id":"demo-catalog-82","name":"Compotes","emoji":"🥣","category":"Fêtes et goûter","sort":5109},{"id":"demo-catalog-83","name":"Bouteilles d'eau","emoji":"💧","category":"Fêtes et goûter","sort":5110},{"id":"demo-catalog-84","name":"Gâteaux secs","emoji":"🍘","category":"Fêtes et goûter","sort":5111},{"id":"demo-catalog-85","name":"Fruits","emoji":"🍎","category":"Fêtes et goûter","sort":5112},{"id":"demo-catalog-86","name":"Sirop","emoji":"🍹","category":"Fêtes et goûter","sort":5113},{"id":"demo-catalog-87","name":"Banderole","emoji":"🚩","category":"Fêtes et goûter","sort":5114},{"id":"demo-catalog-88","name":"Lingettes","emoji":"🧼","category":"Entretien","sort":6071},{"id":"demo-catalog-89","name":"Gel hydroalcoolique","emoji":"🧴","category":"Entretien","sort":6072},{"id":"demo-catalog-90","name":"Essuie-tout","emoji":"🧻","category":"Entretien","sort":6073},{"id":"demo-catalog-91","name":"Sacs poubelle","emoji":"🗑️","category":"Entretien","sort":6074},{"id":"demo-catalog-92","name":"Mouchoirs","emoji":"🤧","category":"Entretien","sort":6075},{"id":"demo-catalog-93","name":"Savon","emoji":"🧼","category":"Entretien","sort":6076},{"id":"demo-catalog-94","name":"Pansements","emoji":"🩹","category":"Entretien","sort":6077},{"id":"demo-catalog-95","name":"Désinfectant","emoji":"🧪","category":"Entretien","sort":6078},{"id":"demo-catalog-96","name":"Gants jetables","emoji":"🧤","category":"Entretien","sort":6101},{"id":"demo-catalog-97","name":"Spray nettoyant","emoji":"🧴","category":"Entretien","sort":6102},{"id":"demo-catalog-98","name":"Papier toilette","emoji":"🧻","category":"Entretien","sort":6103},{"id":"demo-catalog-99","name":"Sacs congélation","emoji":"🛍️","category":"Entretien","sort":6104},{"id":"demo-catalog-100","name":"Balai","emoji":"🧹","category":"Entretien","sort":6105},{"id":"demo-catalog-101","name":"Pelle et balayette","emoji":"🧹","category":"Entretien","sort":6106},{"id":"demo-catalog-102","name":"Brosse pour tableau","emoji":"🧽","category":"Entretien","sort":6107},{"id":"demo-catalog-103","name":"Éponges nettoyantes","emoji":"🧽","category":"Entretien","sort":6108},{"id":"demo-catalog-104","name":"Masques","emoji":"😷","category":"Entretien","sort":6109},{"id":"demo-catalog-105","name":"Thermomètre","emoji":"🌡️","category":"Entretien","sort":6110},{"id":"demo-catalog-106","name":"Trousse de secours","emoji":"⛑️","category":"Entretien","sort":6111}];
// Scénarios fictifs Andrea. Aucun profil ou achat réel n’est importé.
const now=()=>new Date().toISOString();
const relativeDay=d=>{const x=new Date(today()+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+d);return x.toISOString().slice(0,10)};
const nextSundayOffset=(7-current.getUTCDay())%7||7;
const relativeHour=h=>new Date(Date.now()+h*3600000).toISOString();
const supplyFixtures=[];
function item(name,qty,price=null){const a=catalogue.find(x=>x.name===name)||catalogue[0];return {item_id:a.id,name:a.name,emoji:a.emoji,qty,unit_price:price}}
function order(id,who,group,status,items,extra={}){return {id,member_id:'demo-'+who.toLowerCase(),who,group,status,items,needed_on:relativeDay(5),created_at:relativeHour(-4),decision_due_at:relativeHour(20),events:[{at:relativeHour(-4),text:'Demande envoyée (démo)'}],...extra}}
const bought=(id,who,group,status,items,extra={})=>order(id,who,group,status,items,{amount:items.reduce((a,x)=>a+x.qty*x.unit_price,0),spent_on:relativeDay(-2),invoice_due:relativeDay(nextSundayOffset),grace_until:relativeDay(nextSundayOffset+7),invoice_received:false,...extra});
if(materialScenario)supplyFixtures.push(
 order('demo-pending-1','Sarah','SK1','pending',[item('Feutres',2),item('Feuilles blanches',1)]),
 order('demo-pending-2','Paul','BBZ','pending',[item('Crayons de couleur',3)],{created_at:relativeHour(-17),decision_due_at:relativeHour(7)}),
 order('demo-afie-1','Noah','SK2/CK','to_control',[item('Feuilles blanches',2)],{manager_decided_at:relativeHour(-3),decision_due_at:relativeHour(21),events:[{at:relativeHour(-7),text:'Demande envoyée (démo)'},{at:relativeHour(-3),text:'Andrea : avis favorable · transmis à Afie'}]}),
 order('demo-approved-1','Emma','BBZ','approved',[item('Feutres',2)],{events:[{at:relativeHour(-10),text:'Afie : commande validée · achat autorisé'}]}),
 bought('demo-buy-1','Léa','SK1','bought',[item('Feutres',2,5.50),item('Feuilles blanches',1,7.50)]),
 bought('demo-buy-2','Inès','TTF/TTG','bought',[item('Crayons de couleur',2,6.25)],{invoice_received:true}),
 bought('demo-done-1','Samuel','TTF/TTG','reimbursed',[item('Feuilles blanches',1,4.90)],{invoice_received:true,spent_on:relativeDay(-14),events:[{at:relativeHour(-24),text:'Facture reçue et remboursement clôturé'}]}),
 order('demo-timeout-1','David','SK1','refused',[item('Feutres',1)],{created_at:relativeHour(-28),decision_due_at:relativeHour(-4),reason:'Absence de validation dans les 24 h',events:[{at:relativeHour(-4),text:'Refus automatique : délai de 24 h dépassé'}]}),
 order('demo-cancelled-1','Nina','SK2/CK','cancelled',[item('Feuilles blanches',1)],{reason:'Demande annulée par le moniteur',events:[{at:relativeHour(-2),text:'Demande annulée : Andrea, Afie et admin informés (simulation)'}]})
);
const supplyEvent=(r,text)=>{r.events.push({at:now(),text});};
function expireSupply(){for(const r of supplyFixtures){if(['pending','to_control'].includes(r.status)&&Date.parse(r.decision_due_at)<=Date.now()){r.reason='Absence de validation dans les 24 h';r.status='refused';supplyEvent(r,'Refus automatique : délai dépassé')}}}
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
 if(path==='/rest/v1/planning_services'&&method==='GET')return response(dateFilter(planning.filter(r=>r.first_name===person.first_name).sort((a,b)=>a.service_date.localeCompare(b.service_date)),u,'service_date'));
 if(path==='/rest/v1/absences'&&method==='GET'){
  let a=[...absence];if(u.searchParams.get('cancelled_at')==='is.null')a=a.filter(x=>!x.cancelled_at);
  a=dateFilter(dateFilter(a,u,'date_from'),u,'date_to');return response(a);
 }
 if(path==='/rest/v1/posts'&&method==='GET')return response(posts.filter(p=>u.searchParams.get('kind')==='eq.'+p.kind));
 if(path==='/rest/v1/child_allergies'&&method==='GET')return response([]);
 if(path==='/rest/v1/supply_items'&&method==='GET')return response(catalogue);
 if(path==='/rest/v1/notifications'&&method==='GET')return response(notifs);
 if(path==='/rest/v1/notifications'&&method==='PATCH'){notifs=notifs.map(n=>({...n,read_at:new Date().toISOString()}));return response([])}
 if(path==='/rest/v1/notifications'&&method==='DELETE'){notifs=[];return response([])}
 if(!path.startsWith('/rest/v1/rpc/'))return refused();
 switch(name){
 case 'my_department_permissions':return response({position:afieScenario?'head':null,group_approval:false,final_approval_available:afieScenario,publish_targets:afieScenario?['all']:[],statistics:afieScenario||adminScenario});
 case 'admin_member_list':return adminScenario?response(directory.map(d=>({...d,role:d.role_marker,active:true,account_status:'Actif'}))):refused();
 case 'current_published_verse':return response(verse);
 case 'planning_month':return response(planning.filter(x=>x.service_date.startsWith(String(body.p_month||'').slice(0,7))));
 case 'team_directory':return response(directory);
 case 'editable_team_assignments':return response([]);
 case 'contact_report_allowed':case 'effectif_can_manage':case 'effectif_can_select_group':return response(false);
 case 'effectif_generation':return response(1);
 case 'effectif_duties':return response(effectifScenario?[duty]:[]);
 case 'effectif_registry':return allowedDuty(body)?response(registry):refused();
 case 'effectif_submit_v3':{
  if(!allowedDuty(body)||body.p_generation!==1||!body.p_operation_id)return refused();
  if(operations.has(body.p_operation_id))return response(operations.get(body.p_operation_id));
  const kids=body.p_kids;if(!Array.isArray(kids)||kids.some(k=>typeof k.present!=='boolean'||!['F','G'].includes(k.s)||k.group_code!=='SK1')||!['RAS','Compliqué'].includes(body.p_status)||(body.p_status==='Compliqué'&&(!body.p_comment?.trim()||body.p_comment.length>100)))return response({message:'Termine l’appel et le bilan.'},400);
  if(body.p_expected_revision!==duty.revision)return response({message:'Le bilan a changé. Actualise.'},409);
  const known=new Set(registry.map(k=>k.child_id));if(kids.some(k=>k.child_id?!known.has(k.child_id):!k.client_id)||registry.some(k=>!kids.some(x=>x.child_id===k.child_id)))return refused();
  const stable=kids.map(k=>{const {client_id,allergy_status,allergens,allergy_instructions,allergy_details,...safe}=k;return {...safe,child_id:k.child_id||'demo-child-'+client_id}});
  const revision=new Date().toISOString();Object.assign(duty,{submitted:true,status:body.p_status,comment:body.p_comment,kids:stable,revision});
  registry=stable.map(k=>({...k,present:null,can_mark_first_visit:false}));
  const result={id:'demo-bilan-sarah',submitted:true,revision};operations.set(body.p_operation_id,result);return response(result);
 }
 case 'effectif_allergies':case 'effectif_allergy_fiches':case 'service_gaps_open':return response([]);
 case 'my_service_today':case 'my_open_gap':return response(null);
 case 'member_published_programme':{
  const k=String(body.p_month||'').slice(0,7),ds=dates.filter(d=>d.startsWith(k));return response({has_planning:ds.length>0,verse:ds.length?verse:'',days:ds.map(d=>({date:d,message:['Servir avec joie','Le bon Samaritain','La foi au quotidien','Aimer son prochain','La prière','Le pardon','Jésus, le plus beau cadeau','La reconnaissance','Marcher dans la lumière','Les fruits de l’Esprit'][dates.indexOf(d)%10],activity:['Atelier créatif : carte de gratitude','Jeux collectifs','Goûter partagé','Atelier crêpes','Activité : coloriage et dessin','Atelier chocolat','Spectacle de Noël','Jeux de mémoire','Atelier créatif : marque-page','Cinéma et popcorn'][dates.indexOf(d)%10]}))});}
 case 'declare_absence':{
  const {p_kind,p_from,p_to}=body;if(!['Vacances','Maladie','Indisponibilité','Imprévu'].includes(p_kind)||!/^\d{4}-\d{2}-\d{2}$/.test(p_from)||!/^\d{4}-\d{2}-\d{2}$/.test(p_to)||p_from<today()||p_to<p_from)return response({message:'Vérifie le type et les dates.'},400);
  const lead_days=dayDifference(p_from,today()),status=lead_days<=7&&p_kind!=='Maladie'?'unjustified':'normal';
  const id='demo-absence-'+(++counter);absence.unshift({id,kind:p_kind,date_from:p_from,date_to:p_to,declared_at:new Date().toISOString(),lead_days,status,cancelled_at:null});
  return response({id,status,notified:0,services:planning.filter(r=>r.first_name==='Sarah'&&r.service_date>=p_from&&r.service_date<=p_to).length});
 }
 case 'cancel_absence':{const a=absence.find(x=>x.id===body.p_id);if(!a)return refused();a.cancelled_at=new Date().toISOString();return response({});}
 case 'mark_posts_read':for(const id of body.p_ids||[])readPosts.add(id);return response({});
 case 'supply_role':return response(materialRole);
 case 'supply_queue':if(!materialScenario)return refused();expireSupply();return response({requests:supplyFixtures.filter(r=>['pending','to_control','approved'].includes(r.status)),today:today()});
 case 'supply_folders':if(!materialScenario)return refused();expireSupply();return response({requests:supplyFixtures.filter(r=>['bought','reimbursed','closed','refused','cancelled','refund_refused'].includes(r.status)),today:today()});
 case 'supply_stats':{if(!materialScenario)return refused();if(demoParams.get('vide')==='1')return response([]);const agg={};for(const r of supplyFixtures.filter(r=>['bought','reimbursed'].includes(r.status))){const month=r.spent_on.slice(0,7),key=month+'|'+r.group;const a=agg[key]||(agg[key]={month,group:r.group,spent:0,reimbursed:0,n:0});a.spent+=r.amount;a.reimbursed+=r.status==='reimbursed'?r.amount:0;a.n++}return response(Object.values(agg))}
 case 'supply_edit':{if(!andreaScenario)return refused();expireSupply();const r=supplyFixtures.find(x=>x.id===body.p_id&&x.status==='pending');if(!r||!body.p_items?.length||body.p_items.some(i=>!catalogue.some(a=>a.id===i.item_id)||!Number.isInteger(i.qty)||i.qty<1||i.qty>99))return refused();r.items=body.p_items.map(i=>({...i,...catalogue.find(a=>a.id===i.item_id)}));supplyEvent(r,'✏️ Andrea : liste ajustée');return response({})}
 case 'supply_decide':{if(!andreaScenario&&!afieScenario)return refused();expireSupply();const r=supplyFixtures.find(x=>x.id===body.p_id);if(!r)return refused();const action=body.p_action;if(andreaScenario&&r.status==='pending'&&['manager_ok','manager_refuse'].includes(action)){if(action==='manager_ok'){r.status='to_control';r.manager_decided_at=now();r.decision_due_at=relativeHour(24);supplyEvent(r,'Andrea : avis favorable · transmis à Afie (24 h)')}else{r.status='refused';r.reason='Demande refusée par Andrea';supplyEvent(r,'Demande refusée · moniteur informé (simulation)')}return response({})}if(afieScenario&&r.status==='to_control'&&['controller_ok','controller_refuse'].includes(action)){r.status=action==='controller_ok'?'approved':'refused';if(r.status==='refused')r.reason='Demande refusée par Afie';supplyEvent(r,r.status==='approved'?'Afie : commande validée · achat autorisé':'Afie : demande refusée · moniteur informé (simulation)');return response({})}return refused()}
 case 'supply_invoice_received':{if(!andreaScenario)return refused();const r=supplyFixtures.find(x=>x.id===body.p_id&&x.status==='bought');if(!r)return refused();r.invoice_received=true;supplyEvent(r,'Andrea : facture reçue');return response({})}
 case 'supply_reimburse':{if(!andreaScenario)return refused();const r=supplyFixtures.find(x=>x.id===body.p_id&&x.status==='bought'&&x.invoice_received);if(!r)return refused();r.status='reimbursed';supplyEvent(r,'Andrea : remboursement confirmé et dossier clôturé (simulation)');return response({})}
 case 'supply_refuse_refund':{if(!andreaScenario)return refused();const r=supplyFixtures.find(x=>x.id===body.p_id&&x.status==='bought'&&!x.invoice_received);if(!r)return refused();r.status='refund_refused';r.reason='Facture non remise';supplyEvent(r,'Remboursement refusé · moniteur informé (simulation)');return response({})}
 case 'supply_cancel_manager':{if(!andreaScenario)return refused();expireSupply();const r=supplyFixtures.find(x=>x.id===body.p_id&&['pending','to_control','approved'].includes(x.status));if(!r)return refused();r.status='cancelled';r.reason='Demande annulée par Andrea';supplyEvent(r,'Demande annulée · Afie, admin et moniteur informés (simulation)');return response({})}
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
window.__SC_DEMO__=Object.freeze({isolated:true,profile:andreaScenario?'Andrea · Référente matériel':afieScenario?'Afie · Responsable du département':adminScenario?'Ashley · Administration':effectifScenario?'Moniteur désigné pour l’effectif':'Moniteur standard',andreaScenario,afieScenario,adminScenario,materialScenario,effectifScenario,serviceDate,publishedMonths:months.slice()});
document.addEventListener('DOMContentLoaded',()=>{document.title+=' — démonstration';const logout=document.getElementById('logout');if(logout)logout.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();if(confirm('Réinitialiser la démonstration ?'))location.reload()},true)});
})();
