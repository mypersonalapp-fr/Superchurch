// Effectif du dimanche : le moniteur désigné note les enfants (prénom + F/G), le bilan part directement aux responsables et à l'admin.
const $=id=>document.getElementById(id);
const el=(t,text,cls)=>{const e=document.createElement(t);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const GN={BBZ:'BabyKidz',SK1:'SuperKids 1','SK2/CK':'SuperKids 2 / Champions','TTF/TTG':'TopTeens'};
const MAXC=100;
const UNLOCKED=false; // déverrouillage temporaire pour les essais : mettre false pour réserver à la personne de service
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const HK=sec=>'sc_kids_'+sec;
const hist=sec=>{try{return JSON.parse(localStorage.getItem(HK(sec))||'[]')}catch{return[]}};
const remember=(sec,names)=>{try{const m=new Map();for(const n of [...hist(sec),...names]){const k=norm(displayName(n));if(k&&!m.has(k))m.set(k,n)}localStorage.setItem(HK(sec),JSON.stringify([...m.values()].slice(-300)))}catch{}};
const nkey=(sx,n)=>sx+'|'+n;const displayName=n=>n.split('\u001f')[0];const identity=(n,id)=>n+'\u001f'+id;
const cap=s=>{s=s.trim();return s.charAt(0).toLocaleUpperCase('fr-FR')+s.slice(1)};
const dfmt=s=>new Date(s+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
export function initCounter({API,KEY,getToken,canRead,canDelete,meName}){
 const root=$('cntRoot'),tile=$('counterTile');if(!root||!tile)return;
 const H=()=>({apikey:KEY,'Content-Type':'application/json',Authorization:'Bearer '+getToken()});
 const rpc=async(n,b)=>{const r=await fetch(API+'/rest/v1/rpc/'+n,{method:'POST',headers:H(),body:JSON.stringify(b||{})});if(!r.ok){let m='';try{m=(await r.json()).message}catch{}throw Error(m||'Erreur')}return r.json()};
 let al=false,alSel=new Set(),alTxt='',alOpen=new Set(),fiches=new Map(),nw=false,isNew=new Set(),why='',duties=[],cur=null,girls=[],boys=[],nm='',st='RAS',cm='',msg='',busy=false;
 const me=meName||'la direction';
 const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
 async function loadFiches(){try{const r=await fetch(API+'/rest/v1/child_allergies?select=id,child_id,section,child_key,child_name,allergens,instructions&limit=500',{headers:H()});if(r.ok){fiches=new Map((await r.json()).map(x=>[x.child_id?'id|'+x.child_id:x.section+'|'+x.child_key,x]));if(cur)draw2()}}catch{}}
 const drafts=new Map();const dutyKey=d=>[d.service_date,d.slot,d.section].join('|');const saveDraft=()=>{if(cur&&!cur.corr&&!cur.demo)drafts.set(dutyKey(cur),{girls:[...girls],boys:[...boys],profiles:new Map(profiles),marks:new Map(marks),isNew:new Set(isNew),nm,last,birth,age,nw,al,alSel:new Set(alSel),alTxt,st,cm,registryReady,msg,counterScreen})};
 let marks=new Map(), registryReady=false; const count=(arr,sx)=>arr.filter(n=>marks.get(nkey(sx,n))===true).length; const pending=()=>[...girls.map(n=>nkey('F',n)),...boys.map(n=>nkey('G',n))].filter(k=>marks.get(k)==null).length;
 let isAdm=false, counterScreen='home', profiles=new Map(), last='', birth='', age='';
 const ageAt=(b,d)=>{if(!b)return age===''?null:Number(age);const [y,m,a]=b.split('-').map(Number),[Y,M,A]=d.split('-').map(Number);return Y-y-(M<m||M===m&&A<a?1:0)};
 const restore=ks=>{ks=ks.map(k=>({...k,n:identity(k.n,k.child_id||crypto.randomUUID())}));marks=new Map(ks.map(k=>[nkey(k.s,k.n),k.present===undefined?true:k.present]));profiles=new Map(ks.map(k=>[nkey(k.s,k.n),{...(k.child_id?{child_id:k.child_id}:{}),last_name:k.last_name??null,birth_date:k.birth_date??null,declared_age:k.declared_age??null}]));last='';birth='';age='';return ks};
 async function load(){loadFiches();if(!isAdm)try{const r=await fetch(API+'/rest/v1/members?select=is_admin&is_admin=eq.true&limit=1',{headers:H()});if(r.ok){isAdm=(await r.json()).length>0;if(isAdm)draw()}}catch{}
  try{duties=await rpc('counter_duties_v2')}catch{try{duties=await rpc('counter_duties')}catch{duties=[]}}
  const open=duties.some(d=>!d.submitted&&d.service_date<=today()&&d.can_edit!==false);
  /* déverrouillage temporaire pour les essais : mettre false pour réserver à la personne de service */tile.disabled=!(UNLOCKED||open||canRead);tile.classList.toggle('locked',tile.disabled);
  const nt=$('counterNote');if(nt)nt.textContent=open?'À remplir aujourd’hui':canRead?'Bilans et fiches allergie':'🔒 Réservé à la personne de service';
  draw();
 }
 function draw(){
  root.replaceChildren();
  if(cur){form();return}
  if(alView){alScreen();return}
  const mine=el('section',null,'mono-card');mine.append(el('h3','Mon effectif'));
  const open=duties.filter(d=>!d.submitted);
  if(!duties.length)mine.append(el('p','Tu n’es désigné(e) pour aucun effectif prochainement.'));
  for(const d of duties){
   const b=el('button',null,'cnt-duty');b.type='button';
   const late=d.service_date>today();
   b.textContent=dfmt(d.service_date)+' · '+(d.slot==='afternoon'?'après-midi':'matin')+' · '+d.section+(d.submitted?(d.can_edit?' ✓ transmis · modifier':' ✓ transmis')+(d.corrected_by_name?' (corrigé par '+d.corrected_by_name+')':''):late?' (à venir)':d.can_edit===false?' · délai dépassé':' → remplir');
   b.disabled=late||(d.submitted&&!d.can_edit)||(!d.submitted&&d.can_edit===false);b.onclick=async()=>{b.disabled=true;registryReady=false;cur=d;const draft=drafts.get(dutyKey(d));if(draft){({girls,boys,profiles,marks,isNew,nm,last,birth,age,nw,al,alSel,alTxt,st,cm,registryReady,msg,counterScreen}=draft);draw();return}al=false;alSel=new Set();alTxt='';counterScreen='home';let ks=Array.isArray(d.kids)?d.kids:[];ks=restore(ks);girls=ks.filter(k=>k.s==='F').map(k=>k.n);boys=ks.filter(k=>k.s==='G').map(k=>k.n);isNew=new Set(ks.filter(k=>k.new).map(k=>nkey(k.s,k.n)));nw=false;nm='';st=d.status==='Compliqué'?'H':'RAS';cm=d.comment||'';msg='';try{const list=await rpc('effectif_registry',{p_date:d.service_date,p_slot:d.slot,p_section:d.section});for(const raw of list){const k={...raw,n:identity(raw.n,raw.child_id)};const key=nkey(k.s,k.n);if(profiles.has(key)){if(profiles.get(key).child_id!==k.child_id)throw Error('Homonyme ou ancienne fiche à rapprocher manuellement');continue}profiles.set(key,k);marks.set(key,k.present);(k.s==='F'?girls:boys).push(k.n)}registryReady=true}catch(e){msg='Registre indisponible : '+e.message}draw()};mine.append(b);
  }
  if(UNLOCKED&&isAdm){const t=el('button','🧪 Faire un faux effectif (marqué essai, visible des destinataires)','cnt-duty');t.type='button';t.onclick=()=>{cur={demo:true,service_date:today(),slot:'morning',section:'SK1',group_code:'SK1'};girls=[];boys=[];nm='';st='RAS';cm='';msg='';draw()};mine.append(t)}
  root.append(mine);
  if(canDelete){alerts();const b=el('button','Registre des enfants','ad-btn');b.type='button';b.onclick=()=>adminRegistry();root.append(b);const stats=el('button','Statistiques','ad-btn');stats.type='button';stats.onclick=adminStats;root.append(stats)}
  if(canRead)reports();
 }
 function form(){
  const c=el('div',null,'cnt-wrap');
  c.append(el('div',cur.demo?'🧪 ESSAI · '+dfmt(cur.service_date):dfmt(cur.service_date)+' · '+cur.section,'intro'));
  if(cur.demo){const sel=el('select',null,'ad-input');sel.setAttribute('aria-label','Équipe de l’essai');for(const [v,l] of [['BABIES','BabyKidz'],['SK1','SuperKids 1'],['SK2','SuperKids 2'],['CHAMPIONS','Champions'],['TOPTEENS','TopTeens']]){const o=el('option',l);o.value=v;sel.append(o)}sel.value=cur.section;sel.onchange=()=>{cur.section=sel.value};c.append(sel)}
  const top=el('div',null,'cnt-top');top.innerHTML='<b></b> présents';top.firstChild.textContent=count(girls,'F')+count(boys,'G');c.append(top);
  const add=el('div',null,'cnt-add');
  const inp=el('input');inp.placeholder='Écris le prénom…';inp.maxLength=40;inp.value=nm;inp.setAttribute('aria-label','Prénom de l’enfant');inp.oninput=()=>{nm=inp.value.charAt(0).toLocaleUpperCase('fr-FR')+inp.value.slice(1);inp.value=nm};
 const field=(label,type,value,change)=>{const w=el('label',label);w.style.display='block';const i=el('input');i.type=type;i.value=value;i.style.cssText='width:100%;min-width:0;font-size:16px';i.oninput=()=>change(i.value);w.append(i);return [w,i]};
 const [ln]=field('Nom de famille (facultatif)','text',last,v=>last=v);const [bd,bi]=field('Date de naissance (si connue)','date',birth,v=>{birth=v;draw2()});bi.max=cur.service_date;const [ag,ai]=field('Âge en années','number',birth?String(ageAt(birth,cur.service_date)):age,v=>age=v);ai.min=0;ai.max=17;ai.step=1;ai.disabled=!!birth;
  const bt=el('div',null,'cnt-btns');
  const dl=el('datalist');dl.id='cnt-names';for(const n of hist(cur.section)){const o=el('option');o.value=n;dl.append(o)}inp.setAttribute('list','cnt-names');inp.setAttribute('autocomplete','off');add.prepend(dl);
  const dup=el('p',null,'ad-msg');dup.hidden=true;let pend='';
  const mk=(txt,arr)=>{const b=el('button',txt);b.type='button';b.onclick=()=>{if(!nm.trim()){inp.focus();return}const a=ageAt(birth,cur.service_date);if(a===null||!Number.isInteger(a)||a<0||a>17||birth>cur.service_date){dup.textContent='Renseigne un âge valide ou une date de naissance.';dup.hidden=false;return}const k=norm(nm),n=identity(cap(nm),crypto.randomUUID());const ex=[...girls,...boys].filter(x=>norm(displayName(x))===k).length;if(ex&&!confirm('Un enfant porte déjà ce prénom. Créer une fiche distincte ?'))return;pend='';const allergyData=al?{allergens:[...alSel],allergy_instructions:alTxt.trim()}:{};if(al&&!alSel.size){dup.textContent='Sélectionne au moins un allergène.';dup.hidden=false;return}al=false;alSel=new Set();alTxt='';profiles.set(nkey(arr===girls?'F':'G',n),{last_name:last.trim()||null,birth_date:birth||null,declared_age:a,...allergyData});last='';birth='';age='';arr.push(n);marks.set(nkey(arr===girls?'F':'G',n),true);if(nw)isNew.add(nkey(arr===girls?'F':'G',n));nw=false;nm='';counterScreen='home';draw2()};return b};
  const tg=el('button',nw?'🆕 Nouvel enfant ✓':'🆕 Nouvel enfant ?','cnt-new');tg.type='button';tg.setAttribute('aria-pressed',String(nw));tg.onclick=()=>{nw=!nw;tg.textContent=nw?'🆕 Nouvel enfant ✓':'🆕 Nouvel enfant ?';tg.setAttribute('aria-pressed',String(nw));tg.classList.toggle('on',nw)};if(nw)tg.classList.add('on');bt.append(mk('+ Fille',girls),mk('+ Garçon',boys));
  const alw=el('div',null,'cnt-al');alw.append(el('div','Allergie ?','cnt-alq'));const ab=el('div',null,'cnt-btns cnt-yn');
  for(const [v,l] of [[false,'Non'],[true,'Oui']]){const b=el('button',l);b.type='button';b.setAttribute('aria-pressed',String(al===v));if(al===v)b.classList.add('on');b.onclick=()=>{al=v;draw2()};ab.append(b)}alw.append(ab);
  if(al){const fb=el('div',null,'cnt-alf');fb.append(el('strong','⚠️ Fiche allergie'+(nm.trim()?' de '+cap(nm):'')));const ch=el('div',null,'cnt-alchips');
   for(const a of ['Arachide','Fruits à coque','Lait','Œuf','Gluten','Poisson','Autre']){const b=el('button',a);b.type='button';b.setAttribute('aria-pressed',String(alSel.has(a)));if(alSel.has(a))b.classList.add('on');b.onclick=()=>{alSel.has(a)?alSel.delete(a):alSel.add(a);draw2()};ch.append(b)}
   const t=el('input');t.placeholder='Quoi faire ? (ex. EpiPen dans son sac, appeler le 15)';t.maxLength=300;t.value=alTxt;t.setAttribute('aria-label','Quoi faire en cas de réaction');t.oninput=()=>{alTxt=t.value};
   fb.append(ch,t,el('small','Visible par les monos de tous les groupes'));alw.append(fb)}
  add.append(inp,ln,bd,ag,tg,alw,bt,dup);c.append(add);
  const cols=el('div',null,'cnt-cols');
  const col=(t,arr)=>{const d=el('div',null,'cnt-col');d.append(el('h4',t+' · '+arr.length));arr.forEach((n,i)=>{const k=el('div',null,'cnt-kid');const profile=profiles.get(nkey(arr===girls?'F':'G',n));const fk=profile?.child_id?'id|'+profile.child_id:cur.section+'|'+norm(displayName(n)),fi=fiches.get(fk);const sp=el('span',(fi||profile?.allergens?.length?'⚠️ ':'')+(isNew.has(nkey(arr===girls?'F':'G',n))?'🆕 ':'')+displayName(n)+(profile?.last_name?' '+profile.last_name:'')+(profile?.declared_age!=null?' · '+profile.declared_age+' ans':''));if(fi){sp.className='cnt-alk';sp.setAttribute('role','button');sp.tabIndex=0;sp.onclick=()=>{alOpen.has(fk)?alOpen.delete(fk):alOpen.add(fk);draw2()}}k.append(sp);const x=el('button','✕');x.type='button';x.setAttribute('aria-label','Retirer '+displayName(n));x.onclick=()=>{arr.splice(i,1);if(!arr.some(z=>norm(z)===norm(displayName(n))))isNew.delete(nkey(arr===girls?'F':'G',n));draw2()};{if(!cur.corr&&profile?.child_id){const allergy=el('button','Allergie');allergy.type='button';allergy.onclick=async()=>{const raw=prompt('Allergènes séparés par des virgules',fi?.allergens?.join(', ')||'');if(raw===null)return;const instructions=prompt('Consignes des parents',fi?.instructions||'');if(instructions===null)return;try{await rpc('effectif_save_allergy',{p_child_id:profile.child_id,p_date:cur.service_date,p_slot:cur.slot,p_section:cur.section,p_allergens:raw.split(',').map(x=>x.trim()).filter(Boolean),p_instructions:instructions});await loadFiches()}catch(e){msg=e.message;draw2()}};k.append(allergy)}const key=nkey(arr===girls?'F':'G',n);for(const [v,label] of [[true,'Présent'],[false,'Absent']]){const btn=el('button',label);btn.type='button';btn.setAttribute('aria-pressed',String(marks.get(key)===v));if(marks.get(key)===v)btn.classList.add('on');btn.disabled=v===false&&!profile?.child_id;btn.onclick=()=>{marks.set(key,v);draw2()};k.append(btn)}if(marks.get(key)==null)k.append(el('small','En attente'));if(!profile?.child_id)k.append(x)}d.append(k);const fi2=fiches.get(fk);if(fi2&&alOpen.has(fk))d.append(el('div',(fi2.allergens||[]).join(', ')+(fi2.instructions?' · '+fi2.instructions:''),'cnt-alshow'))});return d};
  cols.append(col('Filles',girls),col('Garçons',boys));c.append(cols);
  const s=el('div',null,'cnt-st');
  for(const [v,l] of [['RAS','RAS'],['H','Compliqué']]){const b=el('button',l);b.type='button';if(st===v)b.classList.add('on');b.onclick=()=>{st=v;draw2()};s.append(b)}
  c.append(s);
  if(st==='H'){const w=el('div',null,'cnt-com');const t=el('textarea');t.rows=3;t.maxLength=MAXC;t.placeholder='Explique en '+MAXC+' caractères max…';t.value=cm;t.setAttribute('aria-label','Ce qui était compliqué');const n=el('small',cm.length+' / '+MAXC);t.oninput=()=>{cm=t.value.slice(0,MAXC);n.textContent=cm.length+' / '+MAXC;send.disabled=!ok()};w.append(t,n);c.append(w)}
  if(cur.corr){const w=el('div',null,'cnt-com');const t=el('textarea');t.rows=2;t.maxLength=MAXC;t.placeholder='Motif de la correction (obligatoire)…';t.value=why;t.setAttribute('aria-label','Motif de la correction');t.oninput=()=>{why=t.value.slice(0,MAXC);send.disabled=!ok()};w.append(t);c.append(w)}
  const send=el('button',cur.corr?'Enregistrer la correction (corrigé par '+me+')':cur.submitted?'Enregistrer les modifications':'Transmettre le bilan','cnt-send');send.type='button';
  const ok=()=>!busy&&(cur.corr||cur.demo||registryReady)&&pending()===0&&(st==='RAS'||cm.trim().length>0)&&(!cur.corr||why.trim().length>0);send.disabled=!ok();
  send.onclick=async()=>{if(!ok())return;busy=true;send.disabled=true;
   try{const mkk=(n,sx)=>{const o={n:displayName(n),s:sx,...(profiles.get(nkey(sx,n))||{})};if(cur.corr&&(o.allergens||o.allergy_instructions)){delete o.allergens;delete o.allergy_instructions;}o.present=marks.get(nkey(sx,n));if(isNew.has(nkey(sx,n)))o.new=true;if(fiches.has(cur.section+'|'+norm(displayName(n))))o.al=true;return o};const kids=[...girls.map(n=>mkk(n,'F')),...boys.map(n=>mkk(n,'G'))];
    remember(cur.section,[...girls,...boys].map(displayName));if(cur.corr)await rpc('correct_sunday_report',{p_id:cur.id,p_kids:kids,p_status:st==='H'?'Compliqué':'RAS',p_comment:st==='H'?cm.trim():null,p_reason:why.trim()});else await rpc('submit_sunday_report',{p_date:cur.service_date,p_slot:cur.slot,p_section:cur.section,p_kids:kids,p_status:st==='H'?'Compliqué':'RAS',p_comment:st==='H'?cm.trim():null,p_test:!!cur.demo});
    const wasDemo=cur.demo,cur0=cur;drafts.delete(dutyKey(cur));cur=null;msg=wasDemo?'Faux bilan envoyé (essai). Regarde Statistiques et les notifications de l’admin et d’Afie.':cur0.corr?'Correction enregistrée, avec la mention « corrigé par '+me+' ».':cur0.submitted?'Bilan modifié, la direction est prévenue.':'Bilan transmis à l’admin et à la direction.';busy=false;await load();root.prepend(el('p',msg,'ad-msg'));
   }catch(e){busy=false;msg=e.message;draw2()}};
  c.append(send);if(msg)c.append(el('p',msg,'ad-msg'));
  const back=el('button','‹ Mes effectifs','ad-btn ghost');back.type='button';back.onclick=()=>{saveDraft();cur=null;why='';draw()};c.append(back);
  const title=el('h2',({home:'Effectif',add:'Ajouter un enfant',call:'Faire l’appel',report:'Bilan du service'})[counterScreen]);title.style.textAlign='center';
  const nav=(label,target)=>{const b=el('button',label,'ad-btn');b.type='button';b.style.minHeight='44px';b.onclick=()=>{counterScreen=target;draw();window.scrollTo(0,0)};return b};
  const grid=el('div');grid.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:12px 0';
  for(const [label,value,color] of [['Total enfants',count(girls,'F')+count(boys,'G'),'#eadcf9'],['Nouveaux enfants', [...girls.map(n=>nkey('F',n)),...boys.map(n=>nkey('G',n))].filter(k=>isNew.has(k)&&marks.get(k)===true).length,'#e5f3ce'],['Filles',count(girls,'F'),'#f9dce9'],['Garçons',count(boys,'G'),'#dceefb']]){const card=el('div');card.style.cssText='background:'+color+';border:2px solid white;border-radius:18px;min-height:96px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:8px;overflow-wrap:break-word';const n=el('strong',String(value));n.style.fontSize='26px';card.append(n,el('span',label));grid.append(card)}
  const reportNodes=[s,...Array.from(c.children).filter(x=>x.classList.contains('cnt-com')),send];
  const intro=c.firstChild;
  c.replaceChildren(title);
  if(counterScreen==='home'){const slot=el('p',cur.slot==='afternoon'?'🌤️ Après-midi':'☀️ Matin');slot.style.textAlign='center';const tabs=el('div');tabs.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px';for(const [v,label] of [['morning','Matin'],['afternoon','Après-midi']]){const b=el('button',label,'ad-btn'+(cur.slot===v?'':' ghost'));b.type='button';b.setAttribute('aria-pressed',String(cur.slot===v));const target=duties.find(d=>d.service_date===cur.service_date&&d.slot===v&&d.section===cur.section&&d.can_edit!==false);b.disabled=busy||cur.corr||cur.demo||cur.slot===v||!target;b.onclick=async()=>{saveDraft();cur=null;draw();const idx=duties.indexOf(target);root.querySelectorAll('.cnt-duty')[idx]?.click()};tabs.append(b)}c.append(tabs,grid,nav('+ Ajouter un enfant','add'));const actions=el('div');actions.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px';actions.append(nav('Faire l’appel · '+pending()+' en attente','call'),nav('Bilan du service','report'));c.append(actions,back)}
  else if(counterScreen==='add'){c.append(nav('‹ Retour','home'),add)}
  else if(counterScreen==='call'){c.append(nav('‹ Retour','home'),top,cols,nav('+ Ajouter un enfant','add'),nav('Terminer l’appel','home'))}
  else {c.append(nav('‹ Retour','home'),grid,...reportNodes)}
  if(msg)c.append(el('p',msg,'ad-msg'));
  root.append(c);
 }

 const GRP=[['BBZ','BABIES'],['SK1','SK1'],['SK2/CK','SK2'],['TTF/TTG','TOPTEENS']];
 const grpOf=sec=>sec==='BABIES'||sec==='BABIES/SK1'?'BBZ':sec==='SK1'?'SK1':sec==='SK2'||sec==='CHAMPIONS'||sec==='SK2/CHAMPIONS'?'SK2/CK':sec==='TOPTEENS'?'TTF/TTG':sec;
 let alView=false,alGrp='',alQ='';
 function alerts(){
  const b=el('button',null,'cnt-altile');b.type='button';b.append(el('span','Fiches allergie','cnt-altitle'),el('span',String(fiches.size),'cnt-alnum'),el('small','Touche pour ouvrir'));
  b.onclick=()=>{alView=true;window.scrollTo(0,0);draw()};root.append(b);
 }
 function alScreen(){
  const bk=el('button','‹ Effectifs','ad-btn ghost cnt-alback');bk.type='button';bk.onclick=()=>{alView=false;alQ='';draw()};root.append(bk);
  root.append(el('h3','Fiches allergie','cnt-alh'));
  const all=[...fiches.values()],cnt=g=>all.filter(f=>grpOf(f.section)===g).length;
  if(!alGrp)alGrp=(GRP.find(([g])=>cnt(g))||GRP[0])[0];
  const gt=el('div',null,'cnt-algrid4');
  for(const [g] of GRP){const t=el('button',null,'cnt-algt'+(g===alGrp?' on':''));t.type='button';t.append(el('b',g.replace('/CK','').replace('/TTG','')),el('small',String(cnt(g))));t.onclick=()=>{alGrp=g;draw2()};gt.append(t)}
  root.append(gt);
  const q=el('input','', 'ad-input cnt-alsearch');q.type='search';q.placeholder='Chercher un enfant…';q.value=alQ;q.setAttribute('aria-label','Chercher un enfant');
  q.oninput=()=>{alQ=q.value;drawKids()};root.append(q);
  const grid=el('div',null,'cnt-alkids');root.append(grid);
  function drawKids(){
   grid.replaceChildren();
   const nq=norm(alQ),list=all.filter(f=>grpOf(f.section)===alGrp&&(!nq||norm(f.child_name).includes(nq))).sort((x,y)=>x.child_name.localeCompare(y.child_name,'fr'));
   if(!list.length){grid.append(el('p','Aucune fiche dans ce groupe.','cnt-alnone'));return}
   for(const f of list){
    const c=el('div',null,'cnt-alkid');c.append(el('b',f.child_name));
    const ch=el('div',null,'cnt-alchips2');for(const a of (f.allergens||[]))ch.append(el('span',a));c.append(ch);
    if(f.instructions)c.append(el('small',f.instructions));
    const d=el('button','Supprimer','cnt-aldel');d.type='button';
    d.onclick=async()=>{if(!confirm('Supprimer la fiche allergie de '+f.child_name+' ?'))return;d.disabled=true;try{await rpc('delete_child_allergy',{p_id:f.id});fiches.delete(f.section+'|'+f.child_key);draw2()}catch(e){d.disabled=false;c.append(el('small','Non supprimée : '+e.message,'ad-msg'))}};
    c.append(d);grid.append(c)}
  }
  drawKids();
 }
 function draw2(){const y=window.scrollY;draw();window.scrollTo(0,y)}
 async function adminStats(){
root.replaceChildren();const back=el('button','‹ Effectifs','ad-btn ghost');back.onclick=draw;root.append(back,el('h2','Statistiques Effectif'));const now=new Date(),dateStr=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');const field=(label,type,value)=>{const l=el('label',label),i=el('input',null,'ad-input');i.type=type;i.value=value;l.append(i);root.append(l);return i};const from=field('Du','date',dateStr(new Date(now.getFullYear(),now.getMonth(),1))),to=field('Au','date',dateStr(now));const select=(label,opts)=>{const l=el('label',label),i=el('select',null,'ad-input');for(const [v,t] of opts){const o=el('option',t);o.value=v;i.append(o)}l.append(i);root.append(l);return i};const group=select('Groupe',[['','Tous'],['BBZ','BabyKidz'],['SK1','SuperKids 1'],['SK2/CK','SuperKids 2 / Champions'],['TTF/TTG','TopTeens']]),slot=select('Créneau',[['','Tous'],['morning','Matin'],['afternoon','Après-midi']]);const btn=el('button','Actualiser','ad-btn'),out=el('div');root.append(btn,out);btn.onclick=async()=>{if(!from.value||!to.value||from.value>to.value){out.textContent='Période invalide.';return}btn.disabled=true;out.textContent='Chargement…';try{const x=await rpc('effectif_admin_statistics',{p_from:from.value,p_to:to.value,p_group:group.value||null,p_slot:slot.value||null});out.replaceChildren();out.style.display='grid';out.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';out.style.gap='12px';for(const [k,l,bg] of [['attendance','Présences cumulées','#E9DDF9'],['unique_children','Enfants uniques','#DFF1DC'],['girls','Présences filles','#FBE1EC'],['boys','Présences garçons','#DDEBFC'],['new_children','Nouveaux enfants','#FFF0CD'],['absences','Absences cumulées','#FCE3DF']]){const c=el('div',null,'mono-card');c.style.background=bg;c.style.color='#30283e';c.style.overflowWrap='anywhere';c.append(el('h2',String(x[k]??0)),el('p',l));out.append(c)}const note=el('small','Statistiques des présences liées au registre uniquement. Créneaux inconnus : '+x.unknown_slot);note.style.gridColumn='1 / -1';out.append(note);const trend=await rpc('effectif_admin_trend',{p_from:from.value,p_to:to.value,p_group:group.value||null,p_slot:slot.value||null});const chart=el('section',null,'mono-card');chart.style.gridColumn='1 / -1';chart.append(el('h3','Évolution des effectifs'),el('small','Présences cumulées et enfants uniques'));const max=Math.max(1,...trend.map(t=>Number(t.attendance)));for(const t of trend){const row=el('div');row.style.margin='12px 0';row.append(el('strong',t.period));for(const [key,label,color] of [['attendance','Présences','#7950C4'],['unique_children','Enfants uniques','#347E68']]){const caption=el('div',label+' : '+t[key]);const track=el('div');track.style.cssText='height:9px;background:#eee;border-radius:6px;overflow:hidden';const bar=el('div');bar.style.cssText='height:100%;border-radius:6px;background:'+color+';width:'+Math.min(100,100*Number(t[key])/max)+'%';track.append(bar);row.append(caption,track)}chart.append(row)}if(!trend.length)chart.append(el('p','Aucune présence enregistrée sur cette période.'));out.append(chart)}catch(e){out.textContent=e.message}finally{btn.disabled=false}};await btn.onclick();
}
async function adminRegistry(){
 root.replaceChildren();const back=el('button','‹ Effectifs','ad-btn ghost');back.onclick=draw;root.append(back,el('h2','Registre des enfants'));
 const filter=el('select',null,'ad-input');for(const [v,l] of [['','Tous les groupes'],...Object.entries(GN)]){const o=el('option',l);o.value=v;filter.append(o)}const q=el('input',null,'ad-input');q.type='search';q.placeholder='Rechercher un enfant';const list=el('div');root.append(filter,q,list);let rows=[];let seq=0;
 function render(){list.replaceChildren();const term=norm(q.value);for(const x of rows.filter(x=>norm(x.first_name+' '+(x.last_name||'')).includes(term))){const card=el('section',null,'mono-card');card.append(el('strong',x.first_name+' '+(x.last_name||'')),el('p',(x.age==null?'Âge inconnu':x.age+' ans')+' · '+(GN[x.group_code]||x.group_code)),el('p',x.attendance_count+' présences · Dernière : '+(x.last_attendance||'inconnue')),el('small','Première visite : '+(x.first_visit_date||'inconnue')));const edit=el('button','Modifier la fiche','ad-btn ghost');edit.type='button';card.append(el('small',x.archived_at?'Archivé':'Actif'),edit);const transfer=el('button','Changer de groupe','ad-btn ghost');transfer.type='button';card.append(transfer);transfer.onclick=()=>{transfer.disabled=true;const panel=el('div'),select=el('select',null,'ad-input');for(const [v,l] of [['BBZ','BabyKidz'],['SK1','SuperKids 1'],['SK2/CK','SuperKids 2 / Champions'],['TTF/TTG','TopTeens']]){const o=el('option',l);o.value=v;select.append(o)}select.value=x.group_code;const ok=el('button','Confirmer le transfert','ad-btn'),cancel=el('button','Annuler','ad-btn ghost'),msg=el('p');ok.type=cancel.type='button';cancel.onclick=()=>{panel.remove();transfer.disabled=false};ok.onclick=async()=>{if(select.value===x.group_code){cancel.onclick();return}if(!confirm('Confirmer le changement de groupe ? Les anciennes présences seront conservées.'))return;ok.disabled=cancel.disabled=true;try{await rpc('effectif_admin_transfer',{p_id:x.id,p_group:select.value});await refresh()}catch(e){msg.textContent=e.message;ok.disabled=cancel.disabled=false}};panel.append(select,ok,cancel,msg);card.append(panel)};edit.onclick=()=>{edit.disabled=true;const form=el('div');const field=(label,value,type='text')=>{const l=el('label',label);const i=el('input',null,'ad-input');i.type=type;i.value=value??'';l.append(i);form.append(l);return i};const first=field('Prénom',x.first_name),last=field('Nom',x.last_name),birth=field('Date de naissance',x.birth_date,'date'),age=field('Âge déclaré',x.declared_age,'number');age.min=0;age.max=17;const archived=field('Archiver la fiche','','checkbox');archived.checked=!!x.archived_at;const save=el('button','Enregistrer','ad-btn'),cancel=el('button','Annuler','ad-btn ghost'),msg=el('p');save.type=cancel.type='button';cancel.onclick=()=>{form.remove();edit.disabled=false};save.onclick=async()=>{if(!first.value.trim()||(!birth.value&&age.value!==''&&(!Number.isInteger(Number(age.value))||Number(age.value)<0||Number(age.value)>17))){msg.textContent='Vérifie les informations.';return}save.disabled=cancel.disabled=true;try{await rpc('effectif_admin_edit_child',{p_id:x.id,p_first_name:first.value,p_last_name:last.value,p_birth_date:birth.value||null,p_age:age.value===''?null:Number(age.value),p_archive:archived.checked});await refresh()}catch(e){msg.textContent=e.message;save.disabled=cancel.disabled=false}};form.append(save,cancel,msg);card.append(form)};list.append(card)}if(!list.children.length)list.append(el('p','Aucun enfant trouvé.'))}
 async function refresh(){const id=++seq;list.replaceChildren(el('p','Chargement…'));try{const data=await rpc('effectif_admin_registry',{p_group:filter.value||null});if(id!==seq)return;rows=data;render()}catch(e){if(id===seq)list.replaceChildren(el('p',e.message,'ad-msg'))}}
 filter.onchange=refresh;q.oninput=render;await refresh();
 }
 async function reports(){
    const sec=el('section',null,'mono-card');sec.append(el('h3','Bilans reçus'));root.append(sec);
  try{
   const r=await fetch(API+'/rest/v1/sunday_reports?select=id,service_date,slot,section,group_code,present_count,girls,boys,kids,status,comment,is_test,corrected_at,correction_reason,corrector:members!corrected_by(first_name)&order=service_date.desc&limit=30',{headers:H()});
   const rows=r.ok?await r.json():[];
   if(UNLOCKED&&rows.some(x=>x.is_test)){const cl=el('button','🗑 Supprimer tous les essais','ad-btn ghost');cl.type='button';cl.onclick=async()=>{if(!confirm('Supprimer tous les faux bilans et leurs notifications ?'))return;try{await rpc('clear_test_reports');await load()}catch(e){cl.textContent='Refusé : '+e.message}};sec.append(cl)}
   if(!rows.length)sec.append(el('p','Aucun bilan pour l’instant.'));
   const exp=el('button','Exporter les bilans affichés (Excel / CSV)','ad-btn');exp.type='button';exp.onclick=()=>{const cols=['Prénom','Nom de famille','Âge','Date de naissance','Sexe','Groupe','Date du service','Créneau','Présence','Nouvel enfant'];const lines=[cols];for(const x of rows){for(const k of (Array.isArray(x.kids)?x.kids:[])){lines.push([k.n,k.last_name??'',k.declared_age??'',k.birth_date??'',k.s==='F'?'Fille':'Garçon',x.section,x.service_date,x.slot==='afternoon'?'Après-midi':'Matin',k.present===false?'Absent':'Présent',k.new?'Oui':'Non'])}}const quote=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';const blob=new Blob(['\ufeff'+lines.map(l=>l.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='superchurch-effectifs.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};root.append(exp);
   for(const x of rows){const d=el('div',null,'cnt-rep'+(x.status==='Compliqué'?' hard':''));d.append(el('strong',(x.is_test?'🧪 Essai · ':'')+dfmt(x.service_date)+' · '+x.section),el('div',x.present_count+' présents · '+x.girls+' F · '+x.boys+' G · '+x.status));if(x.comment)d.append(el('div','« '+x.comment+' »'));
    if(x.corrected_at)d.append(el('div','✏️ Corrigé'+(x.corrector&&x.corrector.first_name?' par '+x.corrector.first_name.charAt(0).toUpperCase()+x.corrector.first_name.slice(1).toLowerCase():'')+' le '+new Date(x.corrected_at).toLocaleDateString('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'})+(x.correction_reason?' · '+x.correction_reason:''),'ad-note'));
    if(!x.is_test){const cb=el('button','✏️ Corriger','ad-btn ghost');cb.type='button';cb.onclick=()=>{let ks=Array.isArray(x.kids)?x.kids:[];counterScreen='home';cur={corr:true,submitted:true,id:x.id,service_date:x.service_date,slot:x.slot,section:x.section};ks=restore(ks);girls=ks.filter(k=>k.s==='F').map(k=>k.n);boys=ks.filter(k=>k.s==='G').map(k=>k.n);isNew=new Set(ks.filter(k=>k.new).map(k=>nkey(k.s,k.n)));nw=false;nm='';st=x.status==='Compliqué'?'H':'RAS';cm=x.comment||'';why='';msg='';draw();window.scrollTo(0,0)};d.append(cb)}
    sec.append(d)}
  }catch{sec.append(el('p','Bilans indisponibles.'))}
 }
 load();
}
