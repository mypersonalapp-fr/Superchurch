BEGIN;
DO $$ BEGIN
 IF (SELECT count(*) FROM private.effectif_managers)<>2 THEN RAISE EXCEPTION 'Delegates not exactly two'; END IF;
 IF has_table_privilege('authenticated','private.effectif_managers','SELECT') OR has_table_privilege('authenticated','private.effectif_managers','INSERT') OR has_table_privilege('authenticated','private.effectif_managers','UPDATE') OR has_function_privilege('anon','public.effectif_can_manage()','EXECUTE') THEN RAISE EXCEPTION 'delegation ACL'; END IF;
END $$;
INSERT INTO auth.users(id,email) VALUES
('11111111-2222-4333-8444-555555555561','sc-manager-one@example.invalid'),
('11111111-2222-4333-8444-555555555562','sc-manager-two@example.invalid'),
('11111111-2222-4333-8444-555555555563','sc-select-only@example.invalid'),
('11111111-2222-4333-8444-555555555564','sc-counter@example.invalid'),
('11111111-2222-4333-8444-555555555565','sc-inactive@example.invalid');
INSERT INTO public.members(id,auth_user_id,first_name,group_code,role,active,is_admin,can_select_effectif_group) VALUES
('21111111-2222-4333-8444-555555555561','11111111-2222-4333-8444-555555555561','Test Gestion 1','BBZ','Moniteur',true,false,true),
('21111111-2222-4333-8444-555555555562','11111111-2222-4333-8444-555555555562','Test Gestion 2','SK1','Moniteur',true,false,true),
('21111111-2222-4333-8444-555555555563','11111111-2222-4333-8444-555555555563','Test Sélection','BBZ','Moniteur',true,false,true),
('21111111-2222-4333-8444-555555555564','11111111-2222-4333-8444-555555555564','Test Compteur','SK1','Moniteur',true,false,false),
('21111111-2222-4333-8444-555555555565','11111111-2222-4333-8444-555555555565','Test Inactif','SK1','Moniteur',false,false,true);
INSERT INTO private.effectif_managers(member_id) VALUES ('21111111-2222-4333-8444-555555555561'),('21111111-2222-4333-8444-555555555562'),('21111111-2222-4333-8444-555555555565');
INSERT INTO public.planning_services(service_date,slot,section,group_code,member_id,counter,published_by) VALUES
('2026-12-20','afternoon','BABIES/SK1','BBZ','21111111-2222-4333-8444-555555555564',true,'11111111-2222-4333-8444-555555555561'),
('2026-12-06','morning','SK1','SK1','21111111-2222-4333-8444-555555555564',true,'11111111-2222-4333-8444-555555555561'),
('2026-12-25','morning','SK1','SK1','21111111-2222-4333-8444-555555555564',true,'11111111-2222-4333-8444-555555555561'),
('2027-01-03','morning','SK1','SK1','21111111-2222-4333-8444-555555555564',true,'11111111-2222-4333-8444-555555555561');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555561',true);
DO $$ DECLARE result jsonb; second jsonb; kids jsonb; BEGIN
 IF NOT public.effectif_can_manage() OR NOT public.effectif_can_select_group() OR private.is_admin() THEN RAISE EXCEPTION 'manager rights'; END IF;
 IF jsonb_array_length(public.effectif_late_list())<>2 THEN RAISE EXCEPTION 'late list'; END IF;
 BEGIN PERFORM public.effectif_registry('2026-12-20','afternoon','BABIES/SK1'); RAISE EXCEPTION 'unopened registry allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='unopened registry allowed' THEN RAISE; END IF; END;
 IF (public.effectif_late_action('2026-12-20','afternoon','BABIES/SK1','admin_entry','Fixture contrôlée')->>'created')::int<>1 THEN RAISE EXCEPTION 'entry'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.effectif_duties()) d WHERE d->>'service_date'='2026-12-20' AND d->>'section'='BABIES/SK1' AND d->>'can_edit'='true') THEN RAISE EXCEPTION 'late duty'; END IF;
 PERFORM public.effectif_registry('2026-12-20','afternoon','BABIES/SK1');
 PERFORM public.effectif_registry('2026-12-25','morning','SK1');
 BEGIN PERFORM public.effectif_registry('2027-01-03','morning','SK1'); RAISE EXCEPTION 'future allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='future allowed' THEN RAISE; END IF; END;
 kids:='[{"n":"Fictif A","s":"F","present":true,"new":true,"client_id":"31111111-2222-4333-8444-555555555561","declared_age":5,"group_code":"BBZ","allergy_status":"unknown"},{"n":"Fictif B","s":"G","present":true,"new":true,"client_id":"31111111-2222-4333-8444-555555555562","declared_age":6,"group_code":"SK1","allergy_status":"unknown"}]'::jsonb;
 result:=public.effectif_submit_v3('2026-12-20','afternoon','BABIES/SK1',kids,'RAS',null,'41111111-2222-4333-8444-555555555561',null,public.effectif_generation());
 second:=public.effectif_submit_v3('2026-12-20','afternoon','BABIES/SK1',kids,'RAS',null,'41111111-2222-4333-8444-555555555561',null,public.effectif_generation());
 IF result IS DISTINCT FROM second OR (result->>'present')::int<>2 THEN RAISE EXCEPTION 'idempotence'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.effectif_late_list()) d WHERE d->>'section'='BABIES/SK1' AND d->>'submitted'='true') THEN RAISE EXCEPTION 'not resolved'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.sunday_reports WHERE id=(result->>'id')::uuid) THEN RAISE EXCEPTION 'report access'; END IF;
 BEGIN PERFORM public.effectif_reset_preview('all'); RAISE EXCEPTION 'reset allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='reset allowed' THEN RAISE; END IF; END;
 BEGIN PERFORM public.effectif_admin_medical_export('2026-12-01','2026-12-31',NULL,NULL); RAISE EXCEPTION 'medical export allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='medical export allowed' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555562',true);
DO $$ BEGIN
 IF NOT public.effectif_can_manage() THEN RAISE EXCEPTION 'second manager'; END IF;
 IF (public.effectif_late_action('2026-12-06','morning','SK1','remind','Fixture')->>'created')::int<>1 OR (public.effectif_late_action('2026-12-06','morning','SK1','remind','Fixture')->>'created')::int<>0 THEN RAISE EXCEPTION 'remind dedupe'; END IF;
 IF (public.effectif_late_action('2026-12-06','morning','SK1','reopen','Fixture')->>'created')::int<>1 THEN RAISE EXCEPTION 'reopen'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555563',true);
DO $$ BEGIN
 IF public.effectif_can_manage() OR NOT public.effectif_can_select_group() THEN RAISE EXCEPTION 'select-only conflated'; END IF;
 BEGIN PERFORM public.effectif_late_list(); RAISE EXCEPTION 'ordinary late list allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.effectif_late_action('2026-12-06','morning','SK1','admin_entry','Fixture'); RAISE EXCEPTION 'ordinary action allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.effectif_registry('2026-12-25','morning','SK1'); RAISE EXCEPTION 'other service registry allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='other service registry allowed' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555564',true);
DO $$ BEGIN
 IF public.effectif_can_manage() OR public.effectif_can_select_group() THEN RAISE EXCEPTION 'ordinary privileges'; END IF;
 PERFORM public.effectif_registry('2026-12-06','morning','SK1');
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555565',true);
DO $$ BEGIN
 IF public.effectif_can_manage() THEN RAISE EXCEPTION 'inactive manager allowed'; END IF;
 BEGIN PERFORM public.effectif_late_list(); RAISE EXCEPTION 'inactive list allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.sunday_reports WHERE service_date='2026-12-20' AND section='BABIES/SK1')<>1 OR (SELECT count(*) FROM public.child_attendance WHERE service_date='2026-12-20')<>2 OR (SELECT count(*) FROM public.children WHERE id IN ('31111111-2222-4333-8444-555555555561','31111111-2222-4333-8444-555555555562'))<>2 THEN RAISE EXCEPTION 'duplicates'; END IF;
END $$;
ROLLBACK;
SELECT 'SC-EFF-008: contrôles de délégation, sécurité, régularisation et idempotence réussis' AS result;