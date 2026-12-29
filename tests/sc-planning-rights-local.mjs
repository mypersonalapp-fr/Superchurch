import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
await db.exec(`
CREATE SCHEMA auth;CREATE SCHEMA private;
CREATE ROLE anon;CREATE ROLE authenticated;
CREATE TABLE public.members(id uuid primary key,auth_user_id uuid,first_name text,active boolean,is_admin boolean,can_plan boolean,notify_absences boolean,role text,group_code text);
CREATE TABLE private.department_officers(member_id uuid,position text);
CREATE TABLE public.absences(member_id uuid,date_from date,date_to date,status text,cancelled_at timestamptz,reason text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('app.uid',true),'')::uuid$$;
CREATE FUNCTION private.is_active_member() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM public.members WHERE auth_user_id=auth.uid() AND active)$$;
CREATE FUNCTION private.is_admin() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT coalesce((SELECT is_admin FROM public.members WHERE auth_user_id=auth.uid() AND active),false)$$;
CREATE FUNCTION private.department_position() RETURNS text LANGUAGE sql STABLE AS $$SELECT position FROM private.department_officers o JOIN public.members m ON m.id=o.member_id WHERE m.auth_user_id=auth.uid() AND m.active$$;
GRANT USAGE ON SCHEMA public,private,auth TO authenticated;
`);
const members=[['Ashley',true,true,'Moniteur','SK1'],['Afie',true,false,'Responsable','Superchurch'],['Charlène',true,false,'Moniteur','SK2/CK'],['Gladys',true,false,'Moniteur','BBZ'],['Fortunat',true,false,'Responsable','SK1'],['Andrea',true,false,'Moniteur','SK2/CK'],['Abigail',true,false,'Moniteur','SK1'],['Sarah',true,false,'Moniteur','SK1'],['Inactive',false,false,'Responsable','SK2/CK']];
for(let i=0;i<members.length;i++){let [name,active,admin,role,grp]=members[i];await db.query('INSERT INTO public.members VALUES($1,$2,$3,$4,$5,false,false,$6,$7)',[id(i+1),id(i+101),name,active,admin,role,grp])}
await db.query('INSERT INTO private.department_officers VALUES($1,$2),($3,$4)',[id(2),'head',id(4),'deputy']);
await db.query("INSERT INTO public.absences VALUES($1,'2027-01-03','2027-01-03','announced',null,'Confidentiel fictif'),($2,'2027-01-05','2027-01-05','cancelled',now(),'Confidentiel fictif')",[id(8),id(6)]);
await db.exec(fs.readFileSync(new URL('../docs/sql/sc_planning_permissions_test_only.sql',import.meta.url),'utf8'));
let n=0;
const choose=async i=>db.query("SELECT set_config('app.uid',$1,false)",[i?id(i+100):'']);
for(let i=1;i<=9;i++){
 await choose(i);
 const p=(await db.query('SELECT private.can_plan() AS allowed')).rows[0].allowed;
 assert.equal(p,[1,2,3].includes(i),members[i-1][0]);n++;
 const read=(await db.query('SELECT private.can_see_absence($1) AS allowed',[id(8)])).rows[0].allowed;
 assert.equal(read,[1,2,5,8].includes(i),members[i-1][0]+' absence');n++;
 if(p){let a=(await db.query('SELECT * FROM public.planning_availability()')).rows;assert.equal(a.length,1);assert.deepEqual(Object.keys(a[0]).sort(),['date_from','date_to','member_id','status']);n+=2}
 else {await assert.rejects(db.query('SELECT * FROM public.planning_availability()'),/Accès planning interdit/);n++}
}
await choose(0);assert.equal((await db.query('SELECT private.can_plan() AS x')).rows[0].x,false);await assert.rejects(db.query('SELECT * FROM public.planning_availability()'),/Accès planning interdit/);n+=2;
const recipients=(await db.query("SELECT private.absence_recipients('SK1',$1)::text AS uid",[id(8)])).rows.map(x=>x.uid);
assert(recipients.includes(id(1)));assert(recipients.includes(id(2)));assert(recipients.includes(id(5)));assert(!recipients.includes(id(3)));n+=4;
let grants=(await db.query("SELECT has_function_privilege('anon','public.planning_availability()','EXECUTE') AS anon,has_function_privilege('authenticated','public.planning_availability()','EXECUTE') AS authenticated")).rows[0];assert.deepEqual(grants,{anon:false,authenticated:true});n+=2;
let flags=(await db.query('SELECT first_name FROM public.members WHERE can_plan ORDER BY first_name')).rows.map(x=>x.first_name);assert.deepEqual(flags,['Afie','Charlène']);n++;
console.log('PASS',n,'contrôles SQL, comptes fictifs locaux uniquement, aucune raison d’absence exposée.');
await db.close();
