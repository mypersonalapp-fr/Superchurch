-- SC-RIGHTS-04 — autorisations serveur seulement. Aucune modification HTML/CSS/JS.
-- Vérifier sur TEST avant toute production. Les interfaces sont maintenues séparément.
BEGIN;
CREATE OR REPLACE FUNCTION private.planning_import_directory()
 RETURNS TABLE(id uuid,first_name text,last_name text,group_code text,role text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT m.id,m.first_name,m.last_name,m.group_code,m.role FROM public.members m WHERE auth.uid() IS NOT NULL AND private.can_plan() AND m.active AND m.role IN ('Responsable','Moniteur','Aide','Formation') ORDER BY m.first_name,m.last_name $$;
CREATE OR REPLACE FUNCTION public.planning_editor_month(p_month date) RETURNS TABLE(service_date date,slot text,group_code text,section text,member_id uuid,teacher boolean,counter boolean,training_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_plan() THEN RAISE EXCEPTION 'Accès planning interdit' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL OR p_month<>date_trunc('month',p_month)::date THEN RAISE EXCEPTION 'Mois invalide'; END IF;
 RETURN QUERY SELECT s.service_date,s.slot,s.group_code,s.section,s.member_id,s.teacher,s.counter,s.training_name FROM public.planning_services s WHERE s.service_date>=p_month AND s.service_date<(p_month+interval '1 month')::date ORDER BY s.service_date,s.slot,s.section,s.id;
END $$;
REVOKE ALL ON FUNCTION public.planning_editor_month(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.planning_editor_month(date) TO authenticated;

-- The absence permission follows scope; planning permission alone does not grant personnel notifications.
CREATE OR REPLACE FUNCTION private.absence_recipients(p_group text,p_exclude uuid)
 RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT m.id FROM public.members m WHERE m.active AND m.role<>'Formation' AND m.auth_user_id IS NOT NULL AND m.id<>p_exclude
 AND (EXISTS(SELECT 1 FROM private.department_officers o WHERE o.member_id=m.id AND o.position='head')
      OR (m.role='Responsable' AND m.group_code=p_group AND p_group IN ('BBZ','SK1','SK2/CK','TTF/TTG')))
$$;
CREATE OR REPLACE FUNCTION private.contact_report_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.is_active_member() AND (private.is_admin() OR coalesce(private.department_position()='head',false))
$$;

REVOKE ALL ON FUNCTION private.contact_report_allowed() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.contact_report_allowed() TO authenticated;

-- An emergency gap is separate from the three-stage voluntary exchange. The group's leader can
-- report/consult their group. Only the direction can perform a final emergency replacement.
CREATE OR REPLACE FUNCTION private.gap_managers(p_group text) RETURNS TABLE(id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT m.id FROM public.members m LEFT JOIN private.department_officers o ON o.member_id=m.id
 WHERE m.active AND m.role<>'Formation' AND (m.is_admin OR m.role='Administrateur'
 OR (m.role='Responsable' AND (o.position='head' OR (o.position='deputy' AND private.head_on_holiday())
 OR (m.group_code=p_group AND p_group IN ('BBZ','SK1','SK2/CK','TTF/TTG')))))
$$;
CREATE OR REPLACE FUNCTION private.sc_gap_can_finalize(p_group text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.is_active_member() AND (private.is_admin() OR
   (private.department_position()='head' AND NOT private.head_on_holiday()) OR
   (private.department_position()='deputy' AND private.head_on_holiday()))
$$;
REVOKE ALL ON FUNCTION private.sc_gap_can_finalize(text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.replace_service_gap(p_gap uuid, p_replacement uuid, p_motif text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.me(); g public.service_gaps%rowtype; ps public.planning_services%rowtype; who text; rep text; by_ text; txt text;
begin
  select * into g from public.service_gaps where id=p_gap for update;
  if not found or not coalesce(private.sc_gap_can_finalize(g.group_code),false) then raise exception 'Accès interdit'; end if;
  if g.replacement_member_id is not null or g.closed_at is not null then raise exception 'Déjà traité'; end if;
  if length(trim(coalesce(p_motif,'')))<3 then raise exception 'Motif obligatoire'; end if;
  if not exists(select 1 from public.members where id=p_replacement and active and role in ('Moniteur','Responsable','Aide')) then raise exception 'Remplaçant invalide'; end if;
  if exists(select 1 from public.planning_services where member_id=p_replacement and service_date=g.service_date) then raise exception 'Déjà de service ce jour'; end if;
  if exists(select 1 from public.absences a where a.member_id=p_replacement and a.cancelled_at is null and g.service_date between a.date_from and a.date_to) then raise exception 'Remplaçant déclaré absent'; end if;
  select * into ps from public.planning_services where member_id=g.absent_member_id and service_date=g.service_date and slot=g.slot and section=g.section and group_code=g.group_code for update;
  if not found then raise exception 'Service introuvable'; end if;
  if (ps.teacher OR ps.counter) AND NOT EXISTS(SELECT 1 FROM public.members m WHERE m.id=p_replacement AND m.role IN ('Moniteur','Responsable')) THEN RAISE EXCEPTION 'Ce service requiert un moniteur ou responsable'; END IF;
  update public.planning_services set member_id=p_replacement where id=ps.id;
  update public.service_gaps set replacement_member_id=p_replacement, replaced_by=me, replaced_at=now(), replace_reason=left(trim(p_motif),300) where id=p_gap;
  select private.nice(first_name) into who from public.members where id=g.absent_member_id;
  select private.nice(first_name) into rep from public.members where id=p_replacement;
  select private.nice(first_name) into by_ from public.members where id=me;
  txt:=rep||' remplace '||who||' ('||g.section||', '||to_char(g.service_date,'DD/MM')||'). Motif : '||left(trim(p_motif),300)||'. Décidé par '||by_||'.';
  insert into public.notifications(member_id,kind,title,body,service_date)
    select distinct x.id,'service_gap_update','Remplacement enregistré',txt,g.service_date from (
      select g.absent_member_id id union select p_replacement union select g.reported_by
      union select id from private.gap_managers(g.group_code)) x where x.id is not null and x.id<>me;
end $function$;
CREATE OR REPLACE FUNCTION private.gap_candidates(p_gap uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g public.service_gaps%rowtype;
begin
  select * into g from public.service_gaps where id=p_gap;
  if not found or not private.can_manage_gap(g.group_code) then raise exception 'Accès interdit'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'first_name',private.nice(m.first_name),'group',m.group_code,'role',m.role) order by m.group_code,m.first_name)
    from public.members m where m.active and m.role in ('Moniteur','Responsable','Aide') and m.id<>g.absent_member_id and (m.group_code=g.group_code OR coalesce(private.sc_gap_can_finalize(g.group_code),false))
      and not exists(select 1 from public.planning_services p where p.member_id=m.id and p.service_date=g.service_date)
      and not exists(select 1 from public.absences a where a.member_id=m.id and a.cancelled_at is null and g.service_date between a.date_from and a.date_to)),'[]'::jsonb);
end $function$;
CREATE OR REPLACE FUNCTION private.publish_post(p_kind text, p_title text, p_body text, p_audience text, p_group text DEFAULT NULL::text, p_meeting date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me public.members%rowtype; privileged boolean; pid uuid; n int; lbl text;
begin
  if auth.uid() is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
  select * into me from public.members where auth_user_id=auth.uid() and active;
  if not found then raise exception 'Accès interdit'; end if;
  privileged := private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false);
  if p_kind not in ('message','minutes') then raise exception 'Type invalide'; end if;
  if not (privileged or me.role='Responsable') then raise exception 'Réservé aux responsables'; end if;
  -- A group leader's publication, including minutes, must never be broadcast automatically.
  IF p_kind='minutes' AND p_audience='all' AND NOT (private.is_admin() OR coalesce(private.department_position()='head',false)) THEN RAISE EXCEPTION 'Compte rendu général réservé à Afie et à l’administration'; END IF;
  if p_audience not in ('group','all') then raise exception 'Destinataires invalides'; end if;
  if p_audience='group' then
    if p_group is null or p_group NOT IN ('BBZ','SK1','SK2/CK','TTF/TTG') then raise exception 'Choisis un groupe'; end if;
    if not privileged and p_group<>me.group_code then raise exception 'Tu ne peux écrire qu''à ton groupe'; end if;
  else
    if not privileged then raise exception 'Message à tous réservé à la direction'; end if;
    p_group:=null;
  end if;
  insert into public.posts(kind,title,body,meeting_date,audience,group_code,author_id,author_name)
  values (p_kind,btrim(p_title),btrim(p_body),p_meeting,p_audience,p_group,me.id,initcap(lower(me.first_name))||' '||initcap(lower(me.last_name)))
  returning id into pid;
  lbl := case when p_kind='minutes' then 'Compte rendu : ' else 'Message : ' end || btrim(p_title);
  insert into public.notifications(member_id,kind,title,body,post_id)
    select m.id, p_kind, left(lbl,120), left(btrim(p_body),300), pid
    from public.members m
    where m.active and m.auth_user_id is not null and m.id<>me.id and (p_audience='all' or m.group_code=p_group);
  get diagnostics n = row_count;
  return jsonb_build_object('id',pid,'notified',n);
end $function$;
CREATE OR REPLACE FUNCTION private.edit_post(p_id uuid, p_title text, p_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); p public.posts%rowtype; priv boolean:=private.is_admin() or coalesce(private.department_position()='head',false);
begin
  if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
  select * into p from public.posts where id=p_id;
  if not found then raise exception 'Introuvable'; end if;
  if p.author_id<>me and not priv then raise exception 'Tu ne peux modifier que tes publications'; end if;
  if btrim(coalesce(p_title,''))='' or btrim(coalesce(p_body,''))='' then raise exception 'Titre et texte obligatoires'; end if;
  update public.posts set title=btrim(p_title), body=btrim(p_body) where id=p_id;
  update public.notifications set title=left((case when p.kind='minutes' then 'Compte rendu : ' else 'Message : ' end)||btrim(p_title),120), body=left(btrim(p_body),300) where post_id=p_id;
end $function$;
CREATE OR REPLACE FUNCTION private.remove_post(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); p public.posts%rowtype; priv boolean:=private.is_admin() or coalesce(private.department_position()='head',false);
begin
  if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
  select * into p from public.posts where id=p_id;
  if not found then raise exception 'Introuvable'; end if;
  if p.author_id<>me and not priv then raise exception 'Tu ne peux supprimer que tes publications'; end if;
  delete from public.notifications where post_id=p_id;
  delete from public.posts where id=p_id;
end $function$;
CREATE OR REPLACE FUNCTION private.post_read_status(p_id uuid)
 RETURNS TABLE(first_name text, last_name text, group_code text, read_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me public.members%rowtype; po public.posts%rowtype; privileged boolean;
begin
 if auth.uid() is null or not private.is_active_member() then raise exception 'Accès interdit';end if;
 select * into me from public.members where auth_user_id=auth.uid() and active;
 if not found then raise exception 'Accès interdit';end if;
 select * into po from public.posts where id=p_id;
 if not found then raise exception 'Message introuvable';end if;
 privileged:=private.is_admin() or coalesce(private.department_position()='head',false);
 if not (privileged or po.author_id=me.id) then raise exception 'Accès interdit';end if;
 return query select m.first_name,m.last_name,m.group_code,r.read_at from public.members m left join public.post_reads r on r.post_id=po.id and r.member_id=m.id
 where m.active and m.auth_user_id is not null and m.id is distinct from po.author_id and (po.audience='all' or m.group_code=po.group_code) order by m.first_name,m.last_name;
end $function$;
CREATE OR REPLACE FUNCTION public.effectif_can_select_group() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT private.effectif_can_manage() $$;

-- Read-only historical attendance data remains limited to the effectif administrators.
ALTER POLICY allergy_audit_admin ON public.effectif_allergy_audit USING (public.effectif_can_manage());
ALTER POLICY group_history_admin ON public.effectif_group_history USING (public.effectif_can_manage());
ALTER POLICY effectif_kids_admin_read ON public.effectif_kids USING (public.effectif_can_manage());
ALTER POLICY effectif_marks_admin_read ON public.effectif_marks USING (public.effectif_can_manage());
REVOKE ALL ON TABLE public.effectif_stats,public.effectif_kids,public.effectif_marks FROM PUBLIC,anon;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON TABLE public.effectif_stats,public.effectif_kids,public.effectif_marks,public.sunday_reports,public.posts FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.counter_duties_v2(),public.set_monthly_verse(date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.counter_duties_v2(),public.set_monthly_verse(date,text) TO authenticated;

-- First medical intake is still possible while assigned; an existing confidential record
-- cannot be overwritten by a monitor who does not have the full medical-file right.
CREATE OR REPLACE FUNCTION public.effectif_save_allergy(p_child_id uuid, p_date date, p_slot text, p_section text, p_allergens text[], p_instructions text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); ch public.children%rowtype;
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
select * into ch from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant inconnu'; end if;
if private.effectif_writable_group(p_date,p_slot,p_section) is null OR private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,private.effectif_writable_group(p_date,p_slot,p_section),p_section) IS NOT TRUE then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or (p_date+1<(now() at time zone 'Europe/Paris')::date AND NOT private.effectif_late_allowed(p_date,p_slot,p_section)) then raise exception 'Date hors délai'; end if;
if coalesce(cardinality(p_allergens),0) not between 1 and 8 or exists(select 1 from unnest(p_allergens) a where a is null or length(trim(a)) not between 1 and 40) or length(coalesce(p_instructions,''))>300 then raise exception 'Fiche invalide'; end if;
IF NOT private.effectif_can_manage() AND EXISTS(SELECT 1 FROM public.child_allergies f WHERE f.child_id=p_child_id) THEN RAISE EXCEPTION 'Fiche existante : modification réservée aux personnes habilitées'; END IF;
insert into public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,created_by) values(ch.id,p_section,ch.id::text,ch.first_name,p_allergens,nullif(trim(p_instructions),''),me)
on conflict(child_id) where child_id is not null do update set allergens=excluded.allergens,instructions=excluded.instructions,updated_at=now(),created_by=me;
end $function$;
-- Afie alone manages her vacation periods, including ending a current vacation early.
CREATE OR REPLACE FUNCTION private.sc_head_holidays() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=private.my_member();
BEGIN
 IF NOT private.is_active_member() OR private.department_position() IS DISTINCT FROM 'head' THEN RAISE EXCEPTION 'Réservé à la responsable du département' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'starts_on',starts_on,'ends_on',ends_on) ORDER BY starts_on DESC) FROM private.department_holidays WHERE member_id=me),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION private.sc_head_holiday_set(p_start date,p_end date) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=private.my_member(); result uuid; today date:=(now() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
 IF NOT private.is_active_member() OR private.department_position() IS DISTINCT FROM 'head' THEN RAISE EXCEPTION 'Réservé à la responsable du département' USING ERRCODE='42501'; END IF;
 IF p_start IS NULL OR p_end IS NULL OR p_start<today OR p_end<p_start OR p_end-p_start>366 THEN RAISE EXCEPTION 'Période de vacances invalide'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(me::text,402));
 SELECT id INTO result FROM private.department_holidays WHERE member_id=me AND starts_on=p_start AND ends_on=p_end LIMIT 1;
 IF result IS NOT NULL THEN RETURN result; END IF;
 IF EXISTS(SELECT 1 FROM private.department_holidays WHERE member_id=me AND starts_on<=p_end AND ends_on>=p_start) THEN RAISE EXCEPTION 'Une période se chevauche'; END IF;
 INSERT INTO private.department_holidays(member_id,starts_on,ends_on) VALUES(me,p_start,p_end) RETURNING id INTO result;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION private.sc_head_holiday_cancel(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me uuid:=private.my_member(); h private.department_holidays%rowtype; today date:=(now() AT TIME ZONE 'Europe/Paris')::date;
BEGIN
 IF NOT private.is_active_member() OR private.department_position() IS DISTINCT FROM 'head' THEN RAISE EXCEPTION 'Réservé à la responsable du département' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(me::text,402));
 SELECT * INTO h FROM private.department_holidays WHERE id=p_id AND member_id=me FOR UPDATE;
 IF NOT FOUND OR h.ends_on<today THEN RETURN false; END IF;
 IF h.starts_on<today THEN UPDATE private.department_holidays SET ends_on=today-1 WHERE id=h.id;
 ELSE DELETE FROM private.department_holidays WHERE id=h.id; END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.sc_head_holidays() RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.sc_head_holidays() $$;
CREATE OR REPLACE FUNCTION public.sc_head_holiday_set(p_start date,p_end date) RETURNS uuid LANGUAGE sql SET search_path='' AS $$ SELECT private.sc_head_holiday_set(p_start,p_end) $$;
CREATE OR REPLACE FUNCTION public.sc_head_holiday_cancel(p_id uuid) RETURNS boolean LANGUAGE sql SET search_path='' AS $$ SELECT private.sc_head_holiday_cancel(p_id) $$;
REVOKE ALL ON FUNCTION private.sc_head_holidays(),private.sc_head_holiday_set(date,date),private.sc_head_holiday_cancel(uuid),public.sc_head_holidays(),public.sc_head_holiday_set(date,date),public.sc_head_holiday_cancel(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.sc_head_holidays(),private.sc_head_holiday_set(date,date),private.sc_head_holiday_cancel(uuid),public.sc_head_holidays(),public.sc_head_holiday_set(date,date),public.sc_head_holiday_cancel(uuid) TO authenticated;

-- One source of truth for the client. A visible button never grants authorization.
CREATE OR REPLACE FUNCTION private.sc_my_permissions() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE me public.members%rowtype; pos text; ro text; group_lead boolean; full_eff boolean; lead boolean; isadm boolean;
BEGIN
 SELECT * INTO me FROM public.members m WHERE m.auth_user_id=auth.uid() AND m.active AND m.role<>'Formation';
 IF NOT FOUND THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 pos:=private.department_position();ro:=private.supply_role();isadm:=private.is_admin();lead:=coalesce(pos='head',false);full_eff:=private.effectif_can_manage();
 group_lead:=me.role='Responsable' AND me.group_code IN ('BBZ','SK1','SK2/CK','TTF/TTG');
 RETURN jsonb_build_object(
 'role',me.role,'group_code',me.group_code,'position',pos,'is_admin',isadm,
 'planning_edit',private.can_plan(),'monthly_verse_edit',private.can_plan(),'directory_manage',isadm OR lead,'directory_export',private.contact_report_allowed(),
 'absence_self',true,'absence_group_read',group_lead,'absence_global_read',isadm OR lead,
 'effectif_group_read',group_lead,'effectif_group_remind',group_lead,'effectif_full_read',full_eff,'effectif_group_selector',public.effectif_can_select_group(),
 'effectif_sensitive_read',full_eff,'effectif_export',full_eff,'effectif_history',full_eff,'effectif_late_manage',full_eff,'effectif_correction',isadm OR lead,'effectif_reset',isadm,
 'statistics_global',private.can_department_stats(),
 'messages_group',group_lead OR isadm OR lead OR coalesce(pos='deputy',false),'messages_all',private.can_publish_to('all'),'messages_moderate_all',isadm OR lead,
 'swap_request',true,'swap_group_approve',private.can_group_approve(me.group_code),
 'swap_final_approve',coalesce((lead AND NOT private.head_on_holiday()) OR (pos='deputy' AND private.head_on_holiday()),false),'gap_final_replace',coalesce(private.sc_gap_can_finalize(me.group_code),false),
 'head_holiday_manage',lead,'head_on_holiday',private.head_on_holiday(),
 'material_own',true,'material_role',ro,'material_team_read',coalesce(ro IN ('manager','controller','admin'),false),'material_first_validate',coalesce(ro='manager',false),'material_final_validate',coalesce(ro='controller',false),'material_refund',coalesce(ro='manager',false),'material_receipt_all',coalesce(ro IN ('manager','controller','admin'),false)
 );
END $$;
CREATE OR REPLACE FUNCTION public.sc_my_permissions() RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT private.sc_my_permissions() $$;
REVOKE ALL ON FUNCTION private.sc_my_permissions(),public.sc_my_permissions() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.sc_my_permissions(),public.sc_my_permissions() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;

