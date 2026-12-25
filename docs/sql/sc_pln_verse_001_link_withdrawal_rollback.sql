-- Annulation du changement de comportement (ne recrée pas les versets supprimés volontairement).
CREATE OR REPLACE FUNCTION public.withdraw_planning_month(p_month date) RETURNS integer LANGUAGE sql SET search_path='' AS $function$ SELECT private.withdraw_planning_month(p_month) $function$;
DROP FUNCTION public.current_published_verse();
