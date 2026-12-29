-- SC-EFF-RIGHTS-03 : strict three-person confidential scope, group aggregate and reminders.
BEGIN;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.members WHERE active AND role='Responsable' AND lower(first_name)='afie')<>1 OR
    (SELECT count(*) FROM public.members WHERE active AND role='Responsable' AND lower(first_name)='gladys')<>1 OR
    (SELECT count(*) FROM public.members WHERE active AND lower(first_name) IN ('abigail','abigaïl'))<>1
 THEN RAISE EXCEPTION 'Les profils demandés ne sont pas identifiables sans ambiguïté'; END IF;
 IF EXISTS(SELECT 1 FROM private.department_officers o JOIN public.members m ON m.id=o.member_id WHERE (o.position='head' AND lower(m.first_name)<>'afie') OR (o.position='deputy' AND lower(m.first_name)<>'gladys')) THEN RAISE EXCEPTION 'Attribution existante à vérifier'; END IF;
 IF EXISTS(SELECT 1 FROM private.effectif_managers e JOIN public.members m ON m.id=e.member_id WHERE lower(m.first_name) NOT IN ('afie','abigail','abigaïl')) THEN RAISE EXCEPTION 'Gestionnaire supplémentaire à vérifier'; END IF;
 INSERT INTO private.department_officers(position,member_id) SELECT CASE WHEN lower(first_name)='afie' THEN 'head' ELSE 'deputy' END,id FROM public.members WHERE active AND role='Responsable' AND lower(first_name) IN ('afie','gladys') ON CONFLICT DO NOTHING;
 INSERT INTO private.effectif_managers(member_id) SELECT id FROM public.members WHERE active AND lower(first_name) IN ('afie','abigail','abigaïl') ON CONFLICT DO NOTHING;
 UPDATE public.members SET can_select_effectif_group=true,can_view_stats=true,can_export=true WHERE active AND lower(first_name) IN ('afie','abigail','abigaïl');
END $$;

CREATE OR REPLACE FUNCTION private.report_recipients() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT m.id FROM public.members m WHERE m.active AND (m.is_admin OR m.role='Administrateur' OR EXISTS(SELECT 1 FROM private.effectif_managers e WHERE e.member_id=m.id))
$$;
CREATE OR REPLACE FUNCTION private.can_read_reports(p_group text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.effectif_can_manage()
$$;
CREATE OR REPLACE FUNCTION private.effectif_can_read_allergy(p_child uuid,p_section text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.effectif_can_manage()
$$;

-- An assigned monitor may still *record* an allergy at intake, but does not receive historical
-- records, names or medical details from another child's file. Full files stay with the three roles.
CREATE FUNCTION private.sc_group_effectif_scope(p_group text,p_section text,p_service_group text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN p_section='BABIES/SK1' THEN p_group IN ('BBZ','SK1') WHEN p_section IN ('SK2','CHAMPIONS','SK2/CHAMPIONS') THEN p_group='SK2/CK' WHEN p_section IN ('TOPTEENS','TOPTEENS FILLES','TOPTEENS GARÇONS','TOPTEENS FILLES/GARÇONS') THEN p_group='TTF/TTG' ELSE p_group=p_service_group END
$$;
CREATE FUNCTION private.sc_group_effectif_my_group() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT m.group_code FROM public.members m WHERE m.id=private.my_member() AND m.active AND m.role='Responsable' AND m.group_code IN ('BBZ','SK1','SK2/CK','TTF/TTG')
$$;
CREATE TABLE private.sc_group_effectif_reminders(
 service_date date NOT NULL,slot text NOT NULL,section text NOT NULL,group_code text NOT NULL,generation bigint NOT NULL,actor uuid NOT NULL REFERENCES public.members(id),
 first_at timestamptz NOT NULL DEFAULT now(),escalated_at timestamptz,settled_at timestamptz,
 PRIMARY KEY(service_date,slot,section,group_code,generation)
);
ALTER TABLE private.sc_group_effectif_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.sc_group_effectif_reminders FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.sc_group_effectif_list(p_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE g text:=private.sc_group_effectif_my_group(); first_day date; result jsonb;
BEGIN
 IF g IS NULL OR NOT private.is_active_member() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL OR p_month<>date_trunc('month',p_month)::date THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 first_day:=p_month;
 WITH svc AS (
 SELECT DISTINCT s.service_date,s.slot,s.section,s.group_code FROM public.planning_services s WHERE s.service_date>=first_day AND s.service_date<(first_day+interval '1 month')::date AND s.member_id IS NOT NULL AND private.sc_group_effectif_scope(g,s.section,s.group_code)
 UNION SELECT DISTINCT r.service_date,r.slot,r.section,r.group_code FROM public.sunday_reports r WHERE NOT r.is_test AND r.service_date>=first_day AND r.service_date<(first_day+interval '1 month')::date AND private.sc_group_effectif_scope(g,r.section,r.group_code)
 ), data AS (
 SELECT s.service_date,s.slot,s.section,
 r.id IS NOT NULL AS submitted,
 CASE WHEN r.id IS NULL THEN NULL WHEN s.section='BABIES/SK1' THEN (SELECT count(*) FROM jsonb_array_elements(coalesce(r.kids,'[]'::jsonb)) k WHERE k->>'group_code'=g AND coalesce((k->>'present')::boolean,true)) ELSE r.present_count END AS attendance,
 CASE WHEN r.id IS NULL THEN NULL WHEN s.section='BABIES/SK1' THEN (SELECT count(*) FROM jsonb_array_elements(coalesce(r.kids,'[]'::jsonb)) k WHERE k->>'group_code'=g AND k->>'s'='F' AND coalesce((k->>'present')::boolean,true)) ELSE r.girls END AS girls,
 CASE WHEN r.id IS NULL THEN NULL WHEN s.section='BABIES/SK1' THEN (SELECT count(*) FROM jsonb_array_elements(coalesce(r.kids,'[]'::jsonb)) k WHERE k->>'group_code'=g AND k->>'s'='G' AND coalesce((k->>'present')::boolean,true)) ELSE r.boys END AS boys,
 (r.id IS NOT NULL AND s.section='BABIES/SK1' AND (EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(r.kids,'[]'::jsonb)) k WHERE nullif(k->>'group_code','') IS NULL) OR r.present_count>(SELECT count(*) FROM jsonb_array_elements(coalesce(r.kids,'[]'::jsonb)) k WHERE coalesce((k->>'present')::boolean,true)))) AS incomplete_origin,
 (r.id IS NULL AND s.service_date+1<(now() AT TIME ZONE 'Europe/Paris')::date AND EXISTS(SELECT 1 FROM public.planning_services p JOIN public.members m ON m.id=p.member_id AND m.active WHERE p.service_date=s.service_date AND p.slot=s.slot AND p.section=s.section AND p.counter)) AS can_remind,
 a.first_at,a.escalated_at
 FROM svc s LEFT JOIN public.sunday_reports r ON r.service_date=s.service_date AND r.slot=s.slot AND r.section=s.section AND NOT r.is_test
 LEFT JOIN private.sc_group_effectif_reminders a ON a.service_date=s.service_date AND a.slot=s.slot AND a.section=s.section AND a.group_code=g AND a.generation=(SELECT generation FROM private.effectif_reset_state WHERE singleton)
 )
 SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY service_date DESC,slot,section),'[]'::jsonb) INTO result FROM (SELECT DISTINCT * FROM data) d;
 RETURN result;
END $$;
CREATE FUNCTION private.sc_group_effectif_remind(p_date date,p_slot text,p_section text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE g text:=private.sc_group_effectif_my_group(); gen bigint; n int;
BEGIN
 IF g IS NULL OR NOT private.is_active_member() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_date IS NULL OR p_slot NOT IN ('morning','afternoon') OR p_section IS NULL OR p_date+1>=(now() AT TIME ZONE 'Europe/Paris')::date THEN RAISE EXCEPTION 'Service pas encore en retard'; END IF;
 PERFORM pg_advisory_xact_lock_shared(907314208::bigint);
 gen:=public.effectif_generation();
 PERFORM pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
 IF NOT EXISTS(SELECT 1 FROM public.planning_services p JOIN public.members m ON m.id=p.member_id AND m.active WHERE p.service_date=p_date AND p.slot=p_slot AND p.section=p_section AND p.counter AND private.sc_group_effectif_scope(g,p.section,p.group_code))
 OR EXISTS(SELECT 1 FROM public.sunday_reports r WHERE r.service_date=p_date AND r.slot=p_slot AND r.section=p_section AND NOT r.is_test)
 THEN RAISE EXCEPTION 'Aucun effectif manquant dans ton groupe'; END IF;
 INSERT INTO private.sc_group_effectif_reminders(service_date,slot,section,group_code,generation,actor) VALUES(p_date,p_slot,p_section,g,gen,private.my_member()) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n=0 THEN RETURN jsonb_build_object('created',false); END IF;
 INSERT INTO public.notifications(member_id,kind,title,body,service_date)
 SELECT DISTINCT m.id,'info','Rappel effectif du groupe','Effectif du '||to_char(p_date,'DD/MM/YYYY')||' · '||p_section||' · '||CASE WHEN p_slot='morning' THEN 'matin' ELSE 'après-midi' END||'. Merci de transmettre le bilan. Sans transmission, la direction sera alertée dans 24 h.',p_date
 FROM public.members m LEFT JOIN private.department_officers o ON m.id=o.member_id
 WHERE m.active AND (m.is_admin OR m.role='Administrateur' OR o.position='head' OR EXISTS(SELECT 1 FROM public.planning_services p WHERE p.member_id=m.id AND p.service_date=p_date AND p.slot=p_slot AND p.section=p_section AND p.counter));
 RETURN jsonb_build_object('created',true);
END $$;

CREATE FUNCTION private.sc_group_effectif_escalate() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a private.sc_group_effectif_reminders; n int:=0;
BEGIN
 FOR a IN SELECT x.* FROM private.sc_group_effectif_reminders x WHERE x.settled_at IS NULL AND x.first_at<=now()-interval '24 hours' AND x.generation=(SELECT generation FROM private.effectif_reset_state WHERE singleton) ORDER BY x.first_at FOR UPDATE SKIP LOCKED LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(a.service_date::text||'|'||a.slot||'|'||a.section,0));
  IF NOT EXISTS(SELECT 1 FROM public.sunday_reports r WHERE r.service_date=a.service_date AND r.slot=a.slot AND r.section=a.section AND NOT r.is_test)
  AND EXISTS(SELECT 1 FROM public.planning_services p WHERE p.service_date=a.service_date AND p.slot=a.slot AND p.section=a.section AND p.counter AND p.member_id IS NOT NULL)
  AND NOT EXISTS(SELECT 1 FROM private.sc_group_effectif_reminders x WHERE x.service_date=a.service_date AND x.slot=a.slot AND x.section=a.section AND x.generation=a.generation AND x.escalated_at IS NOT NULL) THEN
   INSERT INTO public.notifications(member_id,kind,title,body,service_date)
   SELECT DISTINCT m.id,'info','Alerte : effectif toujours manquant','Le bilan du '||to_char(a.service_date,'DD/MM/YYYY')||' · '||a.section||' · '||CASE WHEN a.slot='morning' THEN 'matin' ELSE 'après-midi' END||' n’a pas été transmis 24 h après la relance. Contacte le moniteur ou régularise dans Effectif.',a.service_date
   FROM public.members m LEFT JOIN private.department_officers o ON o.member_id=m.id WHERE m.active AND (m.is_admin OR m.role='Administrateur' OR o.position='head');
   n:=n+1;
  END IF;
  UPDATE private.sc_group_effectif_reminders SET settled_at=now(),escalated_at=CASE WHEN NOT EXISTS(SELECT 1 FROM public.sunday_reports r WHERE r.service_date=a.service_date AND r.slot=a.slot AND r.section=a.section AND NOT r.is_test) AND EXISTS(SELECT 1 FROM public.planning_services p WHERE p.service_date=a.service_date AND p.slot=a.slot AND p.section=a.section AND p.counter AND p.member_id IS NOT NULL) THEN now() END WHERE service_date=a.service_date AND slot=a.slot AND section=a.section AND group_code=a.group_code AND generation=a.generation;
 END LOOP;
 RETURN n;
END $$;
CREATE FUNCTION public.sc_group_effectif_list(p_month date) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.sc_group_effectif_list(p_month) $$;
CREATE FUNCTION public.sc_group_effectif_remind(p_date date,p_slot text,p_section text) RETURNS jsonb LANGUAGE sql SET search_path='' AS $$ SELECT private.sc_group_effectif_remind(p_date,p_slot,p_section) $$;
REVOKE ALL ON FUNCTION private.sc_group_effectif_my_group(),private.sc_group_effectif_scope(text,text,text),private.sc_group_effectif_escalate() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.sc_group_effectif_list(date),private.sc_group_effectif_remind(date,text,text),public.sc_group_effectif_list(date),public.sc_group_effectif_remind(date,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.sc_group_effectif_list(date),private.sc_group_effectif_remind(date,text,text),public.sc_group_effectif_list(date),public.sc_group_effectif_remind(date,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.effectif_admin_child_history(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.effectif_can_manage() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 RETURN jsonb_build_object('attendance', coalesce((SELECT jsonb_agg(jsonb_build_object('date',a.service_date,'slot',a.slot,'group',a.group_code,'present',a.present) ORDER BY a.service_date DESC,a.slot) FROM public.child_attendance a WHERE a.child_id=p_id),'[]'::jsonb),
 'changes',coalesce((SELECT jsonb_agg(jsonb_build_object('date',c.changed_at,'actor',m.first_name,'reason',c.reason,'action',c.action,'before',c.previous_values,'after',c.new_values) ORDER BY c.changed_at DESC) FROM private.effectif_registry_changes c LEFT JOIN public.members m ON m.id=c.actor WHERE c.child_id=p_id),'[]'::jsonb));
END $function$;
CREATE OR REPLACE FUNCTION public.effectif_admin_export(p_from date, p_to date, p_group text DEFAULT NULL::text, p_slot text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or (p_slot is not null and p_slot not in ('morning','afternoon')) then raise exception 'Filtres invalides (366 jours maximum)'; end if;
select coalesce(jsonb_agg(jsonb_build_object('service_date',r.service_date,'slot',r.slot,'section',r.section,'kids',coalesce((select jsonb_agg(jsonb_build_object('n',k.value->>'n','last_name',k.value->>'last_name','declared_age',k.value->'declared_age','birth_date',k.value->>'birth_date','s',k.value->>'s','present',k.value->'present','new',k.value->'new','first_visit_date',c.first_visit_date)) from jsonb_array_elements(r.kids) k left join public.children c on c.id::text=k.value->>'child_id'),'[]'::jsonb)) order by r.service_date,r.slot,r.section),'[]'::jsonb) into result from public.sunday_reports r where not r.is_test and r.service_date between p_from and p_to and (p_group is null or r.group_code=p_group) and (p_slot is null or r.slot=p_slot);
return result;
end $function$;
CREATE OR REPLACE FUNCTION public.effectif_admin_export_v2(p_from date, p_to date, p_group text, p_section text, p_slot text, p_sex text, p_new text, p_presence text, p_medical boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF NOT private.effectif_can_manage() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>366 THEN RAISE EXCEPTION 'Période invalide (366 jours maximum)'; END IF;
 WITH rows AS (SELECT f.*,jsonb_build_object('n',f.kid->>'n','last_name',f.kid->>'last_name','declared_age',f.kid->'declared_age','birth_date',f.kid->>'birth_date','s',f.kid->>'s','group_code',f.group_code,'present',f.present,'new',f.is_new,'first_visit_date',coalesce(f.kid->>'first_visit_date',c.first_visit_date::text)) ||
 CASE WHEN p_medical THEN jsonb_build_object('allergy_status',coalesce(c.allergy_status,'unknown'),'allergens',al.allergens,'details',al.details,'instructions',al.instructions) ELSE '{}'::jsonb END AS export_kid
 FROM private.effectif_report_rows(p_from,p_to,p_group,p_section,p_slot,p_sex,p_new,p_presence) f
 LEFT JOIN public.children c ON c.id::text=f.child_id
 LEFT JOIN public.child_allergies al ON p_medical AND al.child_id=c.id),
 reports AS (SELECT service_date,slot,section,jsonb_agg(export_kid ORDER BY export_kid->>'n') kids FROM rows GROUP BY service_date,slot,section)
 SELECT coalesce(jsonb_agg(to_jsonb(reports) ORDER BY service_date,slot,section),'[]'::jsonb) INTO result FROM reports;
 RETURN result;
END $function$;
CREATE OR REPLACE FUNCTION public.effectif_admin_medical_export(p_from date, p_to date, p_group text DEFAULT NULL::text, p_slot text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or (p_slot is not null and p_slot not in ('morning','afternoon')) then raise exception 'Filtres invalides'; end if;
select coalesce(jsonb_agg(jsonb_build_object('service_date',r.service_date,'slot',r.slot,'section',r.section,'kids',coalesce((select jsonb_agg(jsonb_build_object('n',k.value->>'n','last_name',k.value->>'last_name','declared_age',k.value->'declared_age','birth_date',k.value->>'birth_date','s',k.value->>'s','present',k.value->'present','new',k.value->'new','first_visit_date',c.first_visit_date,'allergy_status',coalesce(c.allergy_status,'unknown'),'allergens',a.allergens,'instructions',a.instructions)) from jsonb_array_elements(r.kids) k left join public.children c on c.id::text=k.value->>'child_id' left join public.child_allergies a on a.child_id=c.id),'[]'::jsonb)) order by r.service_date,r.slot,r.section),'[]'::jsonb) into result from public.sunday_reports r where not r.is_test and r.service_date between p_from and p_to and (p_group is null or r.group_code=p_group) and (p_slot is null or r.slot=p_slot);
return result;
end $function$;
CREATE OR REPLACE FUNCTION public.effectif_admin_overview(p_from date, p_to date, p_group text, p_section text, p_slot text, p_sex text, p_new text, p_presence text, p_period text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF NOT private.effectif_can_manage() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>3660 OR p_period NOT IN ('day','month','year') THEN RAISE EXCEPTION 'Filtres invalides'; END IF;
 WITH rows AS MATERIALIZED (SELECT * FROM private.effectif_report_rows(p_from,p_to,p_group,p_section,p_slot,p_sex,p_new,p_presence)),
 summary AS (SELECT jsonb_build_object('attendance',count(*) FILTER(WHERE present),'unique_children',count(DISTINCT child_id) FILTER(WHERE present),'girls',count(*) FILTER(WHERE present AND kid->>'s'='F'),'boys',count(*) FILTER(WHERE present AND kid->>'s'='G'),'new_children',count(*) FILTER(WHERE present AND is_new),'absences',count(*) FILTER(WHERE NOT present),'unknown_identity',count(*) FILTER(WHERE child_id IS NULL),'unknown_slot',count(*) FILTER(WHERE slot IS NULL)) v FROM rows),
 trends AS (SELECT date_trunc(p_period,service_date::timestamp)::date period,count(*) FILTER(WHERE present) attendance,count(DISTINCT child_id) FILTER(WHERE present) unique_children FROM rows GROUP BY 1)
 SELECT v||jsonb_build_object('trend',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY period) FROM trends t),'[]'::jsonb)) INTO result FROM summary;
 RETURN result;
END $function$;
CREATE OR REPLACE FUNCTION public.effectif_admin_registry(p_group text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'archived_at',c.archived_at,'declared_age',c.declared_age,'first_name',c.first_name,'last_name',c.last_name,'sex',c.sex,'group_code',c.group_code,'home_section',c.home_section,'allergy_status',c.allergy_status,'birth_date',c.birth_date,'age',case when c.birth_date is not null then extract(year from age((now() at time zone 'Europe/Paris')::date,c.birth_date))::int else c.declared_age end,'first_visit_date',c.first_visit_date,'attendance_count',(select count(*) from public.child_attendance a where a.child_id=c.id and a.present),'last_attendance',(select max(a.service_date) from public.child_attendance a where a.child_id=c.id and a.present)) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c where p_group is null or c.group_code=p_group;
return result;
end $function$;
CREATE OR REPLACE FUNCTION public.effectif_admin_statistics(p_from date, p_to date, p_group text DEFAULT NULL::text, p_slot text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
if p_from is null or p_to is null or p_from>p_to or p_to-p_from>3660 or (p_slot is not null and p_slot not in ('morning','afternoon')) then raise exception 'Filtres invalides'; end if;
with a as (select a.*,c.sex,c.first_visit_date from public.child_attendance a join public.children c on c.id=a.child_id where a.service_date between p_from and p_to and (p_group is null or a.group_code=p_group) and (p_slot is null or a.slot=p_slot))
select jsonb_build_object('attendance',count(*) filter(where present),'unique_children',count(distinct child_id) filter(where present),'girls',count(*) filter(where present and sex='F'),'boys',count(*) filter(where present and sex='G'),'absences',count(*) filter(where not present),'new_children',count(distinct child_id) filter(where present and first_visit_date=service_date),'unknown_slot',count(*) filter(where slot is null)) into result from a;
return result;
end $function$;
CREATE OR REPLACE FUNCTION public.effectif_admin_trend(p_from date, p_to date, p_group text DEFAULT NULL::text, p_slot text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
if NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
if p_from is null or p_to is null or p_from>p_to or p_to-p_from>3660 or (p_slot is not null and p_slot not in ('morning','afternoon')) then raise exception 'Filtres invalides'; end if;
select coalesce(jsonb_agg(to_jsonb(t) order by t.period),'[]'::jsonb) into result from (select case when p_to-p_from>92 then date_trunc('month',a.service_date::timestamp)::date else a.service_date end as period,count(*) filter(where a.present) as attendance,count(distinct a.child_id) filter(where a.present) as unique_children,count(*) filter(where not a.present) as absences from public.child_attendance a where a.service_date between p_from and p_to and (p_group is null or a.group_code=p_group) and (p_slot is null or a.slot=p_slot) group by 1) t;
return result;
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
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'group_code',c.group_code,'home_section',c.home_section,'first_visit_date',c.first_visit_date,'can_mark_first_visit',(c.first_visit_date is null or c.first_visit_date=p_date) and not exists(select 1 from public.child_attendance aa where aa.child_id=c.id and aa.present),'allergy_status',CASE WHEN private.effectif_can_manage() THEN c.allergy_status ELSE NULL END,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where private.effectif_child_in_section(c.group_code,c.home_section,c.sex,grp,p_section) and (c.archived_at is null or a.child_id is not null);
return result;
end $function$;
ALTER POLICY effectif_history_read ON public.effectif_correction_history USING (public.effectif_can_manage());
REVOKE SELECT ON public.sunday_reports FROM anon;


-- Register disabled until the client and database are verified.
SELECT cron.alter_job(cron.schedule('sc-group-effectif-escalate','*/5 * * * *','select private.sc_group_effectif_escalate();'),active=>false);
NOTIFY pgrst,'reload schema';
COMMIT;
