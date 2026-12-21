/* Lecture locale XLSX. Aucun envoi réseau. */
window.readPlanningWorkbook=async function(file){
 if(!file||!file.name.toLowerCase().endsWith('.xlsx')||file.size>10*1024*1024)throw Error('Choisir un fichier .xlsx de moins de 10 Mo.');
 const b=new Uint8Array(await file.arrayBuffer()),v=new DataView(b.buffer),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true),decoder=new TextDecoder();
 let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(u32(i)===0x06054b50){end=i;break}
 if(end<0)throw Error('Archive XLSX invalide.');let pos=u32(end+16),entries=new Map();
 for(let i=0;i<u16(end+10);i++){if(u32(pos)!==0x02014b50)throw Error('Archive invalide.');let nl=u16(pos+28),el=u16(pos+30),cl=u16(pos+32),name=decoder.decode(b.slice(pos+46,pos+46+nl));entries.set(name,{method:u16(pos+10),size:u32(pos+20),raw:u32(pos+24),off:u32(pos+42)});pos+=46+nl+el+cl}
 const xml=async name=>{let e=entries.get(name);if(!e||e.raw>15*1024*1024)throw Error('Partie Excel absente ou trop volumineuse : '+name);let p=e.off;if(u32(p)!==0x04034b50)throw Error('Archive invalide');let start=p+30+u16(p+26)+u16(p+28),data=b.slice(start,start+e.size);
 if(e.method===8){if(typeof DecompressionStream==='undefined')throw Error('Navigateur incompatible avec la décompression XLSX.');data=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())}else if(e.method!==0)throw Error('Compression non prise en charge.');
 if(data.length!==e.raw)throw Error('Taille XML invalide');let doc=new DOMParser().parseFromString(decoder.decode(data),'application/xml');if(doc.querySelector('parsererror'))throw Error('XML Excel invalide');return doc};
 const tags=(e,n)=>Array.from(e.getElementsByTagNameNS('*',n)),first=(e,n)=>tags(e,n)[0],norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
 const book=await xml('xl/workbook.xml'),rels=await xml('xl/_rels/workbook.xml.rels'),sheets=tags(book,'sheet'),rel=new Map(tags(rels,'Relationship').map(x=>[x.getAttribute('Id'),x.getAttribute('Target')]));
 const shared=entries.has('xl/sharedStrings.xml')?tags(await xml('xl/sharedStrings.xml'),'si'):[];
 function runs(node){if(!node)return[];let rr=tags(node,'r');return rr.length?rr.map(r=>({text:tags(r,'t').map(t=>t.textContent).join(''),color:first(r,'color')?.getAttribute('rgb')||''})):[{text:tags(node,'t').map(t=>t.textContent).join(''),color:''}]}
 async function sheet(name){let s=sheets.find(x=>norm(x.getAttribute('name'))===norm(name));if(!s)throw Error('Onglet absent : '+name);let id=s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||s.getAttribute('r:id'),target=rel.get(id);if(!target)throw Error('Onglet invalide');let d=await xml(target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'')),cells=new Map();for(let c of tags(d,'c')){let val=first(c,'v')?.textContent||'',t=c.getAttribute('t'),rr=t==='s'?runs(shared[+val]):t==='inlineStr'?runs(first(c,'is')):[{text:val,color:''}];cells.set(c.getAttribute('r'),{text:rr.map(r=>r.text).join(''),runs:rr})}return {cells,merges:tags(d,'mergeCell').map(x=>x.getAttribute('ref'))}}
 const sh=await sheet('Récap planning'),contact=await sheet('CONTACT'),get=(s,a)=>s.cells.get(a)?.text||'';
 const people=[];let group='',role='';for(let i=2;i<=300;i++){let name=get(contact,'A'+i).trim(),last=get(contact,'B'+i).trim(),n=norm(name);if(!n)continue;
 if(n.includes('BABY KIDS'))group='BBZ';else if(n==='SUPERKIDS 1')group='SK1';else if(n==='SK2- CK')group='SK2/CK';else if(n==='TOPTEENS')group='TTF/TTG';
 if(n.startsWith('RESPONSABLES')){role='Responsable';continue}if(n.startsWith('MONOS')||n==='MONITEURS'){role='Moniteur';continue}if(n.startsWith('AIDES')){role='Aide';continue}if(n==='FORMATION'){role='Formation';group='';continue}if(['SUPERKIDS 1','SK2- CK','TOPTEENS'].includes(n))continue;
 if(role&&group||role==='Formation'){people.push({id:'xlsx-'+i,name:name.charAt(0).toUpperCase()+name.slice(1).toLowerCase(),last,group,role})}}
 const cols=['C','D','E','F','G'],rows=[6,8,10,12,14],labels=['BABIES','SK1','SK2','CHAMPIONS','TOPTEENS'];let dates=[],teams={},merges={},raw={};
 function date(s){if(/^\d+(\.\d+)?$/.test(s)){let dt=new Date(Date.UTC(1899,11,30)+Math.floor(+s)*86400000);return dt.toISOString().slice(0,10)}let m=norm(s).match(/^(\d{1,2})(?:ER)?\s+(JANVIER|FEVRIER|MARS|AVRIL|MAI|JUIN|JUILLET|AOUT|SEPTEMBRE|OCTOBRE|NOVEMBRE|DECEMBRE)\s+(\d{4})$/);if(!m)return null;return m[3]+'-'+String(['JANVIER','FEVRIER','MARS','AVRIL','MAI','JUIN','JUILLET','AOUT','SEPTEMBRE','OCTOBRE','NOVEMBRE','DECEMBRE'].indexOf(m[2])+1).padStart(2,'0')+'-'+m[1].padStart(2,'0')}
 for(let col of cols){let d=date(get(sh,col+'5'));if(!d)continue;dates.push(d);for(let p=0;p<2;p++)for(let r=0;r<5;r++){let row=rows[r]+p*16,addr=col+row,k=d+'|'+p+'|'+r;let merge=sh.merges.find(x=>x.startsWith(addr+':'));if(merge){let bottom=+merge.split(':')[1].replace(/[A-Z]/g,'');merges[k]=Math.max(1,Math.floor((bottom-row+1)/2))}
 let cell=sh.cells.get(addr);if(!cell?.text.trim())continue;raw[k]={text:cell.text,runs:cell.runs};let text=cell.text,parts=text.split(/\s+-\s*|\s*-\s+|\s+\+\s+/).map(x=>x.trim()).filter(Boolean),matched=[];
 if(/TOUS LES MONOS|SPECTACLE/i.test(text)){raw[k].event=text;teams[k]=[];continue}
 for(let part of parts){let found=people.filter(x=>norm(x.name)===norm(part)||norm(x.name+' '+x.last)===norm(part));if(found.length!==1){(raw[k].unmatched??=[]).push(part);continue;}let a=found[0],run=cell.runs.find(x=>norm(x.text).includes(norm(part))&&x.color);matched.push({id:a.id,teacher:run?.color.toUpperCase().endsWith('FF0000')||false,training:a.role==='Formation'||(/(?:34A853|00B050|008000|00FF00)$/i.test(run?.color||''))})}
 teams[k]=matched;
 }}
 if(!dates.length)throw Error('Aucune date reconnue dans le récapitulatif.');
 return {dates,teams,merges,raw,people,verse:get(sh,'B2'),month:dates[0].slice(0,7)};
};