-- SC-PLN-RIGHTS-02 — approved role matrix, TEST only until separate production approval.
-- No auth identities are created, linked or altered. Existing member flags only.
BEGIN;
DO $$
DECLARE n_afie integer; n_charlene integer;
BEGIN
 SELECT count(*) INTO n_afie FROM public.members WHERE active AND lower(translate(first_name,'éèêë','eeee'))='afie';
 SELECT count(*) INTO n_charlene FROM public.members WHERE active AND lower(translate(first_name,'éèêë','eeee'))='charlene';
 IF n_afie<>1 OR n_charlene<>1 THEN RAISE EXCEPTION 'Les deux fiches planning doivent être identifiées sans ambiguïté'; END IF;
 IF EXISTS (SELECT 1 FROM public.members WHERE active AND can_plan AND NOT is_admin AND lower(translate(first_name,'éèêë','eeee')) NOT IN ('afie','charlene')) THEN
  RAISE EXCEPTION 'Un droit planning supplémentaire existe : audit nécessaire avant application';
 END IF;
 UPDATE public.members SET can_plan=true WHERE active AND lower(translate(first_name,'éèêë','eeee')) IN ('afie','charlene');
END $$;

CREATE OR REPLACE FUNCTION private.can_plan()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT private.is_active_member() AND (
  private.is_admin() OR coalesce(private.department_position()='head',false)
  OR EXISTS (SELECT 1 FROM public.members m WHERE m.auth_user_id=auth.uid() AND m.active AND m.can_plan)
 );
$$;

-- Planning availability is distinct from reading the full absence record.
CREATE OR REPLACE FUNCTION private.can_see_absence(p_member uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT private.is_active_member() AND (
  private.is_admin() OR coalesce(private.department_position()='head',false)
  OR EXISTS (SELECT 1 FROM public.members me WHERE me.auth_user_id=auth.uid() AND me.active AND me.id=p_member)
  OR EXISTS (SELECT 1 FROM public.members me JOIN public.members t ON t.id=p_member
             WHERE me.auth_user_id=auth.uid() AND me.active AND me.role='Responsable' AND me.group_code=t.group_code)
 );
$$;

-- Do not notify a planning-only profile merely because it can build a schedule.
-- Keep existing separately authorized recipients, including explicit flags and group responsibilities.
CREATE OR REPLACE FUNCTION private.absence_recipients(p_group text,p_exclude uuid)
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT m.id FROM public.members m
 WHERE m.active AND m.auth_user_id IS NOT NULL AND m.id<>p_exclude
 AND (m.is_admin OR m.notify_absences
      OR EXISTS (SELECT 1 FROM private.department_officers o WHERE o.member_id=m.id)
      OR (m.role='Responsable' AND m.group_code=p_group));
$$;

-- Deliberately limited dataset for scheduling, no cause/reason, name or contact.
CREATE OR REPLACE FUNCTION private.planning_availability()
RETURNS TABLE(member_id uuid,date_from date,date_to date,status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_plan() THEN
  RAISE EXCEPTION 'Accès planning interdit' USING ERRCODE='42501';
 END IF;
 RETURN QUERY SELECT a.member_id,a.date_from,a.date_to,a.status
 FROM public.absences a WHERE a.cancelled_at IS NULL
 ORDER BY a.date_from,a.member_id LIMIT 1000;
END $$;
CREATE OR REPLACE FUNCTION public.planning_availability()
RETURNS TABLE(member_id uuid,date_from date,date_to date,status text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT * FROM private.planning_availability(); $$;
REVOKE ALL ON FUNCTION private.planning_availability() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.planning_availability() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.planning_availability() TO authenticated;
GRANT EXECUTE ON FUNCTION public.planning_availability() TO authenticated;
COMMIT;
