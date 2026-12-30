-- TEST uniquement. Annulation intégrale des écritures fictives.
BEGIN;
DO $qa$
DECLARE linked uuid; aid uuid; c uuid; mono uuid; plan uuid; m date:=date '2027-01-01'; snapshot jsonb; ass jsonb;
BEGIN
 SELECT id,auth_user_id INTO aid,linked FROM public.members WHERE active AND is_admin AND auth_user_id IS NOT NULL LIMIT 1;
 SELECT id INTO c FROM public.members WHERE active AND lower(first_name) IN ('charlene','charlène') LIMIT 1;
 SELECT id INTO mono FROM public.members WHERE active AND role='Moniteur' AND group_code='SK1' AND NOT is_admin AND auth_user_id IS NULL ORDER BY id LIMIT 1;
 IF linked IS NULL OR c IS NULL OR mono IS NULL THEN RAISE EXCEPTION 'Fixtures absentes'; END IF;
 IF EXISTS(SELECT 1 FROM public.planning_services WHERE service_date>=m AND service_date<m+interval '1 month') THEN RAISE EXCEPTION 'Mois occupé'; END IF;
 UPDATE public.members SET auth_user_id=NULL WHERE id=aid;UPDATE public.members SET auth_user_id=linked WHERE id=c;
 PERFORM set_config('request.jwt.claim.sub',linked::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',linked::text,'role','authenticated')::text,true);
 ass:=jsonb_build_array(jsonb_build_object('member_id',mono,'service_date','2027-01-03','slot','morning','group_code','SK1','section','SK1','teacher',true,'counter',true));
 INSERT INTO public.planning_imports(month_start,created_by,assignments,programme_days) VALUES(m,linked,ass,jsonb_build_array(jsonb_build_object('date','2027-01-03','message','Message fictif','activity','Activité fictive'))) RETURNING id INTO plan;
 BEGIN PERFORM public.planning_studio_publish(plan,false,repeat('a',401));RAISE EXCEPTION 'Verset invalide accepté';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'400 caractères maximum' THEN RAISE;END IF;END;
 IF EXISTS(SELECT 1 FROM public.planning_services WHERE import_id=plan) THEN RAISE EXCEPTION 'Publication partielle'; END IF;
 PERFORM public.planning_studio_publish(plan,false,'Verset de recette fictif');
 snapshot:=public.planning_studio_snapshot(m);
 IF jsonb_array_length(snapshot->'assignments')<>1 OR snapshot->'assignments'->0->>'member_id'<>mono::text OR snapshot->'assignments'->0->>'counter'<>'true' OR snapshot->'assignments'->0->>'teacher'<>'true' OR snapshot->'programme_days'->0->>'message'<>'Message fictif' OR snapshot->>'verse'<>'Verset de recette fictif' THEN RAISE EXCEPTION 'Snapshot incomplet'; END IF;
 UPDATE public.members SET auth_user_id=NULL WHERE id=c; UPDATE public.members SET auth_user_id=linked WHERE id=mono;
 IF NOT EXISTS(SELECT 1 FROM public.planning_month(m) WHERE member_id=mono) THEN RAISE EXCEPTION 'Calendrier ne reçoit pas le planning'; END IF;
 IF public.member_published_programme(m)->'days'->0->>'message' IS DISTINCT FROM 'Message fictif' OR public.member_published_programme(m)->'days'->0->>'activity' IS DISTINCT FROM 'Activité fictive' THEN RAISE EXCEPTION 'Programme moniteur non transmis'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.effectif_duties()) d WHERE d->>'service_date'='2027-01-03' AND d->>'section'='SK1') THEN RAISE EXCEPTION 'Effectif attribué absent'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.notifications WHERE member_id=mono AND kind='planning_counter' AND service_date=date '2027-01-03') THEN RAISE EXCEPTION 'Notification effectif absente'; END IF;
 BEGIN PERFORM public.planning_studio_snapshot(m);RAISE EXCEPTION 'Mono surhabilité';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE public.members SET auth_user_id=NULL WHERE id=mono;UPDATE public.members SET auth_user_id=linked WHERE id=c;
 PERFORM public.withdraw_planning_month(m);
 IF jsonb_array_length(public.planning_studio_snapshot(m)->'assignments')<>0 OR EXISTS(SELECT 1 FROM public.monthly_verses WHERE month_start=m) THEN RAISE EXCEPTION 'Retrait incomplet';END IF;
END $qa$;
SELECT 'Brouillon, publication, snapshot complet, calendrier moniteur, confidentialité, retrait' AS resultat;
ROLLBACK;