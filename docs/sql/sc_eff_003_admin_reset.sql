-- SC-EFF-003 : administrative reset, transaction, audit, recoverable snapshot (7 days).
-- This migration does NOT reset anything.
CREATE TABLE private.effectif_reset_state (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), generation bigint NOT NULL DEFAULT 0);
INSERT INTO private.effectif_reset_state(singleton) VALUES(true);
CREATE TABLE private.effectif_reset_archive (
 id uuid PRIMARY KEY, actor uuid NOT NULL, scope text NOT NULL CHECK(scope IN ('attendance','all')),
 reason text NOT NULL, fingerprint text NOT NULL, counts jsonb NOT NULL,
 generation bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days', snapshot jsonb
);
ALTER TABLE private.effectif_reset_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.effectif_reset_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.effectif_reset_state,private.effectif_reset_archive FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.effectif_reset_snapshot(p_scope text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object(
 'reports',coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.sunday_reports t),'[]'::jsonb),
 'attendance',coalesce((select jsonb_agg(to_jsonb(t) order by t.child_id,t.service_date,t.slot,t.group_code) from public.child_attendance t),'[]'::jsonb),
 'corrections',coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.effectif_correction_history t),'[]'::jsonb),
 'receipts',coalesce((select jsonb_agg(to_jsonb(t) order by t.operation_id) from private.effectif_submit_receipts t),'[]'::jsonb),
 'notifications',coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.notifications t where kind='bilan_received'),'[]'::jsonb),
 'children',case when p_scope='all' then coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.children t),'[]'::jsonb) else '[]'::jsonb end,
 'allergies',case when p_scope='all' then coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.child_allergies t),'[]'::jsonb) else '[]'::jsonb end,
 'registry_history',case when p_scope='all' then coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from private.effectif_registry_changes t),'[]'::jsonb) else '[]'::jsonb end,
 'group_history',case when p_scope='all' then coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.effectif_group_history t),'[]'::jsonb) else '[]'::jsonb end,
 'allergy_history',case when p_scope='all' then coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.effectif_allergy_audit t),'[]'::jsonb) else '[]'::jsonb end)
$$;
REVOKE ALL ON FUNCTION private.effectif_reset_snapshot(text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.effectif_reset_counts(p_snapshot jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_object_agg(key,jsonb_array_length(value)) FROM jsonb_each(p_snapshot)
$$;
REVOKE ALL ON FUNCTION private.effectif_reset_counts(jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.effectif_generation() RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_member() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 RETURN (SELECT generation FROM private.effectif_reset_state WHERE singleton);
END $$;
CREATE FUNCTION public.effectif_reset_preview(p_scope text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE snap jsonb; gen bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_scope IS NULL OR p_scope NOT IN ('attendance','all') THEN RAISE EXCEPTION 'Périmètre invalide'; END IF;
 PERFORM pg_advisory_xact_lock_shared(907314208::bigint);
 SELECT generation INTO gen FROM private.effectif_reset_state WHERE singleton;
 snap:=private.effectif_reset_snapshot(p_scope);
 RETURN jsonb_build_object('scope',p_scope,'fingerprint',md5(jsonb_build_array(gen,p_scope,snap)::text),'counts',private.effectif_reset_counts(snap),'generation',gen);
END $$;
CREATE FUNCTION public.effectif_reset_execute(p_scope text,p_fingerprint text,p_confirmation text,p_reason text,p_operation_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE snap jsonb; counts jsonb; gen bigint; me uuid; archive private.effectif_reset_archive%rowtype;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF p_scope IS NULL OR p_scope NOT IN ('attendance','all') OR p_operation_id IS NULL OR
 p_fingerprint IS NULL OR p_confirmation IS DISTINCT FROM (CASE WHEN p_scope='all' THEN 'TOUT EFFACER' ELSE 'EFFACER LES BILANS' END)
 OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 150 THEN RAISE EXCEPTION 'Confirmation ou motif invalide'; END IF;
 me:=private.my_member();
 PERFORM pg_advisory_xact_lock(907314208::bigint);
 SELECT * INTO archive FROM private.effectif_reset_archive WHERE id=p_operation_id;
 IF FOUND THEN
  IF archive.actor<>me OR archive.scope<>p_scope OR archive.fingerprint<>p_fingerprint OR archive.reason<>trim(p_reason) THEN RAISE EXCEPTION 'Opération différente'; END IF;
  RETURN jsonb_build_object('backup_id',archive.id,'generation',archive.generation,'counts',archive.counts,'expires_at',archive.expires_at);
 END IF;
 -- Serialize with all registry and attendance mutations. Do not lock or change planning/member records.
 LOCK TABLE public.children,public.child_allergies,public.child_attendance,public.sunday_reports,public.effectif_correction_history,public.effectif_group_history,public.effectif_allergy_audit,private.effectif_registry_changes,private.effectif_submit_receipts,public.notifications IN SHARE ROW EXCLUSIVE MODE;
 SELECT generation INTO gen FROM private.effectif_reset_state WHERE singleton;
 snap:=private.effectif_reset_snapshot(p_scope);
 IF md5(jsonb_build_array(gen,p_scope,snap)::text) IS DISTINCT FROM p_fingerprint THEN RAISE EXCEPTION 'Les données ont changé. Actualise le récapitulatif avant de confirmer.'; END IF;
 counts:=private.effectif_reset_counts(snap);
 IF (SELECT coalesce(sum(value::integer),0) FROM jsonb_each_text(counts))=0 THEN RAISE EXCEPTION 'Aucune donnée à réinitialiser'; END IF;
 INSERT INTO private.effectif_reset_archive(id,actor,scope,reason,fingerprint,counts,generation,snapshot)
 VALUES(p_operation_id,me,p_scope,trim(p_reason),p_fingerprint,counts,gen+1,snap) RETURNING * INTO archive;
 DELETE FROM public.effectif_correction_history;
 DELETE FROM public.child_attendance;
 DELETE FROM public.sunday_reports;
 DELETE FROM private.effectif_submit_receipts;
 DELETE FROM public.notifications WHERE kind='bilan_received';
 IF p_scope='all' THEN
  DELETE FROM public.effectif_allergy_audit;
  DELETE FROM public.effectif_group_history;
  DELETE FROM private.effectif_registry_changes;
  DELETE FROM public.child_allergies;
  DELETE FROM public.children;
 END IF;
 UPDATE private.effectif_reset_state SET generation=gen+1 WHERE singleton;
 RETURN jsonb_build_object('backup_id',archive.id,'generation',archive.generation,'counts',counts,'expires_at',archive.expires_at);
END $$;
REVOKE ALL ON FUNCTION public.effectif_generation(),public.effectif_reset_preview(text),public.effectif_reset_execute(text,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.effectif_generation(),public.effectif_reset_preview(text),public.effectif_reset_execute(text,text,text,text,uuid) TO authenticated;
-- Keep only non-child audit metadata after 7 days.
SELECT cron.schedule('sc-eff-reset-archive-expiry','15 3 * * *', $cron$UPDATE private.effectif_reset_archive SET snapshot=NULL WHERE expires_at<=now() AND snapshot IS NOT NULL$cron$);
CREATE OR REPLACE FUNCTION public.effectif_correct_v3(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text, p_operation_id uuid, p_expected_revision timestamp with time zone, p_generation bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me uuid:=private.my_member(); rep public.sunday_reports%rowtype; actual timestamptz; response jsonb; fp text; receipt private.effectif_submit_receipts%rowtype;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(907314208::bigint);
 IF p_generation IS DISTINCT FROM public.effectif_generation() THEN RAISE EXCEPTION 'Effectif réinitialisé. Actualise la page avant toute saisie.'; END IF;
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
CREATE OR REPLACE FUNCTION public.effectif_correct_v2(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text, p_operation_id uuid, p_expected_revision timestamp with time zone)
 RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT public.effectif_correct_v3(p_id,p_kids,p_status,p_comment,p_reason,p_operation_id,p_expected_revision,0::bigint) $$;
REVOKE ALL ON FUNCTION public.effectif_correct_v3(uuid,jsonb,text,text,text,uuid,timestamptz,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.effectif_correct_v3(uuid,jsonb,text,text,text,uuid,timestamptz,bigint) TO authenticated;
CREATE OR REPLACE FUNCTION public.effectif_submit_v3(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_operation_id uuid, p_expected_revision timestamp with time zone, p_generation bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me uuid:=private.my_member(); receipt private.effectif_submit_receipts%rowtype; actual timestamptz; response jsonb; fp text;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(907314208::bigint);
 IF p_generation IS DISTINCT FROM public.effectif_generation() THEN RAISE EXCEPTION 'Effectif réinitialisé. Actualise la page avant toute saisie.'; END IF;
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
CREATE OR REPLACE FUNCTION public.effectif_submit_v2(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_operation_id uuid, p_expected_revision timestamp with time zone)
 RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT public.effectif_submit_v3(p_date,p_slot,p_section,p_kids,p_status,p_comment,p_operation_id,p_expected_revision,0::bigint) $$;
REVOKE ALL ON FUNCTION public.effectif_submit_v3(date,text,text,jsonb,text,text,uuid,timestamptz,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.effectif_submit_v3(date,text,text,jsonb,text,text,uuid,timestamptz,bigint) TO authenticated;
