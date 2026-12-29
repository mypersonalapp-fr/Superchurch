-- Rollback of SC-PLN-RIGHTS-02 for the TEST baseline audited on 29 Dec.
-- Restore previous frontend commit first or immediately after removing RPC.
BEGIN;
UPDATE public.members SET can_plan=false
WHERE active AND lower(translate(first_name,'éèêë','eeee')) IN ('afie','charlene');
CREATE OR REPLACE FUNCTION private.can_plan()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$SELECT private.is_active_member() AND (
  private.is_admin() OR coalesce(private.department_position() IN ('head','deputy'),false)
  OR EXISTS(SELECT 1 FROM public.members m WHERE m.auth_user_id=auth.uid() AND m.active AND m.can_plan))$$;
CREATE OR REPLACE FUNCTION private.can_see_absence(p_member uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$SELECT private.is_active_member() AND (
  private.is_admin() OR private.can_plan()
  OR EXISTS(SELECT 1 FROM public.members me WHERE me.auth_user_id=auth.uid() AND me.active AND me.id=p_member)
  OR EXISTS(SELECT 1 FROM public.members me JOIN public.members t ON t.id=p_member
             WHERE me.auth_user_id=auth.uid() AND me.active AND me.role='Responsable' AND me.group_code=t.group_code))$$;
CREATE OR REPLACE FUNCTION private.absence_recipients(p_group text,p_exclude uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$SELECT m.id FROM public.members m WHERE m.active AND m.auth_user_id IS NOT NULL AND m.id<>p_exclude
AND (m.is_admin OR m.can_plan OR m.notify_absences OR EXISTS(SELECT 1 FROM private.department_officers o WHERE o.member_id=m.id) OR (m.role='Responsable' AND m.group_code=p_group))$$;
DROP FUNCTION IF EXISTS public.planning_availability();
DROP FUNCTION IF EXISTS private.planning_availability();
COMMIT;
