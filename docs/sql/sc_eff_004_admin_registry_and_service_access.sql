-- SC-EFF-004: admin service access and independent registry creation.
CREATE FUNCTION private.effectif_writable_group(p_date date,p_slot text,p_section text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $function$
 SELECT s.group_code FROM public.planning_services s
 WHERE auth.uid() IS NOT NULL AND private.is_active_member()
 AND s.service_date=p_date AND s.slot=p_slot AND s.section=p_section
 AND s.group_code IN ('BBZ','SK1','SK2/CK','TTF/TTG')
 AND ((s.counter AND s.member_id=private.my_member()) OR (private.is_admin() AND s.member_id IS NOT NULL))
 ORDER BY (s.counter AND s.member_id=private.my_member()) DESC,s.counter DESC,s.group_code,s.id LIMIT 1
$function$;
REVOKE ALL ON FUNCTION private.effectif_writable_group(date,text,text) FROM PUBLIC,anon,authenticated;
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
 SELECT DISTINCT jsonb_build_object('service_date',s.service_date,'slot',s.slot,'section',s.section,'group_code',s.group_code,'submitted',r.id IS NOT NULL,'can_edit',private.is_admin() AND r.id IS NULL AND s.service_date BETWEEN (now() at time zone 'Europe/Paris')::date-1 AND (now() at time zone 'Europe/Paris')::date,'read_only',NOT private.is_admin() OR r.id IS NOT NULL,'revision',coalesce(r.updated_at,r.submitted_at),'admin_override',private.is_admin()) AS data
 FROM public.planning_services s LEFT JOIN public.sunday_reports r ON r.service_date=s.service_date AND r.slot=s.slot AND r.section=s.section AND NOT r.is_test
 WHERE (public.effectif_can_select_group() OR private.is_admin()) AND (NOT private.is_admin() OR (s.member_id IS NOT NULL AND s.group_code IN ('BBZ','SK1','SK2/CK','TTF/TTG'))) AND s.service_date BETWEEN (now() at time zone 'Europe/Paris')::date-8 AND (now() at time zone 'Europe/Paris')::date+21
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
grp:=private.effectif_writable_group(p_date,p_slot,p_section);
if grp is null then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'group_code',c.group_code,'home_section',c.home_section,'first_visit_date',c.first_visit_date,'can_mark_first_visit',(c.first_visit_date is null or c.first_visit_date=p_date) and not exists(select 1 from public.child_attendance aa where aa.child_id=c.id and aa.present),'allergy_status',c.allergy_status,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where private.effectif_child_in_section(c.group_code,c.home_section,c.sex,grp,p_section) and (c.archived_at is null or a.child_id is not null);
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
 IF private.effectif_writable_group(p_date,p_slot,p_section) IS NULL THEN RAISE EXCEPTION 'Service non autorisé'; END IF;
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
declare cid uuid; child_age integer; new_visit boolean; ch public.children%rowtype; origin text; home text; old_k jsonb; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
  if p_test then raise exception 'Les bilans de démonstration sont désactivés'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    grp:=private.effectif_writable_group(p_date,p_slot,p_section);
    if grp is null then raise exception 'Service non autorisé ou non publié'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du service programmé'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lendemain soir'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test;
  IF ex IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.planning_services x WHERE x.member_id=me AND x.counter AND x.service_date=p_date AND x.slot=p_slot AND x.section=p_section) THEN RAISE EXCEPTION 'Ce bilan est déjà transmis. Utilise la correction administrative avec un motif.'; END IF;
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
    select * into ch from public.children where id=cid FOR UPDATE;
    if not found or ch.sex<>k->>'s' then raise exception 'Identifiant enfant invalide'; end if;
    select old.value into old_k from public.sunday_reports r cross join lateral jsonb_array_elements(r.kids) old where r.id=ex and old.value->>'child_id'=cid::text;
    if old_k is null and (ch.archived_at is not null or private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,grp,p_section) is not true) then raise exception 'Enfant hors périmètre'; end if;
    if exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=cid::text) then raise exception 'Enfant en double'; end if;
    if k ? 'allergens' then
      if jsonb_typeof(k->'allergens')<>'array' then raise exception 'Fiche allergie invalide'; end if;
      perform public.effectif_save_allergy_v2(cid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions',k->>'allergy_details');
    end if;
    new_visit:=coalesce((old_k->>'new')::boolean,false);
    IF old_k IS NULL AND k->>'new'='true' AND k->>'present'='true' AND (ch.first_visit_date IS NULL OR ch.first_visit_date=p_date) AND NOT EXISTS(SELECT 1 FROM public.child_attendance a WHERE a.child_id=cid AND a.present) THEN
      IF ch.first_visit_date IS NULL THEN UPDATE public.children SET first_visit_date=p_date WHERE id=cid; ch.first_visit_date:=p_date; END IF;
      new_visit:=true;
    END IF;
    origin:=coalesce(old_k->>'group_code',(select a.group_code from public.child_attendance a where a.child_id=cid and a.service_date=p_date and a.slot=p_slot),ch.group_code);
    k:=jsonb_build_object('child_id',cid,'n',coalesce(old_k->>'n',ch.first_name),'last_name',coalesce(old_k->>'last_name',ch.last_name),'birth_date',coalesce(old_k->>'birth_date',ch.birth_date::text),'declared_age',coalesce(old_k->'declared_age',to_jsonb(case when ch.birth_date is not null then extract(year from age(p_date,ch.birth_date))::int else ch.declared_age end)),'s',ch.sex,'group_code',origin,'home_section',coalesce(old_k->>'home_section',ch.home_section),'present',(k->>'present')::boolean,'new',new_visit,'first_visit_date',ch.first_visit_date);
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
if private.effectif_writable_group(p_date,p_slot,p_section) is null OR private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,private.effectif_writable_group(p_date,p_slot,p_section),p_section) IS NOT TRUE then raise exception 'Service non autorisé'; end if;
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
  IF private.is_admin() AND new.author_id=private.my_member() AND private.effectif_writable_group(new.service_date,new.slot,new.section)=new.group_code THEN RETURN new; END IF;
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
    where s.service_date=new.service_date and s.slot=new.slot and (s.counter or private.is_admin()) and s.member_id is not null
    and c.group_code=new.group_code
    and private.effectif_child_in_section(new.group_code,c.home_section,c.sex,s.group_code,s.section)
  ) then raise exception 'Date exceptionnelle : aucune présence autorisée par le planning publié'; end if;
  return new;
end $function$
;
CREATE FUNCTION public.effectif_admin_create_child(p_id uuid,p_values jsonb,p_generation bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
<<create_child>>
DECLARE me uuid:=private.my_member(); fp text; receipt private.effectif_submit_receipts%rowtype;
 today date:=(now() at time zone 'Europe/Paris')::date; first_name text; last_name text; birth date; child_age integer; sex text; grp text; home text; allergy text; visit_date date; allergens text[]; details text; instructions text; sec text; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_member() OR NOT private.is_admin() OR p_id IS NULL OR jsonb_typeof(p_values) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock_shared(907314208::bigint);
 IF p_generation IS DISTINCT FROM public.effectif_generation() THEN RAISE EXCEPTION 'Effectif réinitialisé. Actualise la page.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,1));
 fp:=md5(jsonb_build_array('admin_child_create',p_id,p_values,p_generation)::text);
 SELECT * INTO receipt FROM private.effectif_submit_receipts WHERE operation_id=p_id;
 IF FOUND THEN
  IF receipt.actor<>me OR receipt.fingerprint<>fp THEN RAISE EXCEPTION 'Identifiant d’opération réutilisé avec un contenu différent'; END IF;
  RETURN receipt.result;
 END IF;
 first_name:=btrim(coalesce(p_values->>'first_name',''));first_name:=upper(left(first_name,1))||substr(first_name,2);
 last_name:=nullif(btrim(coalesce(p_values->>'last_name','')),'');
 birth:=nullif(p_values->>'birth_date','')::date;visit_date:=nullif(p_values->>'first_visit_date','')::date;
 sex:=p_values->>'sex';grp:=p_values->>'group_code';home:=nullif(p_values->>'home_section','');allergy:=p_values->>'allergy_status';
 IF char_length(first_name) NOT BETWEEN 1 AND 40 OR char_length(coalesce(last_name,''))>80 OR sex IS NULL OR sex NOT IN ('F','G') OR grp IS NULL OR grp NOT IN ('BBZ','SK1','SK2/CK','TTF/TTG') OR allergy IS NULL OR allergy NOT IN ('unknown','no','yes') THEN RAISE EXCEPTION 'Fiche enfant invalide'; END IF;
 IF birth>today OR visit_date>today OR (birth IS NOT NULL AND visit_date<birth) THEN RAISE EXCEPTION 'Date invalide'; END IF;
 child_age:=CASE WHEN birth IS NOT NULL THEN extract(year FROM age(today,birth))::int ELSE nullif(p_values->>'age','')::int END;
 IF child_age IS NULL OR NOT (CASE grp WHEN 'BBZ' THEN child_age BETWEEN 3 AND 5 WHEN 'SK1' THEN child_age BETWEEN 6 AND 7 WHEN 'SK2/CK' THEN child_age BETWEEN 8 AND 11 WHEN 'TTF/TTG' THEN child_age BETWEEN 12 AND 13 ELSE false END) THEN RAISE EXCEPTION 'Âge incompatible avec le groupe'; END IF;
 home:=CASE grp WHEN 'BBZ' THEN 'BABIES' WHEN 'SK1' THEN 'SK1' WHEN 'TTF/TTG' THEN 'TOPTEENS' ELSE home END;
 IF grp='SK2/CK' AND home IS NOT NULL AND home NOT IN ('SK2','CHAMPIONS') THEN RAISE EXCEPTION 'Section invalide'; END IF;
 IF EXISTS(SELECT 1 FROM public.children c WHERE lower(btrim(c.first_name))=lower(create_child.first_name)) AND coalesce((p_values->>'confirm_homonym')::boolean,false) IS NOT TRUE THEN RAISE EXCEPTION 'Homonyme : confirme la création d’une fiche distincte'; END IF;
 details:=nullif(btrim(coalesce(p_values->>'allergy_details','')),'');instructions:=nullif(btrim(coalesce(p_values->>'allergy_instructions','')),'');
 IF allergy='yes' THEN
  IF jsonb_typeof(p_values->'allergens') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Allergènes obligatoires'; END IF;
  SELECT array_agg(value ORDER BY value) INTO allergens FROM jsonb_array_elements_text(p_values->'allergens') value;
  IF coalesce(cardinality(allergens),0) NOT BETWEEN 1 AND 8 OR EXISTS(SELECT 1 FROM unnest(allergens) a WHERE a IS NULL OR char_length(btrim(a)) NOT BETWEEN 1 AND 40) OR char_length(coalesce(details,''))>300 OR char_length(coalesce(instructions,''))>300 THEN RAISE EXCEPTION 'Fiche allergie invalide'; END IF;
 END IF;
 INSERT INTO public.children(id,first_name,last_name,sex,group_code,home_section,birth_date,declared_age,first_visit_date,allergy_status)
 VALUES(p_id,first_name,last_name,sex,grp,home,birth,child_age,visit_date,CASE WHEN allergy='yes' THEN 'unknown' ELSE allergy END);
 IF allergy='yes' THEN
  sec:=CASE WHEN grp='TTF/TTG' THEN CASE sex WHEN 'F' THEN 'TOPTEENS FILLES' ELSE 'TOPTEENS GARÇONS' END WHEN grp='SK2/CK' THEN coalesce(home,'SK2/CHAMPIONS') ELSE home END;
  INSERT INTO public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,details,created_by) VALUES(p_id,sec,p_id::text,first_name,allergens,instructions,details,me);
 END IF;
 INSERT INTO private.effectif_registry_changes(child_id,actor,reason,action,previous_values,new_values)
 SELECT p_id,me,'Création administrative sans présence','create','{}'::jsonb,to_jsonb(c)-'allergy_status' FROM public.children c WHERE c.id=p_id;
 result:=jsonb_build_object('id',p_id,'created',true);
 INSERT INTO private.effectif_submit_receipts(operation_id,actor,fingerprint,result) VALUES(p_id,me,fp,result);
 RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION public.effectif_admin_create_child(uuid,jsonb,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.effectif_admin_create_child(uuid,jsonb,bigint) TO authenticated;
