const {PGlite}=require('@electric-sql/pglite'), fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{const db=new PGlite();await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public,private,auth TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS $$SELECT nullif(current_setting('app.uid',true),'')::uuid$$;
CREATE TABLE public.members(id uuid,auth_user_id uuid,first_name text,last_name text,group_code text,role text,active boolean,is_admin boolean,can_plan boolean,department_position text);
CREATE FUNCTION private.is_active_member() RETURNS boolean LANGUAGE SQL STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM public.members m WHERE m.active AND m.auth_user_id=auth.uid())$$;
CREATE FUNCTION private.is_admin() RETURNS boolean LANGUAGE SQL STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM public.members m WHERE m.active AND m.is_admin AND m.auth_user_id=auth.uid())$$;
CREATE FUNCTION private.department_position() RETURNS text LANGUAGE SQL STABLE SECURITY DEFINER AS $$SELECT m.department_position FROM public.members m WHERE m.active AND m.auth_user_id=auth.uid() LIMIT 1$$;
CREATE TABLE storage.objects(bucket_id text,name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO authenticated;
GRANT SELECT, INSERT ON storage.objects TO authenticated;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$SELECT string_to_array(name,'/')$$;
CREATE POLICY planning_archive_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (false);
CREATE POLICY planning_archive_read ON storage.objects FOR SELECT TO authenticated USING (false);
CREATE TABLE public.planning_imports(id int PRIMARY KEY,month_start date,created_at timestamptz,status text);
CREATE TABLE public.planning_services(id int,service_date date,slot text,group_code text,section text,member_id uuid,teacher boolean,counter boolean,training_name text,import_id int REFERENCES public.planning_imports(id));
CREATE FUNCTION public.member_published_programme(p_month date) RETURNS jsonb LANGUAGE SQL STABLE AS $$SELECT '{"days":[{"date":"2027-01-03","message":"Fictif","activity":"Test"}],"verse":"Fictif"}'::jsonb$$;
`);
for(let i=1;i<=6;i++){let id='00000000-0000-4000-8000-'+String(i).padStart(12,'0');await db.query('INSERT INTO public.members VALUES($1,$1,$2,\'Test\',\'BBZ\',\'Moniteur\',$3,$4,$5,$6)',[id,'Test'+i,i!==6,i===1,[2,3,6].includes(i),i===2?'head':i===4?'deputy':null]);}
await db.exec("INSERT INTO public.planning_imports VALUES(1,'2027-01-01',now(),'draft'),(2,'2027-01-01',now(),'draft'),(3,'2027-02-01',now(),'draft'),(4,'2027-01-01',now(),'published'); INSERT INTO public.planning_services VALUES(1,'2027-01-03','morning','BBZ','BABIES','00000000-0000-4000-8000-000000000001',true,true,null,1),(2,'2027-01-03','afternoon','BBZ','BABIES',null,false,false,'Formation fictive',1),(3,'2027-02-07','morning','BBZ','BABIES','00000000-0000-4000-8000-000000000001',false,false,null,3)");
await db.exec(fs.readFileSync('docs/sql/sc_planning_studio_common.sql','utf8'));
await db.exec('SET ROLE authenticated');
for(let i=1;i<=6;i++){await db.query("SELECT set_config('app.uid',$1,false)",['00000000-0000-4000-8000-'+String(i).padStart(12,'0')]);let allowed=(await db.query('SELECT private.can_plan() AS ok')).rows[0].ok;assert.equal(allowed,i<=3);
let own='00000000-0000-4000-8000-'+String(i).padStart(12,'0')+'/test.xlsx';
if(i<=3)await db.query("INSERT INTO storage.objects VALUES('planning-archive',$1)",[own]);else await assert.rejects(db.query("INSERT INTO storage.objects VALUES('planning-archive',$1)",[own]),/row-level security/);
assert.equal((await db.query("SELECT count(*)::int AS n FROM storage.objects")).rows[0].n,i<=3?i:0);

let directory=(await db.query('SELECT * FROM private.planning_import_directory()')).rows;assert.equal(directory.length,i<=3?5:0);
if(i<=3){const drafts=(await db.query('SELECT public.planning_studio_drafts() AS data')).rows[0].data;assert.deepEqual(drafts.map(x=>x.id),[2]);let snap=(await db.query("SELECT public.planning_studio_snapshot('2027-01-01') AS data")).rows[0].data;assert.equal(snap.assignments.length,2);assert.equal(snap.assignments[0].training_name,'Formation fictive');assert(snap.assignments.some(x=>x.counter&&x.teacher));assert.equal(snap.verse,'Fictif');assert.equal(snap.programme_days[0].message,'Fictif')}else {await assert.rejects(db.query("SELECT public.planning_studio_snapshot('2027-01-01')"),/Accès interdit/);await assert.rejects(db.query('SELECT public.planning_studio_drafts()'),/Accès interdit/);}
}
await db.query("SELECT set_config('app.uid','',false)");await assert.rejects(db.query("SELECT public.planning_studio_snapshot('2027-01-01')"),/Accès interdit/);
await db.exec('RESET ROLE');await db.exec('SET ROLE anon');await assert.rejects(db.query("SELECT public.planning_studio_snapshot('2027-01-01')"),/permission denied/);
await db.exec('RESET ROLE');await db.exec(fs.readFileSync('docs/sql/sc_planning_studio_common_rollback.sql','utf8'));assert.equal((await db.query("SELECT to_regprocedure('public.planning_studio_snapshot(date)') AS proc")).rows[0].proc,null);console.log('PASS admin, Afie, Charlène, adjoint, mono, inactif, anonyme ; snapshot exact et rollback');await db.close();
})().catch(e=>{console.error(e);process.exit(1)});
