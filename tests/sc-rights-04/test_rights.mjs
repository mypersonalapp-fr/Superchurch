import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs/promises';import assert from 'node:assert/strict';
const db=new PGlite(),id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');let n=0;
const q=async(s,p=[])=> (await db.query(s,p)).rows;
const v=async(s,p=[])=>Object.values((await q(s,p))[0])[0];
const actor=async i=>{await db.exec('reset role');await v("select set_config('app.uid',$1,false)",[i?id(i+100):'']);if(i)await db.exec('set role authenticated')};
const deny=async(fn,label)=>{let blocked=false;try{await fn()}catch{blocked=true}assert(blocked,label);n++;console.log('PASS',label)};
const ok=(b,label)=>{assert(b,label);n++;console.log('PASS',label)};
await db.exec(await fs.readFile(new URL('fixture.sql',import.meta.url),'utf8'));
const people=[
 ['Ashley','SK1','Moniteur',true,false,true,true,false,false,null],
 ['Afie','Superchurch','Responsable',false,true,true,true,true,false,'controller'],
 ['Abigail','SK2/CK','Moniteur',false,false,true,true,true,false,null],
 ['Andrea','BBZ','Moniteur',false,false,false,false,false,false,'manager'],
 ['Charlene','SK2/CK','Responsable',false,true,false,false,false,true,null],
 ['Gladys','BBZ','Responsable',false,false,false,false,false,false,null],
 ['Fortunat','SK2/CK','Responsable',false,false,false,false,false,false,null],
 ['Sarah','SK1','Moniteur',false,false,false,false,false,false,null],
 ['Other','BBZ','Moniteur',false,false,false,false,false,false,null],
 ['Helper','SK2/CK','Aide',false,false,false,false,false,false,null],
 ['Inactive','SK1','Responsable',false,false,false,false,false,false,null],
 ['Training','SK1','Formation',false,false,false,false,false,false,null],
 ['LeaderSK1','SK1','Responsable',false,false,false,false,false,false,null]
];
for(let i=0;i<people.length;i++){let [name,g,role,admin,plan,stats,exp,select,notify,supply]=people[i];await q('insert into public.members values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(i+1),id(i+101),name,'Fictif',g,role,i!==10,admin,plan,stats,exp,select,notify,supply])}
await q("insert into private.department_officers values($1,'head'),($2,'deputy')",[id(2),id(6)]);await q('insert into private.effectif_managers values($1),($2)',[id(2),id(3)]);
await db.exec(await fs.readFile(new URL('../../docs/sql/sc_rights_04.sql',import.meta.url),'utf8'));
const perms=()=>v('select public.sc_my_permissions()');
for(let i of [1,2,3,4,5,6,7,8,9,10,13]){
 await actor(i);let a=await perms();
 const expected={
 planning_edit:[1,2,5],directory_manage:[1,2],directory_export:[1,2],absence_global_read:[1,2],effectif_full_read:[1,2,3],effectif_group_selector:[1,2,3],effectif_sensitive_read:[1,2,3],effectif_export:[1,2,3],effectif_history:[1,2,3],effectif_correction:[1,2],effectif_reset:[1],statistics_global:[1,2],messages_all:[1,2,6],messages_moderate_all:[1,2],swap_group_approve:[5,6,7,13],swap_final_approve:[2],gap_final_replace:[1,2],head_holiday_manage:[2],material_team_read:[1,2,4],material_first_validate:[4],material_final_validate:[2],material_refund:[4],material_receipt_all:[1,2,4],effectif_group_read:[5,6,7,13],effectif_group_remind:[5,6,7,13]
 };
 for(let [k,allowed] of Object.entries(expected))ok(a[k]===allowed.includes(i),people[i-1][0]+' '+k);
}
for(let i of [11,12]){await actor(i);await deny(perms,people[i-1][0]+' inactive or formation denied')}
await db.exec('reset role');await v("select set_config('app.uid','',false)");await db.exec('set role anon');await deny(perms,'anonymous denied');await actor(0);
let recipients=await q("select m.first_name from private.absence_recipients('SK1',$1) r join public.members m on m.id=r order by 1",[id(8)]);
ok(JSON.stringify(recipients.map(x=>x.first_name))===JSON.stringify(['Afie','LeaderSK1']),'absence alerts only Afie and own responsible, admin no notification');
await actor(5);ok((await q('select * from private.planning_import_directory()')).length===12,'Charlene directory allowed');
await actor(6);ok((await q('select * from private.planning_import_directory()')).length===0,'Gladys cannot import planning even if deputy');await deny(()=>q("select * from public.planning_editor_month(date_trunc('month',now())::date)"),'Gladys planning editor denied');
await actor(8);await deny(()=>v("select private.publish_post('message','x','x','group','SK1',null)"),'ordinary cannot publish');
await actor(5);await v("select private.publish_post('message','groupe','x','group','SK2/CK',null)");
await deny(()=>v("select private.publish_post('message','x','x','group','BBZ',null)"),'responsible cannot message other group');
await deny(()=>v("select private.publish_post('message','x','x','all',null,null)"),'responsible cannot broadcast');
await deny(()=>v("select private.publish_post('minutes','x','x','all',null,current_date)"),'minutes cannot bypass group rights');
await actor(6);let post=await v("select private.publish_post('message','hello','all','all',null,null)");ok(post.notified>0,'Gladys can message everyone without vacation');
await deny(()=>v("select private.publish_post('minutes','x','x','all',null,current_date)"),'Gladys cannot publish general minutes by default');
await actor(0);let otherPost=await v("select id from public.posts where title='groupe'");
await actor(6);await deny(()=>v("select private.edit_post($1,'x','x')",[otherPost]),'Gladys cannot edit another author');await deny(()=>v('select private.remove_post($1)',[otherPost]),'Gladys cannot delete another author');await deny(()=>q('select * from private.post_read_status($1)',[otherPost]),'Gladys denied reading status for another author');
const date=await (async()=>{await actor(0);return v("select (now() at time zone 'Europe/Paris')::date::text")})();
await q("insert into public.planning_services(id,member_id,service_date,slot,section,group_code,teacher,counter) values($1,$2,$3,'morning','SK2','SK2/CK',true,true)",[id(51),id(7),date]);await q("insert into public.service_gaps(id,service_date,slot,section,group_code,absent_member_id,reported_by) values($1,$2,'morning','SK2','SK2/CK',$3,$4)",[id(52),date,id(7),id(5)]);
await actor(5);await deny(()=>v("select private.replace_service_gap($1,$2,'Urgence')",[id(52),id(8)]),'Charlene cannot finalize an emergency replacement simply because planning permitted');
await actor(6);await deny(()=>v("select private.replace_service_gap($1,$2,'Urgence')",[id(52),id(8)]),'Gladys cannot finalize outside Afie holiday');
await deny(()=>v("select public.sc_head_holiday_set($1,$1)",[date]),'Gladys cannot declare Afie holiday');
await actor(1);await deny(()=>v("select public.sc_head_holiday_set($1,$1)",[date]),'admin cannot impersonate Afie holiday declaration');
await actor(2);let h=await v("select public.sc_head_holiday_set($1,$1)",[date]);ok(!!h,'Afie declares vacation');ok((await perms()).swap_final_approve===false,'Afie final validation paused on vacation');
await actor(6);let x=await perms();ok(x.swap_final_approve&&x.gap_final_replace,'Gladys final rights only during vacation');ok(x.planning_edit===false&&!x.effectif_sensitive_read&&!x.statistics_global,'vacation does not grant planner, confidential or global statistics rights');
await deny(()=>v("select private.replace_service_gap($1,$2,'Urgence')",[id(52),id(10)]),'Aide cannot replace teacher/counter mission');
await v("select private.replace_service_gap($1,$2,'Urgence')",[id(52),id(8)]);
await actor(0);ok((await v('select member_id from public.planning_services where id=$1',[id(51)]))===id(8),'authorized replacement changes the exact service');
await actor(2);ok(await v('select public.sc_head_holiday_cancel($1)',[h]),'Afie ends vacation');
await actor(6);ok(!(await perms()).gap_final_replace,'Gladys loses final replacement immediately');
await actor(0);await q("insert into public.children values($1,'SK2/CK','SK2','F','Fictif','unknown')",[id(61)]);
await actor(8);await v("select public.effectif_save_allergy($1,$2,'morning','SK2',ARRAY['Fictif'],'Instruction fictive')",[id(61),date]);
await deny(()=>v("select public.effectif_save_allergy($1,$2,'morning','SK2',ARRAY['Autre'],'Instruction fictive')",[id(61),date]),'assigned monitor cannot overwrite existing medical file');
await actor(0);ok((await v("select allergens[1] from public.child_allergies where child_id=$1",[id(61)]))==='Fictif','original medical entry unchanged');
ok(!(await v("select has_table_privilege('authenticated','public.effectif_stats','UPDATE')")),'legacy view direct update revoked');
ok(!(await v("select has_table_privilege('anon','public.effectif_stats','SELECT')")),'legacy view anonymous read revoked');
ok(!(await v("select has_function_privilege('anon','public.set_monthly_verse(date,text)','EXECUTE')")),'anonymous verse edit disabled');
console.log('PASS',n,'assertions');await db.close();
