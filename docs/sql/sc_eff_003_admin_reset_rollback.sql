-- Rollback of the feature, only if no reset has ever executed.
-- Do not remove the generation barrier after any successful reset.
DO $$ BEGIN
 IF (SELECT generation FROM private.effectif_reset_state WHERE singleton)<>0 OR EXISTS(SELECT 1 FROM private.effectif_reset_archive) THEN
  RAISE EXCEPTION 'A reset occurred: keep the generation barrier, archive, and audit; restore data only through a separately approved recovery procedure.';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.effectif_correct_v2(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text, p_operation_id uuid, p_expected_revision timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me uuid:=private.my_member(); rep public.sunday_reports%rowtype; actual timestamptz; response jsonb; fp text; receipt private.effectif_submit_receipts%rowtype;
BEGIN
 IF me IS NULL OR NOT private.is_active_member() OR NOT private.is_admin() OR p_operation_id IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO rep FROM public.sunday_reports WHERE id=p_id AND NOT is_test;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bilan introuvable'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_operation_id::text,1));
 PERFORM pg_advisory_xact_lock(hashtextextended(rep.service_date::text||'|'||rep.slot||'|'||rep.section,0));
 fp:=md5(jsonb_build_array('correction',p_id,p_kids,p_status,p_comment,p_reason,p_expected_revision)::text);
 SELECT * INTO receipt FROM private.effectif_submit_receipts WHERE operation_id=p_operation_id;
 IF FOUND THEN
   IF receipt.actor<>me OR receipt.fingerprint<>fp THEN RAISE EXCEPTION 'Identifiant d’opération réutilisé avec un contenu différent'; END IF;
   RETURN receipt.result;
 END IF;
 SELECT coalesce(updated_at,submitted_at) INTO actual FROM public.sunday_reports WHERE id=p_id FOR UPDATE;
 IF actual IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Le bilan a changé. Recharge avant correction.'; END IF;
 response:=private.correct_sunday_report(p_id,p_kids,p_status,p_comment,p_reason);
 INSERT INTO private.effectif_submit_receipts(operation_id,actor,fingerprint,result) VALUES(p_operation_id,me,fp,response);
 RETURN response;
END $function$
;
CREATE OR REPLACE FUNCTION public.effectif_submit_v2(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_operation_id uuid, p_expected_revision timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me uuid:=private.my_member(); receipt private.effectif_submit_receipts%rowtype; actual timestamptz; response jsonb; fp text;
BEGIN
 IF me IS NULL OR NOT private.is_active_member() OR p_operation_id IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.planning_services x WHERE x.member_id=me AND x.counter AND x.service_date=p_date AND x.slot=p_slot AND x.section=p_section) THEN RAISE EXCEPTION 'Service non autorisé'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_operation_id::text,1));
 PERFORM pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
 fp:=md5(jsonb_build_array(p_date,p_slot,p_section,p_kids,p_status,p_comment,p_expected_revision)::text);
 SELECT * INTO receipt FROM private.effectif_submit_receipts WHERE operation_id=p_operation_id;
 IF FOUND THEN
   IF receipt.actor<>me OR receipt.fingerprint<>fp THEN RAISE EXCEPTION 'Identifiant d’opération réutilisé avec un contenu différent'; END IF;
   RETURN receipt.result;
 END IF;
 SELECT coalesce(updated_at,submitted_at) INTO actual FROM public.sunday_reports WHERE service_date=p_date AND slot=p_slot AND section=p_section AND NOT is_test FOR UPDATE;
 IF actual IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Un bilan a changé sur un autre appareil. Recharge avant toute modification.'; END IF;
 response:=private.submit_sunday_report(p_date,p_slot,p_section,p_kids,p_status,p_comment,false);
 INSERT INTO private.effectif_submit_receipts(operation_id,actor,fingerprint,result) VALUES(p_operation_id,me,fp,response);
 RETURN response;
END $function$
;
DROP FUNCTION public.effectif_submit_v3(date,text,text,jsonb,text,text,uuid,timestamptz,bigint);
DROP FUNCTION public.effectif_correct_v3(uuid,jsonb,text,text,text,uuid,timestamptz,bigint);
DROP FUNCTION public.effectif_reset_execute(text,text,text,text,uuid);
DROP FUNCTION public.effectif_reset_preview(text);
DROP FUNCTION public.effectif_generation();
DROP FUNCTION private.effectif_reset_counts(jsonb);
DROP FUNCTION private.effectif_reset_snapshot(text);
SELECT cron.unschedule('sc-eff-reset-archive-expiry');
DROP TABLE private.effectif_reset_archive;
DROP TABLE private.effectif_reset_state;
