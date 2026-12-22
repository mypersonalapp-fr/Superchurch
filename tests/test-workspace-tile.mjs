import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initAdmin} from '../js/core/admin-space.js';
class Element{
 constructor(tag){this.tagName=tag;this.nodeType=1;this.children=[];this.className='';this.attrs={};this.textContent='';this.classList={add(){},remove(){}}}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==='id')this.id=v}
 append(...c){this.children.push(...c)}
 replaceChildren(...c){this.children=c}
 querySelector(q){return find(this,x=>x.tagName===q)}
}
function find(e,p){if(!e||!e.nodeType)return null;if(p(e))return e;for(const x of e.children||[]){const result=find(x,p);if(result)return result}return null}
async function render(testMode,search=''){
 const ids=new Map();const get=id=>{if(!ids.has(id))ids.set(id,new Element('div'));return ids.get(id)};
 globalThis.document={createElement:t=>new Element(t),createTextNode:t=>({nodeType:3,textContent:String(t)}),getElementById:get,querySelector:()=>get('member-space'),referrer:''};
 globalThis.window={SC_ENV:{IS_TEST:testMode},scrollTo(){}};
 globalThis.location={search};globalThis.fetch=async()=>({ok:true,text:async()=>'[]'});
 const admin=initAdmin({API:'https://test.invalid',KEY:'fake',getToken:()=>''});await admin.open();
 return find(get('adView'),e=>e.className==='ad-tiles');
}
test('administrator test entry is a native tile in the same grid, not a banner',async()=>{
 const grid=await render(true);const link=find(grid,e=>e.id==='adminTestWorkspaceLink');
 assert.ok(link);assert.equal(link.className,'ad-tile t1');assert.equal(link.tagName,'a');assert.equal(link.href,'tests/activities-preview.html?test=1');
 assert.equal(link.querySelector('strong').textContent,'Espace test');assert.equal(grid.children.length,9);
 assert.equal(grid.children.filter(e=>e.className.startsWith('ad-tile ')).length,9);
});
test('official admin grid has no extra test tile',async()=>{const grid=await render(false);assert.equal(grid.children.length,8);assert.equal(find(grid,e=>e.id==='adminTestWorkspaceLink'),null)});
test('return from directory stays in test and uses the same component',async()=>{const grid=await render(true,'?test=1&return=directory');const link=find(grid,e=>e.id==='adminTestWorkspaceLink');assert.equal(link.href,'tests/activities-preview.html?test=1#directory');assert.equal(link.querySelector('strong').textContent,'Retour au test');assert.equal(link.className,'ad-tile t1')});
test('member test link is in the existing tile grid, never an oversized btn',()=>{
 const html=fs.readFileSync(new URL('../espace.html',import.meta.url),'utf8');const mono=html.slice(html.indexOf('<div class="mono-tiles">'),html.indexOf('<section class="mono-card" id="nextService">'));assert.match(mono,/<a class="mono-tile m6" id="testWorkspaceLink"[^>]*hidden>/);assert.equal((html.match(/id="testWorkspaceLink"/g)||[]).length,1);assert.doesNotMatch(html,/id="testWorkspaceLink" class="btn"/)
});
