-- SC-PLN-COMMON: explicit planning permissions, and a lossless authorized published snapshot.
-- Test on a synthetic fixture before applying to the official project.
BEGIN;
CREATE OR REPLACE FUNCTION private.can_plan() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT private.is_active_member() AND
  (private.is_admin() OR EXISTS (
    SELECT 1 FROM public.members m WHERE m.auth_user_id=auth.uid() AND m.active AND m.can_plan
  )) $$;
CREATE OR REPLACE FUNCTION private.planning_import_directory()
RETURNS TABLE(id uuid,first_name text,last_name text,group_code text,role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT m.id,m.first_name,m.last_name,m.group_code,m.role FROM public.members m
WHERE auth.uid() IS NOT NULL AND private.can_plan() AND m.active AND m.role IN ('Responsable','Moniteur','Aide') $$;
CREATE OR REPLACE FUNCTION private.planning_studio_snapshot(p_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE assignments jsonb; programme jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT COALESCE(private.can_plan(),false) THEN
   RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501';
 END IF;
 IF p_month IS NULL OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
   'service_date',s.service_date,'slot',s.slot,'group_code',s.group_code,'section',s.section,
   'member_id',s.member_id,'first_name',m.first_name,'role',m.role,'teacher',s.teacher,
   'counter',s.counter,'training_name',s.training_name) ORDER BY s.service_date,s.slot,s.section,s.id),'[]'::jsonb)
 INTO assignments FROM public.planning_services s LEFT JOIN public.members m ON m.id=s.member_id
 WHERE s.service_date>=p_month AND s.service_date<p_month+interval '1 month';
 programme:=public.member_published_programme(p_month);
 RETURN jsonb_build_object('assignments',assignments,'programme_days',COALESCE(programme->'days','[]'::jsonb),'verse',programme->'verse');
END $$;
CREATE OR REPLACE FUNCTION public.planning_studio_snapshot(p_month date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT private.planning_studio_snapshot(p_month) $$;
REVOKE ALL ON FUNCTION private.planning_studio_snapshot(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.planning_studio_snapshot(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.planning_studio_snapshot(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.planning_studio_snapshot(date) TO authenticated;
ALTER POLICY planning_archive_insert ON storage.objects
WITH CHECK (bucket_id='planning-archive' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text AND private.can_plan());
ALTER POLICY planning_archive_read ON storage.objects
USING (bucket_id='planning-archive' AND private.can_plan());
-- Published imports are never presented as deletable drafts, even if an old status remained 'draft'.
CREATE OR REPLACE FUNCTION private.planning_studio_drafts() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$ BEGIN
 IF auth.uid() IS NULL OR NOT COALESCE(private.can_plan(),false) THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',d.id,'month_start',d.month_start,'created_at',d.created_at) ORDER BY d.month_start DESC,d.created_at DESC),'[]'::jsonb) FROM public.planning_imports d WHERE d.status='draft' AND NOT EXISTS(SELECT 1 FROM public.planning_services s WHERE s.import_id=d.id));
END $$;
CREATE OR REPLACE FUNCTION public.planning_studio_drafts() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT private.planning_studio_drafts() $$;
REVOKE ALL ON FUNCTION private.planning_studio_drafts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.planning_studio_drafts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.planning_studio_drafts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.planning_studio_drafts() TO authenticated;
COMMIT;
