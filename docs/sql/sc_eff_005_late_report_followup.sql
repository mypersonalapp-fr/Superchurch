
CREATE TABLE private.effectif_late_actions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 service_date date NOT NULL, slot text NOT NULL CHECK(slot IN ('morning','afternoon')), section text NOT NULL,
 generation bigint NOT NULL, action text NOT NULL CHECK(action IN ('remind','reopen','admin_entry','submitted')),
 actor uuid NOT NULL, target uuid, reason text NOT NULL CHECK(char_length(reason) BETWEEN 1 AND 300),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz, report_id uuid
);
ALTER TABLE private.effectif_late_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.effectif_late_actions FROM PUBLIC, anon, authenticated;
CREATE INDEX effectif_late_actions_service ON private.effectif_late_actions(generation, service_date,slot,section,created_at DESC);
CREATE OR REPLACE FUNCTION private.effectif_late_allowed(p_date date,p_slot text,p_section text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND private.is_active_member() AND p_date+1 < (now() at time zone 'Europe/Paris')::date
 AND NOT EXISTS (SELECT 1 FROM public.sunday_reports r WHERE r.service_date=p_date AND r.slot=p_slot AND r.section=p_section AND NOT r.is_test)
 AND EXISTS (SELECT 1 FROM private.effectif_late_actions a
 WHERE a.generation=(SELECT generation FROM private.effectif_reset_state WHERE singleton)
 AND a.service_date=p_date AND a.slot=p_slot AND a.section=p_section AND a.expires_at>now()
 AND ((a.action='admin_entry' AND private.is_admin() AND a.actor=private.my_member())
 OR (a.action='reopen' AND a.target=private.my_member() AND EXISTS(SELECT 1 FROM public.planning_services s WHERE s.service_date=p_date AND s.slot=p_slot AND s.section=p_section AND s.counter AND s.member_id=a.target))))
$$;
REVOKE ALL ON FUNCTION private.effectif_late_allowed(date,text,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.effectif_late_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 WITH services AS (
 SELECT s.service_date,s.slot,s.section,min(s.group_code) group_code
 FROM public.planning_services s WHERE s.member_id IS NOT NULL AND s.service_date+1 < (now() at time zone 'Europe/Paris')::date
 GROUP BY s.service_date,s.slot,s.section
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('service_date',s.service_date,'slot',s.slot,'section',s.section,'group_code',s.group_code,'submitted',r.id IS NOT NULL,'submitted_at',r.submitted_at,
 'monitors',coalesce((SELECT jsonb_agg(jsonb_build_object('name',concat_ws(' ',m.first_name,m.last_name),'active',m.active) ORDER BY m.first_name) FROM public.planning_services x JOIN public.members m ON m.id=x.member_id WHERE x.service_date=s.service_date AND x.slot=s.slot AND x.section=s.section AND x.counter),'[]'::jsonb),
 'history',coalesce((SELECT jsonb_agg(jsonb_build_object('action',a.action,'reason',a.reason,'created_at',a.created_at,'expires_at',a.expires_at,'actor',concat_ws(' ',m.first_name,m.last_name)) ORDER BY a.created_at DESC) FROM private.effectif_late_actions a LEFT JOIN public.members m ON m.id=a.actor WHERE a.generation=(SELECT generation FROM private.effectif_reset_state WHERE singleton) AND a.service_date=s.service_date AND a.slot=s.slot AND a.section=s.section),'[]'::jsonb)
 ) ORDER BY s.service_date DESC,s.slot DESC,s.section),'[]'::jsonb) INTO result
 FROM services s LEFT JOIN public.sunday_reports r ON r.service_date=s.service_date AND r.slot=s.slot AND r.section=s.section AND NOT r.is_test
 WHERE r.id IS NULL OR EXISTS (SELECT 1 FROM private.effectif_late_actions a WHERE a.generation=(SELECT generation FROM private.effectif_reset_state WHERE singleton) AND a.service_date=s.service_date AND a.slot=s.slot AND a.section=s.section);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.effectif_late_list() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_late_list() TO authenticated;
CREATE OR REPLACE FUNCTION public.effectif_late_action(p_date date,p_slot text,p_section text,p_action text,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=private.my_member(); gen bigint; tgt uuid; expiry timestamptz; n int; reason text:=btrim(coalesce(p_reason,'')); created int:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_action NOT IN ('remind','reopen','admin_entry') OR p_action IS NULL OR char_length(reason) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'Action ou motif invalide'; END IF;
 PERFORM pg_advisory_xact_lock_shared(907314208::bigint);
 gen:=public.effectif_generation();
 PERFORM pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
 IF p_date IS NULL OR p_slot IS NULL OR p_section IS NULL OR p_date+1 >= (now() at time zone 'Europe/Paris')::date OR NOT EXISTS(SELECT 1 FROM public.planning_services s WHERE s.service_date=p_date AND s.slot=p_slot AND s.section=p_section AND s.member_id IS NOT NULL)
 OR EXISTS(SELECT 1 FROM public.sunday_reports r WHERE r.service_date=p_date AND r.slot=p_slot AND r.section=p_section AND NOT r.is_test) THEN RAISE EXCEPTION 'Aucun bilan manquant pour ce service'; END IF;
 IF p_action='admin_entry' THEN
  expiry:=now()+interval '24 hours';
  IF NOT EXISTS(SELECT 1 FROM private.effectif_late_actions a WHERE a.generation=gen AND a.service_date=p_date AND a.slot=p_slot AND a.section=p_section AND a.action=p_action AND a.actor=me AND a.expires_at>now()) THEN
   INSERT INTO private.effectif_late_actions(service_date,slot,section,generation,action,actor,reason,expires_at) VALUES(p_date,p_slot,p_section,gen,p_action,me,reason,expiry);
   created:=1;
  END IF;
 ELSE
  FOR tgt IN SELECT DISTINCT s.member_id FROM public.planning_services s JOIN public.members m ON m.id=s.member_id AND m.active WHERE s.service_date=p_date AND s.slot=p_slot AND s.section=p_section AND s.counter LOOP
   IF NOT EXISTS(SELECT 1 FROM private.effectif_late_actions a WHERE a.generation=gen AND a.service_date=p_date AND a.slot=p_slot AND a.section=p_section AND a.action=p_action AND a.target=tgt AND (CASE WHEN p_action='reopen' THEN a.expires_at>now() ELSE a.created_at>now()-interval '24 hours' END)) THEN
    expiry:=CASE WHEN p_action='reopen' THEN now()+interval '24 hours' END;
    INSERT INTO private.effectif_late_actions(service_date,slot,section,generation,action,actor,target,reason,expires_at) VALUES(p_date,p_slot,p_section,gen,p_action,me,tgt,reason,expiry);
    INSERT INTO public.notifications(member_id,kind,title,body,service_date)
    VALUES(tgt,'info',CASE WHEN p_action='reopen' THEN 'Effectif rouvert pour 24 h' ELSE 'Effectif en retard' END,left('Service du '||to_char(p_date,'DD/MM/YYYY')||' · '||p_section||' · '||CASE WHEN p_slot='morning' THEN 'matin' ELSE 'après-midi' END||'. '||CASE WHEN p_action='reopen' THEN 'Tu peux transmettre le bilan pendant 24 h.' ELSE 'Merci de contacter la direction pour régulariser le bilan.' END,500),p_date);
    created:=created+1;
   END IF;
  END LOOP;
  IF NOT EXISTS(SELECT 1 FROM public.planning_services s JOIN public.members m ON m.id=s.member_id AND m.active WHERE s.service_date=p_date AND s.slot=p_slot AND s.section=p_section AND s.counter) THEN RAISE EXCEPTION 'Aucun moniteur actif désigné'; END IF;
 END IF;
 RETURN jsonb_build_object('created',created);
END $$;
REVOKE ALL ON FUNCTION public.effectif_late_action(date,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_late_action(date,text,text,text,text) TO authenticated;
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
    if today > p_date+1 AND NOT private.effectif_late_allowed(p_date,p_slot,p_section) then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lendemain soir'; end if;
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
grp:=private.effectif_writable_group(p_date,p_slot,p_section);
if grp is null then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or (p_date+1<(now() at time zone 'Europe/Paris')::date AND NOT private.effectif_late_allowed(p_date,p_slot,p_section)) then raise exception 'Date hors délai'; end if;
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'group_code',c.group_code,'home_section',c.home_section,'first_visit_date',c.first_visit_date,'can_mark_first_visit',(c.first_visit_date is null or c.first_visit_date=p_date) and not exists(select 1 from public.child_attendance aa where aa.child_id=c.id and aa.present),'allergy_status',c.allergy_status,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where private.effectif_child_in_section(c.group_code,c.home_section,c.sex,grp,p_section) and (c.archived_at is null or a.child_id is not null);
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
if private.effectif_writable_group(p_date,p_slot,p_section) is null OR private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,private.effectif_writable_group(p_date,p_slot,p_section),p_section) IS NOT TRUE then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or (p_date+1<(now() at time zone 'Europe/Paris')::date AND NOT private.effectif_late_allowed(p_date,p_slot,p_section)) then raise exception 'Date hors délai'; end if;
if coalesce(cardinality(p_allergens),0) not between 1 and 8 or exists(select 1 from unnest(p_allergens) a where a is null or length(trim(a)) not between 1 and 40) or length(coalesce(p_instructions,''))>300 then raise exception 'Fiche invalide'; end if;
insert into public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,created_by) values(ch.id,p_section,ch.id::text,ch.first_name,p_allergens,nullif(trim(p_instructions),''),me)
on conflict(child_id) where child_id is not null do update set allergens=excluded.allergens,instructions=excluded.instructions,updated_at=now(),created_by=me;
end $function$;
CREATE OR REPLACE FUNCTION public.effectif_duties()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
WITH own AS (
 SELECT to_jsonb(d)||jsonb_build_object('can_edit',d.can_edit OR private.effectif_late_allowed(d.service_date,d.slot,d.section),'revision',coalesce(r.updated_at,r.submitted_at)) AS data
 FROM private.counter_duties_v2() d LEFT JOIN public.sunday_reports r ON r.id=d.report_id WHERE private.is_active_member()
), other AS (
 SELECT DISTINCT jsonb_build_object('service_date',s.service_date,'slot',s.slot,'section',s.section,'group_code',s.group_code,'submitted',r.id IS NOT NULL,'can_edit',private.is_admin() AND r.id IS NULL AND (s.service_date BETWEEN (now() at time zone 'Europe/Paris')::date-1 AND (now() at time zone 'Europe/Paris')::date OR private.effectif_late_allowed(s.service_date,s.slot,s.section)),'read_only',NOT private.is_admin() OR r.id IS NOT NULL,'revision',coalesce(r.updated_at,r.submitted_at),'admin_override',private.is_admin()) AS data
 FROM public.planning_services s LEFT JOIN public.sunday_reports r ON r.service_date=s.service_date AND r.slot=s.slot AND r.section=s.section AND NOT r.is_test
 WHERE (public.effectif_can_select_group() OR private.is_admin()) AND (NOT private.is_admin() OR (s.member_id IS NOT NULL AND s.group_code IN ('BBZ','SK1','SK2/CK','TTF/TTG'))) AND (s.service_date BETWEEN (now() at time zone 'Europe/Paris')::date-8 AND (now() at time zone 'Europe/Paris')::date+21 OR private.effectif_late_allowed(s.service_date,s.slot,s.section))
 AND NOT EXISTS (SELECT 1 FROM own o WHERE o.data->>'service_date'=s.service_date::text AND o.data->>'slot'=s.slot AND o.data->>'section'=s.section)
)
SELECT coalesce(jsonb_agg(data ORDER BY data->>'service_date',data->>'slot',data->>'section'),'[]'::jsonb) FROM (SELECT data FROM own UNION ALL SELECT data FROM other UNION ALL SELECT DISTINCT jsonb_build_object('service_date',s.service_date,'slot',s.slot,'section',s.section,'group_code',s.group_code,'submitted',false,'can_edit',true,'read_only',false,'revision',null,'reopened',true) FROM public.planning_services s WHERE s.member_id=private.my_member() AND s.counter AND private.effectif_late_allowed(s.service_date,s.slot,s.section) AND NOT EXISTS(SELECT 1 FROM own o WHERE o.data->>'service_date'=s.service_date::text AND o.data->>'slot'=s.slot AND o.data->>'section'=s.section) AND NOT EXISTS(SELECT 1 FROM other o WHERE o.data->>'service_date'=s.service_date::text AND o.data->>'slot'=s.slot AND o.data->>'section'=s.section)) q
$function$;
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
 IF p_date+1 < (now() at time zone 'Europe/Paris')::date THEN
 INSERT INTO private.effectif_late_actions(service_date,slot,section,generation,action,actor,reason,report_id) VALUES(p_date,p_slot,p_section,p_generation,'submitted',me,'Bilan régularisé',(response->>'id')::uuid);
 END IF;
 INSERT INTO private.effectif_submit_receipts(operation_id,actor,fingerprint,result) VALUES(p_operation_id,me,fp,response);
 RETURN response;
END $function$;