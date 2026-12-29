BEGIN;
DROP FUNCTION IF EXISTS public.planning_studio_drafts();
DROP FUNCTION IF EXISTS private.planning_studio_drafts();
DROP FUNCTION IF EXISTS public.planning_studio_snapshot(date);
DROP FUNCTION IF EXISTS private.planning_studio_snapshot(date);
CREATE OR REPLACE FUNCTION private.can_plan() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT private.is_active_member() AND (private.is_admin() OR coalesce(private.department_position() IN ('head','deputy'),false) OR EXISTS (SELECT 1 FROM public.members m WHERE m.auth_user_id=auth.uid() AND m.active AND m.can_plan)) $$;
CREATE OR REPLACE FUNCTION private.planning_import_directory()
RETURNS TABLE(id uuid,first_name text,last_name text,group_code text,role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT m.id,m.first_name,m.last_name,m.group_code,m.role FROM public.members m WHERE auth.uid() IS NOT NULL AND private.is_active_member() AND (private.is_admin() OR private.department_position() IN ('head','deputy')) AND m.active AND m.role IN ('Responsable','Moniteur','Aide') $$;
ALTER POLICY planning_archive_insert ON storage.objects
WITH CHECK (bucket_id='planning-archive' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text AND private.is_active_member() AND (private.is_admin() OR COALESCE(private.department_position() IN ('head','deputy'),false)));
ALTER POLICY planning_archive_read ON storage.objects
USING (bucket_id='planning-archive' AND private.is_active_member() AND (private.is_admin() OR COALESCE(private.department_position() IN ('head','deputy'),false)));
COMMIT;
