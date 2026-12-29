-- SC-STUDIO-004. Same directory and editor for Ashley, Afie and Charlène.
BEGIN;
CREATE OR REPLACE FUNCTION private.planning_import_directory()
 RETURNS TABLE(id uuid,first_name text,last_name text,group_code text,role text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT m.id,m.first_name,m.last_name,m.group_code,m.role FROM public.members m WHERE auth.uid() IS NOT NULL AND private.can_plan() AND m.active AND m.role IN ('Responsable','Moniteur','Aide','Formation') ORDER BY m.first_name,m.last_name $$;
CREATE FUNCTION public.planning_editor_month(p_month date) RETURNS TABLE(service_date date,slot text,group_code text,section text,member_id uuid,teacher boolean,counter boolean,training_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_plan() THEN RAISE EXCEPTION 'Accès planning interdit' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL OR p_month<>date_trunc('month',p_month)::date THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 RETURN QUERY SELECT s.service_date,s.slot,s.group_code,s.section,s.member_id,s.teacher,s.counter,s.training_name FROM public.planning_services s WHERE s.service_date>=p_month AND s.service_date<(p_month+interval '1 month')::date ORDER BY s.service_date,s.slot,s.section,s.id;
END $$;
REVOKE ALL ON FUNCTION public.planning_editor_month(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.planning_editor_month(date) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
