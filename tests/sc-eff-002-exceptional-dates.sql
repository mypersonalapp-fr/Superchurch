begin;
do $qa$
declare member_id_q uuid:=gen_random_uuid(); auth_ref uuid; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); rid uuid:=gen_random_uuid(); denied boolean; fixture_kids jsonb;
begin
 select id into auth_ref from auth.users limit 1;
 if auth_ref is null then raise exception 'Missing reference for fixture'; end if;
 insert into public.members(id,first_name,last_name,group_code,role,active) values(member_id_q,'Recette','SC-Eff-002','BBZ','Moniteur',true);
 insert into public.children(id,first_name,sex,group_code,home_section,declared_age) values(a,'Testalice','F','BBZ','BABIES',4),(b,'Testben','G','SK1','SK1',7);
 denied:=false;begin insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(a,'BBZ','2027-01-01','morning',true);exception when raise_exception then denied:=sqlerrm like 'Date exceptionnelle%';end;
 if not denied then raise exception 'Unplanned Friday attendance not rejected';end if;
 denied:=false;begin insert into public.sunday_reports(author_id,service_date,slot,section,group_code,present_count,girls,boys,kids,status) values(member_id_q,'2027-01-01','morning','BABIES/SK1','BBZ',0,0,0,'[]','RAS');exception when raise_exception then denied:=sqlerrm like 'Date exceptionnelle%';end;
 if not denied then raise exception 'Unplanned Friday report not rejected';end if;
 insert into public.planning_services(member_id,published_by,service_date,slot,section,group_code,counter) values(member_id_q,auth_ref,'2027-01-01','morning','BABIES/SK1','BBZ',true),(member_id_q,auth_ref,'2027-01-04','afternoon','BABIES/SK1','BBZ',true);
 insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(a,'BBZ','2027-01-01','morning',true),(b,'SK1','2027-01-01','morning',true),(a,'BBZ','2027-01-04','afternoon',true);
 fixture_kids:=jsonb_build_array(jsonb_build_object('child_id',a,'n','Testalice','s','F','group_code','BBZ','present',true),jsonb_build_object('child_id',b,'n','Testben','s','G','group_code','SK1','present',true));
 insert into public.sunday_reports(id,author_id,service_date,slot,section,group_code,present_count,girls,boys,kids,status) values(rid,member_id_q,'2027-01-01','morning','BABIES/SK1','BBZ',2,1,1,fixture_kids,'RAS');
 insert into public.sunday_reports(author_id,service_date,slot,section,group_code,present_count,girls,boys,kids,status) values(member_id_q,'2027-01-04','afternoon','BABIES/SK1','BBZ',1,1,0,jsonb_build_array(fixture_kids->0),'RAS');
 denied:=false;begin insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(a,'BBZ','2027-01-01','afternoon',true);exception when raise_exception then denied:=sqlerrm like 'Date exceptionnelle%';end;
 if not denied then raise exception 'Unplanned slot not rejected';end if;
 delete from public.planning_services where member_id=member_id_q;
 update public.child_attendance set present=false where child_id=b and service_date='2027-01-01' and slot='morning';
 update public.sunday_reports set kids=jsonb_set(fixture_kids,'{1,present}','false'),present_count=1,boys=0 where id=rid;
 if not exists(select 1 from public.child_attendance where child_id=b and group_code='SK1' and not present and service_date='2027-01-01') then raise exception 'Historical exceptional correction failed';end if;
end $qa$;
rollback;
select 'PASS: vendredi 1er janvier, lundi, groupes fusionnés, absence de planning, mauvais créneau, historique' status;