REVOKE INSERT (programme_days) ON public.planning_imports FROM authenticated;
DROP FUNCTION public.planning_programme(date);
DROP TRIGGER planning_programme_validate ON public.planning_imports;
DROP FUNCTION private.validate_planning_programme();
-- Column deliberately retained to avoid deleting recorded teaching content.
