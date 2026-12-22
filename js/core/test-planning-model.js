import {normalizeProgramme,illustrationCategory} from './planning-programme.js';
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
const groups=['BBZ','SK1','SK2/CK','SK2/CK','TTF/TTG'];
const sections=['BABIES','SK1','SK2','CHAMPIONS','TOPTEENS'];
const aliases={'KEYLINE':'KEILYNE AIT-MOUFFOK','AUDREY SK1':'AUDREY BRUNOIR','DREY':'AUDREY GOURTAUD','ABI':'ABIGAIL MUBAMA','INE':'INEDRIDE GUINDOUD','THEO':'THEOPHILE BILLARD','THEOPHILE':'THEOPHILE BILLARD'};
export function resolvePerson(p,directory){
 const full=norm([p.name,p.last].filter(Boolean).join(' ')), wanted=aliases[full]||full;
 let candidates=directory.filter(d=>d.active&&(norm(d.first_name+' '+(d.last_name||''))===wanted));
 if(!candidates.length&&!p.last&&!aliases[full])candidates=directory.filter(d=>d.active&&norm(d.first_name)===wanted);
 if(candidates.length>1){const same=candidates.filter(d=>d.group_code===p.group);if(same.length===1)candidates=same}
 return candidates.length===1?candidates[0]:null;
}
export function buildTestPayload(parsed,directory){
 const people=new Map(parsed.people.map(p=>[p.id,p]));
 const services=[],exceptions=[];
 for(const [key,team] of Object.entries(parsed.teams)){
  const [date,period,row]=key.split('|'),r=+row,section=sections.slice(r,r+(parsed.merges[key]||1)).join(' / ');
  for(const a of team){
   const p=people.get(a.id);if(!p)continue;
   const m=resolvePerson(p,directory),label=[p.name,p.last].filter(Boolean).join(' ');
   const mission=a.training?'Formation':a.teacher?'Enseignement':(m?.role||p.role)==='Aide'?'Aide':'Accompagnement';
   services.push({identity:m?'member:'+m.id:'unresolved:'+norm(label)+'|'+p.group,label,member_id:m?.id||null,kind:'service',date,slot:+period?'afternoon':'morning',section,group:groups[r],mission,counter:!!a.counter});
  }
 }
 const programme=normalizeProgramme(parsed.programmeRows,parsed.dates);
 const meetings=[...programme.meetings.map(m=>({...m,kind:'meeting'})),...programme.calendarNotes];
 for(const e of parsed.collectiveEvents||[])meetings.push({kind:'service',date:e.date,slot:e.period?'afternoon':'morning',section:sections[e.section],mission:'Accompagnement',title:e.text,audience:'moniteurs'});
 const days=programme.days.map(d=>({...d,illustration:illustrationCategory(d.activity)}));
 exceptions.push(...programme.exceptions);
 const notes=[...programme.notes,...(parsed.collectiveMarkers||[]).map(row=>({...row,kind:'staff_note',slot:row.period?'afternoon':'morning',reason:'Aide TopTeens : nom non précisé dans le fichier'}))];
 const unique=[...new Map(services.map(s=>[JSON.stringify(s),s])).values()];
 return {services:unique,meetings,days,exceptions,notes};
}
export function personalRows(items){return [...new Map(items.map(item=>[JSON.stringify(item),item])).values()].sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind))}
export const missionIcon={Enseignement:'📖',Formation:'🌱',Aide:'🌸',Accompagnement:'🤝'};

// A date can contain morning and afternoon teams plus independent meetings.
// Worksheet provenance is never used to merge a meeting note into programme text.
export function calendarDays({services=[],meetings=[],days=[],notes=[],exceptions=[]}={}){
 const byDate=new Map();const get=date=>{if(!byDate.has(date))byDate.set(date,{date,morning:[],afternoon:[],morningNotes:[],afternoonNotes:[],meetings:[],notes:[],exceptions:[],message:'',activity:''});return byDate.get(date)};
 for(const d of days)Object.assign(get(d.date),{message:d.message||'',activity:d.activity||''});
 for(const s of [...services,...meetings]){const d=get(s.date);if(s.kind==='meeting')d.meetings.push(s);else if(s.kind==='programme_note')d[s.slot==='afternoon'?'afternoonNotes':'morningNotes'].push(s);else d[s.slot==='afternoon'?'afternoon':'morning'].push(s)}
 for(const n of notes)get(n.date).notes.push(n);
 for(const e of exceptions)if(e.row?.date)get(e.row.date).exceptions.push(e);
 return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
