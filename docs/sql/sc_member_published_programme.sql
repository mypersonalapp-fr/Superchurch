CREATE FUNCTION public.member_published_programme(p_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(private.is_active_member(),false) THEN
  RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501';
 END IF;
 IF p_month IS NULL OR extract(day FROM p_month)<>1 THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 WITH published AS (
  SELECT DISTINCT ON (s.service_date) s.service_date,i.programme_days
  FROM public.planning_services s JOIN public.planning_imports i ON i.id=s.import_id
  WHERE i.month_start=p_month AND s.service_date>=p_month AND s.service_date<p_month+interval '1 month'
  AND s.published_at IS NOT NULL
  ORDER BY s.service_date,s.published_at DESC,s.id
 )
 SELECT jsonb_build_object('has_planning',count(*)>0,
 'verse',CASE WHEN count(*)>0 THEN (SELECT v.text FROM public.monthly_verses v WHERE v.month_start=p_month) END,
 'days',coalesce(jsonb_agg(jsonb_build_object('date',p.service_date,'message',d->>'message','activity',d->>'activity') ORDER BY p.service_date),'[]'::jsonb))
 INTO result FROM published p LEFT JOIN LATERAL jsonb_array_elements(p.programme_days) d ON d->>'date'=to_char(p.service_date,'YYYY-MM-DD');
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.member_published_programme(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_published_programme(date) TO authenticated;
