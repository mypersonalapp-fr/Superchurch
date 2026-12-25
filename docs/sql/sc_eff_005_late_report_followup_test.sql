
BEGIN;
INSERT INTO auth.users(id,email) VALUES ('11111111-2222-4333-8444-555555555551','sc-late-admin@example.invalid'),('11111111-2222-4333-8444-555555555552','sc-late-mono@example.invalid'),('11111111-2222-4333-8444-555555555553','sc-late-other@example.invalid');
INSERT INTO public.members(id,auth_user_id,first_name,group_code,role,active,is_admin) VALUES
('21111111-2222-4333-8444-555555555551','11111111-2222-4333-8444-555555555551','Test Admin','Administration','Administrateur',true,true),
('21111111-2222-4333-8444-555555555552','11111111-2222-4333-8444-555555555552','Test Mono','SK1','Moniteur',true,false),
('21111111-2222-4333-8444-555555555553','11111111-2222-4333-8444-555555555553','Test Other','BBZ','Moniteur',true,false);
INSERT INTO public.planning_services(service_date,slot,section,group_code,member_id,counter,published_by) VALUES
('2026-12-06','morning','SK1','SK1','21111111-2222-4333-8444-555555555552',true,'11111111-2222-4333-8444-555555555551'),
('2026-12-20','afternoon','BABIES/SK1','BBZ','21111111-2222-4333-8444-555555555553',true,'11111111-2222-4333-8444-555555555551'),
('2027-01-03','morning','SK1','SK1','21111111-2222-4333-8444-555555555552',true,'11111111-2222-4333-8444-555555555551'),
('2026-12-20','morning','SK1','SK1','21111111-2222-4333-8444-555555555552',false,'11111111-2222-4333-8444-555555555551');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555551',true);
DO $$ BEGIN
 IF jsonb_array_length(public.effectif_late_list())<>3 THEN RAISE EXCEPTION 'list mismatch'; END IF;
 IF (public.effectif_late_action('2026-12-06','morning','SK1','reopen','Fixture') ->>'created')::int<>1 THEN RAISE EXCEPTION 'reopen'; END IF;
 IF (public.effectif_late_action('2026-12-06','morning','SK1','reopen','Fixture') ->>'created')::int<>0 THEN RAISE EXCEPTION 'duplicate'; END IF;
 IF (public.effectif_late_action('2026-12-06','morning','SK1','remind','Fixture') ->>'created')::int<>1 THEN RAISE EXCEPTION 'relance'; END IF;
 IF (public.effectif_late_action('2026-12-06','morning','SK1','remind','Fixture') ->>'created')::int<>0 THEN RAISE EXCEPTION 'duplicate relance'; END IF;
 BEGIN PERFORM public.effectif_late_action('2027-01-03','morning','SK1','admin_entry','Fixture'); RAISE EXCEPTION 'future allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='future allowed' THEN RAISE; END IF; END;
 BEGIN PERFORM public.effectif_late_action('2026-12-20','morning','SK1','reopen','Fixture'); RAISE EXCEPTION 'no counter allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='no counter allowed' THEN RAISE; END IF; END;
 IF (public.effectif_late_action('2026-12-20','morning','SK1','admin_entry','Fixture') ->>'created')::int<>1 THEN RAISE EXCEPTION 'admin entry'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.effectif_duties()) d WHERE d->>'service_date'='2026-12-20' AND d->>'section'='SK1' and d->>'can_edit'='true') THEN RAISE EXCEPTION 'admin duty missing'; END IF;
 PERFORM public.effectif_registry('2026-12-20','morning','SK1');
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555553',true);
DO $$ BEGIN
 BEGIN PERFORM public.effectif_late_list(); RAISE EXCEPTION 'ordinary list allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.effectif_late_action('2026-12-20','afternoon','BABIES/SK1','admin_entry','Fixture'); RAISE EXCEPTION 'ordinary action allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.effectif_registry('2026-12-20','afternoon','BABIES/SK1'); RAISE EXCEPTION 'unopened registry allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='unopened registry allowed' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555552',true);
DO $$ DECLARE result jsonb; second jsonb; BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.effectif_duties()) d WHERE d->>'service_date'='2026-12-06' and d->>'can_edit'='true') THEN RAISE EXCEPTION 'reopened old duty missing'; END IF;
 PERFORM public.effectif_registry('2026-12-06','morning','SK1');
 result:=public.effectif_submit_v3('2026-12-06','morning','SK1','[]','RAS',null,'31111111-2222-4333-8444-555555555551',null,public.effectif_generation());
 second:=public.effectif_submit_v3('2026-12-06','morning','SK1','[]','RAS',null,'31111111-2222-4333-8444-555555555551',null,public.effectif_generation());
 IF result IS DISTINCT FROM second THEN RAISE EXCEPTION 'retry mismatch'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555551',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.effectif_late_list()) d WHERE d->>'service_date'='2026-12-06' AND d->>'submitted'='true') THEN RAISE EXCEPTION 'resolved missing'; END IF;
 PERFORM public.effectif_submit_v3('2026-12-20','morning','SK1','[]','RAS',null,'31111111-2222-4333-8444-555555555552',null,public.effectif_generation());
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.effectif_late_list()) d WHERE d->>'service_date'='2026-12-20' AND d->>'section'='SK1' AND d->>'submitted'='true') THEN RAISE EXCEPTION 'admin resolved missing'; END IF;
END $$;
ROLLBACK;
SELECT 'Functional checks passed; rollback verified separately' as result;
