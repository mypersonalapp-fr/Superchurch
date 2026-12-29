begin;
CREATE OR REPLACE FUNCTION public.effectif_stats_overview(p_from date, p_to date, p_group text, p_section text, p_slot text, p_sex text, p_new text, p_presence text, p_period text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR private.effectif_can_manage() IS NOT TRUE THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>3660 OR p_period NOT IN ('day','month','year') THEN RAISE EXCEPTION 'Filtres invalides'; END IF;
 WITH rows AS MATERIALIZED (SELECT * FROM private.effectif_report_rows(p_from,p_to,p_group,p_section,p_slot,p_sex,p_new,p_presence)),
 summary AS (SELECT jsonb_build_object('attendance',count(*) FILTER(WHERE present),'unique_children',count(DISTINCT child_id) FILTER(WHERE present),'girls',count(*) FILTER(WHERE present AND kid->>'s'='F'),'boys',count(*) FILTER(WHERE present AND kid->>'s'='G'),'new_children',count(*) FILTER(WHERE present AND is_new),'absences',count(*) FILTER(WHERE NOT present),'unknown_identity',count(*) FILTER(WHERE child_id IS NULL),'unknown_slot',count(*) FILTER(WHERE slot IS NULL)) v FROM rows),
 trends AS (SELECT date_trunc(p_period,service_date::timestamp)::date period,count(*) FILTER(WHERE present) attendance,count(DISTINCT child_id) FILTER(WHERE present) unique_children FROM rows GROUP BY 1)
 SELECT v||jsonb_build_object('trend',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY period) FROM trends t),'[]'::jsonb)) INTO result FROM summary;
 RETURN result;
END $function$
;
revoke all on function public.effectif_stats_overview(date,date,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.effectif_stats_overview(date,date,text,text,text,text,text,text,text) to authenticated;
commit;
