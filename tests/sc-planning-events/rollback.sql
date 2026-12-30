-- Run in TEST only, in the same transaction as the candidate migration.
DO $$
DECLARE admin_id uuid; uid uuid; mono uuid; other uuid; leader uuid; bid uuid; bad uuid; a jsonb; e jsonb; result jsonb; m date:='2029-01-01';
BEGIN
 IF has_function_privilege('anon','public.member_calendar_events(date)','EXECUTE') THEN RAISE EXCEPTION 'anonymous granted'; END IF;
 SELECT id,auth_user_id INTO admin_id,uid FROM public.members WHERE active AND is_admin AND auth_user_id IS NOT NULL LIMIT 1;
 SELECT id INTO mono FROM public.members WHERE active AND role='Moniteur' AND group_code='SK1' AND NOT is_admin AND auth_user_id IS NULL ORDER BY id LIMIT 1;
 SELECT id INTO other FROM public.members WHERE active AND role='Moniteur' AND group_code='BBZ' AND NOT is_admin AND auth_user_id IS NULL ORDER BY id LIMIT 1;
 SELECT id INTO leader FROM public.members WHERE active AND role='Responsable' AND group_code='SK1' AND auth_user_id IS NULL ORDER BY id LIMIT 1;
 IF uid IS NULL OR mono IS NULL OR other IS NULL OR leader IS NULL THEN RAISE EXCEPTION 'Test identities absent'; END IF;
 PERFORM set_config('request.jwt.claim.sub',uid::text,true);
 a:=jsonb_build_array(jsonb_build_object('service_date','2029-01-07','slot','morning','group_code','SK1','section','SK1','member_id',mono,'teacher',false,'counter',true));
 e:='[{"date":"2029-01-01","kind":"collective","title":"Collectif fictif","time":"","audience":"all","group_code":null,"slot":"afternoon"},{"date":"2029-01-02","kind":"meeting","title":"Plénière fictive","time":"19:00","audience":"all","group_code":null,"slot":""},{"date":"2029-01-03","kind":"meeting","title":"Responsables fictif","time":"20:30","audience":"leaders","group_code":null,"slot":""},{"date":"2029-01-04","kind":"meeting","title":"SK1 fictif","time":"18:30","audience":"group","group_code":"SK1","slot":""}]';
 INSERT INTO public.planning_imports(month_start,assignments,calendar_events,created_by) VALUES(m,a,e,uid) RETURNING id INTO bid;
 IF jsonb_array_length(public.member_calendar_events(m))<>0 THEN RAISE EXCEPTION 'draft leak'; END IF;
 INSERT INTO public.planning_imports(month_start,assignments,calendar_events,created_by) VALUES(m,a,'[{"date":"2029-01-01","kind":"meeting","title":"À confirmer","time":"","audience":"review","group_code":null,"slot":""}]',uid) RETURNING id INTO bad;
 BEGIN PERFORM public.planning_studio_publish(bad,false,null);RAISE EXCEPTION 'review published'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='review published' THEN RAISE;END IF; END;
 result:=public.planning_studio_publish(bid,false,null);
 IF (result->>'services')::int<>1 OR jsonb_array_length(public.member_calendar_events(m))<>4 OR jsonb_array_length(public.planning_studio_snapshot(m)->'calendar_events')<>4 THEN RAISE EXCEPTION 'publication mismatch';END IF;
 IF EXISTS(SELECT 1 FROM public.planning_services WHERE import_id=bid AND service_date='2029-01-01') THEN RAISE EXCEPTION 'fake attendance';END IF;
 UPDATE public.members SET auth_user_id=NULL WHERE id=admin_id; UPDATE public.members SET auth_user_id=uid WHERE id=mono;
 IF jsonb_array_length(public.member_calendar_events(m))<>3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(public.member_calendar_events(m)) x WHERE x->>'audience'='leaders') THEN RAISE EXCEPTION 'mono scope'; END IF;
 UPDATE public.members SET auth_user_id=NULL WHERE id=mono; UPDATE public.members SET auth_user_id=uid WHERE id=other;
 IF jsonb_array_length(public.member_calendar_events(m))<>2 THEN RAISE EXCEPTION 'other group scope'; END IF;
 UPDATE public.members SET auth_user_id=NULL WHERE id=other; UPDATE public.members SET auth_user_id=uid WHERE id=leader;
 IF jsonb_array_length(public.member_calendar_events(m))<>4 THEN RAISE EXCEPTION 'leader scope'; END IF;
 UPDATE public.members SET auth_user_id=NULL WHERE id=leader; UPDATE public.members SET auth_user_id=uid WHERE id=admin_id;
 PERFORM public.withdraw_planning_month(m);
 IF jsonb_array_length(public.member_calendar_events(m))<>0 THEN RAISE EXCEPTION 'withdraw failed'; END IF;
 RAISE NOTICE 'OK: draft hidden, unknown blocked, collective no attendance, all/team/leader scopes, withdrawal';
END $$;
