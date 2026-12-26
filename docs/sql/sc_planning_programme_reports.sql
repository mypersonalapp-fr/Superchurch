-- Preserve the actual teaching programme in the same private planning draft.
ALTER TABLE public.planning_imports ADD COLUMN programme_days jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE FUNCTION private.validate_planning_programme() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE entry jsonb; d date; seen date[]:=ARRAY[]::date[];
BEGIN
 IF jsonb_typeof(NEW.programme_days) IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.programme_days)>31 OR length(NEW.programme_days::text)>260000 THEN RAISE EXCEPTION 'Programme pédagogique invalide'; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(NEW.programme_days) LOOP
  IF jsonb_typeof(entry) IS DISTINCT FROM 'object' OR (entry-ARRAY['date','message','activity'])<>'{}'::jsonb
    OR jsonb_typeof(entry->'date') IS DISTINCT FROM 'string' OR jsonb_typeof(entry->'message') IS DISTINCT FROM 'string' OR jsonb_typeof(entry->'activity') IS DISTINCT FROM 'string'
    OR entry->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR char_length(entry->>'message')>4000 OR char_length(entry->>'activity')>4000 THEN RAISE EXCEPTION 'Jour du programme invalide'; END IF;
  d:=(entry->>'date')::date;
  IF d<NEW.month_start OR d>=(NEW.month_start+interval '1 month')::date OR d=ANY(seen) THEN RAISE EXCEPTION 'Date du programme hors mois ou dupliquée'; END IF;
  seen:=array_append(seen,d);
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.validate_planning_programme() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER planning_programme_validate BEFORE INSERT OR UPDATE OF programme_days,month_start ON public.planning_imports FOR EACH ROW EXECUTE FUNCTION private.validate_planning_programme();
-- Read only the programme of a currently published planning, not the draft, directory or notifications.
CREATE FUNCTION public.planning_programme(p_month date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE bid uuid; programme jsonb; verse text;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_member() OR NOT private.can_plan() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 SELECT i.id,i.programme_days INTO bid,programme FROM public.planning_services s JOIN public.planning_imports i ON i.id=s.import_id
 WHERE i.month_start=p_month AND s.service_date>=p_month AND s.service_date<(p_month+interval '1 month')::date ORDER BY s.published_at DESC,s.id LIMIT 1;
 IF bid IS NULL THEN RETURN jsonb_build_object('has_planning',false,'days','[]'::jsonb,'verse',NULL); END IF;
 SELECT text INTO verse FROM public.monthly_verses WHERE month_start=p_month;
 RETURN jsonb_build_object('has_planning',true,'days',coalesce(programme,'[]'::jsonb),'verse',verse);
END $$;
REVOKE ALL ON FUNCTION public.planning_programme(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.planning_programme(date) TO authenticated, service_role;

GRANT INSERT (programme_days) ON public.planning_imports TO authenticated;
