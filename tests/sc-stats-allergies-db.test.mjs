import assert from 'node:assert/strict';
import fs from 'node:fs';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
await db.exec(`create role authenticated; create role anon; create schema auth;create schema private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
create function private.effectif_can_manage() returns boolean language sql stable as $$ select auth.uid() in ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003') $$;
create table public.child_allergies(child_name text,section text,allergens text[],instructions text);
insert into public.child_allergies values('Fictif','SK1',array['Lait'],'ne pas exposer cette instruction');
create function private.effectif_report_rows(p_from date,p_to date,p_group text,p_section text,p_slot text,p_sex text,p_new text,p_presence text)
returns table(service_date date,slot text,section text,group_code text,child_id text,kid jsonb,present boolean,is_new boolean)
language sql stable as $$ select '2026-12-20'::date,'morning'::text,'SK1'::text,'SK1'::text,'fake'::text,'{"s":"F"}'::jsonb,true,true $$;
grant usage on schema public to authenticated,anon;`);
await db.exec(fs.readFileSync(new URL('../docs/sql/sc_stats_hub_allergies.sql',import.meta.url),'utf8'));
await db.exec(fs.readFileSync(new URL('../docs/sql/sc_stats_hub_overview.sql',import.meta.url),'utf8'));
const overview="select public.effectif_stats_overview('2026-12-01','2026-12-31',null,null,null,null,null,null,'day') as v";
await db.exec('set role authenticated');
for(let i=1;i<=3;i++){
 await db.exec("set app.uid='00000000-0000-0000-0000-00000000000"+i+"'");
 let r=await db.query('select public.effectif_stats_allergies() as v');assert.deepEqual(r.rows[0].v,[{child_name:'Fictif',section:'SK1',allergens:['Lait']}]);const q=await db.query(overview);assert.equal(q.rows[0].v.attendance,1);assert.equal(q.rows[0].v.unique_children,1);
}
for(let i=4;i<=6;i++){
 await db.exec("set app.uid='00000000-0000-0000-0000-00000000000"+i+"'");
 await assert.rejects(db.query('select public.effectif_stats_allergies()'),/Accès interdit/);await assert.rejects(db.query(overview),/Accès interdit/);
}
await db.exec("set app.uid=''");await assert.rejects(db.query('select public.effectif_stats_allergies()'),/Accès interdit/);await assert.rejects(db.query(overview),/Accès interdit/);
await db.exec('reset role; set role anon');await assert.rejects(db.query('select public.effectif_stats_allergies()'),/permission denied/);await assert.rejects(db.query(overview),/permission denied/);
await db.close();console.log('PASS 16 cas : admin, Afie, Abigaïl autorisés ; autres rôles et anonyme refusés ; informations limitées.');
