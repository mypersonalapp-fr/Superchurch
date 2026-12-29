// Run with pinned @electric-sql/pglite 0.3.14, local WASM PostgreSQL only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const fixture=await read('fixture.sql'),migration=await read('factures.sql'),rollback=await read('factures_rollback.sql');
const oldRollback=await read('oldrollback.sql');const oldFunctions=oldRollback.slice(oldRollback.indexOf('CREATE OR REPLACE FUNCTION'),oldRollback.indexOf('DROP FUNCTION public.supply_buy_priced'));
const oldEndpoints={supply_add_item:['p_name text','jsonb','p_name'],supply_buy:['p_id uuid,p_amount numeric','void','p_id,p_amount'],supply_create:['p_needed_on date,p_items jsonb','uuid','p_needed_on,p_items'],supply_decide:['p_id uuid,p_action text,p_note text DEFAULT NULL','void','p_id,p_action,p_note'],supply_edit:['p_id uuid,p_items jsonb','void','p_id,p_items'],supply_folders:['','jsonb',''],supply_invoice_received:['p_id uuid','void','p_id'],supply_my:['','jsonb',''],supply_queue:['','jsonb',''],supply_reimburse:['p_id uuid','void','p_id'],supply_reopen:['p_id uuid,p_reason text','void','p_id,p_reason'],supply_role:['','text',''],supply_stats:['','jsonb','']};
const wrappers=Object.entries(oldEndpoints).map(([n,[a,r,c]])=>`CREATE FUNCTION public.${n}(${a}) RETURNS ${r} LANGUAGE sql SET search_path TO '' AS $$ SELECT private.${n}(${c}) $$;`).join('\n');
function uuid(n){return '00000000-0000-4000-8000-'+String(n).padStart(12,'0')}
const names=['Andrea fictive','Afie fictive','Admin fictif','Mono fictif','Autre mono fictif','Inactif fictif','Formation fictive'];
const actors=Object.fromEntries(['manager','controller','admin','mono','other','inactive','formation'].map((r,i)=>[r,{id:uuid(i+1),auth:uuid(i+101)}]));
let passed=0;
const pass=(label)=>{passed++;console.log('PASS',label)};
const db=new PGlite();
async function setup(d){
 await d.exec(fixture);await d.exec(oldFunctions);await d.exec(wrappers);
 // Exact endpoint ACL shape: helper functions are never callable by authenticated.
 await d.exec('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC,anon,authenticated; REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC,anon,authenticated;');
 for(const [n,[a]] of Object.entries(oldEndpoints)){
  const types=a.split(',').filter(Boolean).map(x=>x.trim().split(/\s+/)[1]).join(',');
  await d.exec(`GRANT EXECUTE ON FUNCTION private.${n}(${types}),public.${n}(${types}) TO authenticated;`)
 }
 await d.exec('GRANT EXECUTE ON FUNCTION private.is_active_member() TO authenticated;');
 for(const [i,[r,a]] of Object.entries(Object.entries(actors))){
  await d.query('INSERT INTO public.members VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[a.id,a.auth,names[Number(i)],'SK1',r==='formation'?'Formation':r==='admin'?'Administrateur':'Moniteur',r!=='inactive',r==='admin',r==='manager'||r==='controller'?r:r==='admin'?'manager':null])
 }
 await d.query("INSERT INTO public.supply_items(id,name,sort) VALUES($1,'Article A',1),($2,'Article B',2)",[uuid(201),uuid(202)]);
 await d.exec(migration);
}
const actor=async(r)=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[r==='anon'?'':actors[r].auth]);await db.exec(r==='anon'?'SET ROLE anon':'SET ROLE authenticated')};
const root=async()=>db.exec('RESET ROLE');
const value=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
const rpc=async(n,params=[],types=[])=>value(`SELECT public.${n}(${params.map((_,i)=>'$'+(i+1)+(types[i]?'::'+types[i]:'')).join(',')}) AS result`,params);
const deny=async(label,fn)=>{let bad=false;try{await fn()}catch(e){bad=true}assert(bad,label);pass(label)};
const first=uuid(201),second=uuid(202),items=JSON.stringify([{item_id:first,qty:2},{item_id:second,qty:1}]),prices=JSON.stringify([{item_id:first,unit_price:5.5},{item_id:second,unit_price:7.5}]);
const priceTypes=['uuid','jsonb'],idType=['uuid'],jpeg=await read('receipt.txt');const buy=(id,p=prices,photo=jpeg)=>rpc('supply_buy_with_receipt',[id,p,photo],['uuid','jsonb','text']);
const create=async()=>{await actor('mono');return rpc('supply_create',['2099-01-01',items],['date','jsonb'])};
const decide=async(r,id,a)=>{await actor(r);return rpc('supply_decide',[id,a],['uuid','text'])};
const status=async(id)=>{await root();return value('SELECT status FROM public.supply_requests WHERE id=$1',[id])};
const notifCount=async()=>{await root();return Number(await value('SELECT count(*) FROM public.notifications'))};
const fullApproval=async()=>{const id=await create();await decide('manager',id,'manager_ok');await decide('controller',id,'controller_ok');return id};
await setup(db);
assert.equal(await value("SELECT count(*)::int FROM cron.job WHERE jobname='sc-material-24h-refusal'"),1);assert.equal(await value("SELECT active FROM cron.job WHERE jobname='sc-material-24h-refusal'"),false);pass('cron schedule metadata only, inactive by default');
assert.equal(await value("SELECT active FROM cron.job WHERE jobname='sc-material-receipt-purge'"),false);pass('receipt purge schedule registered inactive for reviewed activation');
await actor('anon');await deny('anonymous RPC denied',()=>rpc('supply_role'));
await actor('inactive');await deny('inactive create denied',()=>rpc('supply_create',['2099-01-01',items],['date','jsonb']));
await actor('formation');await deny('formation create denied',()=>rpc('supply_create',['2099-01-01',items],['date','jsonb']));
await actor('mono');assert.equal(await rpc('supply_role'),null);pass('ordinary role is null');
for(const n of ['supply_queue','supply_folders','supply_stats'])await deny('ordinary '+n+' denied',()=>rpc(n));
await deny('ordinary direct table read denied',()=>db.query('SELECT * FROM public.supply_requests'));
await deny('ordinary internal sweep denied',()=>db.query('SELECT private.supply_sweep()'));
const before=await notifCount(),id=await create();assert.equal((await notifCount())-before,3);pass('new request notifies three distinct roles');
await actor('other');assert.equal((await rpc('supply_my')).length,0);pass('different monitor sees no request');
await deny('different monitor cannot cancel',()=>rpc('supply_cancel',[id],idType));
await actor('mono');await deny('null role cannot edit',()=>rpc('supply_edit',[id,items],priceTypes));
await deny('Afie cannot decide pending',()=>decide('controller',id,'controller_ok'));
await deny('admin cannot initial approve',()=>decide('admin',id,'manager_ok'));
await deny('admin cannot final approve',()=>decide('admin',id,'controller_ok'));
await actor('admin');await deny('admin cannot edit',()=>rpc('supply_edit',[id,items],priceTypes));
const q=await rpc('supply_queue');assert.equal(q.requests[0].id,id);pass('admin can consult queue');
await decide('manager',id,'manager_ok');assert.equal(await status(id),'to_control');pass('manager approval advances only to Afie');
assert.equal(await value("SELECT count(*)::int FROM public.notifications WHERE title='Demande à contrôler' AND member_id=$1",[actors.controller.id]),1);assert.equal(await value("SELECT count(*)::int FROM public.notifications WHERE title='Demande à contrôler' AND member_id=$1",[actors.admin.id]),0);pass('decision notification reserved to operational controller');
assert.equal(Number(await value("SELECT extract(epoch from (private.supply_deadline(r)-manager_at))/3600 FROM public.supply_requests r WHERE id=$1",[id])),24);pass('Afie deadline 24h from Andrea');
await deny('Andrea cannot final approve',()=>decide('manager',id,'controller_ok'));
await decide('controller',id,'controller_ok');assert.equal(await status(id),'approved');pass('Afie approval enables purchase');
await actor('other');await deny('foreign purchase denied',()=>buy(id,prices));
await actor('mono');await deny('arbitrary total legacy RPC denied',()=>rpc('supply_buy',[id,18.5],['uuid','numeric']));
await deny('missing line price denied',()=>buy(id,JSON.stringify([{item_id:first,unit_price:5.5}])));
await deny('duplicate line price denied',()=>buy(id,JSON.stringify([{item_id:first,unit_price:5.5},{item_id:first,unit_price:7.5}])));
await deny('fractional-cent price denied',()=>buy(id,JSON.stringify([{item_id:first,unit_price:5.501},{item_id:second,unit_price:7.5}])));
await deny('negative line price denied',()=>buy(id,JSON.stringify([{item_id:first,unit_price:-1},{item_id:second,unit_price:7.5}])));
await deny('missing photo denied',()=>buy(id,prices,null));
await deny('invalid photo denied',()=>buy(id,prices,'aGVsbG8='));
await deny('old item purchase API cannot bypass photo',()=>rpc('supply_buy_priced',[id,prices],priceTypes));
await root();assert.equal(await value('SELECT count(*)::int FROM private.supply_receipts'),0);pass('failed purchases do not leave orphan images');
await actor('mono');await buy(id,prices);
const purchased=(await rpc('supply_my')).find(r=>r.id===id);assert.equal(purchased.status,'bought');assert.equal(+purchased.amount,18.5);assert.equal(+purchased.items[0].unit_price,5.5);pass('server calculates 2×5.50 + 7.50 = 18.50 and saves line prices');
await deny('purchase replay denied',()=>buy(id,prices));
for(const r of ['mono','manager','controller','admin']){await actor(r);const receipt=await rpc('supply_receipt',[id],idType);assert.equal(receipt.available,true);assert.equal(receipt.base64,jpeg);pass(r+' may read receipt');}
for(const r of ['other','inactive','formation','anon']){await actor(r);await deny(r+' cannot read receipt',()=>rpc('supply_receipt',[id],idType));}
await actor('mono');await deny('direct binary table access denied',()=>db.query('SELECT jpeg FROM private.supply_receipts'));
await deny('purge cannot be called by ordinary monitor',()=>db.query('SELECT private.supply_purge_receipts()'));

for(const r of ['admin','controller','mono']){
 await actor(r);for(const n of ['supply_invoice_received','supply_reimburse','supply_refuse_refund','supply_cancel_manager'])await deny(r+' '+n+' denied',()=>rpc(n,[id],idType));
}
await root();await db.query("UPDATE public.supply_requests SET invoice_due=current_date-7 WHERE id=$1",[id]);await actor('manager');await deny('invoice mandatory even after due date',()=>rpc('supply_reimburse',[id],idType));
await rpc('supply_invoice_received',[id],idType);await rpc('supply_invoice_received',[id],idType);
await root();assert.equal(await value("SELECT count(*)::int FROM public.supply_events WHERE request_id=$1 AND text LIKE '%Original papier reçu%'",[id]),1);pass('invoice replay creates no duplicate event');
await actor('manager');await deny('refund refusal forbidden after invoice',()=>rpc('supply_refuse_refund',[id],idType));
await rpc('supply_reimburse',[id],idType);assert.equal(await status(id),'reimbursed');pass('Andrea closes after invoice');
await actor('manager');await deny('double reimbursement denied',()=>rpc('supply_reimburse',[id],idType));
const noInvoice=await fullApproval();await actor('mono');await buy(noInvoice,prices);await actor('manager');await rpc('supply_refuse_refund',[noInvoice],idType);assert.equal(await status(noInvoice),'refund_refused');pass('Andrea refuses reimbursement with no invoice');
const ownPending=await create();await actor('mono');await rpc('supply_cancel',[ownPending],idType);assert.equal(await status(ownPending),'cancelled');pass('owner cancels pending and preserves archive');
const ownAfie=await create();await decide('manager',ownAfie,'manager_ok');await actor('mono');await rpc('supply_cancel',[ownAfie],idType);assert.equal(await status(ownAfie),'cancelled');pass('owner cancels after Andrea');
const ownApproved=await fullApproval();await actor('mono');await rpc('supply_cancel',[ownApproved],idType);assert.equal(await status(ownApproved),'cancelled');pass('owner cancels approved before purchase');
const managerCancel=await create();await actor('manager');await rpc('supply_cancel_manager',[managerCancel],idType);assert.equal(await status(managerCancel),'cancelled');pass('Andrea cancels and archives');
const expiredFirst=await create();const expiredSecond=await create();await decide('manager',expiredSecond,'manager_ok');
await root();await db.query("UPDATE public.supply_requests SET created_at=now()-interval '25 hours' WHERE id=$1",[expiredFirst]);await db.query("UPDATE public.supply_requests SET manager_at=now()-interval '25 hours' WHERE id=$1",[expiredSecond]);
const beforeRead=await notifCount();await actor('admin');await rpc('supply_queue');await rpc('supply_folders');await rpc('supply_stats');assert.equal(await notifCount(),beforeRead);assert.equal(await status(expiredFirst),'pending');pass('read-only admin has no sweep/notification side effect');
await deny('expired first stage cannot approve',()=>decide('manager',expiredFirst,'manager_ok'));
await deny('expired second stage cannot approve',()=>decide('controller',expiredSecond,'controller_ok'));
await root();await db.exec('SELECT private.supply_sweep()');assert.equal(await status(expiredFirst),'refused');assert.equal(await status(expiredSecond),'refused');pass('both 24 h expirations refuse instead of auto-approve');
const afterSweep=await notifCount();await root();await db.exec('SELECT private.supply_sweep()');assert.equal(await notifCount(),afterSweep);pass('repeat sweep creates no duplicate notifications');
const legacy=await create();await root();await db.query("UPDATE public.supply_requests SET status='approved',auto_approved=true WHERE id=$1",[legacy]);await actor('mono');await deny('legacy automatic approval cannot be purchased',()=>buy(legacy,prices));
await actor('admin');const folders=await rpc('supply_folders');assert(folders.requests.some(r=>r.id===id&&r.status==='reimbursed'));assert(folders.requests.some(r=>r.id===noInvoice&&r.status==='refund_refused'));assert(folders.requests.some(r=>r.id===ownPending&&r.status==='cancelled'));pass('all archive states consultable by admin');
const stats=await rpc('supply_stats');assert.equal(stats.reduce((s,r)=>s+Number(r.spent),0),18.5);assert.equal(stats.reduce((s,r)=>s+Number(r.reimbursed),0),18.5);assert(!JSON.stringify(stats).includes('fictif'));pass('statistics reconcile and contain no names');
const prior=JSON.stringify(stats);
const closedReceipt=await rpc('supply_receipt',[id],idType);assert(closedReceipt.available&&closedReceipt.expires_at);pass('receipt available before closure + thirty days');
await root();await db.query("UPDATE public.supply_requests SET closed_at=now()-interval '30 days 1 minute' WHERE id=$1",[id]);await actor('admin');assert.equal((await rpc('supply_receipt',[id],idType)).available,false);pass('expired receipt inaccessible even before sweep');
await root();assert.equal(await value('SELECT private.supply_purge_receipts()'),1);assert.equal(await value('SELECT count(*)::int FROM private.supply_receipts WHERE request_id=$1',[id]),0);assert(await value('SELECT receipt_deleted_at FROM public.supply_requests WHERE id=$1',[id]));pass('photo row physically deleted, dossier retained');
assert.equal(await value('SELECT private.supply_purge_receipts()'),0);pass('purge retry idempotent');
await actor('admin');assert.equal(JSON.stringify(await rpc('supply_stats')),prior);pass('statistics unchanged by photo purge');

await root();await deny('rollback refuses to erase new prices and archives',()=>db.exec(rollback));await db.exec('ROLLBACK').catch(()=>{});
await db.close();
const pristine=new PGlite();await setup(pristine);await pristine.exec(rollback);assert.equal((await pristine.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name='supply_request_items' AND column_name='unit_price'")).rows[0].n,0);assert.equal((await pristine.query("SELECT count(*)::int AS n FROM cron.job")).rows[0].n,0);pass('pristine rollback restores schema and removes own cron');await pristine.close();
console.log('TOTAL',passed);

