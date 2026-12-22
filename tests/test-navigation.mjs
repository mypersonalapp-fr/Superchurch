import test from 'node:test';
import assert from 'node:assert/strict';
import {createTestNavigation} from '../js/core/test-navigation.js';
function setup(hash=''){
 let url=new URL('https://test.invalid/tests/activities-preview?test=1'+hash), i=0, entries=[{state:null,url:url.href}], listeners=[];
 const location={get pathname(){return url.pathname},get search(){return url.search},get hash(){return url.hash}};
 const h={get state(){return entries[i].state},replaceState(state,_,path){url=new URL(path,url);entries[i]={state,url:url.href}},pushState(state,_,path){url=new URL(path,url);entries.splice(i+1);entries.push({state,url:url.href});i++},back(){if(i>0){url=new URL(entries[--i].url);listeners.forEach(f=>f())}},forward(){if(i<entries.length-1){url=new URL(entries[++i].url);listeners.forEach(f=>f())}}};
 let current;const options={history:h,location,listen:(_,fn)=>listeners.push(fn),render:n=>current=n,views:['import','personal','journal','directory','activities','alerts']};
 const nav=createTestNavigation(options);
 return {nav,h,location,get current(){return current},reload(){listeners=[];return createTestNavigation(options)}};
}
test('every tile returns to workspace dashboard, not global chooser',()=>{const t=setup();for(const x of ['import','personal','journal','directory','activities','alerts']){t.nav.open(x);assert.equal(t.current,x);assert.equal(t.location.hash,'#'+x);assert.equal(t.nav.back(),true);assert.equal(t.current,null)}assert.equal(t.nav.back(),false)});
test('publication journal returns to import, then to test menu',()=>{const t=setup();t.nav.open('import');t.nav.open('journal');t.h.back();assert.equal(t.current,'import');t.h.back();assert.equal(t.current,null);t.h.forward();assert.equal(t.current,'import')});
test('refresh does not lose current module or previous screen',()=>{const t=setup();t.nav.open('personal');const nav=t.reload();assert.equal(nav.current,'personal');nav.back();assert.equal(t.current,null)});
test('return from separate studio or directory deep link stays in test',()=>{for(const x of ['personal','directory']){const t=setup('#'+x);assert.equal(t.current,x);t.nav.back();assert.equal(t.current,null)}});
test('invalid route defaults safely to test dashboard',()=>{const t=setup('#unknown');assert.equal(t.current,null);assert.equal(t.location.hash,'')});


test('in-app Back never calls the browser back API, including nested screens',()=>{const t=setup();t.nav.open('import');t.nav.open('journal');t.h.back=()=>{throw Error('Safari leaves document')};assert.equal(t.nav.back(),true);assert.equal(t.current,'import');assert.equal(t.nav.back(),true);assert.equal(t.current,null)});
