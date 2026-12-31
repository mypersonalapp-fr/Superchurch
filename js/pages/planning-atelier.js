// Confirmation dans la page (le confirm() du navigateur est bloqué dans la fenêtre intégrée de l'appli)
function scAsk(msg){return new Promise(res=>{
 const o=document.createElement('div');o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');
 o.style.cssText='position:fixed;inset:0;z-index:99999;background:#2a124a55;display:flex;align-items:flex-end;justify-content:center;padding:16px 14px max(18px,env(safe-area-inset-bottom));animation:fa-in .18s ease both';
 const b=document.createElement('div');b.style.cssText='width:100%;max-width:460px;background:linear-gradient(180deg,#fff,#efe6fb);border:2px solid #fff;border-radius:26px;box-shadow:0 6px 0 #d4c3ee,0 12px 30px #4a2a7a33;padding:22px 18px 18px;text-align:center;font:800 17px/1.4 Nunito,Arial,sans-serif;color:#3b1f6e';
 const t=document.createElement('p');t.style.cssText='margin:0 0 18px';t.textContent=msg;
 const r=document.createElement('div');r.style.cssText='display:flex;gap:12px';
 const mk=(txt,bg,sh,col)=>{const x=document.createElement('button');x.type='button';x.textContent=txt;x.style.cssText='flex:1;border:2px solid #fff;border-radius:18px;padding:14px 8px;font:800 16px Nunito,Arial,sans-serif;color:'+col+';background:'+bg+';box-shadow:0 4px 0 '+sh+';cursor:pointer;margin:0;min-height:0';return x};
 const no=mk('Annuler','linear-gradient(180deg,#fff,#f1e8fb)','#d4c3ee','#6a54a0'),ok=mk('Oui','linear-gradient(180deg,#5aa7f2,#2f7fe0)','#1f5fb0','#fff');
 const end=v=>{o.remove();res(v)};no.onclick=()=>end(false);ok.onclick=()=>end(true);o.onclick=e=>{if(e.target===o)end(false)};
 r.append(no,ok);b.append(t,r);o.append(b);document.body.append(o);ok.focus()})}
/* Atelier : import local, brouillons privés sur serveur, publication verrouillée. */
(()=>{'use strict';const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels=['BABIES','SK1','SK2','CHAMPIONS','TOPTEENS','TOPTEENS GARÇONS'],groups=['BBZ','SK1','SK2/CK','SK2/CK','TTF/TTG','TTF/TTG'],icons=['🧸','🚀','⭐','🏆','🎯','🎯'],colors=['#ffe59c','#cce5ff','#d9efbf','#d9efbf','#f8cfe4','#cce5ff'];
const groupTitle=(r,p,title)=>r===4&&!p?'Topteens filles':r===5?'Topteens garçons':title;
const demo=[['Esther','Lina','Noé'],['Julie','Sarah','Eva'],['Paul','Anna','Luc'],['Rose','Élie','Simon']].flatMap((a,i)=>a.map((name,j)=>({id:'demo-'+i+'-'+j,name,group:['BBZ','SK1','SK2/CK','TTF/TTG'][i],role:['Responsable','Moniteur','Aide'][j]})));
let serverDirectory=[],accessToken=null,absences=[]; let people=demo,teams={},raw={},merges={},extra=[],imported=false,month=(m=>m<'2027-01'?'2027-01':m)(new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}).slice(0,7)),day='',monthly=false,period=0,real=false,teachPick=null,cntPick=null,active=null,notifs=[],pending=null,candidateFile=null,archiveFile=null,currentDraftId=null,savedClean=false,userId=null,programmeDays=[],calendarEvents=[];
// Programme pédagogique conservé avec le brouillon de planning.
const programmeFromWorkbook=(rows,m)=>{const by=new Map();for(const r of rows||[]){if(!['message','activity'].includes(r.kind)||typeof r.date!=='string'||!r.date.startsWith(m+'-'))continue;const text=String(r.text||'').trim();if(!text)continue;if(!by.has(r.date))by.set(r.date,{date:r.date,message:'',activity:''});const d=by.get(r.date),key=r.kind;if(!d[key].split('\n').includes(text))d[key]+=(d[key]?'\n':'')+text;}return [...by.values()].sort((a,b)=>a.date.localeCompare(b.date))};
const ignoredMeetings=(wb,m)=>{const bad=[...new Set((wb.programmeRows||[]).filter(r=>['meeting','meeting_note'].includes(r.kind)&&!r.date.startsWith(m+'-')).map(r=>r.date.slice(8)+'/'+r.date.slice(5,7)+'/'+r.date.slice(0,4)))];return bad.length?' ⚠ Réunion(s) ignorée(s), date hors du mois choisi : '+bad.join(', ')+'. Vérifie l’année dans l’onglet REUNIONS.':''};
const eventRows=(workbook,m)=>{const unique=new Map();for(const r of workbook.programmeRows||[]){if(!['meeting','meeting_note'].includes(r.kind)||!r.date.startsWith(m+'-'))continue;const audience=r.audience==='Plénière'?'all':r.audience==='Responsables'?'leaders':r.audience==='Groupe'?'group':'review';const e={date:r.date,kind:'meeting',title:r.text,time:r.time||'',audience,group_code:audience==='group'?r.group:null,slot:''};unique.set(JSON.stringify(e),e)}for(const r of workbook.collectiveEvents||[]){if(!r.date.startsWith(m+'-'))continue;const e={date:r.date,kind:'collective',title:r.text,time:'',audience:'all',group_code:null,slot:r.period?'afternoon':'morning'};unique.set(JSON.stringify(e),e)}return [...unique.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time))};
const eventLabel=e=>e.kind==='collective'?'Service collectif':e.audience==='all'?'Réunion plénière':e.audience==='leaders'?'Réunion des responsables':e.audience==='group'?'Réunion · '+e.group_code:'Réunion · destinataires à confirmer';
function renderEvents(){const target=$('tables');const list=calendarEvents.filter(e=>e.date===day&&(e.slot===''||e.slot===(period?'afternoon':'morning')));for(const e of list.reverse()){const c=document.createElement('article');c.className='studio-group';c.style.margin='8px 0';const h=document.createElement('strong');h.textContent='📅 '+eventLabel(e);const t=document.createElement('p');t.textContent=[e.time,e.title].filter(Boolean).join(' · ');c.append(h,t);if(e.audience==='review'){const sel=document.createElement('select');sel.setAttribute('aria-label','Destinataires de la réunion');sel.add(new Option('Sélectionner les destinataires',''));for(const [v,l] of [['all','Tous les monos'],['leaders','Responsables'],['BBZ','BBZ'],['SK1','SK1'],['SK2/CK','SK2/CK'],['TTF/TTG','TTF/TTG']])sel.add(new Option(l,v));sel.onchange=()=>{if(!sel.value)return;e.audience=['all','leaders'].includes(sel.value)?sel.value:'group';e.group_code=e.audience==='group'?sel.value:null;dirty();render()};c.append(sel)}target.prepend(c)}}
const programmePanel=document.createElement('details');programmePanel.className='panel verseBox';programmePanel.id='programmeBox';
const programmeSummary=document.createElement('summary'),programmeBody=document.createElement('div');programmePanel.append(programmeSummary,programmeBody);$('verseBox').after(programmePanel);
const programmeCount=()=>programmeDays.filter(d=>d.message.trim()||d.activity.trim()).length;
function updateProgrammeSummary(){programmeSummary.textContent='🎨 Messages & Activités du mois · '+programmeCount()+' date(s) renseignée(s)'}
function renderProgramme(){
 updateProgrammeSummary();if(!programmePanel.open)return;
 programmeBody.replaceChildren();const info=document.createElement('p');info.textContent='Les messages à enseigner et activités sont conservés avec le planning. Ils figurent dans le rapport mensuel après publication.';programmeBody.append(info);
 for(const d of [...new Set([...dates(),...programmeDays.map(x=>x.date)])].filter(x=>x.startsWith(month+'-')).sort()){
  const entry=programmeDays.find(x=>x.date===d)||{date:d,message:'',activity:''};
  const card=document.createElement('div');card.style.cssText='background:#fffaf0;border:1px solid #fff;border-radius:16px;padding:10px;margin:10px 0;text-align:center';
  const date=document.createElement('strong');date.style.cssText='display:block;font-size:14px';date.textContent=new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});card.append(date);
  const fields=document.createElement('div');fields.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px';
  for(const [k,label] of [['message','☀ Message du matin'],['activity','Activité de l’après-midi']]){const wrap=document.createElement('label');wrap.textContent=label;wrap.style.cssText='min-width:0;font-size:14px;font-weight:700;text-align:center';const input=document.createElement('textarea');input.rows=3;input.maxLength=4000;input.value=entry[k];input.style.cssText='display:block;width:100%;min-width:0;font-size:14px;margin-top:5px;box-sizing:border-box;text-align:center';input.setAttribute('aria-label',label+' '+d);input.oninput=()=>{let x=programmeDays.find(q=>q.date===d);if(!x){x={date:d,message:'',activity:''};programmeDays.push(x)}x[k]=input.value;dirty();updateProgrammeSummary()};wrap.append(input);fields.append(wrap)}card.append(fields);programmeBody.append(card);
 }
 const save=document.createElement('button');save.type='button';save.textContent='Garder dans le brouillon';save.style.cssText='width:100%;min-height:44px;background:#eee1fa;color:#8136a2;border-radius:16px;margin-top:8px;font-size:14px;text-align:center';
 const status=document.createElement('p');status.setAttribute('role','status');
 save.onclick=async()=>{if(save.disabled)return;save.disabled=true;try{await saveReal();status.textContent='Programme conservé dans le brouillon. Publie le planning pour le rendre accessible au rapport mensuel.'}catch(e){status.textContent=e.message||'Enregistrement impossible.'}finally{save.disabled=false}};
 const live=document.createElement('button');live.type='button';live.textContent='Mettre en ligne le programme maintenant';live.style.cssText='width:100%;min-height:44px;background:#8136a2;color:#fff;border-radius:16px;margin-top:8px;font-size:14px;text-align:center';
 live.onclick=async()=>{if(live.disabled)return;live.disabled=true;try{await connectPlanning();const dd=[...new Set([...dates(),...programmeDays.map(x=>x.date)])].filter(x=>x.startsWith(month+'-')).sort().map(x=>{const e=programmeDays.find(q=>q.date===x)||{};return {date:x,message:e.message||'',activity:e.activity||''}}).filter(e=>e.message.trim()||e.activity.trim());if(!dd.length){status.textContent='Rien à mettre en ligne : remplis au moins un message ou une activité.';return}await api('/rest/v1/rpc/publish_programme',{p_days:dd});status.textContent='Programme mis en ligne pour les jours remplis. Les autres jours ne changent pas. Il est visible dans « Activités et messages », sans passer par un brouillon.'}catch(e){status.textContent=e.message||'Mise en ligne impossible.'}finally{live.disabled=false}};
 programmeBody.append(live,save,status);
}
programmePanel.addEventListener('toggle',()=>{if(programmePanel.open)renderProgramme()});
const displayName=m=>{const n=normalized(m.name+' '+(m.last||''));return ({'abigail mubama':'Abi','audrey gourtaud':'Drey','audrey brunoir':'Audrey B.','inedride guindoud':'Iné','keilyne ait-mouffok':'Kayline','theophile billard':'Théo'})[n]||m.name};
const person=id=>people.find(p=>p.id===id),key=(d,p,r)=>d+'|'+p+'|'+r,fmt=d=>d.slice(8)+'/'+d.slice(5,7),team=k=>teams[k]||[];
function dates(){let [y,m]=month.split('-').map(Number),a=[];for(let i=1;i<=new Date(y,m,0).getDate();i++)if(new Date(y,m-1,i).getDay()===0)a.push(month+'-'+String(i).padStart(2,'0'));return [...new Set([...a,...extra,...calendarEvents.map(e=>e.date)])].filter(d=>d.startsWith(month+'-')).sort()}
function span(d,p,r){if(r===5&&p)return 0;if(r===5&&imported&&!Object.keys(teams).some(k=>k.endsWith('|5')))return 0;if(imported){if(p&&new Date(d+'T12:00:00').getDay()!==0&&![0,1,2,3,4,5].some(j=>merges[key(d,p,j)])&&!team(key(d,p,1)).length&&!team(key(d,p,3)).length)return r===0||r===2?2:r===1||r===3?0:1;for(let j=0;j<r;j++)if(j+(merges[key(d,p,j)]||1)>r)return 0;return merges[key(d,p,r)]||1}if(!p)return 1;return r===0||r===2?2:r===1||r===3?0:1}
function conflicts(){let seen=new Set(),out=[];for(const [k,a] of Object.entries(teams)){let d=k.split('|')[0];for(let x of a){let id=d+'|'+x.id;if(seen.has(id))out.push({d,id:x.id});seen.add(id)}}return out}
const absentOn=(id,d)=>absences.find(a=>a.member_id===id&&d>=a.date_from&&d<=a.date_to);
function absentConflicts(){let out=[];for(const [k,a] of Object.entries(teams)){let d=k.split('|')[0];for(let x of a){let ab=absentOn(x.id,d);if(ab)out.push({d,id:x.id,bad:ab.status==='unjustified'})}}return out}
function dirty(){savedClean=false;$('state').textContent='Brouillon';$('feedback').textContent=''}
const DAY=86400000,dn=d=>Date.UTC(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8)),MOIS=['janv','févr','mars','avr','mai','juin','juil','août','sept','oct','nov','déc'];
const exempt=id=>{const m=person(id);return !m||m.role==='Responsable'};
const near=(x,y)=>(x.d===y.d&&x.p!==y.p)||Math.abs(dn(x.d)-dn(y.d))===7*DAY;
function placedOf(id){const o=[];for(const [k,a] of Object.entries(teams))if(a.some(x=>x.id===id)){const [d,p]=k.split('|');o.push({d,p:+p,k})}return o}
/* Règle de service retirée le 24/12 : aucun signalement ni blocage. */
function clashWith(){return null}
function ruleConflicts(){return []}
const when=o=>fmt(o.d)+(o.p?' après-midi':' matin');
function missionIcon(type){const paths={teacher:'<path d="M12 7v14M3 4c4-1 7 0 9 3 2-3 5-4 9-3v14c-4-1-7 0-9 3-2-3-5-4-9-3z"/>',normal:'<circle cx="9" cy="7" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M16 4a3 3 0 0 1 0 6M22 21v-3a6 6 0 0 0-4-5"/>',training:'<path d="M12 21v-9M12 15C4 15 3 8 3 8c6-1 9 2 9 7M12 11c0-6 4-8 9-8 0 5-3 8-9 8M7 21h10"/>',aide:'<path d="m3 13 5 5 9-5c3-2 5 1 2 3l-9 5-7-5M8 13l4-3c3-2 5 1 2 3l-3 2M12 4c-3-4-7 1 0 6 7-5 3-10 0-6z"/>'};return '<svg class="mission-svg '+type+'" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[type]+'</svg>'}
function autoCounters(){
 /* Effectif désigné automatiquement : l'accompagnateur (nom noir) en priorité, sinon le mono qui enseigne ; on tourne dans le mois et dans la journée. */
 const used={},dayUsed={};
 const keys=Object.keys(teams).filter(k=>teams[k].length).sort((a,b)=>{const [da,pa,ra]=a.split('|'),[db,pb,rb]=b.split('|');return da<db?-1:da>db?1:(+pa-+pb)||(+ra-+rb)});
 for(const k of keys){
  const a=teams[k];a.forEach(x=>{x.counter=false});
  const ok=x=>{const m=person(x.id);return m&&!m.missing&&!x.training&&['Moniteur','Responsable'].includes(m.role)};
  let pool=a.filter(x=>ok(x)&&!x.teacher);if(!pool.length)pool=a.filter(x=>ok(x)&&x.teacher);
  if(!pool.length)continue;
  const d=k.split('|')[0];
  pool.sort((x,y)=>((dayUsed[d+x.id]?1:0)-(dayUsed[d+y.id]?1:0))||((used[x.id]||0)-(used[y.id]||0)));
  const c=pool[0];c.counter=true;used[c.id]=(used[c.id]||0)+1;dayUsed[d+c.id]=1;
 }
}
function missionIcons(m,x){return missionIcon(m.role==='Aide'?'aide':x.training||m.role==='Formation'?'training':x.teacher?'teacher':'normal')+(x.counter?' <span title="Effectif">🔢</span>':'')}
function chipHtml(x,k,d,flag,pickMode){const m=person(x.id);if(!m)return '';const name=displayName(m),ab=absentOn(x.id,d),can=(pickMode==='c'?['Moniteur','Responsable'].includes(m.role):!['Aide','Formation'].includes(m.role))&&!ab;
 const cls='chip2 '+(x.teacher?'teacher ':'')+(x.counter?'counter ':'')+(m.role==='Aide'?'aide ':'')+(x.training?'training ':'')+(ab?(ab.status==='unjustified'?'abs-r ':'abs-y '):'')+(pickMode&&can?'pick ':'')+(flag?'bad':'');
 const inner=(ab?'🔒 ':'')+esc(name)+' <span class="mission-icons">'+missionIcons(m,x)+'</span>'+(m.missing?' <small title="Fiche manquante" style="color:#a66b16">⚠</small>':'')+(x.teacher?' <small>enseigne</small>':'')+(x.counter?' <small>effectif</small>':'');
 return pickMode&&can?'<button class="'+cls+'" data-'+(pickMode==='c'?'cnt':'teach')+'="'+k+'" data-id="'+esc(x.id)+'" aria-label="'+esc(name)+(pickMode==='c'?' fait l’effectif':' enseigne')+'">'+inner+'</button>':'<span class="'+cls+'">'+inner+'</span>'}
function render(){renderProgramme();const ds=dates();if(!ds.includes(day))day=ds[0];const p=period,cols=monthly?ds:[day],bad=conflicts(),abs=absentConflicts(),rules=ruleConflicts(),ruleKeys=new Set(rules.flatMap(r=>[r.id+'|'+r.a.k,r.id+'|'+r.b.k]));
 $('dayChips').hidden=monthly||$('tables').hidden;$('dayChips').innerHTML=ds.map(d=>'<button class="dchip'+(d===day?' on':'')+'" data-day="'+d+'" aria-label="'+(new Date(d+'T12:00:00').getDay()===0?'Dimanche ':'Service exceptionnel ')+fmt(d)+'"><small>'+new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short'})+'</small><b>'+d.slice(8)+'</b><progress max="100" value="'+Math.round(labels.filter((_,r)=>span(d,p,r)&&team(key(d,p,r)).some(x=>x.counter)).length/Math.max(1,labels.filter((_,r)=>span(d,p,r)).length)*100)+'"></progress><small>'+Math.round(labels.filter((_,r)=>span(d,p,r)&&team(key(d,p,r)).some(x=>x.counter)).length/Math.max(1,labels.filter((_,r)=>span(d,p,r)).length)*100)+'%</small></button>').join('');
 $('periodTabs').innerHTML=[0,1].map(i=>'<button class="ptab'+(i===p?' on':'')+'" data-period="'+i+'">'+(i?'⛅ Après-midi':'☀️ Matin')+'</button>').join('');
 const cell=(d,r)=>{const s=span(d,p,r);if(!s)return null;const k=key(d,p,r),a=team(k),title=groupTitle(r,p,labels.slice(r,r+s).join(' / '));
  return {s,k,title,html:(teachPick===k?'<div class="hint">Touche le prénom de celui qui enseigne</div>':'')+(cntPick===k?'<div class="hint">Touche le prénom de celui qui fait l’effectif</div>':'')+a.map(x=>chipHtml(x,k,d,bad.some(b=>b.d===d&&b.id===x.id)||ruleKeys.has(x.id+'|'+k),teachPick===k?'t':cntPick===k?'c':'')).join('')+(raw[k]?'<div class="raw">Excel : '+esc(raw[k].text)+'</div><label><input type="checkbox" data-reviewed="'+k+'" '+(raw[k].reviewed?'checked':'')+'> Import vérifié</label>':'')+(!p&&a.some(x=>{const m=person(x.id);return m&&!['Aide','Formation'].includes(m.role)&&!absentOn(x.id,d)})?'<button class="teachbtn'+(teachPick===k?' on':'')+'" data-pick="'+k+'" aria-label="Choisir qui enseigne : '+esc(title)+'">'+(teachPick===k?'✕':(monthly?'📖':'📖 Qui enseigne ?'))+'</button>':'')+(a.some(x=>{const m=person(x.id);return m&&['Moniteur','Responsable'].includes(m.role)&&!absentOn(x.id,d)})?'<button class="teachbtn cntbtn'+(cntPick===k?' on':'')+'" data-cpick="'+k+'" aria-label="Choisir qui fait l’effectif : '+esc(title)+'">'+(cntPick===k?'✕':(monthly?'🔢':'🔢 Effectif ?'))+'</button>':'')+'<button class="plus" data-cell="'+k+'" aria-label="Ajouter à '+esc(title)+' '+fmt(d)+'">+</button>'}};
 const tile=(r,title)=>'<div class="group" style="background:linear-gradient(#ffffffaa,transparent),'+colors[r]+'"><b>'+icons[r]+'</b>'+title+'</div>';
 if(monthly){$('tables').innerHTML='<section class="panel gridm"><div class="scroll" tabindex="0" aria-label="Planning '+(p?'après-midi':'matin')+'"><table style="--table-width:'+(100+cols.length*140)+'px"><colgroup><col class="rowgroup">'+cols.map(()=>'<col>').join('')+'</colgroup><thead><tr><th>Groupe</th>'+cols.map(d=>'<th>Dim '+fmt(d)+'</th>').join('')+'</tr></thead><tbody>'+labels.map((n,r)=>{if(!cols.some(d=>span(d,p,r)))return '';return '<tr><td>'+tile(r,groupTitle(r,p,n))+'</td>'+cols.map(d=>{const c=cell(d,r);if(!c)return '';return '<td rowspan="'+(imported?c.s:1)+'"><div class="cell2'+(c.s>1&&!imported?' wide':'')+'">'+c.html+'</div></td>'}).join('')+'</tr>'}).join('')+'</tbody></table></div></section>'}
 else{$('tables').innerHTML='<div class="studio-legend" style="display:flex;flex-wrap:wrap;gap:8px;font-size:12px;margin:8px 0"><span title="Aide" aria-label="Aide" style="color:#8136a2">✿</span><span title="Formation" aria-label="Formation">🌱</span><span title="Effectif" aria-label="Effectif">🔢</span>'+(!p?'<span title="Enseignement" aria-label="Enseignement">📖</span>':'')+'</div><div class="studio-service">'+(p?'Service libre':'Service du matin')+' · '+labels.reduce((n,_,r)=>n+team(key(day,p,r)).length,0)+' affectation(s)</div><div class="studio-cards">'+labels.map((n,r)=>{const s=span(day,p,r);if(!s)return '';const k=key(day,p,r),a=team(k),title=groupTitle(r,p,labels.slice(r,r+s).join(' / ')),count=a.filter(x=>x.counter).length;return '<article class="studio-group" style="--group-color:'+['#f9dfca','#fae8a9','#dcefd3','#dce7fa','#efdbef','#e1ddfa'][r]+'"><header><button type="button" class="studio-group-title" data-cell="'+k+'">'+['🍼','🌈','⭐','🏆','⚡','⚡'][r]+' '+esc(title)+'</button><button type="button" class="studio-add" data-cell="'+k+'" aria-label="Composer '+esc(title)+'">⊕</button></header><div class="studio-members">'+a.map(x=>{const m=person(x.id);return m?'<button type="button" class="studio-name '+(x.teacher?'teacher':x.training?'training':m.role==='Aide'?'aide':'')+'" data-cell="'+k+'">'+esc([m.name,m.last].filter(Boolean).join(' '))+' <span class="mission-icons">'+missionIcons(m,x)+'</span>'+'</button>':''}).join('')+'</div><div class="studio-meta">'+a.length+' membre(s)</div><button type="button" class="studio-count '+(count?'complete':'')+'" data-cpick="'+k+'" title="Désigner la personne chargée de l’effectif" aria-label="Désigner la personne chargée de l’effectif">🔢 '+count+'/1 <span>'+(count?'✓':'◌')+'</span></button>'+(!p&&a.length?'<button type="button" class="studio-teach" data-pick="'+k+'" title="Désigner la personne qui enseigne" aria-label="Désigner la personne qui enseigne">📖</button>':'')+((teachPick===k||cntPick===k)?'<div class="studio-roles">'+a.map(x=>chipHtml(x,k,day,false,teachPick===k?'t':'c')).join('')+'</div>':'')+'</article>'}).join('')+'</div>'}

 document.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{day=b.dataset.day;render()});
 document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{period=+b.dataset.period;render()});
 document.querySelectorAll('[data-cell]').forEach(b=>b.onclick=()=>open(b.dataset.cell));
 document.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{teachPick=teachPick===b.dataset.pick?null:b.dataset.pick;cntPick=null;render()});
 document.querySelectorAll('[data-cpick]').forEach(b=>b.onclick=()=>{cntPick=cntPick===b.dataset.cpick?null:b.dataset.cpick;teachPick=null;render()});
 document.querySelectorAll('[data-cnt]').forEach(b=>b.onclick=()=>{remember();let a=team(b.dataset.cnt),x=a.find(t=>t.id===b.dataset.id),on=!x.counter;a.forEach(t=>t.counter=false);x.counter=on;cntPick=null;dirty();render()});
 document.querySelectorAll('[data-teach]').forEach(b=>b.onclick=()=>{remember();let a=team(b.dataset.teach),x=a.find(t=>t.id===b.dataset.id),on=!x.teacher;a.forEach(t=>t.teacher=false);x.teacher=on;teachPick=null;dirty();render()});
 document.querySelectorAll('[data-reviewed]').forEach(b=>b.onchange=()=>{raw[b.dataset.reviewed].reviewed=b.checked;dirty();render()});
 const unresolved=Object.values(raw).filter(x=>!x.reviewed).length;
 $('issues').innerHTML=bad.length||abs.length||rules.length||unresolved?'<div class="alert">'+(bad.length?'Doublons : '+bad.map(b=>esc(person(b.id)?.name)+' · '+fmt(b.d)).join(', ')+'<br>':'')+(rules.length?'Service trop rapproché (pas matin + après-midi, ni deux dimanches de suite) : '+rules.map(r=>esc(person(r.id)?.name)+' · '+when(r.a)+' et '+when(r.b)).join(', ')+'<br>':'')+(abs.length?'Absences déclarées (à remplacer avant publication) : '+abs.map(b=>esc(person(b.id)?.name)+' · '+fmt(b.d)+(b.bad?' (injustifiée)':'')).join(', ')+'<br>':'')+(unresolved?unresolved+' cellule(s) Excel à vérifier manuellement.':'')+'</div>':'';
 if(unresolved){const b=document.createElement('button');b.type='button';b.className='teachbtn';b.style.cssText='display:block;width:100%;margin:12px 0;padding:14px;background:#6941a5;color:white;border-radius:12px;font-weight:700';b.textContent='Valider tous les imports ('+unresolved+')';b.onclick=()=>{Object.values(raw).forEach(x=>x.reviewed=true);dirty();render()};$('issues').appendChild(b);}
 const meetingsToReview=calendarEvents.filter(e=>e.audience==='review');if(meetingsToReview.length){const p=document.createElement('p');p.className='alert';p.textContent='Réunions à confirmer : '+[...new Set(meetingsToReview.map(e=>fmt(e.date)))].join(', ')+'. Choisis leurs destinataires.';$('issues').append(p)}renderEvents();$('publish').disabled=!!(calendarEvents.some(e=>e.audience==='review')||bad.length||abs.length||rules.length||unresolved||!Object.values(teams).some(a=>a.length));}
function open(k){active=k;let [d,p,r]=k.split('|');$('pickTitle').textContent=groupTitle(+r,+p,labels.slice(+r,+r+span(d,+p,+r)).join(' / ')); $('pickDate').textContent=fmt(d)+' · '+(+p?'Après-midi':'Matin');$('all').checked=false;$('search').value='';categories();memberFilter='Tous';pickerBefore=snapshot();categories();document.body.classList.add('studio-picking');$('picker').hidden=false;$('picker').setAttribute('open','');window.scrollTo(0,0)}
function placedPills(){const el=$('placed');if(!active||!el)return;const [d]=active.split('|');const a=team(active);$('pickCount').textContent=a.length+' choisi(s)';el.innerHTML=a.length?a.map(x=>{const m=person(x.id);return m?'<button type="button" class="chip2 pillx'+(x.teacher?' teacher':'')+(m.role==='Aide'?' aide':'')+'" data-rm="'+esc(x.id)+'" aria-label="Retirer '+esc(m.name)+'">'+(x.teacher?'📖 ':x.counter?'🔢 ':'')+esc(displayName(m))+' ✕</button>':''}).join(''):'<span class="nobody">Personne pour l’instant</span>';el.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{teams[active]=team(active).filter(x=>x.id!==b.dataset.rm);dirty();render();categories()})}
let memberFilter='Tous',undoStack=[],pickerBefore=null;
function snapshot(){return JSON.stringify({teams,raw,merges,extra})}
function remember(){undoStack.push(snapshot());if(undoStack.length>40)undoStack.shift()}
function categories(){if(!active)return;placedPills();const [d,p,r]=active.split('|'),allowed=new Set(groups.slice(+r,+r+span(d,+p,+r))),q=normalized($('search').value),all=$('all').checked;const status=m=>{if(absentOn(m.id,d))return 'Absent·e';const same=placedOf(m.id).find(o=>o.d===d&&o.k!==active);if(same)return 'Déjà en service · '+(same.p?'Après-midi':'Matin');const clash=clashWith(m.id,d,+p,active);return clash?'Service rapproché · '+when(clash):''};const chosen=team(active);$('done').textContent='✓ Valider l’équipe ('+chosen.length+')';$('pickerFilters').innerHTML='<div class="studio-filters">'+['Tous','Disponibles','Moniteurs','Aides','Formation'].map(f=>'<button type="button" data-filter="'+f+'" aria-pressed="'+(memberFilter===f)+'">'+f+'</button>').join('')+'</div>';$('categories').innerHTML='<div class="studio-picker-grid">'+people.filter(m=>(all||allowed.has(m.group)||m.group==='Superchurch')&&normalized(m.name+' '+(m.last||'')+' '+displayName(m)).includes(q)&&(memberFilter==='Tous'||memberFilter==='Disponibles'&&!status(m)||memberFilter==='Moniteurs'&&['Moniteur','Responsable'].includes(m.role)||memberFilter==='Aides'&&m.role==='Aide'||memberFilter==='Formation'&&m.role==='Formation')).sort((a,b)=>a.name.localeCompare(b.name,'fr')).map(m=>{const selected=chosen.some(x=>x.id===m.id),s=status(m);return '<div class="studio-person-wrap"><button type="button" class="studio-person'+(selected?' selected':'')+'" data-person="'+esc(m.id)+'" aria-pressed="'+selected+'" '+(!selected&&s?'disabled':'')+'><span>'+ (s&&!selected?'🔒':selected?'✓':'♙')+'</span><strong>'+esc([m.name,m.last].filter(Boolean).join(' '))+'</strong><small>'+esc(m.role)+'</small><small>'+placedOf(m.id).length+' service(s)</small><small class="'+(s?'unavailable':'available')+'">'+esc(s||'Disponible*')+'</small></button>'+(selected&&m.role!=='Aide'?'<div class="mission-choice">'+(!+p?'<button type="button" data-mission="teacher" data-mid="'+esc(m.id)+'" aria-label="Enseignement" aria-pressed="'+!!chosen.find(x=>x.id===m.id).teacher+'">'+missionIcon('teacher')+'</button>':'')+['normal','training'].map(t=>'<button type="button" data-mission="'+t+'" data-mid="'+esc(m.id)+'" aria-label="'+(t==='normal'?'Accompagnement':'Formation')+'" aria-pressed="'+(t==='training'?!!chosen.find(x=>x.id===m.id).training:!chosen.find(x=>x.id===m.id).training&&!chosen.find(x=>x.id===m.id).teacher)+'">'+missionIcon(t)+'</button>').join('')+(['Moniteur','Responsable'].includes(m.role)?'<button type="button" data-mission="counter" data-mid="'+esc(m.id)+'" aria-label="Effectif" aria-pressed="'+!!chosen.find(x=>x.id===m.id).counter+'">🔢</button>':'')+'</div>':'')+'</div>'}).join('')+'</div>'; $('categories').querySelectorAll('[data-mission]').forEach(b=>b.onclick=()=>{const x=team(active).find(x=>x.id===b.dataset.mid),t=b.dataset.mission;if(!x)return;if(t==='counter'){if(x.training)return;const next=!x.counter;team(active).forEach(y=>y.counter=false);x.counter=next}else{if(t==='teacher'&&+p)return;if(t==='teacher')team(active).forEach(y=>y.teacher=false);x.teacher=t==='teacher';x.training=t==='training';if(x.training)x.counter=false}dirty();render();categories()});$('pickerFilters').querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{memberFilter=b.dataset.filter;categories()});$('categories').querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>{const id=b.dataset.person;if(!pickerBefore)pickerBefore=snapshot();teams[active]=chosen.some(x=>x.id===id)?chosen.filter(x=>x.id!==id):[...chosen,{id,teacher:false,counter:false,training:person(id).role==='Formation'}];dirty();render();categories()})}
 $('all').onchange=categories;$('search').oninput=categories;$('done').onclick=()=>{if(pickerBefore&&pickerBefore!==snapshot())undoStack.push(pickerBefore);pickerBefore=null;$('picker').hidden=true;$('picker').removeAttribute('open');document.body.classList.remove('studio-picking');active=null;$('categories').replaceChildren()};$('close').onclick=()=>{if(pickerBefore){const s=JSON.parse(pickerBefore);({teams,raw,merges,extra}=s);render()}pickerBefore=null;$('picker').hidden=true;$('picker').removeAttribute('open');document.body.classList.remove('studio-picking');active=null;$('categories').replaceChildren()};$('picker').onclose=()=>{active=null;$('categories').replaceChildren()};
 const nav=document.createElement('nav');nav.className='studio-nav';nav.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';nav.innerHTML='<button type="button" data-view="compose" aria-pressed="true"><span aria-hidden="true">▣</span>Composer</button><button type="button" data-view="month" aria-pressed="false"><span aria-hidden="true">▦</span>Mensuel</button>'; document.querySelector('.monthsel').before(nav);nav.querySelectorAll('button').forEach(b=>b.onclick=()=>{monthly=b.dataset.view==='month';nav.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render()});
 $('month').onchange=e=>{if(imported||calendarEvents.length||programmeCount()||Object.values(teams).some(a=>a.length)){e.target.value=month;$('feedback').textContent='Terminez le brouillon actuel avant de changer de mois.';return}month=e.target.value;extra=[];programmeDays=[];calendarEvents=[];setVerse('');loadVerse();render()};
 const verseMonth=()=>month+'-01';
 let verseRevision=0,verseDirty=false,verseLoadSequence=0;
 function verseHint(){const t=$('verseText').value.trim();$('verseHint').textContent=t?(t.length>34?t.slice(0,34)+'…':t):'à saisir'}
 function setVerse(t){verseRevision++;verseDirty=false;$('verseText').value=t||'';verseHint()}
 function notifyVerseChanged(){if(window.parent!==window)window.parent.postMessage({type:'sc-planning-verse-changed'},location.origin)}
 function clearWithdrawnVerse(target){if(verseMonth()===target){setVerse('');$('verseState').textContent='Verset retiré avec le planning.'}notifyVerseChanged()}
 async function loadVerse(refresh=false){const target=verseMonth(),revision=verseRevision,seq=++verseLoadSequence;try{await connectPlanning();const r=await api('/rest/v1/monthly_verses?select=text&month_start=eq.'+target,null,'GET');if(seq===verseLoadSequence&&target===verseMonth()&&revision===verseRevision&&!verseDirty&&(refresh||!$('verseText').value.trim()))setVerse(r?.[0]?.text||'')}catch{}}
 async function saveVerse(){const target=verseMonth(),revision=verseRevision,t=$('verseText').value;await connectPlanning();await api('/rest/v1/rpc/set_monthly_verse',{p_month:target,p_text:t});if(target===verseMonth()&&revision===verseRevision)verseDirty=false;notifyVerseChanged()}
 $('verseText').oninput=()=>{verseRevision++;verseDirty=true;verseHint();$('verseState').textContent=''};
 window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===window.parent&&e.data?.type==='sc-planning-refresh-verse'&&!verseDirty)loadVerse(true)});
 $('saveVerse').onclick=async()=>{const b=$('saveVerse');b.disabled=true;try{await saveVerse();$('verseState').textContent=$('verseText').value.trim()?'✓ Verset enregistré pour '+month.slice(5)+'/'+month.slice(0,4):'Verset retiré'}catch(e){$('verseState').textContent='Non enregistré : '+(e.message||'erreur')}finally{b.disabled=false}};
 const addExtra=()=>{let d=$('extra').value;if(d&&!d.startsWith(month+'-')){$('extra').value='';$('feedback').textContent='Choisis une date du mois affiché.';return}if(d&&!dates().includes(d)){remember();extra.push(d);day=d;dirty();render();$('extra').value=''}else if(d){$('extra').value='';$('feedback').textContent='Cette date est déjà dans le planning.'}};
 $('addDate').onclick=()=>{if($('extra').value){addExtra();return}try{$('extra').showPicker()}catch{$('extra').focus();$('feedback').textContent='Choisis la date, puis elle sera ajoutée.'}};
 $('extra').onchange=addExtra;
 let composerChosen=false;const showComposer=v=>{$('composer').hidden=!v};const syncComposer=()=>{};
 $('manual').onclick=()=>{composerChosen=true;$('importPanel').hidden=true;showComposer(true)};$('importButton').onclick=()=>{composerChosen=true;$('importPanel').hidden=false;showComposer(false)};
 $('file').addEventListener('change',()=>{$('preview').textContent=$('file').files[0]?'Fichier sélectionné : '+$('file').files[0].name+' — clique sur Lire le fichier.':'Aucun fichier sélectionné.'});
 $('readFile').onclick=async()=>{let b=$('readFile');b.disabled=true;$('preview').textContent='Lecture locale…';try{candidateFile=$('file').files[0];if(!candidateFile)throw Error('Sélectionne un fichier Excel .xlsx.');if(typeof window.readPlanningWorkbook!=='function')throw Error('Lecteur Excel non chargé. Actualise la page.');let timer;try{pending=await Promise.race([window.readPlanningWorkbook(candidateFile),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Lecture trop longue. Vérifie que le fichier est téléchargé sur ton téléphone puis réessaie.')),20000)})])}finally{clearTimeout(timer)};$('preview').innerHTML='<p>'+pending.people.filter(p=>p.role!=='Formation').length+' membres · '+pending.dates.length+' dates · '+Object.keys(pending.raw).length+' cellules remplies · '+eventRows(pending,pending.month).length+' réunion(s) / service(s) collectif(s).'+ignoredMeetings(pending,pending.month)+' Les correspondances et couleurs doivent être vérifiées.</p><button id="applyImport">'+((currentDraftId||Object.keys(raw).length||Object.values(teams).some(a=>a.length))?'Remplacer le brouillon par cet import':'Importer le planning')+'</button>';$('applyImport').onclick=()=>{people=pending.people;teams=pending.teams;autoCounters();raw=pending.raw;merges=pending.merges;extra=pending.dates;month=pending.month;programmeDays=programmeFromWorkbook(pending.programmeRows,month);calendarEvents=eventRows(pending,month);imported=true;archiveFile=candidateFile;candidateFile=null;currentDraftId=null;$('month').value=month;$('verse').textContent=pending.verse;setVerse(pending.verse);pending=null;$('preview').textContent='Import chargé. Le fichier est gardé en sauvegarde privée jusqu’à la publication, puis supprimé.';$('importPanel').hidden=true;showComposer(true);dirty();render()}}catch(e){$('preview').textContent='Import impossible : '+e.message}finally{b.disabled=false}};
 let planningConnection=null,planningConnectedAt=0;
 async function connectPlanning(){
 if(accessToken&&Date.now()-planningConnectedAt<20000)return;
 if(planningConnection)return planningConnection;
 planningConnection=connectPlanningOnce();try{await planningConnection;planningConnectedAt=Date.now()}finally{planningConnection=null}
 }
 async function connectPlanningOnce(){
 let saved=JSON.parse(sessionStorage.getItem('superchurch.auth.tab.v1'+SC_ENV.NS)||'null');if(!saved?.refresh_token){try{const q=JSON.parse(localStorage.getItem('superchurch.auth.keep.v1'+SC_ENV.NS)||'null');if(q?.refresh_token&&q.exp>Date.now())saved={refresh_token:q.refresh_token}}catch{}}
 if(!saved?.refresh_token)throw Error('Connecte-toi depuis Mon espace.');
 const session=await api('/auth/v1/token?grant_type=refresh_token',{refresh_token:saved.refresh_token});
 sessionStorage.setItem('superchurch.auth.tab.v1'+SC_ENV.NS,JSON.stringify({refresh_token:session.refresh_token}));try{const q=JSON.parse(localStorage.getItem('superchurch.auth.keep.v1'+SC_ENV.NS)||'null');if(q&&q.exp>Date.now())localStorage.setItem('superchurch.auth.keep.v1'+SC_ENV.NS,JSON.stringify({refresh_token:session.refresh_token,exp:q.exp}))}catch{}
 accessToken=session.access_token;userId=session.user?.id||null;
 serverDirectory=await api('/rest/v1/rpc/planning_import_directory',{});
 if(!serverDirectory.length)throw Error('Annuaire indisponible ou droits insuffisants.');
 absences=await api('/rest/v1/rpc/planning_availability',{});if(!Array.isArray(absences))throw Error('Indisponibilités non vérifiables : réessaie avant de modifier le planning.');
 }
 async function api(path,body,method='POST',extra={}){
 const res=await fetch(SC_ENV.API+''+path,{method,headers:{apikey:SC_ENV.KEY,'Content-Type':'application/json',...extra,...(accessToken?{Authorization:'Bearer '+accessToken}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});
 if(!res.ok){if(res.status===401){accessToken=null;planningConnectedAt=0}let detail='';try{const d=await res.json();detail=d.message||d.error_description||''}catch{}throw Error(detail||'Requête refusée ('+res.status+').');}
 const text=await res.text();return text?JSON.parse(text):null;
 }
 // SC-PLN-DRAFTS-02 : cases mensuelles, droits et endpoints existants.
 let draftRows=[],draftMonth='',draftPage=0,draftBusy=false,draftLoadSeq=0,draftMessage='';
 const draftCards=document.createElement('section');draftCards.id='draftCards';draftCards.className='sc-draft-cards';draftCards.setAttribute('aria-label','Mes brouillons par mois');
 const draftLegacy=$('draftChoices');draftLegacy.before(draftCards);draftLegacy.hidden=true;
 const draftLabel=m=>new Date(m+'-15T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
 const draftText=(tag,t,cl)=>{const e=document.createElement(tag);e.textContent=t;if(cl)e.className=cl;return e};
 const draftButton=(text,handler,cl='')=>{const b=draftText('button',text,cl);b.type='button';b.onclick=handler;return b};
 function refreshDraftCards(){
   draftCards.replaceChildren();
   const months=[...new Set(draftRows.map(r=>r.month_start.slice(0,7)))];
   if(draftMonth&&!months.includes(draftMonth)){draftMonth='';draftPage=0}
   const head=draftText('h3',draftMonth?draftLabel(draftMonth):'Brouillons par mois','sc-draft-title');draftCards.append(head);if(draftMessage)draftCards.append(draftText('p',draftMessage,'sc-draft-empty'));
   if(draftMonth)draftCards.append(draftButton('‹ Tous les mois',()=>{draftMonth='';draftPage=0;refreshDraftCards()},'sc-draft-nav'));
   const sources=draftMonth?draftRows.filter(r=>r.month_start.startsWith(draftMonth)):months;
   if(!sources.length){draftCards.append(draftText('p','Aucun brouillon enregistré.','sc-draft-empty'));return}
   const size=draftMonth&&window.innerHeight<=800?2:4,max=Math.max(0,Math.ceil(sources.length/size)-1);draftPage=Math.min(max,Math.max(0,draftPage));
   const grid=draftText('div','','sc-draft-grid');
   sources.slice(draftPage*size,draftPage*size+size).forEach(item=>{
     if(!draftMonth){
       const b=draftButton('',()=>{draftMonth=item;draftPage=0;refreshDraftCards()},'sc-draft-month');
       b.dataset.draftMonth=item;const count=draftRows.filter(x=>x.month_start.startsWith(item)).length;
       b.append(draftText('span','📁','sc-draft-icon'),draftText('strong',draftLabel(item)),draftText('small',count+' brouillon'+(count>1?'s':'')));grid.append(b);
     }else{
       const row=item,c=draftText('article','','sc-draft-item');c.dataset.draftId=row.id;
       c.append(draftText('span','📄','sc-draft-icon'),draftText('strong','Brouillon'),draftText('small',new Date(row.created_at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})));
       const b=draftButton('Reprendre',async()=>{if(draftBusy)return;draftBusy=true;draftMessage='';refreshDraftCards();try{$('savedDrafts').value=row.id;if(await openDraft()){const d=$('savedDrafts').closest('details');if(d)d.open=false;await show('manual');window.scrollTo(0,0)}}catch(e){draftMessage=e.message}finally{draftBusy=false;refreshDraftCards()}},'sc-draft-resume'),del=draftButton('Supprimer',async()=>{if(draftBusy)return;draftBusy=true;draftMessage='';b.disabled=del.disabled=true;try{await removeDraft(row.id)}finally{draftBusy=false;refreshDraftCards()}},'sc-draft-delete');
       b.disabled=del.disabled=draftBusy;c.append(b,del);grid.append(c);
     }
   });draftCards.append(grid);
   if(max>0){const nav=draftText('div','','sc-draft-pagination'),prev=draftButton('‹',()=>{draftPage--;refreshDraftCards()},'sc-draft-nav'),next=draftButton('›',()=>{draftPage++;refreshDraftCards()},'sc-draft-nav');prev.disabled=draftPage===0;next.disabled=draftPage===max;prev.setAttribute('aria-label','Page précédente');next.setAttribute('aria-label','Page suivante');nav.append(prev,draftText('span',(draftPage+1)+' / '+(max+1)),next);draftCards.append(nav)}
 }
 async function listDrafts(){
   const seq=++draftLoadSeq;
   await connectPlanning();
   const rows=[];let offset=0;
   while(true){const part=await api('/rest/v1/planning_imports?select=id,month_start,created_at&status=eq.draft&order=month_start.desc,created_at.desc,id.desc&limit=100&offset='+offset,null,'GET');if(!Array.isArray(part))throw Error('Liste des brouillons indisponible.');rows.push(...part);if(part.length<100)break;offset+=part.length}
   if(seq!==draftLoadSeq)return;
   draftRows=rows.filter(r=>r.id&&/^\d{4}-\d{2}/.test(String(r.month_start))&&Number.isFinite(Date.parse(r.created_at))).sort((a,b)=>b.month_start.localeCompare(a.month_start)||b.created_at.localeCompare(a.created_at));
   const select=$('savedDrafts'),selected=select.value;select.replaceChildren();
   for(const row of draftRows){const o=document.createElement('option');o.value=row.id;o.textContent=row.month_start.slice(0,7)+' · '+new Date(row.created_at).toLocaleString('fr-FR');select.append(o)}
   if(draftRows.some(r=>r.id===selected))select.value=selected;
   $('openDraft').disabled=!draftRows.length;$('deleteDraft').disabled=!draftRows.length;refreshDraftCards();
   $('feedback').textContent=draftRows.length?draftRows.length+' brouillon(s) disponible(s).':'Aucun brouillon serveur enregistré.';
 }
 async function openDraft(){
 if(! $('savedDrafts').value) return;
 if(Object.values(teams).some(a=>a.length)&&!await scAsk('Remplacer le planning affiché par ce brouillon ?'))return;
 await connectPlanning();
 const rows=await api('/rest/v1/planning_imports?select=id,month_start,assignments,programme_days,calendar_events&id=eq.'+encodeURIComponent($('savedDrafts').value)+'&status=eq.draft',null,'GET');
 if(rows.length!==1)throw Error('Brouillon introuvable.');
 const d=rows[0], nextPeople=serverDirectory.map(v=>({id:v.id,name:v.first_name,last:v.last_name,group:v.group_code,role:v.role})), nextTeams={},nextMerges={},nextDates=[];
 for(const a of d.assignments){
 const parts=a.section.split('/'),r=parts[0]==='TOPTEENS FILLES'?4:labels.indexOf(parts[0]),p=a.slot==='afternoon'?1:0;
 if(r<0||!nextPeople.some(m=>m.id===a.member_id))throw Error('Une fiche du brouillon est inactive ou introuvable.');
 const k=key(a.service_date,p,r);
 if(parts.length>1)nextMerges[k]=parts.length;
 (nextTeams[k]??=[]).push({id:a.member_id,teacher:a.teacher,counter:!!a.counter,training:nextPeople.find(m=>m.id===a.member_id)?.role==='Formation'});nextDates.push(a.service_date);
 }
 people=nextPeople;teams=nextTeams;merges=nextMerges;extra=[...new Set(nextDates)];raw={};imported=d.assignments.some(a=>a.section==='TOPTEENS'&&a.slot==='morning');month=d.month_start.slice(0,7);programmeDays=Array.isArray(d.programme_days)?d.programme_days:[];calendarEvents=Array.isArray(d.calendar_events)?d.calendar_events:[];day='';$('month').value=month;currentDraftId=d.id;archiveFile=null;$('verse').textContent='';$('importPanel').hidden=true;composerChosen=true;showComposer(true);render();savedClean=true;$('state').textContent='Brouillon serveur';setVerse('');await loadVerse(true);$('feedback').textContent='Brouillon chargé. Enregistrer crée une nouvelle version ; aucune publication.';{try{const files=await api('/rest/v1/planning_import_files?select=storage_path&import_id=eq.'+encodeURIComponent(d.id)+'&order=uploaded_at.desc&limit=1',null,'GET');if(files?.length){const res=await fetch(SC_ENV.API+'/storage/v1/object/authenticated/planning-archive/'+files[0].storage_path.split('/').map(encodeURIComponent).join('/'),{cache:'no-store',headers:{apikey:SC_ENV.KEY,Authorization:'Bearer '+accessToken}});if(!res.ok)throw Error('Sauvegarde Excel indisponible');if(res.ok){const original=new File([await res.blob()],'Planning.xlsx');const workbook=await window.readPlanningWorkbook(original);if(workbook.month===month){const recovered=calendarEvents.length?[]:eventRows(workbook,month);const existingDates=new Set(Object.keys(teams).filter(k=>teams[k]?.length).map(k=>k.split('|')[0]));const missingDates=[...new Set(Object.keys(workbook.teams).filter(k=>workbook.teams[k]?.length&&!existingDates.has(k.split('|')[0])).map(k=>k.split('|')[0]))];let recoveredDates=0;if(missingDates.length&&await scAsk('Récupérer les affectations du fichier Excel pour '+missingDates.map(fmt).join(', ')+' ? Les dates déjà composées restent inchangées.')){const restored={},restoredMerges={};for(const [k,entries] of Object.entries(workbook.teams)){if(!missingDates.includes(k.split('|')[0])||!entries.length)continue;restored[k]=entries.map(x=>{const originalPerson=workbook.people.find(p=>p.id===x.id);if(!originalPerson||originalPerson.missing)throw Error('Correspondance de moniteur non confirmée pour '+fmt(k.split('|')[0]));let matches=people.filter(p=>normalized(p.name)===normalized(originalPerson.name)&&normalized(p.last)===normalized(originalPerson.last));if(matches.length>1)matches=matches.filter(p=>p.group===originalPerson.group&&p.role===originalPerson.role);if(matches.length!==1)throw Error('Correspondance de moniteur non confirmée pour '+fmt(k.split('|')[0]));return {...x,id:matches[0].id}});if(workbook.merges[k])restoredMerges[k]=workbook.merges[k]}const previousTeams=teams;teams=restored;autoCounters();teams=previousTeams;Object.assign(teams,restored);Object.assign(merges,restoredMerges);extra=[...new Set([...extra,...missingDates])];recoveredDates=missingDates.length;}if(recovered.length||recoveredDates){if(recovered.length)calendarEvents=recovered;archiveFile=original;dirty();render();$('feedback').textContent=recovered.length+' événement(s) et '+recoveredDates+' date(s) récupérés du fichier original. Enregistre un nouveau brouillon après vérification.'}}}}}catch(e){$('feedback').textContent='Brouillon chargé. Réunions : récupération de la sauvegarde indisponible, réimporte le fichier original.'}}return true;
 }
 function draftAction(button,fn){button.disabled=true;fn().catch(e=>{$('feedback').textContent=e.message}).finally(()=>{button.disabled=button.id==='openDraft'&&!$('savedDrafts').value})}
 $('listDrafts').onclick=()=>draftAction($('listDrafts'),listDrafts);
 $('openDraft').onclick=()=>draftAction($('openDraft'),async()=>{if(await openDraft())await show('manual')});
 const deleteDraft=document.createElement('button');
 deleteDraft.id='deleteDraft';deleteDraft.type='button';deleteDraft.textContent='Supprimer le brouillon sélectionné';deleteDraft.disabled=true;
 $('openDraft').after(deleteDraft);
 $('savedDrafts').addEventListener('change',()=>{deleteDraft.disabled=!$('savedDrafts').value});
 async function removeDraft(id){if(!id||!await scAsk('Supprimer définitivement ce brouillon enregistré ? Le planning publié ne sera pas modifié.'))return;deleteDraft.disabled=true;try{await connectPlanning();const deleted=await api('/rest/v1/planning_imports?id=eq.'+encodeURIComponent(id)+'&status=eq.draft',null,'DELETE',{Prefer:'return=representation'});if(!Array.isArray(deleted)||deleted.length!==1)throw Error('Aucun brouillon supprimé : vérifie tes autorisations.');if(currentDraftId===id){teams={};raw={};merges={};extra=[];programmeDays=[];calendarEvents=[];imported=false;archiveFile=null;currentDraftId=null;savedClean=false;day='';localStorage.removeItem(SC_ENV.IS_TEST?'sc-planning-carnet-test-v2':'sc-planning-carnet-demo-v2');dirty();render()}await listDrafts();draftMessage='Brouillon supprimé. '+$('savedDrafts').options.length+' restant(s).';$('feedback').textContent=draftMessage}catch(e){draftMessage=e.message;$('feedback').textContent=e.message}finally{deleteDraft.disabled=!$('savedDrafts').value}}
 deleteDraft.onclick=()=>removeDraft($('savedDrafts').value);

 const normalized=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
 async function saveReal(){
 if(!imported&&!real)throw Error('Connecte-toi depuis Mon espace pour enregistrer.');
 if(conflicts().length||Object.values(raw).some(x=>!x.reviewed))throw Error('Vérifie les cellules et les doublons.');
 await connectPlanning();
 let assignments=[];const noProfile=new Map();
 for(const [k,a] of Object.entries(teams)){
 const [date,p,r]=k.split('|');const section=+r===5?'TOPTEENS GARÇONS':+r===4&&!+p&&(!imported||Object.keys(teams).some(k=>k.endsWith('|5')))?'TOPTEENS FILLES':labels.slice(+r,+r+span(date,+p,+r)).join('/');
 for(const x of a){
 const m=person(x.id); if(!m)throw Error('Membre introuvable.');
 let matches=serverDirectory.filter(v=>v.id===m.id);if(!matches.length)matches=serverDirectory.filter(v=>normalized(v.first_name)===normalized(m.name)&&normalized(v.last_name)===normalized(m.last));if(matches.length>1)matches=matches.filter(v=>v.group_code===m.group&&v.role===m.role);
 /* Fiche absente ou ambiguë : jamais bloquant, on enregistre le prénom seul. */
 if(matches.length!==1){const name=[m.name,m.last].filter(Boolean).join(' ').slice(0,100),id=name.trim().toLowerCase()+'|'+date;if(!noProfile.has(id)){noProfile.set(id,name);assignments.push({training_name:name,service_date:date,slot:+p?'afternoon':'morning',group_code:groups[+r],section,teacher:false,counter:false})}continue;}
 
 assignments.push({member_id:matches[0].id,service_date:date,slot:+p?'afternoon':'morning',group_code:groups[+r],section,teacher:!+p&&!x.training&&!!x.teacher,counter:!x.training&&!!x.counter});
 }
 }
 if(!assignments.length)throw Error('Aucune affectation à enregistrer.');
 const saved=await api('/rest/v1/planning_imports',{month_start:month+'-01',assignments,calendar_events:calendarEvents,programme_days:programmeDays.filter(d=>d.date.startsWith(month+'-')&&(d.message.trim()||d.activity.trim()))},'POST',{Prefer:'return=representation'});
 currentDraftId=saved?.[0]?.id||null;savedClean=!!currentDraftId;
 let archived='';
 if(archiveFile&&currentDraftId&&userId){
  try{
   const path=userId+'/'+crypto.randomUUID()+'.xlsx';
   const up=await fetch(SC_ENV.API+'/storage/v1/object/planning-archive/'+path,{method:'POST',headers:{apikey:SC_ENV.KEY,Authorization:'Bearer '+accessToken,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},body:archiveFile});
   if(!up.ok)throw Error('archive');
   await api('/rest/v1/planning_import_files',{storage_path:path,import_id:currentDraftId});
   archived=' Fichier Excel gardé en sauvegarde privée (supprimé à la publication, 30 jours maximum).';archiveFile=null;
  }catch{archived=' Le fichier Excel n’a pas pu être mis en sauvegarde ; le brouillon est bien enregistré.'}
 }
 $('state').textContent='Brouillon serveur';$('feedback').textContent=assignments.length+' affectation(s) enregistrée(s). Pas encore publié.'+(noProfile.size?' Sans fiche : '+[...new Set(noProfile.values())].join(', ')+'.':'')+archived;
 }
 const actions=document.createElement('div');actions.className='studio-actions';actions.innerHTML='<button type="button" id="studioDuplicate">▣<span>Dupliquer</span></button><button type="button" id="studioUndo">↶<span>Annuler</span></button><button type="button" id="studioMore">⋯<span>Plus</span></button><button type="button" id="studioAssistant">✧ Assistant Planning</button>'; $('tables').after(actions);const more=document.createElement('div');more.hidden=true;more.className='studio-more';actions.after(more);$('studioMore').onclick=()=>{more.hidden=!more.hidden;more.replaceChildren();if(!more.hidden){const label=document.createElement('label');label.textContent='Date exceptionnelle';const input=document.createElement('input');input.type='date';input.min=month+'-01';const [y,m]=month.split('-').map(Number);input.max=month+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0');input.onchange=()=>{if(!input.value.startsWith(month+'-'))return;if(!dates().includes(input.value)){remember();extra.push(input.value);dirty()}day=input.value;render();more.hidden=true};label.append(input);more.append(label)}};$('studioUndo').onclick=()=>{if(!undoStack.length){$('feedback').textContent='Aucune action à annuler.';return}const s=JSON.parse(undoStack.pop());({teams,raw,merges,extra}=s);dirty();render()};$('studioDuplicate').onclick=()=>{const targets=dates().filter(d=>d!==day);more.hidden=false;more.replaceChildren();const label=document.createElement('label');label.textContent='Copier cette équipe vers : ';const select=document.createElement('select');targets.forEach(d=>select.add(new Option(fmt(d),d)));const btn=document.createElement('button');btn.textContent='Dupliquer';btn.onclick=()=>{const target=select.value;if(!target)return;const entries=Object.entries(teams).filter(([k])=>k.startsWith(day+'|'+period+'|'));if(!entries.length)return; if(entries.some(([k,a])=>team(k.replace(day,target)).length||a.some(x=>placedOf(x.id).some(o=>o.d===target)||absentOn(x.id,target)||clashWith(x.id,target,period,k)))){$('feedback').textContent='Duplication impossible : équipe existante, absence ou conflit de service.';return}remember();entries.forEach(([k,a])=>teams[k.replace(day,target)]=JSON.parse(JSON.stringify(a)));dirty();render();more.hidden=true};label.append(select);more.append(label,btn)};$('studioAssistant').onclick=()=>{more.hidden=false;more.replaceChildren();const p=document.createElement('p');p.textContent='Assistant Planning : '+conflicts().length+' doublon(s), '+absentConflicts().length+' absence(s).';more.append(p);const missing=document.createElement('p');missing.textContent=dates().flatMap(d=>[0,1].flatMap(p=>labels.map((n,r)=>span(d,p,r)&&team(key(d,p,r)).length&&!team(key(d,p,r)).some(x=>x.counter)?fmt(d)+' · '+groupTitle(r,p,n):null).filter(Boolean))).join(' ; ')||'Aucun effectif manquant dans les équipes composées.';more.append(missing)};
 $('save').onclick=()=>{if((imported||real)){$('save').disabled=true;saveReal().catch(e=>{$('feedback').textContent=e.message}).finally(()=>{$('save').disabled=false});return}try{localStorage.setItem(window.SC_ENV?.IS_TEST?'sc-planning-carnet-test-v2':'sc-planning-carnet-demo-v2',JSON.stringify({month,teams,extra,people,raw,merges,imported,programmeDays,calendarEvents}));$('feedback').textContent='Brouillon fictif enregistré sur cet appareil.'}catch{$('feedback').textContent='Stockage local indisponible.'}};
 $('publish').onclick=()=>{if($('publish').disabled)return;if((imported||real)){publishReal();return}notifs=Object.entries(teams).flatMap(([k,a])=>a.filter(x=>x.teacher).map(x=>person(x.id)?.name+' — Enseignement '+fmt(k.split('|')[0])+' · '+labels[+k.split('|')[2]]+' · '+(+k.split('|')[1]?'Après-midi':'Matin')));$('state').textContent='Publié (simulation)';$('feedback').textContent=notifs.length+' notification(s) simulée(s). Aucune publication réelle.'};
 async function publishReal(){
 if(SC_ENV.IS_TEST){$('feedback').textContent='Pour publier en simulation, ouvre l’Espace test depuis l’accueil.';return;}
 if(window.SC_ENV?.IS_TEST&&!SC_ENV.API.startsWith('https://vetbicbysoguqasxuoff.supabase.co'))throw Error('Base test incorrecte.');
 const b=$('publish');b.disabled=true;
 try{
  if(!currentDraftId||!savedClean){$('feedback').textContent='Enregistrement du brouillon…';await saveReal()}
  if(!currentDraftId||!savedClean)throw Error('Le brouillon n’a pas pu être enregistré. Réessaie.');
  if(!await scAsk(SC_ENV.IS_TEST?'Publier dans la base TEST uniquement ?':'Publier ce planning ? Chaque moniteur sera notifié et le verra dans son calendrier.'))return;
  await connectPlanning();
  const already=await api('/rest/v1/rpc/planning_studio_snapshot',{p_month:month+'-01'});
  let replace=false;
  if(already.assignments.length){
   const dr=await api('/rest/v1/planning_imports?select=assignments&id=eq.'+encodeURIComponent(currentDraftId)+'&status=eq.draft',null,'GET');
   const dd=new Set((dr[0]?.assignments||[]).map(a=>a.service_date)),missing=[...new Set(already.assignments.map(a=>a.service_date))].filter(d=>!dd.has(d));
   if(missing.length){
    const list=[...dd].sort().map(d=>d.slice(8,10)+'/'+d.slice(5,7)).join(', ');
    if(!await scAsk('Ajouter ou remplacer seulement : '+list+' ? Les autres jours du planning publié ne changent pas.'))throw Error('Publication annulée.');
    const o=await api('/rest/v1/rpc/publish_planning_dates',{p_import:currentDraftId});
    $('state').textContent='Publié';$('feedback').textContent=o.services+' affectation(s) ajoutée(s) ('+list+'). Les autres jours n’ont pas changé.';return;
   }
   if(!await scAsk('Un planning est déjà publié pour ce mois. Le remplacer par celui-ci ?'))throw Error('Publication annulée.');replace=true}
  const verse=$('verseText').value;const out=await api('/rest/v1/rpc/planning_studio_publish',{p_import:currentDraftId,p_replace:replace,p_verse:verseDirty||verse.trim()?verse:null});verseDirty=false;notifyVerseChanged();
  $('state').textContent='Publié';$('feedback').textContent=out.services+' affectation(s) publiée(s)'+(SC_ENV.IS_TEST?' en base test':'')+', '+out.notifications+' notification(s) envoyée(s). Le fichier Excel de sauvegarde est supprimé.';
 }catch(e){$('feedback').textContent=e.message}
 finally{b.disabled=false}
 }
 const manage=document.createElement('div');manage.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0';
 const resetBtn=document.createElement('button'),withdrawBtn=document.createElement('button');
 for(const b of [resetBtn,withdrawBtn]){b.type='button';b.className=$('save').className;b.style.cssText='width:100%;min-width:0;white-space:normal;overflow-wrap:normal;padding:10px 6px;font-size:clamp(12px,3.4vw,16px);line-height:1.25;min-height:48px';manage.append(b)}
 resetBtn.textContent='Vider le brouillon actuel';withdrawBtn.textContent='Retirer le planning publié';
 resetBtn.hidden=true;withdrawBtn.hidden=true;manage.hidden=true;$('save').parentElement.after(manage);const draftBox=$('savedDrafts').closest('details');if(draftBox){draftBox.open=false;const summary=draftBox.querySelector('summary');if(summary)summary.textContent='Mes brouillons';draftBox.addEventListener('toggle',()=>{if(draftBox.open)listDrafts().catch(e=>{draftCards.replaceChildren(draftText('p',e.message,'sc-draft-empty'));$('feedback').textContent=e.message})});} $('openDraft').textContent='Reprendre';deleteDraft.textContent='Supprimer';
 if(window.SC_ENV?.IS_TEST){
 const panel=document.createElement('details'), summary=document.createElement('summary'), body=document.createElement('div');
 summary.textContent='Fiches manquantes';panel.append(summary,body);manage.after(panel);
 async function refreshMissing(){
 body.replaceChildren();await connectPlanning();
 const rows=await api('/rest/v1/rpc/planning_missing_profiles_list',{});
 summary.textContent='Fiches manquantes ('+rows.length+')';
 for(const row of rows){
 const card=document.createElement('div'), label=document.createElement('p'), search=document.createElement('input'), select=document.createElement('select'), btn=document.createElement('button');
 label.textContent=row.display_name+' · '+Math.max(0,Math.ceil((Date.parse(row.first_seen)+30*86400000-Date.now())/86400000))+' jours restants';
 search.placeholder='Rechercher la fiche créée';search.setAttribute('aria-label','Rechercher la fiche créée');
 select.setAttribute('aria-label','Fiche à rattacher');
 function filter(){select.replaceChildren(new Option('Choisir la fiche',''));const q=normalized(search.value);for(const m of serverDirectory){const name=[m.first_name,m.last_name].filter(Boolean).join(' ');if(q&&normalized(name).includes(q))select.add(new Option(name+' · '+m.group_code,m.id))}}
 search.oninput=filter;filter();
 btn.type='button';btn.className=$('save').className;btn.textContent='Rattacher à une fiche';
 btn.onclick=async()=>{if(!select.value)return ($('feedback').textContent='Choisis la fiche correspondante.');if(!await scAsk('Confirmer le rattachement à '+select.selectedOptions[0].textContent+' ?'))return;btn.disabled=true;try{const out=await api('/rest/v1/rpc/resolve_planning_missing_profile',{p_identity:row.identity_key,p_member:select.value});$('feedback').textContent=out.linked+' affectation(s) rattachée(s).';await refreshMissing()}catch(e){$('feedback').textContent=e.message}finally{btn.disabled=false}};
 card.style.cssText='display:grid;gap:8px;margin:12px 0;min-width:0';select.style.maxWidth='100%';card.append(label,search,select,btn);body.append(card);
 }
 if(!rows.length)body.textContent='Aucune fiche manquante.';
 }
 panel.addEventListener('toggle',()=>{if(panel.open)refreshMissing().catch(e=>{body.textContent=e.message})});
 }

 resetBtn.onclick=async()=>{if(!await scAsk('Vider le brouillon affiché ? Le planning publié et les brouillons serveur restent inchangés.'))return;teams={};raw={};merges={};extra=[];programmeDays=[];calendarEvents=[];imported=false;pending=null;candidateFile=null;archiveFile=null;currentDraftId=null;savedClean=false;day='';localStorage.removeItem(SC_ENV.IS_TEST?'sc-planning-carnet-test-v2':'sc-planning-carnet-demo-v2');render();$('feedback').textContent='Brouillon vidé. Tu peux importer un nouveau fichier.'};
 withdrawBtn.onclick=async()=>{const target=month+'-01';if(!await scAsk('Retirer toutes les affectations publiées du mois '+month+' en base '+(SC_ENV.IS_TEST?'TEST':'RÉELLE')+' ? Le planning, son programme pédagogique et son verset du mois seront retirés.'))return;withdrawBtn.disabled=true;try{await connectPlanning();const n=await api('/rest/v1/rpc/withdraw_planning_month',{p_month:target});clearWithdrawnVerse(target);$('feedback').textContent=n+' affectation(s) retirée(s) du mois '+target.slice(0,7)+'. Les brouillons restent disponibles.'}catch(e){$('feedback').textContent='Retrait impossible : '+e.message}finally{withdrawBtn.disabled=false}};
 $('bell').onclick=()=>{$('notificationList').innerHTML=notifs.map(n=>'<p>'+esc(n)+'</p>').join('')||'<p>Aucune notification simulée.</p>';$('notifications').showModal()};$('closeNotifications').onclick=()=>$('notifications').close();
 try{let s=JSON.parse(localStorage.getItem(window.SC_ENV?.IS_TEST?'sc-planning-carnet-test-v2':'sc-planning-carnet-demo-v2')||'null');if(s&&typeof s.month==='string'){month=s.month;teams=s.teams||{};extra=s.extra||[];programmeDays=Array.isArray(s.programmeDays)?s.programmeDays:[];calendarEvents=Array.isArray(s.calendarEvents)?s.calendarEvents:[];if(window.SC_ENV?.IS_TEST){people=s.people||people;raw=s.raw||{};merges=s.merges||{};imported=!!s.imported}$('month').value=month}}catch{}render();
 connectPlanning().then(()=>{const restored=window.SC_ENV?.IS_TEST?people.filter(p=>Object.values(teams).some(a=>a.some(x=>x.id===p.id))):[];people=serverDirectory.map(v=>({id:v.id,name:v.first_name.charAt(0).toUpperCase()+v.first_name.slice(1),last:v.last_name,group:v.group_code,role:v.role}));if(window.SC_ENV?.IS_TEST)people.push(...restored.filter(p=>!people.some(v=>v.id===p.id)));const ok=new Set(people.map(x=>x.id));for(const k of Object.keys(teams)){teams[k]=teams[k].filter(x=>ok.has(x.id));if(!teams[k].length)delete teams[k]}real=true;document.body.classList.add('sc-planning-authorized');$('state').textContent='Membres réels ('+people.length+')';render();loadVerse();syncComposer()}).catch(()=>{$('state').textContent='Connexion requise';hubStatus.textContent='Connexion au planning indisponible. Reviens à ton espace puis réessaie.';syncComposer()});
 // Studio commun à tous les comptes autorisés. Aucune donnée fictive si non connecté.
 const composer=$('composer'),studioTop=document.querySelector('.studio-top'),monthSelect=document.querySelector('.monthsel');
 const main=document.querySelector('main'), header=main.querySelector('header'), title=main.querySelector('h1'), draft=$('savedDrafts').closest('details'), verseBox=$('verseBox');
 const shell=document.createElement('nav'), grid=document.createElement('div'), content=document.createElement('section'), back=document.createElement('button'), titleRow=document.createElement('div');
 document.body.classList.add('sc-studio-common');shell.className='sc-studio-hub';grid.className='sc-studio-grid';content.className='sc-studio-card';content.hidden=true;titleRow.className='sc-studio-title';back.type='button';back.className='sc-studio-back';back.textContent='‹';
 title.before(titleRow);titleRow.append(back,title,document.createElement('span'));title.textContent='Planning Studio';titleRow.after(shell,content);shell.append(grid);
 const textEl=(tag,t,cl)=>{const e=document.createElement(tag);e.textContent=t;if(cl)e.className=cl;return e};
 const mk=(t,fn)=>{const b=textEl('button',t);b.type='button';b.onclick=fn;return b};
 const card=(icon,name,caption,fn)=>{const b=mk('',fn);b.append(textEl('span',icon),textEl('strong',name),textEl('small',caption));return b};
 let browseMonth=month;
 const selectedMonth=()=>browseMonth+'-01';
 let view='home',seq=0;
 function displayMonth(){const wrap=document.createElement('div');wrap.className='sc-studio-card sc-month-card';if(['published','withdraw'].includes(view)){const label=textEl('label','Mois concerné'),sel=$('month').cloneNode(true);sel.removeAttribute('id');sel.value=browseMonth;sel.setAttribute('aria-label','Mois concerné');sel.onchange=()=>{browseMonth=sel.value;show(view)};label.append(sel);wrap.append(label);monthSelect.hidden=true;studioTop.before(monthSelect)}else wrap.append(monthSelect);return wrap}
 const confirmLeave=async()=>!(!savedClean&&(Object.values(teams).some(a=>a.length)||programmeCount())&&!await scAsk('Le brouillon affiché contient des éléments non enregistrés. Continuer sans les modifier ?'));
 async function show(v){
  if(v!=='home'&&!real){hubStatus.textContent='Connexion ou autorisation de planning requise. Réessaie depuis ton espace.';return}
  const turn=++seq;view=v;hubStatus.textContent='';if(v==='home')$('feedback').textContent='';document.body.dataset.studioView=v;shell.hidden=v!=='home';content.hidden=!['published','withdraw','verse','programme','manual'].includes(v);content.replaceChildren();
  verseBox.hidden=v!=='verse';programmePanel.hidden=v!=='programme';draft.hidden=v!=='draft';studioTop.hidden=v!=='import';composer.hidden=v!=='manual';manage.hidden=true;resetBtn.hidden=true;withdrawBtn.hidden=true;
  $('manual').hidden=true;$('importButton').hidden=true;$('importPanel').hidden=v!=='import';
  back.setAttribute('aria-label',v==='home'?'Retour accueil':'Retour au menu planning');
  monthSelect.hidden=v==='home'||v==='draft'||v==='import';
  if(!monthSelect.hidden)content.append(displayMonth());else studioTop.before(monthSelect);
  if(v==='manual'){composerChosen=true;showComposer(true);withdrawBtn.hidden=true;programmePanel.hidden=true;render()}
  if(v==='draft'){draftMonth='';draftPage=0;const wasOpen=draft.open;draft.open=true;draftCards.replaceChildren(draftText('p','Chargement…'));if(wasOpen)listDrafts().catch(e=>{draftCards.replaceChildren(draftText('p',e.message))})}
  if(v==='programme'){programmePanel.open=true;renderProgramme()}
  if(v==='verse'){verseBox.open=true;await loadVerse(true)}
  if(v==='published'||v==='withdraw'){
   const out=document.createElement('div');out.className='sc-studio-results';out.append(textEl('p','Chargement…'));content.append(out);
   try{
    await connectPlanning();const target=selectedMonth(),rr=await api('/rest/v1/rpc/planning_studio_snapshot',{p_month:target});if(turn!==seq)return;
    const rows=rr.assignments||[];out.replaceChildren();out.append(textEl('p',rows.length?rows.length+' affectation(s) publiées':'Aucun planning publié pour ce mois.'));
    if(v==='withdraw'){
     out.append(textEl('p','Retirer ce planning retirera également son verset et le programme publié. Les brouillons restent conservés.'));
     const btn=mk('Retirer ce planning',async()=>{if(!await scAsk('Retirer définitivement le planning et le verset de '+target.slice(0,7)+' ?'))return;btn.disabled=true;try{await connectPlanning();await api('/rest/v1/rpc/withdraw_planning_month',{p_month:target});clearWithdrawnVerse(target);await show('withdraw')}catch(e){out.append(textEl('p',e.message));btn.disabled=false}});
     btn.disabled=!rows.length;out.append(btn);return
    }
    if(!rows.length)return;
    const ds=[...new Set([...rows.map(a=>a.service_date),...(rr.calendar_events||[]).map(e=>e.date)])].sort(),datesBox=document.createElement('div'),slots=document.createElement('div'),teamsBox=document.createElement('div');datesBox.className='sc-date-cards';slots.className='sc-slot-cards';teamsBox.className='sc-group-cards';
    let selected=ds[0],slot='morning';
    const build=()=>{datesBox.replaceChildren();slots.replaceChildren();teamsBox.replaceChildren();
     for(const d of ds){const b=mk(fmt(d),()=>{selected=d;build()});b.setAttribute('aria-pressed',String(selected===d));datesBox.append(b)}
     for(const [key,label] of [['morning','☀ Matin'],['afternoon','🌤 Après-midi']]){const b=mk(label,()=>{slot=key;build()});b.setAttribute('aria-pressed',String(slot===key));slots.append(b)}
     const groups=new Map();for(const a of rows.filter(a=>a.service_date===selected&&a.slot===slot)){const k=a.section||a.group_code;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(a)}
     for(const [g,members] of groups){const box=document.createElement('section');box.className='sc-group-card';box.append(textEl('h3',g));const names=document.createElement('div');names.className='sc-person-cards';for(const a of members){const n=textEl('span',(a.teacher?'📖 ':'')+(a.counter?'🔢 ':'')+(a.first_name||a.training_name||'Fiche inactive'));names.append(n)}box.append(names);teamsBox.append(box)}
     for(const e of (rr.calendar_events||[]).filter(e=>e.date===selected&&(!e.slot||e.slot===slot))){const box=document.createElement('section');box.className='sc-group-card';box.append(textEl('h3',eventLabel(e)),textEl('p',[e.time,e.title].filter(Boolean).join(' · ')));teamsBox.append(box)}if(!groups.size&&!(rr.calendar_events||[]).some(e=>e.date===selected&&(!e.slot||e.slot===slot)))teamsBox.append(textEl('p','Aucun service publié.'));
    };build();out.append(datesBox,slots,teamsBox);
    const edit=mk('Modifier dans le Studio',async()=>{
     if(!await confirmLeave())return;
     // Keep the entire published month. Never silently omit a missing/inactive assignment.
     try{
      const nextTeams={},nextMerges={},nextDates=[];const nextPeople=serverDirectory.map(v=>({id:v.id,name:v.first_name,last:v.last_name,group:v.group_code,role:v.role}));
      for(const a of rows){
       const parts=String(a.section).split('/'),r=parts[0]==='TOPTEENS FILLES'?4:labels.indexOf(parts[0]),p=a.slot==='afternoon'?1:0;
       let pid=a.member_id;if(!pid&&a.training_name){pid='t:'+String(a.training_name).trim().toLowerCase();if(!nextPeople.some(m=>m.id===pid))nextPeople.push({id:pid,name:a.training_name,last:'',group:a.group_code,role:'Formation'})}
       if(r<0||groups[r]!==a.group_code||!nextPeople.some(m=>m.id===pid)||typeof a.counter!=='boolean')throw Error('Une affectation ne peut pas être reprise sans perte. Le planning publié est intact.');
       const k=key(a.service_date,p,r);if(parts.length>1)nextMerges[k]=parts.length;
       (nextTeams[k]??=[]).push({id:pid,teacher:!!a.teacher,counter:a.counter,training:nextPeople.find(m=>m.id===pid).role==='Formation'});nextDates.push(a.service_date);
      }
      month=target.slice(0,7);$('month').value=month;people=nextPeople;teams=nextTeams;merges=nextMerges;extra=[...new Set(nextDates)];raw={};imported=true;programmeDays=(rr.programme_days||[]).map(d=>({date:d.date,message:d.message||'',activity:d.activity||''}));calendarEvents=rr.calendar_events||[];day='';currentDraftId=null;archiveFile=null;savedClean=false;setVerse(rr.verse||'');await show('manual');$('feedback').textContent='Copie du planning publié ouverte. Enregistre un nouveau brouillon avant toute publication.';
     }catch(e){out.append(textEl('p',e.message))}
    });out.append(edit);
   }catch(e){if(turn===seq)out.replaceChildren(textEl('p','Accès impossible : '+e.message))}
  }
  window.scrollTo(0,0)
 }
 back.onclick=()=>{if(view==='draft'&&draftMonth){draftMonth='';draftPage=0;refreshDraftCards();return}if(view!=='home'){show('home');return}if(window.parent!==window)window.parent.postMessage({type:'sc-planning-studio-close'},location.origin);else location.href='espace.html'};
 const choices=[['📅','Saisir un planning','Composer les équipes','manual'],['📗','Importer Excel','Fichier .xlsx','import'],['📂','Mes brouillons','Reprendre ou supprimer','draft'],['🗓️','Planning publié','Consulter et modifier','published'],['📖','Verset du mois','Saisir ou modifier','verse'],['🗑️','Retirer un planning','Planning et verset','withdraw'],['🎨','Messages et activités','Programme pédagogique du mois','programme']];
 for(const [i,t,sub,v] of choices)grid.append(card(i,t,sub,()=>{if(['published','withdraw'].includes(v))browseMonth=month;show(v)}));
 const onMonth=$('month').onchange;$('month').onchange=e=>{onMonth(e);if(['published','withdraw','verse','programme'].includes(view))show(view)};
 const importObserver=new MutationObserver(()=>{if(view==='import'&&$('importPanel').hidden&&imported)show('manual')});importObserver.observe($('importPanel'),{attributes:true,attributeFilter:['hidden']});
 const hubStatus=textEl('p','','sc-studio-status');hubStatus.setAttribute('role','status');shell.after(hubStatus);
 show('home');
 if(window.parent!==window)window.parent.postMessage({type:'sc-planning-studio-ready'},location.origin);

})();
