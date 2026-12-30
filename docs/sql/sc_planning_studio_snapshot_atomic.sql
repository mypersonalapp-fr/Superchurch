-- Appliqué en production 30/12/2026 ; TEST même snapshot et publication atomique, annuaire Formation déjà pris en charge.
CREATE OR REPLACE FUNCTION private.planning_studio_snapshot(p_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE assignments jsonb; programme jsonb; verse text;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_plan() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('service_date',s.service_date,'slot',s.slot,'group_code',s.group_code,'section',s.section,'member_id',s.member_id,'first_name',m.first_name,'last_name',m.last_name,'role',m.role,'teacher',s.teacher,'counter',s.counter,'training_name',s.training_name) ORDER BY s.service_date,s.slot,s.section,s.id),'[]'::jsonb)
 INTO assignments FROM public.planning_services s LEFT JOIN public.planning_imports i ON i.id=s.import_id LEFT JOIN public.members m ON m.id=s.member_id
 WHERE i.month_start=p_month OR (s.import_id IS NULL AND s.service_date>=p_month AND s.service_date<(p_month+interval '1 month')::date);
 SELECT i.programme_days INTO programme FROM public.planning_services s JOIN public.planning_imports i ON i.id=s.import_id WHERE i.month_start=p_month ORDER BY s.published_at DESC,s.id LIMIT 1;
 SELECT text INTO verse FROM public.monthly_verses WHERE month_start=p_month;
 RETURN jsonb_build_object('assignments',assignments,'programme_days',coalesce(programme,'[]'::jsonb),'verse',verse);
END $$;
CREATE OR REPLACE FUNCTION public.planning_studio_snapshot(p_month date) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $$ SELECT private.planning_studio_snapshot(p_month) $$;
REVOKE ALL ON FUNCTION private.planning_studio_snapshot(date),public.planning_studio_snapshot(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.planning_studio_snapshot(date),public.planning_studio_snapshot(date) TO authenticated;
CREATE OR REPLACE FUNCTION private.planning_import_directory()
 RETURNS TABLE(id uuid, first_name text, last_name text, group_code text, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select m.id,m.first_name,m.last_name,m.group_code,m.role from public.members m where auth.uid() is not null and private.is_active_member() and private.can_plan() and m.active and m.role in ('Responsable','Moniteur','Aide','Formation')
$function$;
CREATE OR REPLACE FUNCTION private.planning_studio_publish(p_import uuid,p_replace boolean DEFAULT false,p_verse text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE m date; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_plan() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF char_length(btrim(coalesce(p_verse,'')))>400 THEN RAISE EXCEPTION '400 caractères maximum'; END IF;
 SELECT month_start INTO m FROM public.planning_imports WHERE id=p_import;
 IF NOT FOUND THEN RAISE EXCEPTION 'Brouillon introuvable'; END IF;
 result:=private.publish_planning(p_import,p_replace);
 IF p_verse IS NOT NULL THEN PERFORM private.set_monthly_verse(m,p_verse); END IF;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.planning_studio_publish(p_import uuid,p_replace boolean DEFAULT false,p_verse text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SET search_path TO '' AS $$ SELECT private.planning_studio_publish(p_import,p_replace,p_verse) $$;
REVOKE ALL ON FUNCTION private.planning_studio_publish(uuid,boolean,text),public.planning_studio_publish(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.planning_studio_publish(uuid,boolean,text),public.planning_studio_publish(uuid,boolean,text) TO authenticated;