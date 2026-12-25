-- SC-EFF-001/002 production candidate: assessed against main 8f175b2 and production metadata 25 Dec 2026.
-- Do not run until isolated validation and rollback procedure are approved.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.children) OR EXISTS(SELECT 1 FROM public.child_attendance)
 OR EXISTS(SELECT 1 FROM public.child_allergies) OR EXISTS(SELECT 1 FROM public.effectif_kids)
 OR EXISTS(SELECT 1 FROM public.effectif_marks) OR EXISTS(SELECT 1 FROM public.sunday_reports)
 THEN RAISE EXCEPTION 'Existing effectif data requires explicit reconciliation before deploying this candidate'; END IF;
 IF (SELECT count(*) FROM public.members WHERE active AND is_admin)<>1 OR
 (SELECT count(*) FROM public.members WHERE active AND lower(first_name)='afie')<>1 OR
 (SELECT count(*) FROM public.members WHERE active AND lower(first_name) IN ('abigail','abigaïl'))<>1
 THEN RAISE EXCEPTION 'Cannot safely resolve the three selector profiles'; END IF;
END $$;
-- 20261225093747 sc_eff_001_child_profile_fields
alter table public.children add column if not exists last_name text, add column if not exists birth_date date, add column if not exists declared_age integer check (declared_age between 0 and 17), add column if not exists first_visit_date date;

-- 20261225094115 sc_eff_001_attendance_slot
alter table public.child_attendance add column if not exists slot text; alter table public.child_attendance add constraint child_attendance_slot_valid check (slot in ('morning','afternoon')); create unique index if not exists child_attendance_slot_identity on public.child_attendance(child_id,service_date,slot) nulls not distinct; alter table public.child_attendance drop constraint child_attendance_pkey;

-- 20261225094206 sc_eff_001_link_existing_child_attendance
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null then raise exception 'Accès interdit'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if not p_test and k ? 'child_id' then
      cid := (k->>'child_id')::uuid;
      if not exists(select 1 from public.children ch where ch.id=cid and ch.group_code=grp and ch.sex=k->>'s') then raise exception 'Identifiant enfant invalide'; end if;
      insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,grp,p_date,p_slot,true) on conflict(child_id,service_date,slot) do update set present=true;
    end if;
    n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if;
  end loop;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;

-- 20261225094501 sc_eff_001_create_child_on_report
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null then raise exception 'Accès interdit'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if not p_test and not (k ? 'child_id') and k ? 'declared_age' and k->>'declared_age' is not null then
      if (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Âge ou naissance invalide'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date)
      values(gen_random_uuid(),k->>'n',k->>'s',grp,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end) returning id into cid;
      k:=k||jsonb_build_object('child_id',cid);
    end if;
    if not p_test and k ? 'child_id' then
      cid := (k->>'child_id')::uuid;
      if not exists(select 1 from public.children ch where ch.id=cid and ch.group_code=grp and ch.sex=k->>'s') then raise exception 'Identifiant enfant invalide'; end if;
      insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,grp,p_date,p_slot,true) on conflict(child_id,service_date,slot) do update set present=true;
    end if;
    enriched:=enriched||jsonb_build_array(k);
    n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if;
  end loop;
  p_kids:=enriched;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;

-- 20261225094701 sc_eff_001_registry_read
create function public.effectif_registry(p_date date,p_slot text,p_section text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=private.my_member(); grp text; result jsonb;
begin
if me is null then raise exception 'Accès interdit'; end if;
select s.group_code into grp from public.planning_services s where s.service_date=p_date and s.slot=p_slot and s.section=p_section and s.counter and s.member_id=me limit 1;
if grp is null then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where c.group_code=grp;
return result;
end $$;
revoke all on function public.effectif_registry(date,text,text) from public,anon;
grant execute on function public.effectif_registry(date,text,text) to authenticated;

-- 20261225094734 sc_eff_001_submit_attendance_marks
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null then raise exception 'Accès interdit'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if k ? 'present' and jsonb_typeof(k->'present') <> 'boolean' then raise exception 'Appel incomplet'; end if;
    if k->>'present'='false' and not (k ? 'child_id') then raise exception 'Enfant absent sans identifiant'; end if;
    if not p_test and not (k ? 'child_id') and k ? 'declared_age' and k->>'declared_age' is not null then
      if (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Âge ou naissance invalide'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date)
      values(gen_random_uuid(),k->>'n',k->>'s',grp,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end) returning id into cid;
      k:=k||jsonb_build_object('child_id',cid);
    end if;
    if not p_test and k ? 'child_id' then
      cid := (k->>'child_id')::uuid;
      if not exists(select 1 from public.children ch where ch.id=cid and ch.group_code=grp and ch.sex=k->>'s') then raise exception 'Identifiant enfant invalide'; end if;
      insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,grp,p_date,p_slot,coalesce((k->>'present')::boolean,true)) on conflict(child_id,service_date,slot) do update set present=excluded.present;
    end if;
    enriched:=enriched||jsonb_build_array(k);
    if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  p_kids:=enriched;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;

-- 20261225095020 sc_eff_001_allergy_identity
alter table public.child_allergies add column if not exists child_id uuid references public.children(id) on delete restrict; create unique index if not exists child_allergies_child_identity on public.child_allergies(child_id) where child_id is not null;

-- 20261225095130 sc_eff_001_allergy_by_id
create function public.effectif_save_allergy(p_child_id uuid,p_date date,p_slot text,p_section text,p_allergens text[],p_instructions text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=private.my_member(); ch public.children%rowtype;
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
select * into ch from public.children where id=p_child_id;
if not found then raise exception 'Enfant inconnu'; end if;
if not exists(select 1 from public.planning_services s where s.member_id=me and s.counter and s.service_date=p_date and s.slot=p_slot and s.section=p_section and s.group_code=ch.group_code) then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
if coalesce(cardinality(p_allergens),0) not between 1 and 8 or exists(select 1 from unnest(p_allergens) a where a is null or length(trim(a)) not between 1 and 40) or length(coalesce(p_instructions,''))>300 then raise exception 'Fiche invalide'; end if;
insert into public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,created_by) values(ch.id,p_section,ch.id::text,ch.first_name,p_allergens,nullif(trim(p_instructions),''),me)
on conflict(child_id) where child_id is not null do update set allergens=excluded.allergens,instructions=excluded.instructions,updated_at=now(),created_by=me;
end $$;
revoke all on function public.effectif_save_allergy(uuid,date,text,text,text[],text) from public,anon;
grant execute on function public.effectif_save_allergy(uuid,date,text,text,text[],text) to authenticated;

-- 20261225095151 sc_eff_001_allergy_read_scope
drop policy if exists child_allergies_read on public.child_allergies;
create policy child_allergies_read on public.child_allergies for select to authenticated using (private.is_active_member() and (private.is_admin() or exists(select 1 from public.planning_services s where s.member_id=private.my_member() and s.service_date between (now() at time zone 'Europe/Paris')::date-1 and (now() at time zone 'Europe/Paris')::date and (s.section=child_allergies.section or (child_allergies.child_id is not null and s.group_code=(select c.group_code from public.children c where c.id=child_allergies.child_id))))));

-- 20261225095236 sc_eff_001_new_child_allergy_transaction
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null then raise exception 'Accès interdit'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if k ? 'present' and jsonb_typeof(k->'present') <> 'boolean' then raise exception 'Appel incomplet'; end if;
    if k->>'present'='false' and not (k ? 'child_id') then raise exception 'Enfant absent sans identifiant'; end if;
    if not p_test and not (k ? 'child_id') and k ? 'declared_age' and k->>'declared_age' is not null then
      if (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Âge ou naissance invalide'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date)
      values(gen_random_uuid(),k->>'n',k->>'s',grp,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end) returning id into cid;
      k:=k||jsonb_build_object('child_id',cid);
    end if;
    if not p_test and k ? 'child_id' then
      cid := (k->>'child_id')::uuid;
      if not exists(select 1 from public.children ch where ch.id=cid and ch.group_code=grp and ch.sex=k->>'s') then raise exception 'Identifiant enfant invalide'; end if;
      insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,grp,p_date,p_slot,coalesce((k->>'present')::boolean,true)) on conflict(child_id,service_date,slot) do update set present=excluded.present;
    end if;
    if not p_test and k ? 'allergens' then
 if not (k ? 'child_id') or jsonb_typeof(k->'allergens')<>'array' then raise exception 'Fiche allergie invalide'; end if;
 perform public.effectif_save_allergy((k->>'child_id')::uuid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions');
 k:=(k-'allergens'-'allergy_instructions')||jsonb_build_object('al',true);
end if;
enriched:=enriched||jsonb_build_array(k);
    if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  p_kids:=enriched;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;

-- 20261225095320 sc_eff_001_correct_attendance
CREATE OR REPLACE FUNCTION private.correct_sunday_report(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); rep public.sunday_reports%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); why text:=nullif(trim(coalesce(p_reason,'')),''); who text;
begin
  if me is null or not (me in (select private.report_recipients()) or private.is_admin()) then raise exception 'Accès interdit'; end if;
  select * into rep from public.sunday_reports where id=p_id for update; if not found then raise exception 'Bilan introuvable'; end if;
  if why is null or char_length(why)>100 then raise exception 'Indique le motif de la correction (100 caractères max)'; end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if k ? 'present' and jsonb_typeof(k->'present')<>'boolean' then raise exception 'Appel incomplet'; end if;
if not rep.is_test and k ? 'child_id' then
 if not exists(select 1 from public.children ch where ch.id=(k->>'child_id')::uuid and ch.group_code=rep.group_code and ch.sex=k->>'s') then raise exception 'Identifiant enfant invalide'; end if;
 insert into public.child_attendance(child_id,group_code,service_date,slot,present) values((k->>'child_id')::uuid,rep.group_code,rep.service_date,rep.slot,coalesce((k->>'present')::boolean,true)) on conflict(child_id,service_date,slot) do update set present=excluded.present;
end if;
if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  update public.sunday_reports set present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=me,corrected_at=now(),correction_reason=why where id=p_id;
  select first_name into who from public.members where id=me;
  insert into public.notifications(member_id,kind,title,body,service_date)
    select x,'bilan_received',left('Bilan corrigé par '||initcap(who)||' · '||rep.section,120),left(n||' enfants ('||nf||' F, '||ng||' G). Motif : '||why,500),rep.service_date
    from (select rep.author_id x union select private.report_recipients()) q where x<>me;
  return jsonb_build_object('id',p_id,'present',n,'girls',nf,'boys',ng);
end $function$;

-- 20261225095407 sc_eff_001_correction_history
create table public.effectif_correction_history(id uuid primary key default gen_random_uuid(),report_id uuid not null references public.sunday_reports(id) on delete restrict,changed_at timestamptz not null default now(),changed_by uuid references public.members(id),reason text not null,previous_counts jsonb not null,new_counts jsonb not null);
alter table public.effectif_correction_history enable row level security;
revoke all on public.effectif_correction_history from anon,authenticated;
grant select on public.effectif_correction_history to authenticated;
create policy effectif_history_read on public.effectif_correction_history for select to authenticated using(private.is_admin());
create function private.effectif_log_correction() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.corrected_at is not null and new.corrected_at is distinct from old.corrected_at and not new.is_test then
insert into public.effectif_correction_history(report_id,changed_by,reason,previous_counts,new_counts) values(new.id,new.corrected_by,new.correction_reason,jsonb_build_object('present',old.present_count,'girls',old.girls,'boys',old.boys,'status',old.status),jsonb_build_object('present',new.present_count,'girls',new.girls,'boys',new.boys,'status',new.status));
end if;return new;
end $$;
create trigger effectif_log_correction after update on public.sunday_reports for each row execute function private.effectif_log_correction();

-- 20261225095421 sc_eff_001_admin_registry
create function public.effectif_admin_registry(p_group text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'first_name',c.first_name,'last_name',c.last_name,'sex',c.sex,'group_code',c.group_code,'birth_date',c.birth_date,'age',case when c.birth_date is not null then extract(year from age((now() at time zone 'Europe/Paris')::date,c.birth_date))::int else c.declared_age end,'first_visit_date',c.first_visit_date,'attendance_count',(select count(*) from public.child_attendance a where a.child_id=c.id and a.present),'last_attendance',(select max(a.service_date) from public.child_attendance a where a.child_id=c.id and a.present)) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c where p_group is null or c.group_code=p_group;
return result;
end $$;
revoke all on function public.effectif_admin_registry(text) from public,anon;
grant execute on function public.effectif_admin_registry(text) to authenticated;

-- 20261225095507 sc_eff_001_admin_profile_edit
alter table public.children add column if not exists archived_at timestamptz;
create function public.effectif_admin_edit_child(p_id uuid,p_first_name text,p_last_name text,p_birth_date date,p_age integer,p_archive boolean default false) returns void language plpgsql security definer set search_path='' as $$
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
if length(trim(coalesce(p_first_name,''))) not between 1 and 80 or length(coalesce(p_last_name,''))>100 or p_birth_date>(now() at time zone 'Europe/Paris')::date or (p_age is not null and p_age not between 0 and 17) then raise exception 'Fiche invalide'; end if;
update public.children set first_name=upper(left(trim(p_first_name),1))||substr(trim(p_first_name),2),last_name=nullif(trim(p_last_name),''),birth_date=p_birth_date,declared_age=p_age,archived_at=case when p_archive then coalesce(archived_at,now()) else null end where id=p_id;
if not found then raise exception 'Enfant introuvable'; end if;
end $$;
revoke all on function public.effectif_admin_edit_child(uuid,text,text,date,integer,boolean) from public,anon;
grant execute on function public.effectif_admin_edit_child(uuid,text,text,date,integer,boolean) to authenticated;

-- 20261225095548 sc_eff_001_archive_visibility
CREATE OR REPLACE FUNCTION public.effectif_admin_registry(p_group text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'archived_at',c.archived_at,'declared_age',c.declared_age,'first_name',c.first_name,'last_name',c.last_name,'sex',c.sex,'group_code',c.group_code,'birth_date',c.birth_date,'age',case when c.birth_date is not null then extract(year from age((now() at time zone 'Europe/Paris')::date,c.birth_date))::int else c.declared_age end,'first_visit_date',c.first_visit_date,'attendance_count',(select count(*) from public.child_attendance a where a.child_id=c.id and a.present),'last_attendance',(select max(a.service_date) from public.child_attendance a where a.child_id=c.id and a.present)) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c where p_group is null or c.group_code=p_group;
return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.effectif_registry(p_date date, p_slot text, p_section text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); grp text; result jsonb;
begin
if me is null then raise exception 'Accès interdit'; end if;
select s.group_code into grp from public.planning_services s where s.service_date=p_date and s.slot=p_slot and s.section=p_section and s.counter and s.member_id=me limit 1;
if grp is null then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where c.group_code=grp and (c.archived_at is null or a.child_id is not null);
return result;
end $function$;

-- 20261225095635 sc_eff_001_group_transfer
alter table public.child_attendance add constraint child_attendance_identity_fkey foreign key(child_id) references public.children(id) on delete restrict;
alter table public.child_attendance drop constraint child_attendance_child_id_group_code_fkey;
create table public.effectif_group_history(id uuid primary key default gen_random_uuid(),child_id uuid not null references public.children(id) on delete restrict,old_group text not null,new_group text not null,changed_at timestamptz not null default now(),changed_by uuid not null references public.members(id));
alter table public.effectif_group_history enable row level security;
revoke all on public.effectif_group_history from anon,authenticated;
grant select on public.effectif_group_history to authenticated;
create policy group_history_admin on public.effectif_group_history for select to authenticated using(private.is_admin());
create function public.effectif_admin_transfer(p_id uuid,p_group text) returns void language plpgsql security definer set search_path='' as $$
declare old_group text;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
if p_group is null or p_group not in ('BBZ','SK1','SK2/CK','TTF/TTG') then raise exception 'Groupe invalide'; end if;
select group_code into old_group from public.children where id=p_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
if old_group=p_group then return; end if;
update public.children set group_code=p_group where id=p_id;
insert into public.effectif_group_history(child_id,old_group,new_group,changed_by) values(p_id,old_group,p_group,private.my_member());
end $$;
revoke all on function public.effectif_admin_transfer(uuid,text) from public,anon;
grant execute on function public.effectif_admin_transfer(uuid,text) to authenticated;

-- 20261225095724 sc_eff_001_admin_statistics
create function public.effectif_admin_statistics(p_from date,p_to date,p_group text default null,p_slot text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
if p_from is null or p_to is null or p_from>p_to or p_to-p_from>3660 or (p_slot is not null and p_slot not in ('morning','afternoon')) then raise exception 'Filtres invalides'; end if;
with a as (select a.*,c.sex,c.first_visit_date from public.child_attendance a join public.children c on c.id=a.child_id where a.service_date between p_from and p_to and (p_group is null or a.group_code=p_group) and (p_slot is null or a.slot=p_slot))
select jsonb_build_object('attendance',count(*) filter(where present),'unique_children',count(distinct child_id) filter(where present),'girls',count(*) filter(where present and sex='F'),'boys',count(*) filter(where present and sex='G'),'absences',count(*) filter(where not present),'new_children',count(distinct child_id) filter(where present and first_visit_date=service_date),'unknown_slot',count(*) filter(where slot is null)) into result from a;
return result;
end $$;
revoke all on function public.effectif_admin_statistics(date,date,text,text) from public,anon;
grant execute on function public.effectif_admin_statistics(date,date,text,text) to authenticated;

-- 20261225095830 sc_eff_001_statistics_trend
create function public.effectif_admin_trend(p_from date,p_to date,p_group text default null,p_slot text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
if p_from is null or p_to is null or p_from>p_to or p_to-p_from>3660 or (p_slot is not null and p_slot not in ('morning','afternoon')) then raise exception 'Filtres invalides'; end if;
select coalesce(jsonb_agg(to_jsonb(t) order by t.period),'[]'::jsonb) into result from (select case when p_to-p_from>92 then date_trunc('month',a.service_date::timestamp)::date else a.service_date end as period,count(*) filter(where a.present) as attendance,count(distinct a.child_id) filter(where a.present) as unique_children,count(*) filter(where not a.present) as absences from public.child_attendance a where a.service_date between p_from and p_to and (p_group is null or a.group_code=p_group) and (p_slot is null or a.slot=p_slot) group by 1) t;
return result;
end $$;
revoke all on function public.effectif_admin_trend(date,date,text,text) from public,anon;
grant execute on function public.effectif_admin_trend(date,date,text,text) to authenticated;

-- 20261225100017 sc_eff_001_filtered_export
create function public.effectif_admin_export(p_from date,p_to date,p_group text default null,p_slot text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or (p_slot is not null and p_slot not in ('morning','afternoon')) then raise exception 'Filtres invalides (366 jours maximum)'; end if;
select coalesce(jsonb_agg(jsonb_build_object('service_date',r.service_date,'slot',r.slot,'section',r.section,'kids',coalesce((select jsonb_agg(jsonb_build_object('n',k.value->>'n','last_name',k.value->>'last_name','declared_age',k.value->'declared_age','birth_date',k.value->>'birth_date','s',k.value->>'s','present',k.value->'present','new',k.value->'new','first_visit_date',c.first_visit_date)) from jsonb_array_elements(r.kids) k left join public.children c on c.id::text=k.value->>'child_id'),'[]'::jsonb)) order by r.service_date,r.slot,r.section),'[]'::jsonb) into result from public.sunday_reports r where not r.is_test and r.service_date between p_from and p_to and (p_group is null or r.group_code=p_group) and (p_slot is null or r.slot=p_slot);
return result;
end $$;
revoke all on function public.effectif_admin_export(date,date,text,text) from public,anon;
grant execute on function public.effectif_admin_export(date,date,text,text) to authenticated;

-- 20261225100103 sc_eff_001_allergy_status
alter table public.children add column if not exists allergy_status text not null default 'unknown' check(allergy_status in ('unknown','no','yes'));
update public.children c set allergy_status='yes' where exists(select 1 from public.child_allergies a where a.child_id=c.id);
create function private.effectif_sync_allergy_status() returns trigger language plpgsql security definer set search_path='' as $$
begin
if tg_op='DELETE' then
 if old.child_id is not null then update public.children set allergy_status='unknown' where id=old.child_id; end if;
 return old;
end if;
if new.child_id is not null then update public.children set allergy_status='yes' where id=new.child_id; end if;
return new;
end $$;
create trigger effectif_sync_allergy_status after insert or update or delete on public.child_allergies for each row execute function private.effectif_sync_allergy_status();

-- 20261225100129 sc_eff_001_new_child_allergy_status
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null then raise exception 'Accès interdit'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if k ? 'present' and jsonb_typeof(k->'present') <> 'boolean' then raise exception 'Appel incomplet'; end if;
    if k->>'present'='false' and not (k ? 'child_id') then raise exception 'Enfant absent sans identifiant'; end if;
    if not p_test and not (k ? 'child_id') and k ? 'declared_age' and k->>'declared_age' is not null then
      if (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Âge ou naissance invalide'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date)
      values(gen_random_uuid(),k->>'n',k->>'s',grp,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end) returning id into cid;
      if k->>'allergy_status' in ('no','unknown') then update public.children set allergy_status=k->>'allergy_status' where id=cid; end if;
k:=k||jsonb_build_object('child_id',cid);
    end if;
    if not p_test and k ? 'child_id' then
      cid := (k->>'child_id')::uuid;
      if not exists(select 1 from public.children ch where ch.id=cid and ch.group_code=grp and ch.sex=k->>'s') then raise exception 'Identifiant enfant invalide'; end if;
      insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,grp,p_date,p_slot,coalesce((k->>'present')::boolean,true)) on conflict(child_id,service_date,slot) do update set present=excluded.present;
    end if;
    if not p_test and k ? 'allergens' then
 if not (k ? 'child_id') or jsonb_typeof(k->'allergens')<>'array' then raise exception 'Fiche allergie invalide'; end if;
 perform public.effectif_save_allergy((k->>'child_id')::uuid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions');
 k:=(k-'allergens'-'allergy_instructions')||jsonb_build_object('al',true);
end if;
enriched:=enriched||jsonb_build_array(k);
    if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  p_kids:=enriched;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$
;
CREATE OR REPLACE FUNCTION public.effectif_registry(p_date date, p_slot text, p_section text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); grp text; result jsonb;
begin
if me is null then raise exception 'Accès interdit'; end if;
select s.group_code into grp from public.planning_services s where s.service_date=p_date and s.slot=p_slot and s.section=p_section and s.counter and s.member_id=me limit 1;
if grp is null then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'allergy_status',c.allergy_status,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where c.group_code=grp and (c.archived_at is null or a.child_id is not null);
return result;
end $function$;

-- 20261225100230 sc_eff_001_existing_allergy_status
create function public.effectif_set_allergy_status(p_child_id uuid,p_date date,p_slot text,p_section text,p_status text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=private.my_member();
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
if p_status is null or p_status not in ('no','unknown') then raise exception 'Statut invalide'; end if;
if not private.is_admin() and not exists(select 1 from public.planning_services s join public.children c on c.group_code=s.group_code where c.id=p_child_id and s.member_id=me and s.counter and s.service_date=p_date and s.slot=p_slot and s.section=p_section and p_date between (now() at time zone 'Europe/Paris')::date-1 and (now() at time zone 'Europe/Paris')::date) then raise exception 'Service non autorisé'; end if;
perform 1 from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
if exists(select 1 from public.child_allergies where child_id=p_child_id) then raise exception 'Une fiche allergie existe : vérification administrative nécessaire avant changement de statut'; end if;
update public.children set allergy_status=p_status where id=p_child_id;
end $$;
revoke all on function public.effectif_set_allergy_status(uuid,date,text,text,text) from public,anon;
grant execute on function public.effectif_set_allergy_status(uuid,date,text,text,text) to authenticated;

-- 20261225100320 sc_eff_001_admin_allergy_rectification
create table public.effectif_allergy_audit(id uuid primary key default gen_random_uuid(),child_id uuid not null references public.children(id) on delete restrict,changed_by uuid not null references public.members(id),changed_at timestamptz not null default now(),old_status text not null,new_status text not null,reason text not null);
alter table public.effectif_allergy_audit enable row level security;
revoke all on public.effectif_allergy_audit from anon,authenticated;
grant select on public.effectif_allergy_audit to authenticated;
create policy allergy_audit_admin on public.effectif_allergy_audit for select to authenticated using(private.is_admin());
create function public.effectif_admin_rectify_allergy(p_child_id uuid,p_status text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare old_status text;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
if p_status is null or p_status not in ('no','unknown') or length(trim(coalesce(p_reason,''))) not between 1 and 200 then raise exception 'Statut ou motif invalide'; end if;
select allergy_status into old_status from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
delete from public.child_allergies where child_id=p_child_id;
update public.children set allergy_status=p_status where id=p_child_id;
insert into public.effectif_allergy_audit(child_id,changed_by,old_status,new_status,reason) values(p_child_id,private.my_member(),old_status,p_status,trim(p_reason));
end $$;
revoke all on function public.effectif_admin_rectify_allergy(uuid,text,text) from public,anon;
grant execute on function public.effectif_admin_rectify_allergy(uuid,text,text) to authenticated;

-- 20261225100409 sc_eff_001_medical_export_opt_in
create function public.effectif_admin_medical_export(p_from date,p_to date,p_group text default null,p_slot text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or (p_slot is not null and p_slot not in ('morning','afternoon')) then raise exception 'Filtres invalides'; end if;
select coalesce(jsonb_agg(jsonb_build_object('service_date',r.service_date,'slot',r.slot,'section',r.section,'kids',coalesce((select jsonb_agg(jsonb_build_object('n',k.value->>'n','last_name',k.value->>'last_name','declared_age',k.value->'declared_age','birth_date',k.value->>'birth_date','s',k.value->>'s','present',k.value->'present','new',k.value->'new','first_visit_date',c.first_visit_date,'allergy_status',coalesce(c.allergy_status,'unknown'),'allergens',a.allergens,'instructions',a.instructions)) from jsonb_array_elements(r.kids) k left join public.children c on c.id::text=k.value->>'child_id' left join public.child_allergies a on a.child_id=c.id),'[]'::jsonb)) order by r.service_date,r.slot,r.section),'[]'::jsonb) into result from public.sunday_reports r where not r.is_test and r.service_date between p_from and p_to and (p_group is null or r.group_code=p_group) and (p_slot is null or r.slot=p_slot);
return result;
end $$;
revoke all on function public.effectif_admin_medical_export(date,date,text,text) from public,anon;
grant execute on function public.effectif_admin_medical_export(date,date,text,text) to authenticated;

-- 20261225100707 sc_eff_001_home_section
alter table public.children add column home_section text;
alter table public.children add constraint children_home_section_check check(home_section is null or (group_code='BBZ' and home_section='BABIES') or (group_code='SK1' and home_section='SK1') or (group_code='SK2/CK' and home_section in ('SK2','CHAMPIONS')) or (group_code='TTF/TTG' and home_section='TOPTEENS'));
update public.children set home_section=case group_code when 'BBZ' then 'BABIES' when 'SK1' then 'SK1' when 'TTF/TTG' then 'TOPTEENS' end where home_section is null and group_code in ('BBZ','SK1','TTF/TTG');
create index children_home_section_idx on public.children(home_section);
create function private.effectif_reset_home_section() returns trigger language plpgsql set search_path='' as $$begin if new.group_code is distinct from old.group_code then new.home_section:=case new.group_code when 'BBZ' then 'BABIES' when 'SK1' then 'SK1' when 'TTF/TTG' then 'TOPTEENS' else null end; end if; return new; end$$;
create trigger effectif_reset_home_section before update of group_code on public.children for each row execute function private.effectif_reset_home_section();

-- 20261225100750 sc_eff_001_merged_registry
CREATE OR REPLACE FUNCTION public.effectif_registry(p_date date, p_slot text, p_section text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); grp text; result jsonb;
begin
if me is null then raise exception 'Accès interdit'; end if;
select s.group_code into grp from public.planning_services s where s.service_date=p_date and s.slot=p_slot and s.section=p_section and s.counter and s.member_id=me limit 1;
if grp is null then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'allergy_status',c.allergy_status,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where (case p_section when 'BABIES/SK1' then c.group_code in ('BBZ','SK1') when 'SK2/CHAMPIONS' then c.group_code='SK2/CK' when 'SK2' then c.group_code='SK2/CK' and c.home_section='SK2' when 'CHAMPIONS' then c.group_code='SK2/CK' and c.home_section='CHAMPIONS' else c.group_code=grp end) and (c.archived_at is null or a.child_id is not null);
return result;
end $function$;

-- 20261225101339 sc_eff_001_report_identity_integrity
create function private.effectif_validate_report_identity() returns trigger language plpgsql set search_path='' as $$
begin
if new.is_test then return new; end if;
if exists(select 1 from jsonb_array_elements(new.kids) k where k->>'child_id' is not null group by k->>'child_id' having count(*)>1) then raise exception 'Un enfant figure plusieurs fois dans le bilan'; end if;
if tg_op='UPDATE' then
 if exists(select 1 from jsonb_array_elements(old.kids) k where k->>'child_id' is not null and not exists(select 1 from jsonb_array_elements(new.kids) n where n->>'child_id'=k->>'child_id')) then raise exception 'Conserver les enfants déjà enregistrés et modifier leur présence'; end if;
end if;
return new;
end $$;
create trigger effectif_validate_report_identity before insert or update of kids on public.sunday_reports for each row execute function private.effectif_validate_report_identity();

-- 20261225101435 sc_eff_001_report_counts_integrity
create function private.effectif_validate_report_counts() returns trigger language plpgsql set search_path='' as $$
declare total integer; f integer; g integer;
begin
if jsonb_typeof(new.kids) is distinct from 'array' then raise exception 'Liste enfants invalide'; end if;
select count(*),count(*) filter(where k->>'s'='F'),count(*) filter(where k->>'s'='G') into total,f,g from jsonb_array_elements(new.kids) k where coalesce((k->>'present')::boolean,true);
if new.present_count is distinct from total or new.girls is distinct from f or new.boys is distinct from g or total<>f+g then raise exception 'Effectif incohérent avec la liste des enfants'; end if;
return new;
end $$;
create trigger effectif_validate_report_counts before insert or update of kids,present_count,girls,boys on public.sunday_reports for each row execute function private.effectif_validate_report_counts();

-- 20261225102402 sc_eff_001_allergy_read_authorization
create function private.effectif_can_read_allergy(p_child uuid,p_section text) returns boolean language sql stable security definer set search_path='' as $$
select coalesce(private.is_active_member() and (private.is_admin() or exists(select 1 from public.planning_services s where s.member_id=private.my_member() and s.service_date between (now() at time zone 'Europe/Paris')::date-1 and (now() at time zone 'Europe/Paris')::date and (case when p_child is null then s.section=p_section else exists(select 1 from public.children c where c.id=p_child and (case s.section when 'BABIES/SK1' then c.group_code in ('BBZ','SK1') when 'SK2/CHAMPIONS' then c.group_code='SK2/CK' when 'SK2' then c.group_code='SK2/CK' and c.home_section='SK2' when 'CHAMPIONS' then c.group_code='SK2/CK' and c.home_section='CHAMPIONS' else c.group_code=s.group_code end)) end))),false)
$$;
revoke all on function private.effectif_can_read_allergy(uuid,text) from public,anon;
grant execute on function private.effectif_can_read_allergy(uuid,text) to authenticated;
alter policy child_allergies_read on public.child_allergies using(private.effectif_can_read_allergy(child_id,section));

-- 20261225103343 sc_eff_001_admin_section_assignment
create function public.effectif_admin_assign_section(p_id uuid,p_section text) returns void language plpgsql security definer set search_path='' as $$
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
if p_section is null or p_section not in ('SK2','CHAMPIONS') then raise exception 'Section invalide'; end if;
update public.children set home_section=p_section where id=p_id and group_code='SK2/CK';
if not found then raise exception 'Enfant non rattaché à SK2/Champions'; end if;
end $$;
revoke all on function public.effectif_admin_assign_section(uuid,text) from public,anon;
grant execute on function public.effectif_admin_assign_section(uuid,text) to authenticated;

-- 20261225103635 sc_eff_001_admin_registry_section_status
CREATE OR REPLACE FUNCTION public.effectif_admin_registry(p_group text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'archived_at',c.archived_at,'declared_age',c.declared_age,'first_name',c.first_name,'last_name',c.last_name,'sex',c.sex,'group_code',c.group_code,'home_section',c.home_section,'allergy_status',c.allergy_status,'birth_date',c.birth_date,'age',case when c.birth_date is not null then extract(year from age((now() at time zone 'Europe/Paris')::date,c.birth_date))::int else c.declared_age end,'first_visit_date',c.first_visit_date,'attendance_count',(select count(*) from public.child_attendance a where a.child_id=c.id and a.present),'last_attendance',(select max(a.service_date) from public.child_attendance a where a.child_id=c.id and a.present)) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c where p_group is null or c.group_code=p_group;
return result;
end $function$;

-- 20261225103733 sc_eff_001_section_from_report
create function private.effectif_assign_new_section() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.is_test or new.section not in ('SK2','CHAMPIONS') then return new; end if;
update public.children c set home_section=new.section
where c.group_code='SK2/CK' and c.home_section is null and c.first_visit_date=new.service_date
and exists(select 1 from jsonb_array_elements(new.kids) k where k->>'child_id'=c.id::text and k->>'new'='true');
return new;
end $$;
create trigger effectif_assign_new_section after insert or update of kids on public.sunday_reports for each row execute function private.effectif_assign_new_section();

-- 20261225103900 sc_eff_001_historical_report_correction
CREATE OR REPLACE FUNCTION private.correct_sunday_report(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); rep public.sunday_reports%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); why text:=nullif(trim(coalesce(p_reason,'')),''); who text;
begin
  if me is null or not (me in (select private.report_recipients()) or private.is_admin()) then raise exception 'Accès interdit'; end if;
  select * into rep from public.sunday_reports where id=p_id for update; if not found then raise exception 'Bilan introuvable'; end if;
  if why is null or char_length(why)>100 then raise exception 'Indique le motif de la correction (100 caractères max)'; end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if k ? 'present' and jsonb_typeof(k->'present')<>'boolean' then raise exception 'Appel incomplet'; end if;
if not rep.is_test and k ? 'child_id' then
 if not exists(select 1 from public.children ch where ch.id=(k->>'child_id')::uuid and ch.sex=k->>'s' and (ch.group_code=rep.group_code or exists(select 1 from jsonb_array_elements(rep.kids) old_k where old_k->>'child_id'=ch.id::text))) then raise exception 'Identifiant enfant invalide'; end if;
 insert into public.child_attendance(child_id,group_code,service_date,slot,present) values((k->>'child_id')::uuid,rep.group_code,rep.service_date,rep.slot,coalesce((k->>'present')::boolean,true)) on conflict(child_id,service_date,slot) do update set present=excluded.present;
end if;
if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  update public.sunday_reports set present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=me,corrected_at=now(),correction_reason=why where id=p_id;
  select first_name into who from public.members where id=me;
  insert into public.notifications(member_id,kind,title,body,service_date)
    select x,'bilan_received',left('Bilan corrigé par '||initcap(who)||' · '||rep.section,120),left(n||' enfants ('||nf||' F, '||ng||' G). Motif : '||why,500),rep.service_date
    from (select rep.author_id x union select private.report_recipients()) q where x<>me;
  return jsonb_build_object('id',p_id,'present',n,'girls',nf,'boys',ng);
end $function$;

-- 20261225105728 sc_eff_001_group_selector_permission
alter table public.members add column can_select_effectif_group boolean not null default false;
update public.members set can_select_effectif_group=true where active and lower(first_name) in ('afie','abigail','abigaïl');
create function public.effectif_can_select_group() returns boolean language sql stable security definer set search_path='' as $$
select coalesce((select m.active and (m.is_admin or m.can_select_effectif_group) from public.members m where m.id=private.my_member()),false)
$$;
revoke all on function public.effectif_can_select_group() from public,anon;
grant execute on function public.effectif_can_select_group() to authenticated;
CREATE OR REPLACE FUNCTION private.effectif_child_in_section(p_group text,p_home text,p_sex text,p_service_group text,p_section text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
 SELECT CASE p_section
 WHEN 'BABIES/SK1' THEN p_group IN ('BBZ','SK1')
 WHEN 'SK2/CHAMPIONS' THEN p_group='SK2/CK'
 WHEN 'SK2' THEN p_group='SK2/CK' AND p_home='SK2'
 WHEN 'CHAMPIONS' THEN p_group='SK2/CK' AND p_home='CHAMPIONS'
 WHEN 'TOPTEENS FILLES' THEN p_group='TTF/TTG' AND p_sex='F'
 WHEN 'TOPTEENS GARÇONS' THEN p_group='TTF/TTG' AND p_sex='G'
 ELSE p_group=p_service_group END
$$;
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; ch public.children%rowtype; origin text; home text; old_k jsonb; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
  if p_test then raise exception 'Les bilans de démonstration sont désactivés'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if jsonb_typeof(k->'present') is distinct from 'boolean' then raise exception 'Appel incomplet'; end if;
    if k->>'present'='false' and not (k ? 'child_id') then raise exception 'Enfant absent sans identifiant'; end if;
    if not (k ? 'child_id') then
      if not (k ? 'client_id') or (k->>'declared_age') is null or (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Identifiant, âge ou naissance invalide'; end if;
      cid:=(k->>'client_id')::uuid;
      origin:=case when p_section='BABIES/SK1' then k->>'group_code' else grp end;
      home:=case when p_section='BABIES/SK1' then case origin when 'BBZ' then 'BABIES' when 'SK1' then 'SK1' end when p_section in ('SK2','CHAMPIONS') then p_section when p_section='SK2/CHAMPIONS' then nullif(k->>'home_section','') when p_section like 'TOPTEENS%' then 'TOPTEENS' else p_section end;
      if private.effectif_child_in_section(origin,home,k->>'s',grp,p_section) is not true then raise exception 'Groupe d’origine invalide'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date,home_section,allergy_status)
      values(cid,trim(k->>'n'),k->>'s',origin,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end,home,case when k->>'allergy_status'='no' then 'no' else 'unknown' end);
      k:=k||jsonb_build_object('child_id',cid);
    end if;
    cid:=(k->>'child_id')::uuid;
    select * into ch from public.children where id=cid;
    if not found or ch.sex<>k->>'s' then raise exception 'Identifiant enfant invalide'; end if;
    select old.value into old_k from public.sunday_reports r cross join lateral jsonb_array_elements(r.kids) old where r.id=ex and old.value->>'child_id'=cid::text;
    if old_k is null and (ch.archived_at is not null or private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,grp,p_section) is not true) then raise exception 'Enfant hors périmètre'; end if;
    if exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=cid::text) then raise exception 'Enfant en double'; end if;
    if k ? 'allergens' then
      if jsonb_typeof(k->'allergens')<>'array' then raise exception 'Fiche allergie invalide'; end if;
      perform public.effectif_save_allergy(cid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions');
    end if;
    origin:=coalesce(old_k->>'group_code',(select a.group_code from public.child_attendance a where a.child_id=cid and a.service_date=p_date and a.slot=p_slot),ch.group_code);
    k:=jsonb_build_object('child_id',cid,'n',coalesce(old_k->>'n',ch.first_name),'last_name',coalesce(old_k->>'last_name',ch.last_name),'birth_date',coalesce(old_k->>'birth_date',ch.birth_date::text),'declared_age',coalesce(old_k->'declared_age',to_jsonb(case when ch.birth_date is not null then extract(year from age(p_date,ch.birth_date))::int else ch.declared_age end)),'s',ch.sex,'group_code',origin,'home_section',coalesce(old_k->>'home_section',ch.home_section),'present',(k->>'present')::boolean,'new',coalesce((old_k->>'new')::boolean,(k ? 'client_id' and ch.first_visit_date=p_date),false),'first_visit_date',ch.first_visit_date);
    insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,origin,p_date,p_slot,(k->>'present')::boolean) on conflict(child_id,service_date,slot) do update set present=excluded.present;
enriched:=enriched||jsonb_build_array(k);
    if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  if exists(select 1 from public.children registry_child where registry_child.archived_at is null and private.effectif_child_in_section(registry_child.group_code,registry_child.home_section,registry_child.sex,grp,p_section) and not exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=registry_child.id::text)) then raise exception 'Appel incomplet : enfant du registre non vérifié'; end if;
  p_kids:=enriched;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status,500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status,500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_registry(p_date date, p_slot text, p_section text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); grp text; result jsonb;
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
select s.group_code into grp from public.planning_services s where s.service_date=p_date and s.slot=p_slot and s.section=p_section and s.counter and s.member_id=me limit 1;
if grp is null then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'group_code',c.group_code,'home_section',c.home_section,'first_visit_date',c.first_visit_date,'allergy_status',c.allergy_status,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where private.effectif_child_in_section(c.group_code,c.home_section,c.sex,grp,p_section) and (c.archived_at is null or a.child_id is not null);
return result;
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_save_allergy(p_child_id uuid, p_date date, p_slot text, p_section text, p_allergens text[], p_instructions text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); ch public.children%rowtype;
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
select * into ch from public.children where id=p_child_id;
if not found then raise exception 'Enfant inconnu'; end if;
if not exists(select 1 from public.planning_services s where s.member_id=me and s.counter and s.service_date=p_date and s.slot=p_slot and s.section=p_section and private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,s.group_code,s.section)) then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
if coalesce(cardinality(p_allergens),0) not between 1 and 8 or exists(select 1 from unnest(p_allergens) a where a is null or length(trim(a)) not between 1 and 40) or length(coalesce(p_instructions,''))>300 then raise exception 'Fiche invalide'; end if;
insert into public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,created_by) values(ch.id,p_section,ch.id::text,ch.first_name,p_allergens,nullif(trim(p_instructions),''),me)
on conflict(child_id) where child_id is not null do update set allergens=excluded.allergens,instructions=excluded.instructions,updated_at=now(),created_by=me;
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_set_allergy_status(p_child_id uuid, p_date date, p_slot text, p_section text, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member();
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
if p_status is null or p_status not in ('no','unknown') then raise exception 'Statut invalide'; end if;
if not private.is_admin() and not exists(select 1 from public.planning_services s join public.children c on private.effectif_child_in_section(c.group_code,c.home_section,c.sex,s.group_code,s.section) where c.id=p_child_id and s.member_id=me and s.counter and s.service_date=p_date and s.slot=p_slot and s.section=p_section and p_date between (now() at time zone 'Europe/Paris')::date-1 and (now() at time zone 'Europe/Paris')::date) then raise exception 'Service non autorisé'; end if;
perform 1 from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
if exists(select 1 from public.child_allergies where child_id=p_child_id) then raise exception 'Une fiche allergie existe : vérification administrative nécessaire avant changement de statut'; end if;
update public.children set allergy_status=p_status where id=p_child_id;
end $function$;

CREATE OR REPLACE FUNCTION private.effectif_can_read_allergy(p_child uuid, p_section text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select coalesce(private.is_active_member() and (private.is_admin() or exists(select 1 from public.planning_services s where s.member_id=private.my_member() and s.service_date between (now() at time zone 'Europe/Paris')::date-1 and (now() at time zone 'Europe/Paris')::date and (case when p_child is null then s.section=p_section else exists(select 1 from public.children c where c.id=p_child and private.effectif_child_in_section(c.group_code,c.home_section,c.sex,s.group_code,s.section)) end))),false)
$function$;

CREATE OR REPLACE FUNCTION private.save_child_allergy(p_section text, p_name text, p_allergens text[], p_instructions text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN RAISE EXCEPTION 'Utiliser une fiche enfant identifiée et autorisée'; END $function$;

CREATE OR REPLACE FUNCTION private.correct_sunday_report(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); rep public.sunday_reports%rowtype; k jsonb; old_k jsonb; normalized jsonb:='[]'::jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); why text:=nullif(trim(coalesce(p_reason,'')),''); who text;
begin
  if me is null or not private.is_active_member() or not private.is_admin() then raise exception 'Accès interdit'; end if;
  select * into rep from public.sunday_reports where id=p_id for update; if not found then raise exception 'Bilan introuvable'; end if;
  if why is null or char_length(why)>100 then raise exception 'Indique le motif de la correction (100 caractères max)'; end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if jsonb_typeof(k->'present') is distinct from 'boolean' then raise exception 'Appel incomplet'; end if;
if rep.is_test then raise exception 'Bilan de démonstration non modifiable'; end if;
if k ? 'child_id' then
 select old.value into old_k from jsonb_array_elements(rep.kids) old where old.value->>'child_id'=k->>'child_id';
 if old_k is null or old_k->>'s'<>k->>'s' then raise exception 'Enfant extérieur au bilan'; end if;
 insert into public.child_attendance(child_id,group_code,service_date,slot,present)
 values((k->>'child_id')::uuid,coalesce(old_k->>'group_code',(select group_code from public.child_attendance where child_id=(k->>'child_id')::uuid and service_date=rep.service_date and slot=rep.slot),rep.group_code),rep.service_date,rep.slot,(k->>'present')::boolean)
 on conflict(child_id,service_date,slot) do update set present=excluded.present;
else
 select old.value into old_k from jsonb_array_elements(rep.kids) old where old.value->>'child_id' is null and old.value->>'n'=k->>'n' and old.value->>'s'=k->>'s' limit 1;
 if old_k is null then raise exception 'Ancienne fiche inconnue'; end if;
end if;
k:=(old_k-'al'-'allergens'-'allergy_status'-'allergy_instructions')||jsonb_build_object('present',(k->>'present')::boolean);
normalized:=normalized||jsonb_build_array(k);
if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  if jsonb_array_length(normalized)<>jsonb_array_length(rep.kids) then raise exception 'Conserver tous les enfants historiques'; end if;
  p_kids:=normalized;
  update public.sunday_reports set present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=me,corrected_at=now(),correction_reason=why where id=p_id;
  select first_name into who from public.members where id=me;
  insert into public.notifications(member_id,kind,title,body,service_date)
    select x,'bilan_received',left('Bilan corrigé par '||initcap(who)||' · '||rep.section,120),left(n||' enfants ('||nf||' F, '||ng||' G)',500),rep.service_date
    from (select rep.author_id x union select private.report_recipients()) q where x<>me;
  return jsonb_build_object('id',p_id,'present',n,'girls',nf,'boys',ng);
end $function$;
CREATE TABLE IF NOT EXISTS private.effectif_submit_receipts (
 operation_id uuid PRIMARY KEY, actor uuid NOT NULL, fingerprint text NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.effectif_submit_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.effectif_submit_receipts FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.effectif_submit_v2(p_date date,p_slot text,p_section text,p_kids jsonb,p_status text,p_comment text,p_operation_id uuid,p_expected_revision timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE me uuid:=private.my_member(); receipt private.effectif_submit_receipts%rowtype; actual timestamptz; response jsonb; fp text;
BEGIN
 IF me IS NULL OR NOT private.is_active_member() OR p_operation_id IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.planning_services x WHERE x.member_id=me AND x.counter AND x.service_date=p_date AND x.slot=p_slot AND x.section=p_section) THEN RAISE EXCEPTION 'Service non autorisé'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_operation_id::text,1));
 PERFORM pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
 fp:=md5(jsonb_build_array(p_date,p_slot,p_section,p_kids,p_status,p_comment,p_expected_revision)::text);
 SELECT * INTO receipt FROM private.effectif_submit_receipts WHERE operation_id=p_operation_id;
 IF FOUND THEN
   IF receipt.actor<>me OR receipt.fingerprint<>fp THEN RAISE EXCEPTION 'Identifiant d’opération réutilisé avec un contenu différent'; END IF;
   RETURN receipt.result;
 END IF;
 SELECT coalesce(updated_at,submitted_at) INTO actual FROM public.sunday_reports WHERE service_date=p_date AND slot=p_slot AND section=p_section AND NOT is_test FOR UPDATE;
 IF actual IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Un bilan a changé sur un autre appareil. Recharge avant toute modification.'; END IF;
 response:=private.submit_sunday_report(p_date,p_slot,p_section,p_kids,p_status,p_comment,false);
 INSERT INTO private.effectif_submit_receipts(operation_id,actor,fingerprint,result) VALUES(p_operation_id,me,fp,response);
 RETURN response;
END $$;
REVOKE ALL ON FUNCTION public.effectif_submit_v2(date,text,text,jsonb,text,text,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_submit_v2(date,text,text,jsonb,text,text,uuid,timestamptz) TO authenticated;
REVOKE EXECUTE ON FUNCTION private.submit_sunday_report(date,text,text,jsonb,text,text,boolean) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_sunday_report(date,text,text,jsonb,text,text,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.effectif_duties()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
WITH own AS (
 SELECT to_jsonb(d)||jsonb_build_object('revision',coalesce(r.updated_at,r.submitted_at)) AS data
 FROM private.counter_duties_v2() d LEFT JOIN public.sunday_reports r ON r.id=d.report_id WHERE private.is_active_member()
), other AS (
 SELECT DISTINCT jsonb_build_object('service_date',s.service_date,'slot',s.slot,'section',s.section,'group_code',s.group_code,'submitted',r.id IS NOT NULL,'can_edit',false,'read_only',true) AS data
 FROM public.planning_services s LEFT JOIN public.sunday_reports r ON r.service_date=s.service_date AND r.slot=s.slot AND r.section=s.section AND NOT r.is_test
 WHERE public.effectif_can_select_group() AND s.service_date BETWEEN (now() at time zone 'Europe/Paris')::date-8 AND (now() at time zone 'Europe/Paris')::date+21
 AND NOT EXISTS (SELECT 1 FROM own o WHERE o.data->>'service_date'=s.service_date::text AND o.data->>'slot'=s.slot AND o.data->>'section'=s.section)
)
SELECT coalesce(jsonb_agg(data ORDER BY data->>'service_date',data->>'slot',data->>'section'),'[]'::jsonb) FROM (SELECT data FROM own UNION ALL SELECT data FROM other) q
$$;
REVOKE ALL ON FUNCTION public.effectif_duties() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_duties() TO authenticated;

;
-- SC-EFF-001, TEST only. No children or existing records are modified by this migration.
CREATE TABLE private.effectif_registry_changes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE RESTRICT,
 actor uuid NOT NULL REFERENCES public.members(id), reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 200),
 action text NOT NULL, previous_values jsonb NOT NULL, new_values jsonb NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.effectif_registry_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.effectif_registry_changes FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.effectif_admin_change_child(p_id uuid,p_action text,p_values jsonb,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE old_row public.children%rowtype; new_row public.children%rowtype;
BEGIN
 IF NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF char_length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Motif obligatoire (200 caractères maximum)'; END IF;
 SELECT * INTO old_row FROM public.children WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Enfant introuvable'; END IF;
 IF p_action='edit' THEN
   IF (p_values->>'birth_date') IS NULL AND (p_values->>'age') IS NULL THEN RAISE EXCEPTION 'Un âge ou une date de naissance est obligatoire'; END IF;
   PERFORM public.effectif_admin_edit_child(p_id,p_values->>'first_name',p_values->>'last_name',(p_values->>'birth_date')::date,(p_values->>'age')::int,coalesce((p_values->>'archive')::boolean,false));
 ELSIF p_action='transfer' THEN
   PERFORM public.effectif_admin_transfer(p_id,p_values->>'group');
 ELSIF p_action='section' THEN
   PERFORM public.effectif_admin_assign_section(p_id,p_values->>'section');
 ELSE RAISE EXCEPTION 'Action invalide'; END IF;
 SELECT * INTO new_row FROM public.children WHERE id=p_id;
 IF to_jsonb(old_row) IS DISTINCT FROM to_jsonb(new_row) THEN
   INSERT INTO private.effectif_registry_changes(child_id,actor,reason,action,previous_values,new_values)
   VALUES(p_id,private.my_member(),btrim(p_reason),p_action,to_jsonb(old_row)-'allergy_status',to_jsonb(new_row)-'allergy_status');
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.effectif_admin_child_history(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 RETURN jsonb_build_object('attendance', coalesce((SELECT jsonb_agg(jsonb_build_object('date',a.service_date,'slot',a.slot,'group',a.group_code,'present',a.present) ORDER BY a.service_date DESC,a.slot) FROM public.child_attendance a WHERE a.child_id=p_id),'[]'::jsonb),
 'changes',coalesce((SELECT jsonb_agg(jsonb_build_object('date',c.changed_at,'actor',m.first_name,'reason',c.reason,'action',c.action,'before',c.previous_values,'after',c.new_values) ORDER BY c.changed_at DESC) FROM private.effectif_registry_changes c LEFT JOIN public.members m ON m.id=c.actor WHERE c.child_id=p_id),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.effectif_admin_change_child(uuid,text,jsonb,text), public.effectif_admin_child_history(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_admin_change_child(uuid,text,jsonb,text), public.effectif_admin_child_history(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.effectif_admin_edit_child(uuid,text,text,date,integer,boolean),public.effectif_admin_transfer(uuid,text),public.effectif_admin_assign_section(uuid,text) FROM PUBLIC,anon,authenticated;

-- Flatten historical report rows, using historical individual group if known.
CREATE OR REPLACE FUNCTION private.effectif_report_rows(p_from date,p_to date,p_group text,p_section text,p_slot text,p_sex text,p_new text,p_presence text)
RETURNS TABLE(service_date date,slot text,section text,group_code text,child_id text,kid jsonb,present boolean,is_new boolean)
LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT r.service_date,r.slot,r.section,coalesce(k->>'group_code',a.group_code,r.group_code),k->>'child_id',k,
 coalesce((k->>'present')::boolean,true),coalesce((k->>'new')::boolean,false)
 FROM public.sunday_reports r CROSS JOIN LATERAL jsonb_array_elements(r.kids) k
 LEFT JOIN public.child_attendance a ON a.child_id::text=k->>'child_id' AND a.service_date=r.service_date AND a.slot=r.slot
 WHERE NOT r.is_test AND r.service_date BETWEEN p_from AND p_to
 AND (p_group IS NULL OR coalesce(k->>'group_code',a.group_code,r.group_code)=p_group)
 AND (p_section IS NULL OR r.section=p_section)
 AND (p_slot IS NULL OR r.slot=p_slot) AND (p_sex IS NULL OR k->>'s'=p_sex)
 AND (p_new IS NULL OR coalesce((k->>'new')::boolean,false)=(p_new='yes'))
 AND (p_presence IS NULL OR coalesce((k->>'present')::boolean,true)=(p_presence='present'))
$$;
REVOKE ALL ON FUNCTION private.effectif_report_rows(date,date,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.effectif_admin_overview(p_from date,p_to date,p_group text,p_section text,p_slot text,p_sex text,p_new text,p_presence text,p_period text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>3660 OR p_period NOT IN ('day','month','year') THEN RAISE EXCEPTION 'Filtres invalides'; END IF;
 WITH rows AS MATERIALIZED (SELECT * FROM private.effectif_report_rows(p_from,p_to,p_group,p_section,p_slot,p_sex,p_new,p_presence)),
 summary AS (SELECT jsonb_build_object('attendance',count(*) FILTER(WHERE present),'unique_children',count(DISTINCT child_id) FILTER(WHERE present),'girls',count(*) FILTER(WHERE present AND kid->>'s'='F'),'boys',count(*) FILTER(WHERE present AND kid->>'s'='G'),'new_children',count(*) FILTER(WHERE present AND is_new),'absences',count(*) FILTER(WHERE NOT present),'unknown_identity',count(*) FILTER(WHERE child_id IS NULL),'unknown_slot',count(*) FILTER(WHERE slot IS NULL)) v FROM rows),
 trends AS (SELECT date_trunc(p_period,service_date::timestamp)::date period,count(*) FILTER(WHERE present) attendance,count(DISTINCT child_id) FILTER(WHERE present) unique_children FROM rows GROUP BY 1)
 SELECT v||jsonb_build_object('trend',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY period) FROM trends t),'[]'::jsonb)) INTO result FROM summary;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.effectif_admin_export_v2(p_from date,p_to date,p_group text,p_section text,p_slot text,p_sex text,p_new text,p_presence text,p_medical boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>366 THEN RAISE EXCEPTION 'Période invalide (366 jours maximum)'; END IF;
 WITH rows AS (SELECT f.*,jsonb_build_object('n',f.kid->>'n','last_name',f.kid->>'last_name','declared_age',f.kid->'declared_age','birth_date',f.kid->>'birth_date','s',f.kid->>'s','group_code',f.group_code,'present',f.present,'new',f.is_new,'first_visit_date',coalesce(f.kid->>'first_visit_date',c.first_visit_date::text)) ||
 CASE WHEN p_medical THEN jsonb_build_object('allergy_status',coalesce(c.allergy_status,'unknown'),'allergens',al.allergens,'details',al.details,'instructions',al.instructions) ELSE '{}'::jsonb END AS export_kid
 FROM private.effectif_report_rows(p_from,p_to,p_group,p_section,p_slot,p_sex,p_new,p_presence) f
 LEFT JOIN public.children c ON c.id::text=f.child_id
 LEFT JOIN public.child_allergies al ON p_medical AND al.child_id=c.id),
 reports AS (SELECT service_date,slot,section,jsonb_agg(export_kid ORDER BY export_kid->>'n') kids FROM rows GROUP BY service_date,slot,section)
 SELECT coalesce(jsonb_agg(to_jsonb(reports) ORDER BY service_date,slot,section),'[]'::jsonb) INTO result FROM reports;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.effectif_admin_overview(date,date,text,text,text,text,text,text,text),public.effectif_admin_export_v2(date,date,text,text,text,text,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_admin_overview(date,date,text,text,text,text,text,text,text),public.effectif_admin_export_v2(date,date,text,text,text,text,text,text,boolean) TO authenticated;

-- Capture per-child presence changes, not medical details.
ALTER TABLE public.effectif_correction_history ADD COLUMN IF NOT EXISTS previous_states jsonb;
ALTER TABLE public.effectif_correction_history ADD COLUMN IF NOT EXISTS new_states jsonb;
CREATE OR REPLACE FUNCTION private.effectif_log_correction()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF new.corrected_at IS NOT NULL AND new.corrected_at IS DISTINCT FROM old.corrected_at AND NOT new.is_test THEN
 INSERT INTO public.effectif_correction_history(report_id,changed_by,reason,previous_counts,new_counts,previous_states,new_states)
 VALUES(new.id,new.corrected_by,new.correction_reason,
 jsonb_build_object('present',old.present_count,'girls',old.girls,'boys',old.boys,'status',old.status),
 jsonb_build_object('present',new.present_count,'girls',new.girls,'boys',new.boys,'status',new.status),
 (SELECT coalesce(jsonb_agg(jsonb_build_object('child_id',k->>'child_id','n',k->>'n','s',k->>'s','present',coalesce(k->'present','true'::jsonb))),'[]'::jsonb) FROM jsonb_array_elements(old.kids) k),
 (SELECT coalesce(jsonb_agg(jsonb_build_object('child_id',k->>'child_id','n',k->>'n','s',k->>'s','present',coalesce(k->'present','true'::jsonb))),'[]'::jsonb) FROM jsonb_array_elements(new.kids) k));
 END IF;
 RETURN new;
END $$;

-- Corrections have their own operation receipt and optimistic revision, like initial submissions.
CREATE OR REPLACE FUNCTION public.effectif_correct_v2(p_id uuid,p_kids jsonb,p_status text,p_comment text,p_reason text,p_operation_id uuid,p_expected_revision timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE me uuid:=private.my_member(); rep public.sunday_reports%rowtype; actual timestamptz; response jsonb; fp text; receipt private.effectif_submit_receipts%rowtype;
BEGIN
 IF me IS NULL OR NOT private.is_active_member() OR NOT private.is_admin() OR p_operation_id IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO rep FROM public.sunday_reports WHERE id=p_id AND NOT is_test;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bilan introuvable'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_operation_id::text,1));
 PERFORM pg_advisory_xact_lock(hashtextextended(rep.service_date::text||'|'||rep.slot||'|'||rep.section,0));
 fp:=md5(jsonb_build_array('correction',p_id,p_kids,p_status,p_comment,p_reason,p_expected_revision)::text);
 SELECT * INTO receipt FROM private.effectif_submit_receipts WHERE operation_id=p_operation_id;
 IF FOUND THEN
   IF receipt.actor<>me OR receipt.fingerprint<>fp THEN RAISE EXCEPTION 'Identifiant d’opération réutilisé avec un contenu différent'; END IF;
   RETURN receipt.result;
 END IF;
 SELECT coalesce(updated_at,submitted_at) INTO actual FROM public.sunday_reports WHERE id=p_id FOR UPDATE;
 IF actual IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Le bilan a changé. Recharge avant correction.'; END IF;
 response:=private.correct_sunday_report(p_id,p_kids,p_status,p_comment,p_reason);
 INSERT INTO private.effectif_submit_receipts(operation_id,actor,fingerprint,result) VALUES(p_operation_id,me,fp,response);
 RETURN response;
END $$;
REVOKE ALL ON FUNCTION public.effectif_correct_v2(uuid,jsonb,text,text,text,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_correct_v2(uuid,jsonb,text,text,text,uuid,timestamptz) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.correct_sunday_report(uuid,jsonb,text,text,text),private.correct_sunday_report(uuid,jsonb,text,text,text) FROM PUBLIC,anon,authenticated;

ALTER TABLE public.child_allergies ADD COLUMN IF NOT EXISTS details text CHECK (details IS NULL OR char_length(details)<=300);
CREATE OR REPLACE FUNCTION public.effectif_save_allergy_v2(p_child_id uuid,p_date date,p_slot text,p_section text,p_allergens text[],p_instructions text,p_details text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF char_length(coalesce(p_details,''))>300 THEN RAISE EXCEPTION 'Précisions trop longues'; END IF;
 PERFORM public.effectif_save_allergy(p_child_id,p_date,p_slot,p_section,p_allergens,p_instructions);
 UPDATE public.child_allergies SET details=nullif(btrim(p_details),'') WHERE child_id=p_child_id;
END $$;
REVOKE ALL ON FUNCTION public.effectif_save_allergy_v2(uuid,date,text,text,text[],text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_save_allergy_v2(uuid,date,text,text,text[],text,text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_child_allergy(uuid),private.delete_child_allergy(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; ch public.children%rowtype; origin text; home text; old_k jsonb; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
  if p_test then raise exception 'Les bilans de démonstration sont désactivés'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if jsonb_typeof(k->'present') is distinct from 'boolean' then raise exception 'Appel incomplet'; end if;
    if k->>'present'='false' and not (k ? 'child_id') then raise exception 'Enfant absent sans identifiant'; end if;
    if not (k ? 'child_id') then
      if not (k ? 'client_id') or (k->>'declared_age') is null or (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Identifiant, âge ou naissance invalide'; end if;
      cid:=(k->>'client_id')::uuid;
      origin:=case when p_section='BABIES/SK1' then k->>'group_code' else grp end;
      home:=case when p_section='BABIES/SK1' then case origin when 'BBZ' then 'BABIES' when 'SK1' then 'SK1' end when p_section in ('SK2','CHAMPIONS') then p_section when p_section='SK2/CHAMPIONS' then nullif(k->>'home_section','') when p_section like 'TOPTEENS%' then 'TOPTEENS' else p_section end;
      if private.effectif_child_in_section(origin,home,k->>'s',grp,p_section) is not true then raise exception 'Groupe d’origine invalide'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date,home_section,allergy_status)
      values(cid,trim(k->>'n'),k->>'s',origin,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end,home,case when k->>'allergy_status'='no' then 'no' else 'unknown' end);
      k:=k||jsonb_build_object('child_id',cid);
    end if;
    cid:=(k->>'child_id')::uuid;
    select * into ch from public.children where id=cid;
    if not found or ch.sex<>k->>'s' then raise exception 'Identifiant enfant invalide'; end if;
    select old.value into old_k from public.sunday_reports r cross join lateral jsonb_array_elements(r.kids) old where r.id=ex and old.value->>'child_id'=cid::text;
    if old_k is null and (ch.archived_at is not null or private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,grp,p_section) is not true) then raise exception 'Enfant hors périmètre'; end if;
    if exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=cid::text) then raise exception 'Enfant en double'; end if;
    if k ? 'allergens' then
      if jsonb_typeof(k->'allergens')<>'array' then raise exception 'Fiche allergie invalide'; end if;
      perform public.effectif_save_allergy_v2(cid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions',k->>'allergy_details');
    end if;
    origin:=coalesce(old_k->>'group_code',(select a.group_code from public.child_attendance a where a.child_id=cid and a.service_date=p_date and a.slot=p_slot),ch.group_code);
    k:=jsonb_build_object('child_id',cid,'n',coalesce(old_k->>'n',ch.first_name),'last_name',coalesce(old_k->>'last_name',ch.last_name),'birth_date',coalesce(old_k->>'birth_date',ch.birth_date::text),'declared_age',coalesce(old_k->'declared_age',to_jsonb(case when ch.birth_date is not null then extract(year from age(p_date,ch.birth_date))::int else ch.declared_age end)),'s',ch.sex,'group_code',origin,'home_section',coalesce(old_k->>'home_section',ch.home_section),'present',(k->>'present')::boolean,'new',coalesce((old_k->>'new')::boolean,(k ? 'client_id' and ch.first_visit_date=p_date),false),'first_visit_date',ch.first_visit_date);
    insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,origin,p_date,p_slot,(k->>'present')::boolean) on conflict(child_id,service_date,slot) do update set present=excluded.present;
enriched:=enriched||jsonb_build_array(k);
    if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  if exists(select 1 from public.children registry_child where registry_child.archived_at is null and private.effectif_child_in_section(registry_child.group_code,registry_child.home_section,registry_child.sex,grp,p_section) and not exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=registry_child.id::text)) then raise exception 'Appel incomplet : enfant du registre non vérifié'; end if;
  p_kids:=enriched;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status,500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status,500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;


;
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; child_age integer; ch public.children%rowtype; origin text; home text; old_k jsonb; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
  if p_test then raise exception 'Les bilans de démonstration sont désactivés'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if jsonb_typeof(k->'present') is distinct from 'boolean' then raise exception 'Appel incomplet'; end if;
    if k->>'present'='false' and not (k ? 'child_id') then raise exception 'Enfant absent sans identifiant'; end if;
    if not (k ? 'child_id') then
      if not (k ? 'client_id') or (k->>'declared_age') is null or (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Identifiant, âge ou naissance invalide'; end if;
      child_age:=case when k->>'birth_date' is not null then extract(year from age(p_date,(k->>'birth_date')::date))::int else (k->>'declared_age')::int end;
      if child_age not between 0 and 17 or child_age is distinct from (k->>'declared_age')::int then raise exception 'Âge incohérent à la date du service'; end if;
      cid:=(k->>'client_id')::uuid;
      origin:=case when p_section='BABIES/SK1' then k->>'group_code' else grp end;
      home:=case when p_section='BABIES/SK1' then case origin when 'BBZ' then 'BABIES' when 'SK1' then 'SK1' end when p_section in ('SK2','CHAMPIONS') then p_section when p_section='SK2/CHAMPIONS' then nullif(k->>'home_section','') when p_section like 'TOPTEENS%' then 'TOPTEENS' else p_section end;
      if private.effectif_child_in_section(origin,home,k->>'s',grp,p_section) is not true then raise exception 'Groupe d’origine invalide'; end if;
      if not (case origin when 'BBZ' then child_age between 3 and 5 when 'SK1' then child_age between 6 and 7 when 'SK2/CK' then child_age between 8 and 11 when 'TTF/TTG' then child_age between 12 and 13 else false end) then raise exception 'Âge incompatible avec le groupe d’origine'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date,home_section,allergy_status)
      values(cid,trim(k->>'n'),k->>'s',origin,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end,home,case when k->>'allergy_status'='no' then 'no' else 'unknown' end);
      k:=k||jsonb_build_object('child_id',cid);
    end if;
    cid:=(k->>'child_id')::uuid;
    select * into ch from public.children where id=cid;
    if not found or ch.sex<>k->>'s' then raise exception 'Identifiant enfant invalide'; end if;
    select old.value into old_k from public.sunday_reports r cross join lateral jsonb_array_elements(r.kids) old where r.id=ex and old.value->>'child_id'=cid::text;
    if old_k is null and (ch.archived_at is not null or private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,grp,p_section) is not true) then raise exception 'Enfant hors périmètre'; end if;
    if exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=cid::text) then raise exception 'Enfant en double'; end if;
    if k ? 'allergens' then
      if jsonb_typeof(k->'allergens')<>'array' then raise exception 'Fiche allergie invalide'; end if;
      perform public.effectif_save_allergy_v2(cid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions',k->>'allergy_details');
    end if;
    origin:=coalesce(old_k->>'group_code',(select a.group_code from public.child_attendance a where a.child_id=cid and a.service_date=p_date and a.slot=p_slot),ch.group_code);
    k:=jsonb_build_object('child_id',cid,'n',coalesce(old_k->>'n',ch.first_name),'last_name',coalesce(old_k->>'last_name',ch.last_name),'birth_date',coalesce(old_k->>'birth_date',ch.birth_date::text),'declared_age',coalesce(old_k->'declared_age',to_jsonb(case when ch.birth_date is not null then extract(year from age(p_date,ch.birth_date))::int else ch.declared_age end)),'s',ch.sex,'group_code',origin,'home_section',coalesce(old_k->>'home_section',ch.home_section),'present',(k->>'present')::boolean,'new',coalesce((old_k->>'new')::boolean,(k ? 'client_id' and ch.first_visit_date=p_date),false),'first_visit_date',ch.first_visit_date);
    insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,origin,p_date,p_slot,(k->>'present')::boolean) on conflict(child_id,service_date,slot) do update set present=excluded.present;
enriched:=enriched||jsonb_build_array(k);
    if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  if exists(select 1 from public.children registry_child where registry_child.archived_at is null and private.effectif_child_in_section(registry_child.group_code,registry_child.home_section,registry_child.sex,grp,p_section) and not exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=registry_child.id::text)) then raise exception 'Appel incomplet : enfant du registre non vérifié'; end if;
  p_kids:=enriched;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status,500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status,500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;


;
-- SC-EFF-002 : une date exceptionnelle ne donne accès qu'à un service réellement publié.
-- Les contraintes historiques bloquaient le vendredi/lundi même avec un planning valide.
-- Le dimanche conserve sa logique existante. Les corrections historiques restent possibles après dépublication.
create or replace function private.effectif_guard_exceptional_report()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.is_test or extract(isodow from new.service_date)=7 then return new; end if;
  if tg_op='UPDATE' then
    if not old.is_test and (new.service_date,new.slot,new.section,new.group_code) is not distinct from
       (old.service_date,old.slot,old.section,old.group_code) then return new; end if;
  end if;
  if not exists (
    select 1 from public.planning_services s where s.service_date=new.service_date
    and s.slot=new.slot and s.section=new.section and s.group_code=new.group_code
    and s.counter and s.member_id=new.author_id
  ) then raise exception 'Date exceptionnelle : aucun effectif attribué dans le planning publié'; end if;
  return new;
end $$;
create or replace function private.effectif_guard_exceptional_attendance()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if extract(isodow from new.service_date)=7 then return new; end if;
  if tg_op='UPDATE' then
    if (new.child_id,new.service_date,new.slot,new.group_code) is not distinct from
       (old.child_id,old.service_date,old.slot,old.group_code) then return new; end if;
  end if;
  if new.slot is null then raise exception 'Un créneau est obligatoire pour un service exceptionnel'; end if;
  -- Pour une correction, conserver la section historique même si l'enfant a changé de groupe.
  if exists (
    select 1 from public.sunday_reports r cross join lateral jsonb_array_elements(r.kids) k
    where not r.is_test and r.service_date=new.service_date and r.slot=new.slot
    and k->>'child_id'=new.child_id::text and coalesce(k->>'group_code',r.group_code)=new.group_code
  ) then return new; end if;
  if not exists (
    select 1 from public.planning_services s join public.children c on c.id=new.child_id
    where s.service_date=new.service_date and s.slot=new.slot and s.counter and s.member_id is not null
    and c.group_code=new.group_code
    and private.effectif_child_in_section(new.group_code,c.home_section,c.sex,s.group_code,s.section)
  ) then raise exception 'Date exceptionnelle : aucune présence autorisée par le planning publié'; end if;
  return new;
end $$;
revoke all on function private.effectif_guard_exceptional_report() from public, anon, authenticated;
revoke all on function private.effectif_guard_exceptional_attendance() from public, anon, authenticated;
alter table public.sunday_reports drop constraint sunday_reports_service_date_check;
alter table public.child_attendance drop constraint child_attendance_service_date_check;
create trigger effectif_exceptional_report_guard before insert or update on public.sunday_reports
for each row execute function private.effectif_guard_exceptional_report();
create trigger effectif_exceptional_attendance_guard before insert or update on public.child_attendance
for each row execute function private.effectif_guard_exceptional_attendance();
-- Le délai de saisie reste le jour du service et le lendemain, même hors dimanche.
do $patch$ declare src text:=pg_get_functiondef('private.submit_sunday_report(date,text,text,jsonb,text,text,boolean)'::regprocedure);
begin
  if position('Le bilan se remplit le jour du dimanche' in src)=0 or position('Délai dépassé : le bilan se modifie jusqu’au lundi soir' in src)=0 then
    raise exception 'Version de la fonction de transmission inattendue : ne pas écraser';
  end if;
  execute replace(replace(src,'Le bilan se remplit le jour du dimanche','Le bilan se remplit le jour du service programmé'),'Délai dépassé : le bilan se modifie jusqu’au lundi soir','Délai dépassé : le bilan se modifie jusqu’au lendemain soir');
end $patch$;
-- Production-specific previous Effectif implementation: offload all writes to the validated RPCs.
REVOKE EXECUTE ON FUNCTION public.effectif_list(text,date,text),public.effectif_submit(date,text,text,jsonb,text,text,boolean),public.effectif_correct(uuid,jsonb,text,text,text),public.effectif_remove_kid(uuid),private.effectif_list(text,date,text),private.effectif_submit(date,text,text,jsonb,text,text,boolean),private.effectif_correct(uuid,jsonb,text,text,text),private.effectif_remove_kid(uuid),private.effectif_apply(date,text,text,text,jsonb,uuid) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.save_child_allergy(text,text,text[],text),private.save_child_allergy(text,text,text[],text) FROM PUBLIC,anon,authenticated;
COMMIT;
