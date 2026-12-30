// Bande de rappel en bas de l'accueil : prochaine réunion ou formation.
// La liste vient de member_calendar_events : Supabase ne renvoie les réunions « responsables » qu'aux responsables.
export function initMeetingBand(request,getToken){
 const home=document.getElementById('monoHome');if(!home)return;
 const band=document.createElement('button');band.type='button';band.className='sc-reu';band.id='meetingBand';band.hidden=true;home.append(band);
 const el=(parent,tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=text??'';parent.append(n);return n};
 const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
 let seq=0,last=0;
 async function refresh(){
  const run=++seq,token=getToken();if(!token)return;last=Date.now();
  const now=today(),[y,m]=now.split('-').map(Number);
  const months=[0,1,2].map(i=>new Date(Date.UTC(y,m-1+i,1)).toISOString().slice(0,10));
  const results=await Promise.all(months.map(p=>request('/rest/v1/rpc/member_calendar_events','POST',{p_month:p},token).catch(()=>[])));
  if(run!==seq)return;
  const next=results.flatMap(r=>r||[]).filter(e=>e.kind==='meeting'&&e.date>=now).sort((a,b)=>a.date.localeCompare(b.date)||String(a.time).localeCompare(String(b.time)));
  band.replaceChildren();band.hidden=!next.length;if(!next.length)return;
  const date=next[0].date,same=next.filter(e=>e.date===date),d=new Date(date+'T12:00:00Z');
  const fmt=o=>d.toLocaleDateString('fr-FR',{...o,timeZone:'UTC'});
  const days=Math.round((Date.parse(date)-Date.parse(now))/864e5);
  const badge=el(band,'span','sc-reu-date');el(badge,'i','',fmt({weekday:'short'}));el(badge,'b','',String(d.getUTCDate()));el(badge,'i','',fmt({month:'short'}));
  const body=el(band,'span','sc-reu-body');
  const what=same.some(e=>/formation/i.test(e.title))?'formation':'réunion';
  el(body,'small','','📣 Prochaine '+what+(same.every(e=>e.audience==='leaders')?' · responsables':''));
  el(body,'strong','',same.map(e=>[e.time,e.title].filter(Boolean).join(' · ')).join(' / '));
  el(body,'em','',days===0?'⏳ Aujourd’hui':days===1?'⏳ Demain':'⏳ Dans '+days+' jours');
  el(band,'span','sc-reu-go','›');
  band.onclick=()=>{document.querySelector('[data-open="planning"]')?.click();document.dispatchEvent(new CustomEvent('sc:planning-date',{detail:date}))};
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-last>60000)refresh()});
 refresh();
}
