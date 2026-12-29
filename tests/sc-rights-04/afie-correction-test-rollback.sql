-- Recette effectuée uniquement sur TEST. Toutes les modifications temporaires sont annulées.
DO $qa$
DECLARE a uuid; u uuid; af uuid; other record; result text; no_report uuid:=gen_random_uuid(); gen bigint; perm jsonb;
BEGIN
 SELECT id,auth_user_id INTO STRICT a,u FROM public.members WHERE is_admin AND auth_user_id IS NOT NULL;
 SELECT id INTO STRICT af FROM public.members WHERE lower(first_name)='afie' AND auth_user_id IS NULL;
 BEGIN
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 gen:=public.effectif_generation();
 IF NOT private.is_admin() THEN RAISE EXCEPTION 'TEST: admin identity not recognized'; END IF;
 BEGIN PERFORM public.effectif_correct_v3(no_report,'[]','RAS',NULL,'QA',gen_random_uuid(),NULL,gen); RAISE EXCEPTION 'TEST: report unexpectedly exists'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Bilan introuvable' THEN RAISE; END IF; END;
 UPDATE public.members SET auth_user_id=NULL WHERE id=a;
 UPDATE public.members SET auth_user_id=u WHERE id=af;
 IF private.department_position() IS DISTINCT FROM 'head' OR private.is_admin() THEN RAISE EXCEPTION 'TEST: head not recognized'; END IF;
 perm:=public.sc_my_permissions();
 IF NOT coalesce((perm->>'effectif_correction')::boolean,false) OR coalesce((perm->>'effectif_reset')::boolean,false) THEN RAISE EXCEPTION 'TEST: incorrect head capabilities'; END IF;
 BEGIN PERFORM public.effectif_correct_v3(no_report,'[]','RAS',NULL,'QA',gen_random_uuid(),NULL,gen); RAISE EXCEPTION 'TEST: report unexpectedly exists'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Bilan introuvable' THEN RAISE; END IF; END;
 BEGIN PERFORM private.correct_sunday_report(no_report,'[]','RAS',NULL,'QA'); RAISE EXCEPTION 'TEST: report unexpectedly exists'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Bilan introuvable' THEN RAISE; END IF; END;
 UPDATE public.members SET auth_user_id=NULL WHERE id=af;
 FOR other IN SELECT id,first_name FROM public.members WHERE active AND auth_user_id IS NULL AND (lower(first_name) IN ('abigaïl','abigail','gladys','andrea','fortunat','charlène','charlene') OR (role='Moniteur' AND id=(select id from public.members where role='Moniteur' and auth_user_id IS NULL and active limit 1))) LOOP
   UPDATE public.members SET auth_user_id=u WHERE id=other.id;
   BEGIN PERFORM public.effectif_correct_v3(no_report,'[]','RAS',NULL,'QA',gen_random_uuid(),NULL,gen); RAISE EXCEPTION 'TEST: unauthorized role accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Accès interdit' THEN RAISE; END IF; END;
   BEGIN PERFORM private.correct_sunday_report(no_report,'[]','RAS',NULL,'QA'); RAISE EXCEPTION 'TEST: unauthorized role accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Accès interdit' THEN RAISE; END IF; END;
   UPDATE public.members SET auth_user_id=NULL WHERE id=other.id;
 END LOOP;
 RAISE EXCEPTION USING ERRCODE='P7777', MESSAGE='rollback successful checks';
 EXCEPTION WHEN SQLSTATE 'P7777' THEN NULL;
 END;
 IF (SELECT auth_user_id FROM public.members WHERE id=a) IS DISTINCT FROM u OR (SELECT auth_user_id FROM public.members WHERE id=af) IS NOT NULL THEN RAISE EXCEPTION 'TEST: rollback failed'; END IF;
END $qa$;
