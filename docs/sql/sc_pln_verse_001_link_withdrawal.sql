-- SC-PLN-VERSE-001 : le verset publié suit le planning publié.
-- Installation uniquement ; aucun versement de données existantes n'est modifié.
CREATE OR REPLACE FUNCTION public.withdraw_planning_month(p_month date)
RETURNS integer LANGUAGE plpgsql SET search_path='' AS $function$
DECLARE n integer;
BEGIN
  n:=private.withdraw_planning_month(p_month);
  PERFORM private.set_monthly_verse(p_month,NULL);
  RETURN n;
END
$function$;
-- Le verset peut être préparé à l'avance par une personne autorisée,
-- mais le tableau de bord ne l'affiche que si le mois est réellement publié.
CREATE OR REPLACE FUNCTION public.current_published_verse()
RETURNS text LANGUAGE sql STABLE SET search_path='' AS $function$
 SELECT v.text FROM public.monthly_verses v
 WHERE v.month_start=date_trunc('month',now() AT TIME ZONE 'Europe/Paris')::date
   AND auth.uid() IS NOT NULL AND private.is_active_member()
   AND EXISTS(SELECT 1 FROM private.planning_month(v.month_start))
$function$;
REVOKE ALL ON FUNCTION public.current_published_verse() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.current_published_verse() TO authenticated;
