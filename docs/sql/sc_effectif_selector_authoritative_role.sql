-- Appliqué en production le 30/12/2026, déjà présent en TEST.
CREATE OR REPLACE FUNCTION public.effectif_can_select_group()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ SELECT private.effectif_can_manage() $function$;
