// Pure domain functions. No database or network access.
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
export function normalizeProgramme(rows, validDates){
 const dates=new Set(validDates), days=new Map(), meetings=new Map(), exceptions=[], notes=[], calendarNotes=new Map();
 // Temporary compatibility for legacy MESSAGE cells containing operational instructions.
 const addCalendarNote=(row,title)=>{const slot='morning';const key=JSON.stringify([row.date,slot,norm(title)]);calendarNotes.set(key,{kind:'programme_note',date:row.date,slot,title,audience:'all',source:row.source||null});};
 for(const row of rows){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date||'')||!Number.isFinite(Date.parse(row.date+'T00:00:00Z'))||new Date(row.date+'T00:00:00Z').toISOString().slice(0,10)!==row.date){exceptions.push({row,reason:'Date non reconnue'});continue}
  let text=String(row.text||'').trim();if(!text)continue;
  if(row.kind==='calendar_note'){addCalendarNote(row,text);continue}
  if(row.kind==='message'){
   const parts=text.split(/\s+\+\s+|\r?\n/).map(x=>x.trim()).filter(Boolean);
   const titles=[];for(const part of parts){if(/^(?:REPETITIONS?|FILAGES?|PLACEMENT|INSTALLATION|PREPARATION)(?:\b|$)/.test(norm(part)))addCalendarNote(row,part);else titles.push(part)}
   if(!titles.length)continue;text=titles.join(' + ');
  }
  if(row.kind==='message'||row.kind==='activity'){
   const day=days.get(row.date)||{date:row.date,message:'',activity:''};
   if(day[row.kind]&&norm(day[row.kind])!==norm(text)){exceptions.push({row,reason:'Contenus multiples à vérifier'});continue}
   day[row.kind]=text;days.set(row.date,day);
  }else if(row.kind==='meeting_note'){
   notes.push({...row,reason:'Note de l’onglet Réunions sans destinataires explicites — non intégrée automatiquement'});
  }else if(row.kind==='meeting'){
   const a=norm(row.audience), audience=a==='PLENIERE'?'all':a==='RESPONSABLES'?'leaders':a==='GROUPE'&&row.group?'group':null;
   if(!audience){notes.push({...row,reason:'Note de l’onglet Réunions sans destinataires explicites — non intégrée automatiquement'});continue}
   const time=String(row.time||'').trim();if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){exceptions.push({row,reason:'Horaire non reconnu'});continue}
   const key=JSON.stringify([row.date,time,norm(text),audience,norm(row.group)]);
   meetings.set(key,{date:row.date,time,title:text,audience,group:row.group||null,key});
  }else exceptions.push({row,reason:'Type de contenu inconnu'});
 }
 return {days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),meetings:[...meetings.values()],exceptions,notes,calendarNotes:[...calendarNotes.values()]};
}
export function meetingsFor(member,meetings){
 if(!member||member.active===false)return [];
 return meetings.filter(m=>m.audience==='all'||(m.audience==='leaders'&&norm(member.role)==='RESPONSABLE')||(m.audience==='group'&&norm(member.group)===norm(m.group)));
}
export function illustrationCategory(activity){
 const t=norm(activity);
 for(const [re,category] of [[/CHOCOLAT|ATELIER CREATIF/,'atelier'],[/SPECTACLE|NATIVITE/,'spectacle'],[/CREPES/,'crepes'],[/GOUTER/,'gouter'],[/CINEMA|POPCORN/,'cinema'],[/SPORT|JEUX/,'jeux']])if(re.test(t))return category;
 return 'generic';
}
