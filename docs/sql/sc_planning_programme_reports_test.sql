BEGIN;
DO $$ BEGIN IF has_function_privilege('anon','public.planning_programme(date)','EXECUTE') THEN RAISE EXCEPTION 'anonymous granted'; END IF; END $$;
INSERT INTO auth.users(id,email) VALUES('11111111-2222-4333-8444-555555555571','sc-programme-admin@example.invalid'),('11111111-2222-4333-8444-555555555572','sc-programme-mono@example.invalid');
INSERT INTO public.members(id,auth_user_id,first_name,group_code,role,active,is_admin) VALUES
('21111111-2222-4333-8444-555555555571','11111111-2222-4333-8444-555555555571','Test Programme Admin','Superchurch','Moniteur',true,true),
('21111111-2222-4333-8444-555555555572','11111111-2222-4333-8444-555555555572','Test Programme Mono','SK1','Moniteur',true,false);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555571',true);
DO $$ DECLARE a jsonb:='[{"member_id":"21111111-2222-4333-8444-555555555572","service_date":"2027-01-03","slot":"morning","group_code":"SK1","section":"SK1","teacher":true,"counter":false}]'::jsonb; BEGIN
 INSERT INTO public.planning_imports(month_start,assignments,programme_days) VALUES('2027-01-01',a,'[{"date":"2027-01-03","message":"Enseignement fictif","activity":"Activité fictive"}]');
 IF (public.planning_programme('2027-01-01')->>'has_planning')::boolean THEN RAISE EXCEPTION 'draft exposed'; END IF;
 BEGIN INSERT INTO public.planning_imports(month_start,assignments,programme_days) VALUES('2027-01-01',a,'[{"date":"2027-02-01","message":"Hors mois","activity":""}]');RAISE EXCEPTION 'foreign date accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM='foreign date accepted' THEN RAISE; END IF;END;
 BEGIN INSERT INTO public.planning_imports(month_start,assignments,programme_days) VALUES('2027-01-01',a,'[{"date":"2027-01-03","message":"Duplicata","activity":""},{"date":"2027-01-03","message":"Duplicata B","activity":""}]');RAISE EXCEPTION 'duplicate accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM='duplicate accepted' THEN RAISE; END IF;END;
END $$;
DO $$ DECLARE bid uuid; result jsonb; BEGIN SELECT id INTO bid FROM public.planning_imports WHERE created_by=auth.uid() AND month_start='2027-01-01' ORDER BY created_at DESC LIMIT 1; result:=public.publish_planning(bid,false); IF (result->>'services')::int<>1 THEN RAISE EXCEPTION 'publish failed'; END IF; END $$;
DO $$ DECLARE doc jsonb; BEGIN
 PERFORM public.set_monthly_verse('2027-01-01','Verset fictif');
 doc:=public.planning_programme('2027-01-01');
 IF NOT (doc->>'has_planning')::boolean OR doc->>'verse'<>'Verset fictif' OR doc->'days'->0->>'message'<>'Enseignement fictif' OR doc->'days'->0->>'activity'<>'Activité fictive' THEN RAISE EXCEPTION 'programme mismatch'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555572',true);
DO $$ BEGIN
 BEGIN PERFORM public.planning_programme('2027-01-01'); RAISE EXCEPTION 'ordinary access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','11111111-2222-4333-8444-555555555571',true);
DO $$ BEGIN
 PERFORM public.withdraw_planning_month('2027-01-01');
 IF (public.planning_programme('2027-01-01')->>'has_planning')::boolean OR jsonb_array_length(public.planning_programme('2027-01-01')->'days')<>0 THEN RAISE EXCEPTION 'withdraw programme remains'; END IF;
END $$;
ROLLBACK;
SELECT 'Programme: draft, published data, invalid days, scope, withdrawal, ACL verified' result;