-- TEST uniquement. Identités temporaires et opérations fictives annulées.
BEGIN;
DO $qa$
DECLARE linked uuid; aid uuid; charl uuid; head uuid; deputy uuid; mono uuid; actor uuid; plan uuid; m date:=date '2099-01-01'; assignments jsonb;
BEGIN
 SELECT id,auth_user_id INTO aid,linked FROM public.members WHERE active AND is_admin AND auth_user_id IS NOT NULL LIMIT 1;
 SELECT id INTO charl FROM public.members WHERE active AND lower(first_name) IN ('charlene','charlène') LIMIT 1;
 SELECT member_id INTO head FROM private.department_officers WHERE position='head'; SELECT member_id INTO deputy FROM private.department_officers WHERE position='deputy';
 SELECT id INTO mono FROM public.members WHERE active AND role='Moniteur' AND group_code='SK1' AND NOT is_admin AND auth_user_id IS NULL ORDER BY id LIMIT 1;
 IF linked IS NULL OR charl IS NULL OR head IS NULL OR deputy IS NULL OR mono IS NULL THEN RAISE EXCEPTION 'Fixtures absentes'; END IF;
 IF EXISTS(SELECT 1 FROM public.planning_services WHERE service_date>=m AND service_date<m+interval '1 month') THEN RAISE EXCEPTION 'Mois de recette déjà utilisé'; END IF;
 PERFORM set_config('request.jwt.claim.sub',linked::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',linked::text,'role','authenticated')::text,true);
 assignments:=jsonb_build_array(jsonb_build_object('member_id',mono,'service_date','2099-01-04','slot','morning','group_code','SK1','section','SK1','teacher',true,'counter',true));
 FOREACH actor IN ARRAY ARRAY[charl,head,aid] LOOP
  UPDATE public.members SET auth_user_id=NULL WHERE auth_user_id=linked;
  UPDATE public.members SET auth_user_id=linked WHERE id=actor;
  IF NOT private.can_plan() OR NOT EXISTS(SELECT 1 FROM public.planning_import_directory()) THEN RAISE EXCEPTION 'Annuaire refusé'; END IF;
  PERFORM public.planning_availability();
  INSERT INTO public.planning_imports(month_start,created_by,assignments) VALUES(m,linked,assignments) RETURNING id INTO plan;
  PERFORM public.set_monthly_verse(m,'Verset de recette fictif');
  PERFORM public.publish_planning(plan,false);
  IF NOT EXISTS(SELECT 1 FROM public.planning_services WHERE import_id=plan) THEN RAISE EXCEPTION 'Publication impossible'; END IF;
  PERFORM public.withdraw_planning_month(m);
  IF EXISTS(SELECT 1 FROM public.planning_services WHERE import_id=plan) OR EXISTS(SELECT 1 FROM public.monthly_verses WHERE month_start=m) THEN RAISE EXCEPTION 'Retrait incomplet'; END IF;
 END LOOP;
 FOREACH actor IN ARRAY ARRAY[deputy,mono] LOOP
  UPDATE public.members SET auth_user_id=NULL WHERE auth_user_id=linked;
  UPDATE public.members SET auth_user_id=linked WHERE id=actor;
  IF private.can_plan() OR EXISTS(SELECT 1 FROM public.planning_import_directory()) THEN RAISE EXCEPTION 'Accès planning indu'; END IF;
  BEGIN INSERT INTO public.planning_imports(month_start,created_by,assignments) VALUES(m,linked,assignments);RAISE EXCEPTION 'Création indue';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Accès interdit' THEN RAISE;END IF;END;
  BEGIN PERFORM public.set_monthly_verse(m,'Interdit');RAISE EXCEPTION 'Verset indu';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Accès interdit' THEN RAISE;END IF;END;
 END LOOP;
END $qa$;
SELECT 'Charlène / Afie / Ashley admin : annuaire, brouillon, verset, publication, retrait ; Gladys / mono exclus' AS resultat;
ROLLBACK;