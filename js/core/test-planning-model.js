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
 const meetings=programme.meetings.map(m=>({...m,kind:'meeting'}));
 for(const e of parsed.collectiveEvents||[])meetings.push({kind:'service',date:e.date,slot:e.period?'afternoon':'morning',section:sections[e.section],mission:'Accompagnement',title:e.text,audience:'moniteurs'});
 const days=programme.days.map(d=>({...d,illustration:illustrationCategory(d.activity)}));
 exceptions.push(...programme.exceptions,...(parsed.collectiveMarkers||[]).map(row=>({row,reason:'Aide TopTeens à préciser'})));
 const unique=[...new Map(services.map(s=>[JSON.stringify(s),s])).values()];
 return {services:unique,meetings,days,exceptions};
}
export function personalRows(items){return [...new Map(items.map(item=>[JSON.stringify(item),item])).values()].sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind))}
export const missionIcon={Enseignement:'📖',Formation:'🌱',Aide:'🌸',Accompagnement:'🤝'};
