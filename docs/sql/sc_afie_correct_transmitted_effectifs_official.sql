BEGIN;
CREATE OR REPLACE FUNCTION private.correct_sunday_report(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); rep public.sunday_reports%rowtype; k jsonb; old_k jsonb; normalized jsonb:='[]'::jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); why text:=nullif(trim(coalesce(p_reason,'')),''); who text;
begin
  if me is null or not private.is_active_member() or NOT (private.is_admin() OR coalesce(private.department_position()='head',false)) then raise exception 'Accès interdit'; end if;
  select * into rep from public.sunday_reports where id=p_id for update; if not found then raise exception 'Bilan introuvable'; end if;
  if why is null or char_length(why)>100 then raise exception 'Indique le motif de la correction (100 caractères max)'; end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if jsonb_typeof(k->'present') is distinct from 'boolean' then raise exception 'Appel incomplet'; end if;
if rep.is_test then raise exception 'Bilan de démonstration non modifiable'; end if;
if k ? 'child_id' then
 select old.value into old_k from jsonb_array_elements(rep.kids) old where old.value->>'child_id'=k->>'child_id';
 if old_k is null or old_k->>'s'<>k->>'s' then raise exception 'Enfant extérieur au bilan'; end if;
 insert into public.child_attendance(child_id,group_code,service_date,slot,present)
 values((k->>'child_id')::uuid,coalesce(old_k->>'group_code',(select group_code from public.child_attendance where child_id=(k->>'child_id')::uuid and service_date=rep.service_date and slot=rep.slot),rep.group_code),rep.service_date,rep.slot,(k->>'present')::boolean)
 on conflict(child_id,service_date,slot) do update set present=excluded.present;
else
 select old.value into old_k from jsonb_array_elements(rep.kids) old where old.value->>'child_id' is null and old.value->>'n'=k->>'n' and old.value->>'s'=k->>'s' limit 1;
 if old_k is null then raise exception 'Ancienne fiche inconnue'; end if;
end if;
k:=(old_k-'al'-'allergens'-'allergy_status'-'allergy_instructions')||jsonb_build_object('present',(k->>'present')::boolean);
normalized:=normalized||jsonb_build_array(k);
if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  if jsonb_array_length(normalized)<>jsonb_array_length(rep.kids) then raise exception 'Conserver tous les enfants historiques'; end if;
  p_kids:=normalized;
  update public.sunday_reports set present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=me,corrected_at=now(),correction_reason=why where id=p_id;
  select first_name into who from public.members where id=me;
  insert into public.notifications(member_id,kind,title,body,service_date)
    select x,'bilan_received',left('Bilan corrigé par '||initcap(who)||' · '||rep.section,120),left(n||' enfants ('||nf||' F, '||ng||' G)',500),rep.service_date
    from (select rep.author_id x union select private.report_recipients()) q where x<>me;
  return jsonb_build_object('id',p_id,'present',n,'girls',nf,'boys',ng);
end $function$
;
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
 IF me IS NULL OR NOT private.is_active_member() OR NOT (private.is_admin() OR coalesce(private.department_position()='head',false)) OR p_operation_id IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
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
NOTIFY pgrst,'reload schema';
COMMIT;