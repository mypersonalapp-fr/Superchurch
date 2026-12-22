import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {renderStudioImportReview} from '../js/core/test-calendar.js';
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.className='';this.textContent='';this.attrs={};this.style={setProperty(){}};this.classList={toggle(){}}}
 append(...c){this.children.push(...c)}replaceChildren(...c){this.children=c}setAttribute(k,v){this.attrs[k]=String(v)}
}
globalThis.document={createElement:t=>new Element(t)};
const find=(e,p)=>p(e)?e:e.children?.map(c=>find(c,p)).find(Boolean);
const all=(e,p)=>[...(p(e)?[e]:[]),...(e.children||[]).flatMap(c=>all(c,p))];
const text=e=>e.textContent+(e.children||[]).map(text).join(' ');
const d='2026-12-06';
const draft={days:[{date:d,message:'La rédemption',activity:'Chocolat chaud + Atelier créatif'}],services:[{date:d,slot:'morning',kind:'service',section:'BABIES',mission:'Enseignement',member_id:'test',label:'Nom Composé',counter:true},{date:d,slot:'afternoon',kind:'service',section:'SK2 / CHAMPIONS',mission:'Aide',label:'Membre à vérifier'}],meetings:[{date:d,kind:'programme_note',slot:'morning',title:'Répétition'},{date:d,kind:'meeting',title:'Plénière',time:'13:30'}],notes:[],exceptions:[]};
test('Studio components retain imported teams, dates, mission icons, punctual notes and distinct meetings',()=>{
 const root=new Element('main');renderStudioImportReview(root,draft);
 assert.equal(all(root,x=>x.className.startsWith('dchip on')).length,1);assert.equal(all(root,x=>x.className==='studio-group').length,1);assert.match(text(root),/Nom Composé.*📖.*🔢/);assert.match(text(root),/La rédemption/);assert.match(text(root),/Répétition/);assert.match(text(root),/Plénière/);assert.doesNotMatch(text(root),/Chocolat chaud/);
 const aft=find(root,x=>x.textContent==='⛅ Après-midi');aft.onclick();assert.match(text(root),/SK2 \/ CHAMPIONS/);assert.match(text(root),/Chocolat chaud \+ Atelier créatif/);assert.match(text(root),/Fiche à vérifier/);assert.doesNotMatch(text(root),/Répétition/);
 const month=find(root,x=>x.textContent==='▦ Mensuel');month.onclick();assert.match(text(root),/☀️ 1 affectation\(s\)/);assert.match(text(root),/⛅ 1 affectation\(s\)/);
});
test('test menu opens the actual shared Studio with original iframe layout, not a rebuilt manual module',()=>{
 const html=fs.readFileSync(new URL('../tests/activities-preview.html',import.meta.url),'utf8');assert.match(html,/data-test-view="studio"/);assert.match(html,/id="studioView" data-test-panel="studio"/);assert.match(html,/data-src="\.\.\/planning-atelier\.html\?embed=1&amp;test=1"/);
 const render=fs.readFileSync(new URL('../js/core/test-calendar.js',import.meta.url),'utf8');assert.match(render,/href="\.\.\/css\/planning-atelier\.css"/);assert.match(render,/frame\.title='Vérification Excel — présentation Planning Studio'/);
});
