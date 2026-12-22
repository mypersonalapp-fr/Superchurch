import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
globalThis.window={SC_ENV:{IS_TEST:true}};
globalThis.document={getElementById:()=>null};
const {publicationCounts}=await import('../js/core/test-planning-ui.js');
test('Counts linked and blocked targets without confusing simulated vs real',()=>{
 const targets=Array.from({length:58},(_,i)=>({identity:String(i),reason:i?'Compte non rattaché':null}));
 const journal=targets.map(t=>({identity:t.identity,status:t.reason?'blocked':'simulated'}));
 assert.deepEqual(publicationCounts({targets,journal}),{targets:58,ready:1,pending:57});
 journal.push({identity:'0',status:'resynchronized'});
 assert.equal(publicationCounts({targets,journal}).ready,1);
});
test('No receipt before API confirms the batch; visible status and shortcuts',()=>{
 const ui=fs.readFileSync(new URL('../js/core/test-planning-ui.js',import.meta.url),'utf8');
 const h=fs.readFileSync(new URL('../tests/activities-preview.html',import.meta.url),'utf8');
 assert.match(ui,/if\(!result\?\.batch\)throw/);
 assert.match(ui,/openView\('journal'\)/);
 assert.match(ui,/Voir les agendas/);
 assert.match(h,/id="publishResult" role="status"/);
 assert.match(h,/id="publishedSummary"/);
});
test('Native empty calendar is hidden only when test payload exists',()=>{
 const home=fs.readFileSync(new URL('../js/core/member-home.js',import.meta.url),'utf8');
 const css=fs.readFileSync(new URL('../css/test-planning.css',import.meta.url),'utf8');
 assert.match(home,/if\(E.IS_TEST\)\{[\s\S]*?classList.toggle\('has-test-publication'/);
 assert.match(css,/#view-planning\.has-test-publication > #calGrid/);
});
