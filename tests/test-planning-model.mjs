import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTestPayload,personalRows,resolvePerson} from '../js/core/test-planning-model.js';
const directory=[{id:'one',first_name:'Zoé',last_name:'Nom Composé',group_code:'BBZ',role:'Aide',active:true},{id:'two',first_name:'Zoé',last_name:'Autre',group_code:'SK1',role:'Moniteur',active:true}];
test('matching exact with accents, no guessed ambiguous match',()=>{
 assert.equal(resolvePerson({name:'Zoe',last:'Nom Composé'},directory).id,'one');
 assert.equal(resolvePerson({name:'Zoe',group:'SK1'},directory).id,'two');
 assert.equal(resolvePerson({name:'Zoe'},directory),null);
});
test('unresolved assignment retained, merged groups, mission and exceptional date',()=>{
 const p={people:[{id:'a',name:'Zoe',last:'Nom Composé',group:'BBZ',role:'Aide'},{id:'b',name:'Inconnue',group:'BBZ',role:'Moniteur'}],teams:{'2027-01-01|1|0':[{id:'a'},{id:'b',training:true}]},merges:{'2027-01-01|1|0':2},programmeRows:[{date:'2027-01-01',kind:'activity',text:'Cinéma popcorn'}],dates:['2027-01-01']};
 const out=buildTestPayload(p,directory);
 assert.equal(out.services.length,2);assert.equal(out.services[0].section,'BABIES / SK1');assert.equal(out.services[0].mission,'Aide');assert.equal(out.services[1].member_id,null);assert.equal(out.services[1].mission,'Formation');assert.equal(out.days[0].illustration,'cinema');
});
test('service and meeting coexist with duplicate service deduplication',()=>{
 const a={kind:'service',date:'2026-12-06'},b={kind:'meeting',date:'2026-12-06'};
 assert.equal(personalRows([a,b,a]).length,2);
});
