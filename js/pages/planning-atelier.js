/* Atelier : import local, brouillons privés sur serveur, publication verrouillée. */
(()=>{'use strict';const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels=['BABIES','SK1','SK2','CHAMPIONS','TOPTEENS'],groups=['BBZ','SK1','SK2/CK','SK2/CK','TTF/TTG'],icons=['🧸','🚀','⭐','🏆','🎯'],colors=['#ffe59c','#cce5ff','#d9efbf','#d9efbf','#f8cfe4'];
const demo=[['Esther','Lina','Noé'],['Julie','Sarah','Eva'],['Paul','Anna','Luc'],['Rose','Élie','Simon']].flatMap((a,i)=>a.map((name,j)=>({id:'demo-'+i+'-'+j,name,group:['BBZ','SK1','SK2/CK','TTF/TTG'][i],role:['Responsable','Moniteur','Aide'][j]})));
let serverDirectory=[],accessToken=null,absences=[]; let people=demo,teams={},raw={},merges={},extra=[],imported=false,month='2026-12',day='',monthly=innerWidth>=900,active=null,notifs=[],pending=null,candidateFile=null,archiveFile=null,currentDraftId=null,savedClean=false,userId=null;
const person=id=>people.find(p=>p.id===id),key=(d,p,r)=>d+'|'+p+'|'+r,fmt=d=>d.slice(8)+'/'+d.slice(5,7),team=k=>teams[k]||[];
function dates(){let [y,m]=month.split('-').map(Number),a=[];for(let i=1;i<=new Date(y,m,0).getDate();i++)if(new Date(y,m-1,i).getDay()===0)a.push(month+'-'+String(i).padStart(2,'0'));return [...new Set([...a,...extra])].sort()}
function span(d,p,r){if(imported){for(let j=0;j<r;j++)if(j+(merges[key(d,p,j)]||1)>r)return 0;return merges[key(d,p,r)]||1}if(!p)return 1;return r===0||r===2?2:r===1||r===3?0:1}
function conflicts(){let seen=new Set(),out=[];for(const [k,a] of Object.entries(teams)){let d=k.split('|')[0];for(let x of a){let id=d+'|'+x.id;if(seen.has(id))out.push({d,id:x.id});seen.add(id)}}return out}
const absentOn=(id,d)=>absences.find(a=>a.member_id===id&&d>=a.date_from&&d<=a.date_to);
function absentConflicts(){let out=[];for(const [k,a] of Object.entries(teams)){let d=k.split('|')[0];for(let x of a){let ab=absentOn(x.id,d);if(ab)out.push({d,id:x.id,bad:ab.status==='unjustified'})}}return out}
function dirty(){savedClean=false;$('state').textContent='Brouillon';$('feedback').textContent=''}
function render(){const ds=dates();if(!ds.includes(day))day=ds[0];$('date').innerHTML=ds.map(d=>'<option value="'+d+'" '+(day===d?'selected':'')+'>'+fmt(d)+'</option>').join('');$('dayLabel').hidden=monthly;let cols=monthly?ds:[day],bad=conflicts(),abs=absentConflicts(),old=[...document.querySelectorAll('.scroll')].map(e=>[e.scrollLeft,e.scrollTop]);
 $('tables').innerHTML=[0,1].map(p=>'<section class="panel book"><div class="rings"><i></i><i></i><i></i><i></i><i></i></div><h2 class="ribbon">'+(p?'🌤️ Après-midi':'☀️ Matin')+'</h2><div class="scroll" tabindex="0" aria-label="Planning '+(p?'après-midi':'matin')+' — groupes figés"><table style="--table-width:'+(monthly?110+cols.length*210+'px':'100%')+'"><colgroup><col class="rowgroup">'+cols.map(()=>'<col>').join('')+'</colgroup><thead><tr><th>Équipe</th>'+cols.map(d=>'<th>'+fmt(d)+'</th>').join('')+'</tr></thead><tbody>'+labels.map((n,r)=>{if(!monthly&&!span(day,p,r))return '';let title=monthly?n:labels.slice(r,r+span(day,p,r)).join(' / ');return '<tr><td><div class="group" style="background:linear-gradient(#ffffffaa,transparent),'+colors[r]+'"><b>'+icons[r]+'</b>'+title+'</div></td>'+cols.map(d=>{let s=span(d,p,r);if(!s)return '';let k=key(d,p,r),a=team(k);return '<td rowspan="'+(monthly?s:1)+'"><div class="cell '+(a.length?'filled ':'')+(a.some(x=>bad.some(b=>b.d===d&&b.id===x.id))?'bad':'')+'">'+a.map(x=>{let m=person(x.id);if(!m)return '';let name=m.name+(people.filter(y=>y.name===m.name).length>1?' '+m.last:'');return '<div class="chip '+(x.teacher?'teacher ':'')+(m.role==='Responsable'?'responsable':'')+'"><span>'+(m.role==='Aide'?'🟣 ':m.role==='Responsable'?'👩‍⚖️ ':'')+esc(name)+(x.training?' <small>Formation</small>':'')+(x.teacher?' <small>Enseigne</small>':'')+'</span>'+(!['Aide','Formation'].includes(m.role)?'<button class="bookbtn '+(x.teacher?'on':'')+'" data-teach="'+k+'" data-id="'+esc(x.id)+'" aria-label="Attribuer enseignement à '+esc(name)+'" aria-pressed="'+!!x.teacher+'">📖</button>':'')+'</div>'}).join('')+(raw[k]?'<div class="raw">Excel : '+esc(raw[k].text)+'</div><label><input type="checkbox" data-reviewed="'+k+'" '+(raw[k].reviewed?'checked':'')+'> Import vérifié</label>':'')+'<button class="plus" data-cell="'+k+'" aria-label="Modifier '+esc(title)+' '+fmt(d)+'">'+(a.length?'⌄':'+')+'</button></div></td>'}).join('')+'</tr>'}).join('')+'</tbody></table></div></section>').join('');
 document.querySelectorAll('.scroll').forEach((e,i)=>{if(old[i]){e.scrollLeft=old[i][0];e.scrollTop=old[i][1]}});
 document.querySelectorAll('[data-cell]').forEach(b=>b.onclick=()=>open(b.dataset.cell));
 document.querySelectorAll('[data-teach]').forEach(b=>b.onclick=()=>{let a=team(b.dataset.teach),x=a.find(t=>t.id===b.dataset.id),on=!x.teacher;a.forEach(t=>t.teacher=false);x.teacher=on;dirty();render()});
 document.querySelectorAll('[data-reviewed]').forEach(b=>b.onchange=()=>{raw[b.dataset.reviewed].reviewed=b.checked;dirty();render()});
 let unresolved=Object.values(raw).filter(x=>!x.reviewed).length;$('issues').innerHTML=bad.length||abs.length||unresolved?'<div class="alert">'+(bad.length?'Doublons : '+bad.map(b=>esc(person(b.id)?.name)+' · '+fmt(b.d)).join(', ')+'<br>':'')+(abs.length?'Absences déclarées (à remplacer avant publication) : '+abs.map(b=>esc(person(b.id)?.name)+' · '+fmt(b.d)+(b.bad?' (injustifiée)':'')).join(', ')+'<br>':'')+(unresolved?unresolved+' cellule(s) Excel à vérifier manuellement.':'')+'</div>':'';
 $('publish').disabled=!!(bad.length||abs.length||unresolved||!Object.values(teams).some(a=>a.length));}
function open(k){active=k;let [d,p,r]=k.split('|');$('pickTitle').textContent=labels.slice(+r,+r+span(d,+p,+r)).join(' / ')+' · '+fmt(d);$('all').checked=false;$('search').value='';categories();$('picker').showModal()}
function categories(){if(!active)return;let [d,p,r]=active.split('|'),allowed=new Set(groups.slice(+r,+r+span(d,+p,+r))),q=$('search').value.toLowerCase(),all=$('all').checked,opened=[...$('categories').querySelectorAll('details[open]')].map(x=>x.dataset.role);$('categories').innerHTML=['Responsable','Moniteur','Aide','Formation'].map(role=>{let a=people.filter(x=>x.role===role&&(all||allowed.has(x.group))&&(x.name+' '+(x.last||'')).toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'fr'));return '<details data-role="'+role+'" '+(opened.includes(role)||role==='Moniteur'&&!opened.length||q?'open':'')+'><summary>'+({Responsable:'👩‍⚖️ Responsables',Moniteur:'Moniteurs',Aide:'🟣 Aides',Formation:'Formation'}[role])+' ('+a.length+')</summary>'+a.map(x=>'<label class="member"><input type="checkbox" data-member="'+esc(x.id)+'" '+(team(active).some(t=>t.id===x.id)?'checked':(absentOn(x.id,d)?'disabled':''))+'><span>'+esc(x.name)+(people.filter(y=>y.name===x.name).length>1?' '+esc(x.last):'')+'</span><small>'+(absentOn(x.id,d)?'🔒 Absent·e':esc(x.group))+'</small></label>').join('')+'</details>'}).join('');
 $('categories').querySelectorAll('[data-member]').forEach(b=>b.onchange=()=>{let id=b.dataset.member;teams[active]=b.checked?[...team(active).filter(x=>x.id!==id),{id,teacher:false,training:person(id).role==='Formation'}]:team(active).filter(x=>x.id!==id);dirty();render()})}
 $('all').onchange=categories;$('search').oninput=categories;$('done').onclick=$('close').onclick=()=>$('picker').close();$('picker').onclose=()=>{active=null;$('categories').replaceChildren()};
 $('daily').onclick=()=>{monthly=false;render()};$('monthly').onclick=()=>{monthly=true;render()};$('date').onchange=e=>{day=e.target.value;render()};
 $('month').onchange=e=>{if(imported||Object.values(teams).some(a=>a.length)){e.target.value=month;$('feedback').textContent='Terminez le brouillon actuel avant de changer de mois.';return}month=e.target.value;extra=[];render()};
 $('addDate').onclick=()=>{let d=$('extra').value;if(d&&!dates().includes(d)){extra.push(d);dirty();render()}};
 $('manual').onclick=()=>$('importPanel').hidden=true;$('importButton').onclick=()=>$('importPanel').hidden=false;
 $('readFile').onclick=async()=>{let b=$('readFile');b.disabled=true;$('preview').textContent='Lecture locale…';try{candidateFile=$('file').files[0];pending=await window.readPlanningWorkbook(candidateFile);$('preview').innerHTML='<p>'+pending.people.filter(p=>p.role!=='Formation').length+' membres · '+pending.dates.length+' dates · '+Object.keys(pending.raw).length+' cellules remplies. Les correspondances et couleurs doivent être vérifiées.</p><button id="applyImport">Remplacer le brouillon par cet import</button>';$('applyImport').onclick=()=>{people=pending.people;teams=pending.teams;raw=pending.raw;merges=pending.merges;extra=pending.dates;month=pending.month;imported=true;archiveFile=candidateFile;candidateFile=null;currentDraftId=null;$('month').value=month;$('verse').textContent=pending.verse;pending=null;$('preview').textContent='Import chargé. Le fichier est gardé en sauvegarde privée jusqu’à la publication, puis supprimé.';$('importPanel').hidden=true;dirty();render()}}catch(e){$('preview').textContent='Import impossible : '+e.message}finally{b.disabled=false}};
 async function connectPlanning(){
 const saved=JSON.parse(sessionStorage.getItem('superchurch.auth.tab.v1')||'null');
 if(!saved?.refresh_token)throw Error('Connecte-toi depuis Mon espace.');
 const session=await api('/auth/v1/token?grant_type=refresh_token',{refresh_token:saved.refresh_token});
 sessionStorage.setItem('superchurch.auth.tab.v1',JSON.stringify({refresh_token:session.refresh_token}));
 accessToken=session.access_token;userId=session.user?.id||null;
 serverDirectory=await api('/rest/v1/rpc/planning_import_directory',{});
 if(!serverDirectory.length)throw Error('Annuaire indisponible ou droits insuffisants.');
 try{absences=await api('/rest/v1/absences?select=member_id,date_from,date_to,status&cancelled_at=is.null&limit=1000',null,'GET')||[]}catch{absences=[]}
 }
 async function api(path,body,method='POST',extra={}){
 const res=await fetch('https://ssjtajnqcdyfhzafllwh.supabase.co'+path,{method,headers:{apikey:'sb_publishable_-tOWnKIXv2qKXz0BivcKnw_OnC4cENA','Content-Type':'application/json',...extra,...(accessToken?{Authorization:'Bearer '+accessToken}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});
 if(!res.ok)throw Error('Requête refusée ('+res.status+').');
 const text=await res.text();return text?JSON.parse(text):null;
 }
 async function listDrafts(){
 await connectPlanning();
 const rows=await api('/rest/v1/planning_imports?select=id,month_start,created_at&order=created_at.desc&limit=100',null,'GET');
 const select=$('savedDrafts');select.replaceChildren();
 for(const row of rows){const o=document.createElement('option');o.value=row.id;o.textContent=row.month_start.slice(0,7)+' · '+new Date(row.created_at).toLocaleString('fr-FR');select.append(o)}
 $('openDraft').disabled=!rows.length;
 $('feedback').textContent=rows.length?rows.length+' brouillon(s) disponible(s).':'Aucun brouillon serveur enregistré.';
 }
 async function openDraft(){
 if(! $('savedDrafts').value) return;
 if(Object.values(teams).some(a=>a.length)&&!confirm('Remplacer le planning affiché par ce brouillon ?'))return;
 await connectPlanning();
 const rows=await api('/rest/v1/planning_imports?select=id,month_start,assignments&id=eq.'+encodeURIComponent($('savedDrafts').value),null,'GET');
 if(rows.length!==1)throw Error('Brouillon introuvable.');
 const d=rows[0], nextPeople=serverDirectory.map(v=>({id:v.id,name:v.first_name,last:v.last_name,group:v.group_code,role:v.role})), nextTeams={},nextMerges={},nextDates=[];
 for(const a of d.assignments){
 const parts=a.section.split('/'),r=labels.indexOf(parts[0]),p=a.slot==='afternoon'?1:0;
 if(r<0||!nextPeople.some(m=>m.id===a.member_id))throw Error('Une fiche du brouillon est inactive ou introuvable.');
 const k=key(a.service_date,p,r);
 if(parts.length>1)nextMerges[k]=parts.length;
 (nextTeams[k]??=[]).push({id:a.member_id,teacher:a.teacher,training:false});nextDates.push(a.service_date);
 }
 people=nextPeople;teams=nextTeams;merges=nextMerges;extra=[...new Set(nextDates)];raw={};imported=true;month=d.month_start.slice(0,7);day='';$('month').value=month;currentDraftId=d.id;archiveFile=null;$('verse').textContent='';$('importPanel').hidden=true;render();savedClean=true;$('state').textContent='Brouillon serveur';$('feedback').textContent='Brouillon chargé. Enregistrer crée une nouvelle version ; aucune publication.';
 }
 function draftAction(button,fn){button.disabled=true;fn().catch(e=>{$('feedback').textContent=e.message}).finally(()=>{button.disabled=button.id==='openDraft'&&!$('savedDrafts').value})}
 $('listDrafts').onclick=()=>draftAction($('listDrafts'),listDrafts);
 $('openDraft').onclick=()=>draftAction($('openDraft'),openDraft);
 const normalized=s=>String(s||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').trim().toLowerCase().replace(/\\s+/g,' ');
 async function saveReal(){
 if(!imported)throw Error('Importe un fichier Excel réel.');
 if(conflicts().length||Object.values(raw).some(x=>!x.reviewed))throw Error('Vérifie toutes les cellules et les doublons.');
 await connectPlanning();
 let assignments=[];
 for(const [k,a] of Object.entries(teams)){
 const [date,p,r]=k.split('|');const section=labels.slice(+r,+r+span(date,+p,+r)).join('/');
 for(const x of a){
 const m=person(x.id); if(!m)throw Error('Membre introuvable.');
 const matches=serverDirectory.filter(v=>v.id===m.id||normalized(v.first_name)===normalized(m.name)&&normalized(v.last_name)===normalized(m.last)&&v.group_code===m.group&&v.role===m.role);
 if(matches.length!==1)throw Error('Fiche absente ou ambiguë : '+m.name+' '+(m.last||''));
 if(x.training)throw Error('Les affectations Formation nécessitent une règle serveur dédiée.');
 assignments.push({member_id:matches[0].id,service_date:date,slot:+p?'afternoon':'morning',group_code:groups[+r],section,teacher:!!x.teacher});
 }
 }
 if(!assignments.length)throw Error('Aucune affectation à enregistrer.');
 const saved=await api('/rest/v1/planning_imports',{month_start:month+'-01',assignments},'POST',{Prefer:'return=representation'});
 currentDraftId=saved?.[0]?.id||null;savedClean=!!currentDraftId;
 let archived='';
 if(archiveFile&&currentDraftId&&userId){
  try{
   const path=userId+'/'+crypto.randomUUID()+'.xlsx';
   const up=await fetch('https://ssjtajnqcdyfhzafllwh.supabase.co/storage/v1/object/planning-archive/'+path,{method:'POST',headers:{apikey:'sb_publishable_-tOWnKIXv2qKXz0BivcKnw_OnC4cENA',Authorization:'Bearer '+accessToken,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},body:archiveFile});
   if(!up.ok)throw Error('archive');
   await api('/rest/v1/planning_import_files',{storage_path:path,import_id:currentDraftId});
   archived=' Fichier Excel gardé en sauvegarde privée (supprimé à la publication, 30 jours maximum).';archiveFile=null;
  }catch{archived=' Le fichier Excel n’a pas pu être mis en sauvegarde ; le brouillon est bien enregistré.'}
 }
 $('state').textContent='Brouillon serveur';$('feedback').textContent=assignments.length+' affectation(s) enregistrée(s). Pas encore publié.'+archived;
 }
 $('save').onclick=()=>{if(imported){$('save').disabled=true;saveReal().catch(e=>{$('feedback').textContent=e.message}).finally(()=>{$('save').disabled=false});return}try{localStorage.setItem('sc-planning-carnet-demo-v2',JSON.stringify({month,teams,extra}));$('feedback').textContent='Brouillon fictif enregistré sur cet appareil.'}catch{$('feedback').textContent='Stockage local indisponible.'}};
 $('publish').onclick=()=>{if($('publish').disabled)return;if(imported){publishReal();return}notifs=Object.entries(teams).flatMap(([k,a])=>a.filter(x=>x.teacher).map(x=>person(x.id)?.name+' — Enseignement '+fmt(k.split('|')[0])+' · '+labels[+k.split('|')[2]]+' · '+(+k.split('|')[1]?'Après-midi':'Matin')));$('state').textContent='Publié (simulation)';$('feedback').textContent=notifs.length+' notification(s) simulée(s). Aucune publication réelle.'};
 async function publishReal(){
 const b=$('publish');b.disabled=true;
 try{
  if(!currentDraftId||!savedClean)throw Error('Enregistre d’abord le brouillon, puis publie.');
  if(!confirm('Publier ce planning ? Chaque moniteur sera notifié et le verra dans son calendrier.'))return;
  await connectPlanning();
  const already=await api('/rest/v1/rpc/planning_month',{p_month:month+'-01'});
  let replace=false;
  if(already.length){if(!confirm('Un planning est déjà publié pour ce mois. Le remplacer par celui-ci ?'))throw Error('Publication annulée.');replace=true}
  const out=await api('/rest/v1/rpc/publish_planning',{p_import:currentDraftId,p_replace:replace});
  $('state').textContent='Publié';$('feedback').textContent=out.services+' affectation(s) publiée(s), '+out.notifications+' notification(s) envoyée(s). Le fichier Excel de sauvegarde est supprimé.';
 }catch(e){$('feedback').textContent=e.message}
 finally{b.disabled=false}
 }
 $('bell').onclick=()=>{$('notificationList').innerHTML=notifs.map(n=>'<p>'+esc(n)+'</p>').join('')||'<p>Aucune notification simulée.</p>';$('notifications').showModal()};$('closeNotifications').onclick=()=>$('notifications').close();
 try{let s=JSON.parse(localStorage.getItem('sc-planning-carnet-demo-v2')||'null');if(s&&typeof s.month==='string'){month=s.month;teams=s.teams||{};extra=s.extra||[];$('month').value=month}}catch{}render();
})();