import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTestPayload,personalRows,resolvePerson,calendarDays} from '../js/core/test-planning-model.js';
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

test('06 December: source note is not a meeting or afternoon activity',()=>{
 const date='2026-12-06';
 const p={people:[],teams:{},merges:{},dates:[date],programmeRows:[
 {date,kind:'message',text:'Répétition + filage YOM + rédemption',source:'MESSAGE!B8'},
 {date,kind:'calendar_note',text:'Placement sanctuaire',source:'MESSAGE!B9'},
 {date,kind:'activity',text:'Chocolat chaud + Atelier créatif',source:'ACTIVITES!C5'},
 {date,kind:'meeting_note',text:'Chocolat Noël + répétition mono',time:'13:30',source:'REUNIONS!C4'}
 ]};
 const d=buildTestPayload(p,[]);
 assert.equal(d.exceptions.length,0);assert.equal(d.notes.length,1);assert.equal(d.meetings.filter(m=>m.kind==='meeting').length,0);
 const [day]=calendarDays(d);
 assert.equal(day.activity,'Chocolat chaud + Atelier créatif');assert.equal(day.message,'rédemption');
 assert.deepEqual(day.morningNotes.map(n=>n.title),['Répétition','filage YOM','Placement sanctuaire']);assert.equal(day.afternoonNotes.length,0);assert.equal(day.morning.length,0);
 assert.deepEqual(calendarDays({services:d.meetings})[0].morningNotes,day.morningNotes);
 assert.equal(day.notes[0].source,'REUNIONS!C4');assert.equal(day.meetings.length,0);
});
test('calendar separates two services from same-day meeting',()=>{
 const date='2026-12-06',a={date,kind:'service',slot:'morning'},b={date,kind:'service',slot:'afternoon'},c={date,kind:'meeting'};
 const [day]=calendarDays({services:[a,b],meetings:[c]});
 assert.deepEqual(day.morning,[a]);assert.deepEqual(day.afternoon,[b]);assert.deepEqual(day.meetings,[c]);
});

test('clean future MESSAGE title remains intact and no calendar notes are generated',()=>{
 const date='2027-01-03';const out=buildTestPayload({people:[],teams:{},merges:{},dates:[date],programmeRows:[{date,kind:'message',text:'La préparation du cœur + la foi'}]},[]);
 assert.equal(out.days[0].message,'La préparation du cœur + la foi');assert.equal(out.meetings.length,0);
});
