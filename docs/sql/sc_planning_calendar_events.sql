-- Keep meetings and collective services with the planning import, not as invented attendance assignments.
ALTER TABLE public.planning_imports ADD COLUMN IF NOT EXISTS calendar_events jsonb NOT NULL DEFAULT '[]'::jsonb;
GRANT INSERT(calendar_events) ON public.planning_imports TO authenticated;
CREATE OR REPLACE FUNCTION private.validate_planning_events() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE e jsonb; d date;
BEGIN
 IF jsonb_typeof(NEW.calendar_events) IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.calendar_events)>200 OR length(NEW.calendar_events::text)>100000 THEN RAISE EXCEPTION 'Événements du planning invalides'; END IF;
 FOR e IN SELECT value FROM jsonb_array_elements(NEW.calendar_events) LOOP
  IF jsonb_typeof(e) IS DISTINCT FROM 'object' OR (e-ARRAY['date','kind','title','time','audience','group_code','slot'])<>'{}'::jsonb OR coalesce(e->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(e->>'kind','') NOT IN ('meeting','collective') OR coalesce(e->>'audience','') NOT IN ('all','leaders','group','review') OR char_length(btrim(coalesce(e->>'title',''))) NOT BETWEEN 1 AND 500 OR (coalesce(e->>'time','')<>'' AND e->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') OR coalesce(e->>'slot','') NOT IN ('','morning','afternoon') OR (e->>'audience'='group' AND coalesce(e->>'group_code','') NOT IN ('BBZ','SK1','SK2/CK','TTF/TTG')) OR (e->>'audience'<>'group' AND coalesce(e->>'group_code','')<>'') THEN RAISE EXCEPTION 'Événement du planning invalide'; END IF;
  d:=(e->>'date')::date;
  IF d<NEW.month_start OR d>=NEW.month_start+interval '1 month' THEN RAISE EXCEPTION 'Événement hors du mois'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS planning_events_validate ON public.planning_imports;
CREATE TRIGGER planning_events_validate BEFORE INSERT OR UPDATE OF calendar_events,month_start ON public.planning_imports FOR EACH ROW EXECUTE FUNCTION private.validate_planning_events();
REVOKE ALL ON FUNCTION private.validate_planning_events() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.member_calendar_events(p_month date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE me public.members%rowtype; ev jsonb; direction boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(private.is_active_member(),false) THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 SELECT * INTO me FROM public.members WHERE auth_user_id=auth.uid() AND active;
 direction:=private.is_admin() OR coalesce(private.department_position()='head',false);
 SELECT i.calendar_events INTO ev FROM public.planning_services s JOIN public.planning_imports i ON i.id=s.import_id WHERE i.month_start=p_month AND s.published_at IS NOT NULL AND s.service_date>=p_month AND s.service_date<p_month+interval '1 month' ORDER BY s.published_at DESC,s.id LIMIT 1;
 RETURN coalesce((SELECT jsonb_agg(e ORDER BY e->>'date',e->>'time',e->>'slot',e->>'title') FROM jsonb_array_elements(coalesce(ev,'[]'::jsonb)) e WHERE e->>'audience'='all' OR e->>'audience'='leaders' AND (direction OR me.role='Responsable') OR e->>'audience'='group' AND (direction OR me.group_code=e->>'group_code')),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.member_calendar_events(p_month date) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.member_calendar_events(p_month) $$;
REVOKE ALL ON FUNCTION private.member_calendar_events(date),public.member_calendar_events(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.member_calendar_events(date),public.member_calendar_events(date) TO authenticated;
-- Keep unresolved meetings private; regular publication must not silently discard or broadcast them.
CREATE OR REPLACE FUNCTION private.planning_event_publish_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.planning_imports i CROSS JOIN LATERAL jsonb_array_elements(i.calendar_events) e WHERE i.id=NEW.import_id AND e->>'audience'='review') THEN RAISE EXCEPTION 'Choisis les destinataires des réunions avant de publier'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS planning_event_publish_guard ON public.planning_services;
CREATE TRIGGER planning_event_publish_guard BEFORE INSERT ON public.planning_services FOR EACH ROW EXECUTE FUNCTION private.planning_event_publish_guard();
REVOKE ALL ON FUNCTION private.planning_event_publish_guard() FROM PUBLIC,anon,authenticated;
-- Planner snapshot gets unfiltered event rows because can_plan is checked first.
CREATE OR REPLACE FUNCTION private.planning_studio_snapshot(p_month date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE assignments jsonb; programme jsonb; events jsonb; verse text;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_plan() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('service_date',s.service_date,'slot',s.slot,'group_code',s.group_code,'section',s.section,'member_id',s.member_id,'first_name',m.first_name,'last_name',m.last_name,'role',m.role,'teacher',s.teacher,'counter',s.counter,'training_name',s.training_name) ORDER BY s.service_date,s.slot,s.section,s.id),'[]'::jsonb) INTO assignments FROM public.planning_services s LEFT JOIN public.planning_imports i ON i.id=s.import_id LEFT JOIN public.members m ON m.id=s.member_id WHERE i.month_start=p_month OR (s.import_id IS NULL AND s.service_date>=p_month AND s.service_date<(p_month+interval '1 month')::date);
 SELECT i.programme_days,i.calendar_events INTO programme,events FROM public.planning_services s JOIN public.planning_imports i ON i.id=s.import_id WHERE i.month_start=p_month ORDER BY s.published_at DESC,s.id LIMIT 1;
 SELECT text INTO verse FROM public.monthly_verses WHERE month_start=p_month;
 RETURN jsonb_build_object('assignments',assignments,'programme_days',coalesce(programme,'[]'::jsonb),'calendar_events',coalesce(events,'[]'::jsonb),'verse',verse);
END $$;
