import {askSheet} from './sheet.js';
// Messages (diffusion à un groupe) et comptes rendus (publiés par les responsables, reçus par tous).
// Les droits sont appliqués par Supabase ; l'écran ne fait que proposer les boutons concernés.
const $=id=>document.getElementById(id);
const GROUPS=[['BBZ','BabyKidz'],['SK1','SuperKids 1'],['SK2/CK','SuperKids 2 / Champions'],['TTF/TTG','TopTeens'],['Superchurch','Direction']];
const gname=c=>(GROUPS.find(g=>g[0]===c)||[c,c])[1];
const fdate=s=>new Date(s).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
function node(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
export function initPosts({API,KEY,getToken,group,canWrite,privileged,canModerateAll=privileged,minutesGroupOnly=false}){
 async function call(path,method='GET',body){
  const r=await fetch(API+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()},...(body?{body:JSON.stringify(body)}:{})});
  const raw=await r.text();let d=null;try{d=raw?JSON.parse(raw):null}catch{}
  if(!r.ok)throw Error(d?.message||'Erreur '+r.status);return d;
 }
const cap=t=>String(t||'').toLowerCase().replace(/(^|[\s-])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase());
const cap1=t=>t.charAt(0).toUpperCase()+t.slice(1);
const hhmm=d=>new Date(d).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function receipt(id){
 const box=node('div',null,'rr');
 const tog=node('button','👁 Accusé de lecture ▾','rr-toggle');tog.type='button';
 const panel=node('div',null,'rr-panel');panel.hidden=true;
 let rows=null;
 const draw=(which)=>{
  panel.replaceChildren();
  const read=rows.filter(x=>x.read_at),unread=rows.filter(x=>!x.read_at);
  const top=node('div',null,'rr-top');
  for(const [k,label,list] of [['lu','Ont lu',read],['pas','Pas encore lu',unread]]){
   const b=node('button',null,'rr-tile '+k+(which===k?' on':''));b.type='button';b.append(node('b',label),node('small',list.length+' personne'+(list.length>1?'s':'')));
   b.onclick=()=>draw(which===k?null:k);top.append(b);
  }
  panel.append(top);
  if(which){
   const list=which==='lu'?read:unread,by={};
   for(const x of list)(by[x.group_code]??=[]).push(x);
   if(!list.length)panel.append(node('p','Personne pour le moment.','rr-empty'));
   for(const g of Object.keys(by)){
    panel.append(node('p',gname(g)+' · '+by[g].length,'rr-g'));
    const grid=node('div',null,'rr-grid');
    for(const x of by[g]){const t=node('div',null,'rr-name '+which);t.append(node('b',cap(x.first_name)+(x.last_name?' '+cap(x.last_name).charAt(0)+'.':'')));if(x.read_at)t.append(node('small',hhmm(x.read_at)));grid.append(t)}
    panel.append(grid);
   }
  }
 };
 const setLabel=()=>{const n=rows.filter(x=>x.read_at).length;tog.textContent='👁 Lu par '+n+' sur '+rows.length+(panel.hidden?' ▾':' ▴')};
 call('/rest/v1/rpc/post_read_status','POST',{p_id:id}).then(d=>{rows=d||[];setLabel()}).catch(()=>{tog.hidden=true});
 tog.onclick=()=>{if(!rows)return;panel.hidden=!panel.hidden;if(!panel.hidden)draw(null);setLabel()};
 box.append(tog,panel);return box;
}
 function byMonth(rows,cards){
  const months=new Map();
  rows.forEach((r,i)=>{const m=cap1(new Date(r.created_at).toLocaleDateString('fr-FR',{month:'long',year:'numeric'}));(months.get(m)||months.set(m,[]).get(m)).push(cards[i])});
  return [...months].map(([name,list],i)=>{const d=node('details',null,'msg-month');d.open=!i;const s=node('summary',name);s.append(node('small',list.length+' message'+(list.length>1?'s':'')));d.append(s,...list);return d});
 }
 async function list(kind,box){
  box.replaceChildren(node('p','Chargement…'));
  try{
   const rows=await call('/rest/v1/posts?select=id,title,body,meeting_date,audience,group_code,author_id,author_name,created_at&kind=eq.'+kind+'&order=created_at.desc&limit='+(kind==='message'?100:30));
   if(rows.length)call('/rest/v1/rpc/mark_posts_read','POST',{p_ids:rows.map(r=>r.id)}).catch(()=>{});
   const cards=rows.length?rows.map(r=>{
    const c=node('article',null,'post');c.append(node('h3',r.title));
    const meta=[r.author_name,fdate(r.created_at)];if(kind==='minutes'&&r.meeting_date)meta.unshift('Réunion du '+fdate(r.meeting_date));
    if(kind==='message'){meta.push('pour '+(r.audience==='all'?'Tout le monde':gname(r.group_code)));c.prepend(node('small',meta.join(' · ')))}
    else c.append(node('small',meta.join(' · ')));
    const pb=node('p',r.body);c.append(pb);
    if(canModerateAll||r.author_id===document.body.dataset.memberId)c.append(receipt(r.id));
    if(canModerateAll||r.author_id===document.body.dataset.memberId){
     const bar=node('div',null,'post-actions');
     const ed=node('button','✏️ Modifier','admin-secondary');ed.type='button';
     const del=node('button','🗑 Supprimer','admin-secondary');del.type='button';
     del.onclick=async()=>{if(!await askSheet('Supprimer définitivement « '+r.title+' » ? Les notifications associées seront aussi supprimées.'))return;del.disabled=true;try{await call('/rest/v1/rpc/remove_post','POST',{p_id:r.id});await list(kind,box)}catch(e){del.disabled=false;bar.append(node('p','Non supprimé : '+e.message,'ad-msg'))}};
     ed.onclick=()=>{
      const f=node('form',null,'ad-form mono-form');
      const ti=node('input');ti.className='ad-input';ti.maxLength=120;ti.value=r.title;ti.required=true;ti.setAttribute('aria-label','Titre');
      const ta=node('textarea');ta.className='ad-input';ta.rows=6;ta.maxLength=4000;ta.value=r.body;ta.required=true;ta.setAttribute('aria-label','Texte');
      const ok=node('button','Enregistrer','ad-btn primary');ok.type='submit';
      const no=node('button','Annuler','ad-btn ghost');no.type='button';no.onclick=()=>list(kind,box);
      const msg=node('p',null,'ad-msg');
      f.onsubmit=async e=>{e.preventDefault();ok.disabled=true;try{await call('/rest/v1/rpc/edit_post','POST',{p_id:r.id,p_title:ti.value,p_body:ta.value});await list(kind,box)}catch(er){ok.disabled=false;msg.textContent='Non modifié : '+er.message}};
      f.append(ti,ta,ok,no,msg);c.replaceChildren(f);
     };
     bar.append(ed,del);c.append(bar);
    }
    return c;
   }):[node('p',kind==='message'?'Aucun message pour le moment.':'Aucun compte rendu pour le moment.',kind==='message'?'msg-empty':null)];
   box.replaceChildren(...(kind==='message'&&rows.length?byMonth(rows,cards):cards));
  }catch{box.replaceChildren(node('p','Indisponible pour le moment.'))}
 }
 function wire(kind,o){
  const btn=$(o.btn),form=$(o.form),out=$(o.out);
  btn.hidden=!canWrite;
  btn.onclick=()=>{form.hidden=false;btn.hidden=true;out.textContent=''};
  $(o.cancel).onclick=()=>{form.hidden=true;btn.hidden=!canWrite};
  form.onsubmit=async e=>{
   e.preventDefault();const sub=form.querySelector('[type=submit]');sub.disabled=true;out.textContent='Envoi…';
   try{
    const to=kind==='message'?$('msgTo').value:minutesGroupOnly?group:'all';
    const res=await call('/rest/v1/rpc/publish_post','POST',{p_kind:kind,p_title:$(o.title).value,p_body:$(o.body).value,p_audience:to==='all'?'all':'group',p_group:to==='all'?null:to,p_meeting:kind==='minutes'?$('minDate').value:null});
    form.reset();form.hidden=true;btn.hidden=false;out.textContent='';
    await list(kind,$(o.list));
    $(o.list).prepend(node('p','✓ Publié. '+(res.notified||0)+' personne(s) notifiée(s).','ad-msg'));
   }catch(err){out.textContent='Non publié : '+err.message}finally{sub.disabled=false}
  };
  document.querySelector('[data-open='+o.view+']').addEventListener('click',()=>list(kind,$(o.list)));
 }
 const sel=$('msgTo');sel.replaceChildren();
 if(privileged){const o=node('option','Tout le monde');o.value='all';sel.append(o)}
 for(const [c,n] of GROUPS){if(!privileged&&c!==group)continue;const o=node('option',n);o.value=c;sel.append(o)}
 sel.value=privileged?'all':group;
 wire('message',{btn:'msgNew',form:'msgForm',out:'msgOut',cancel:'msgCancel',title:'msgTitle',body:'msgBody',list:'msgList',view:'messages'});
 if(minutesGroupOnly){$('minForm').querySelector('[type=submit]').textContent='Publier pour mon groupe'}
 wire('minutes',{btn:'minNew',form:'minForm',out:'minOut',cancel:'minCancel',title:'minTitle',body:'minBody',list:'minList',view:'minutes'});
}
