-- TEST uniquement. Les associations temporaires sont annulées.
BEGIN;
DO $qa$
DECLARE linked uuid; aid uuid; ab uuid; other uuid; fake uuid:='00000000-0000-4000-8000-000000000001'; v jsonb; gen bigint;
BEGIN
 SELECT id,auth_user_id INTO aid,linked FROM public.members WHERE active AND is_admin AND auth_user_id IS NOT NULL LIMIT 1;
 SELECT id INTO ab FROM public.members WHERE lower(first_name) LIKE 'abiga%' AND active LIMIT 1;
 SELECT id INTO other FROM public.members WHERE active AND role='Moniteur' AND supply_role IS NULL AND auth_user_id IS NULL AND id<>ab ORDER BY id LIMIT 1;
 IF linked IS NULL OR ab IS NULL OR other IS NULL THEN RAISE EXCEPTION 'Fixtures absentes'; END IF;
 UPDATE public.members SET auth_user_id=NULL WHERE id=aid; UPDATE public.members SET auth_user_id=linked WHERE id=ab;
 PERFORM set_config('request.jwt.claim.sub',linked::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',linked::text,'role','authenticated')::text,true);
 IF NOT public.effectif_can_manage() OR NOT public.effectif_can_select_group() OR NOT private.effectif_can_read_allergy(fake,'SK1') THEN RAISE EXCEPTION 'Droits effectif incomplets'; END IF;
 IF private.can_plan() OR private.is_admin() OR private.can_department_stats() OR private.supply_role() IS NOT NULL THEN RAISE EXCEPTION 'Droits excédentaires'; END IF;
 PERFORM public.effectif_admin_registry('SK1'); PERFORM public.effectif_admin_child_history(fake);
 PERFORM public.effectif_admin_overview(date '2099-01-01',date '2099-01-02',NULL,NULL,NULL,NULL,NULL,NULL,'day');
 PERFORM public.effectif_admin_export_v2(date '2099-01-01',date '2099-01-02',NULL,NULL,NULL,NULL,NULL,NULL,true);
 PERFORM public.effectif_late_list();
 BEGIN PERFORM public.effectif_late_action(date '2000-01-01','morning','SK1','admin_entry','Test'); RAISE EXCEPTION 'Service fictif accepté'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Aucun bilan manquant pour ce service' THEN RAISE; END IF; END;
 BEGIN PERFORM public.effectif_reset_preview('all'); RAISE EXCEPTION 'Réinitialisation autorisée'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.supply_folders(); RAISE EXCEPTION 'Matériel global autorisé'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Accès interdit' THEN RAISE; END IF; END;
 UPDATE public.members SET auth_user_id=NULL WHERE id=ab; UPDATE public.members SET auth_user_id=linked WHERE id=other;
 IF public.effectif_can_manage() OR public.effectif_can_select_group() OR private.effectif_can_read_allergy(fake,'SK1') THEN RAISE EXCEPTION 'Mono surhabilité'; END IF;
 BEGIN PERFORM public.effectif_admin_registry('SK1'); RAISE EXCEPTION 'Registre global mono'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Accès interdit' THEN RAISE; END IF; END;
END $qa$;
SELECT 'Abigaïl : effectifs globaux, sélection, allergies, historiques, export, régularisation ; admin et matériel exclus' AS resultat;
ROLLBACK;