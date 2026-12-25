-- SC-EFF-008: gestion des effectifs distincte de l'administration générale.
CREATE TABLE private.effectif_managers(member_id uuid PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE);
ALTER TABLE private.effectif_managers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.effectif_managers FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.members WHERE active AND can_select_effectif_group AND lower(first_name)='afie')<>1
 OR (SELECT count(*) FROM public.members WHERE active AND can_select_effectif_group AND lower(first_name) IN ('abigail','abigaïl'))<>1 THEN RAISE EXCEPTION 'Les deux profils autorisés doivent être identifiés sans ambiguïté'; END IF;
 INSERT INTO private.effectif_managers(member_id) SELECT id FROM public.members WHERE active AND can_select_effectif_group AND lower(first_name) IN ('afie','abigail','abigaïl');
END $$;
CREATE FUNCTION private.effectif_can_manage() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT auth.uid() IS NOT NULL AND private.is_active_member() AND
 (private.is_admin() OR EXISTS(SELECT 1 FROM private.effectif_managers m WHERE m.member_id=private.my_member()))
$$;
REVOKE ALL ON FUNCTION private.effectif_can_manage() FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.effectif_can_manage() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT private.effectif_can_manage()
$$;
REVOKE ALL ON FUNCTION public.effectif_can_manage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.effectif_can_manage() TO authenticated, service_role;
CREATE OR REPLACE FUNCTION private.can_read_reports(p_group text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_active_member() and (private.effectif_can_manage() or exists (select 1 from private.report_recipients() r where r=private.my_member())) $function$;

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
    where s.service_date=new.service_date and s.slot=new.slot and (s.counter or private.effectif_can_manage()) and s.member_id is not null
    and c.group_code=new.group_code
    and private.effectif_child_in_section(new.group_code,c.home_section,c.sex,s.group_code,s.section)
  ) then raise exception 'Date exceptionnelle : aucune présence autorisée par le planning publié'; end if;
  return new;
end $function$;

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
  IF private.effectif_can_manage() AND new.author_id=private.my_member() AND private.effectif_writable_group(new.service_date,new.slot,new.section)=new.group_code THEN RETURN new; END IF;
  if not exists (
    select 1 from public.planning_services s where s.service_date=new.service_date
    and s.slot=new.slot and s.section=new.section and s.group_code=new.group_code
    and s.counter and s.member_id=new.author_id
  ) then raise exception 'Date exceptionnelle : aucun effectif attribué dans le planning publié'; end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.effectif_late_allowed(p_date date, p_slot text, p_section text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT auth.uid() IS NOT NULL AND private.is_active_member() AND p_date+1 < (now() at time zone 'Europe/Paris')::date
 AND NOT EXISTS (SELECT 1 FROM public.sunday_reports r WHERE r.service_date=p_date AND r.slot=p_slot AND r.section=p_section AND NOT r.is_test)
 AND EXISTS (SELECT 1 FROM private.effectif_late_actions a
 WHERE a.generation=(SELECT generation FROM private.effectif_reset_state WHERE singleton)
 AND a.service_date=p_date AND a.slot=p_slot AND a.section=p_section AND a.expires_at>now()
 AND ((a.action='admin_entry' AND private.effectif_can_manage() AND a.actor=private.my_member())
 OR (a.action='reopen' AND a.target=private.my_member() AND EXISTS(SELECT 1 FROM public.planning_services s WHERE s.service_date=p_date AND s.slot=p_slot AND s.section=p_section AND s.counter AND s.member_id=a.target))))
$function$;

CREATE OR REPLACE FUNCTION private.effectif_writable_group(p_date date, p_slot text, p_section text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT s.group_code FROM public.planning_services s
 WHERE auth.uid() IS NOT NULL AND private.is_active_member()
 AND s.service_date=p_date AND s.slot=p_slot AND s.section=p_section
 AND s.group_code IN ('BBZ','SK1','SK2/CK','TTF/TTG')
 AND ((s.counter AND s.member_id=private.my_member()) OR (private.effectif_can_manage() AND s.member_id IS NOT NULL))
 ORDER BY (s.counter AND s.member_id=private.my_member()) DESC,s.counter DESC,s.group_code,s.id LIMIT 1
$function$;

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
 SELECT DISTINCT jsonb_build_object('service_date',s.service_date,'slot',s.slot,'section',s.section,'group_code',s.group_code,'submitted',r.id IS NOT NULL,'can_edit',private.effectif_can_manage() AND r.id IS NULL AND (s.service_date BETWEEN (now() at time zone 'Europe/Paris')::date-1 AND (now() at time zone 'Europe/Paris')::date OR private.effectif_late_allowed(s.service_date,s.slot,s.section)),'read_only',NOT private.effectif_can_manage() OR r.id IS NOT NULL,'revision',coalesce(r.updated_at,r.submitted_at),'admin_override',private.effectif_can_manage()) AS data
 FROM public.planning_services s LEFT JOIN public.sunday_reports r ON r.service_date=s.service_date AND r.slot=s.slot AND r.section=s.section AND NOT r.is_test
 WHERE (public.effectif_can_select_group() OR private.effectif_can_manage()) AND (NOT private.effectif_can_manage() OR (s.member_id IS NOT NULL AND s.group_code IN ('BBZ','SK1','SK2/CK','TTF/TTG'))) AND (s.service_date BETWEEN (now() at time zone 'Europe/Paris')::date-8 AND (now() at time zone 'Europe/Paris')::date+21 OR private.effectif_late_allowed(s.service_date,s.slot,s.section))
 AND NOT EXISTS (SELECT 1 FROM own o WHERE o.data->>'service_date'=s.service_date::text AND o.data->>'slot'=s.slot AND o.data->>'section'=s.section)
)
SELECT coalesce(jsonb_agg(data ORDER BY data->>'service_date',data->>'slot',data->>'section'),'[]'::jsonb) FROM (SELECT data FROM own UNION ALL SELECT data FROM other UNION ALL SELECT DISTINCT jsonb_build_object('service_date',s.service_date,'slot',s.slot,'section',s.section,'group_code',s.group_code,'submitted',false,'can_edit',true,'read_only',false,'revision',null,'reopened',true) FROM public.planning_services s WHERE s.member_id=private.my_member() AND s.counter AND private.effectif_late_allowed(s.service_date,s.slot,s.section) AND NOT EXISTS(SELECT 1 FROM own o WHERE o.data->>'service_date'=s.service_date::text AND o.data->>'slot'=s.slot AND o.data->>'section'=s.section) AND NOT EXISTS(SELECT 1 FROM other o WHERE o.data->>'service_date'=s.service_date::text AND o.data->>'slot'=s.slot AND o.data->>'section'=s.section)) q
$function$;

CREATE OR REPLACE FUNCTION public.effectif_late_action(p_date date, p_slot text, p_section text, p_action text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me uuid:=private.my_member(); gen bigint; tgt uuid; expiry timestamptz; n int; reason text:=btrim(coalesce(p_reason,'')); created int:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_member() OR NOT private.effectif_can_manage() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.effectif_late_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_member() OR NOT private.effectif_can_manage() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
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
END $function$;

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
if not private.is_admin() and not (
  private.effectif_writable_group(p_date,p_slot,p_section) is not null
  and p_date<=(now() at time zone 'Europe/Paris')::date
  and (p_date+1>=(now() at time zone 'Europe/Paris')::date or private.effectif_late_allowed(p_date,p_slot,p_section))
  and exists(select 1 from public.children c where c.id=p_child_id and private.effectif_child_in_section(c.group_code,c.home_section,c.sex,private.effectif_writable_group(p_date,p_slot,p_section),p_section))
 ) then raise exception 'Service non autorisé'; end if;
perform 1 from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
if exists(select 1 from public.child_allergies where child_id=p_child_id) then raise exception 'Une fiche allergie existe : vérification administrative nécessaire avant changement de statut'; end if;
update public.children set allergy_status=p_status where id=p_child_id;
end $function$;
