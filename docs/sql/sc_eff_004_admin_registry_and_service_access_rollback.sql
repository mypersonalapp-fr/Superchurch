-- Restore earlier access rules without removing children, reports or receipts.
CREATE OR REPLACE FUNCTION public.effectif_duties()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;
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
end $function$
;
CREATE OR REPLACE FUNCTION public.effectif_submit_v3(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_operation_id uuid, p_expected_revision timestamp with time zone, p_generation bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me uuid:=private.my_member(); receipt private.effectif_submit_receipts%rowtype; actual timestamptz; response jsonb; fp text;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(907314208::bigint);
 IF p_generation IS DISTINCT FROM public.effectif_generation() THEN RAISE EXCEPTION 'Effectif réinitialisé. Actualise la page avant toute saisie.'; END IF;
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
END $function$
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
    if p_date > today then raise exception 'Le bilan se remplit le jour du service programmé'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lendemain soir'; end if;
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
end $function$
;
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
end $function$
;
CREATE OR REPLACE FUNCTION private.effectif_guard_exceptional_report()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$
;
CREATE OR REPLACE FUNCTION private.effectif_guard_exceptional_attendance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$
;
DROP FUNCTION public.effectif_admin_create_child(uuid,jsonb,bigint);
DROP FUNCTION private.effectif_writable_group(date,text,text);
