-- Conservative rollback, only before any new attendance/allergy/report is recorded. Do not erase real data.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.children) OR EXISTS(SELECT 1 FROM public.child_attendance) OR EXISTS(SELECT 1 FROM public.child_allergies) OR EXISTS(SELECT 1 FROM public.sunday_reports) OR EXISTS(SELECT 1 FROM public.effectif_kids) OR EXISTS(SELECT 1 FROM public.effectif_marks) THEN RAISE EXCEPTION 'Data exists: stop rollback, preserve new schema and repair forward'; END IF;
END $$;
DROP TRIGGER effectif_sync_allergy_status ON public.child_allergies;
DROP TRIGGER effectif_exceptional_attendance_guard ON public.child_attendance;
DROP TRIGGER effectif_reset_home_section ON public.children;
DROP TRIGGER effectif_assign_new_section ON public.sunday_reports;
DROP TRIGGER effectif_exceptional_report_guard ON public.sunday_reports;
DROP TRIGGER effectif_log_correction ON public.sunday_reports;
DROP TRIGGER effectif_validate_report_counts ON public.sunday_reports;
DROP TRIGGER effectif_validate_report_identity ON public.sunday_reports;
DROP POLICY child_allergies_read ON public.child_allergies;
CREATE POLICY child_allergies_read ON public.child_allergies FOR SELECT TO authenticated USING(private.is_active_member() AND private.is_admin());
CREATE OR REPLACE FUNCTION private.correct_sunday_report(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); rep public.sunday_reports%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); why text:=nullif(trim(coalesce(p_reason,'')),''); who text;
begin
  if me is null or not (me in (select private.report_recipients()) or private.is_admin()) then raise exception 'Accès interdit'; end if;
  select * into rep from public.sunday_reports where id=p_id; if not found then raise exception 'Bilan introuvable'; end if;
  if why is null or char_length(why)>100 then raise exception 'Indique le motif de la correction (100 caractères max)'; end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if;
  end loop;
  update public.sunday_reports set present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=me,corrected_at=now(),correction_reason=why where id=p_id;
  select first_name into who from public.members where id=me;
  insert into public.notifications(member_id,kind,title,body,service_date)
    select x,'bilan_received',left('Bilan corrigé par '||initcap(who)||' · '||rep.section,120),left(n||' enfants ('||nf||' F, '||ng||' G). Motif : '||why,500),rep.service_date
    from (select rep.author_id x union select private.report_recipients()) q where x<>me;
  return jsonb_build_object('id',p_id,'present',n,'girls',nf,'boys',ng);
end $function$;
CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null then raise exception 'Accès interdit'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if;
  end loop;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;
DROP FUNCTION private.effectif_assign_new_section(),
private.effectif_can_read_allergy(p_child uuid, p_section text),
private.effectif_child_in_section(p_group text, p_home text, p_sex text, p_service_group text, p_section text),
private.effectif_guard_exceptional_attendance(),
private.effectif_guard_exceptional_report(),
private.effectif_log_correction(),
private.effectif_report_rows(p_from date, p_to date, p_group text, p_section text, p_slot text, p_sex text, p_new text, p_presence text),
private.effectif_reset_home_section(),
private.effectif_sync_allergy_status(),
private.effectif_validate_report_counts(),
private.effectif_validate_report_identity(),
public.effectif_admin_assign_section(p_id uuid, p_section text),
public.effectif_admin_change_child(p_id uuid, p_action text, p_values jsonb, p_reason text),
public.effectif_admin_child_history(p_id uuid),
public.effectif_admin_edit_child(p_id uuid, p_first_name text, p_last_name text, p_birth_date date, p_age integer, p_archive boolean),
public.effectif_admin_export(p_from date, p_to date, p_group text, p_slot text),
public.effectif_admin_export_v2(p_from date, p_to date, p_group text, p_section text, p_slot text, p_sex text, p_new text, p_presence text, p_medical boolean),
public.effectif_admin_medical_export(p_from date, p_to date, p_group text, p_slot text),
public.effectif_admin_overview(p_from date, p_to date, p_group text, p_section text, p_slot text, p_sex text, p_new text, p_presence text, p_period text),
public.effectif_admin_rectify_allergy(p_child_id uuid, p_status text, p_reason text),
public.effectif_admin_registry(p_group text),
public.effectif_admin_statistics(p_from date, p_to date, p_group text, p_slot text),
public.effectif_admin_transfer(p_id uuid, p_group text),
public.effectif_admin_trend(p_from date, p_to date, p_group text, p_slot text),
public.effectif_can_select_group(),
public.effectif_correct_v2(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text, p_operation_id uuid, p_expected_revision timestamp with time zone),
public.effectif_duties(),
public.effectif_registry(p_date date, p_slot text, p_section text),
public.effectif_save_allergy(p_child_id uuid, p_date date, p_slot text, p_section text, p_allergens text[], p_instructions text),
public.effectif_save_allergy_v2(p_child_id uuid, p_date date, p_slot text, p_section text, p_allergens text[], p_instructions text, p_details text),
public.effectif_set_allergy_status(p_child_id uuid, p_date date, p_slot text, p_section text, p_status text),
public.effectif_submit_v2(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_operation_id uuid, p_expected_revision timestamp with time zone);
DROP TABLE private.effectif_submit_receipts,private.effectif_registry_changes,public.effectif_correction_history,public.effectif_group_history,public.effectif_allergy_audit;
ALTER TABLE public.child_attendance DROP CONSTRAINT child_attendance_identity_fkey;
ALTER TABLE public.child_attendance DROP COLUMN slot;
ALTER TABLE public.child_attendance ADD CONSTRAINT child_attendance_pkey PRIMARY KEY(child_id,service_date);
ALTER TABLE public.child_attendance ADD CONSTRAINT child_attendance_child_id_group_code_fkey FOREIGN KEY(child_id,group_code) REFERENCES public.children(id,group_code);
ALTER TABLE public.child_attendance ADD CONSTRAINT child_attendance_service_date_check CHECK(extract(isodow from service_date)=7);
ALTER TABLE public.sunday_reports ADD CONSTRAINT sunday_reports_service_date_check CHECK(is_test OR extract(dow from service_date)=0);
ALTER TABLE public.child_allergies DROP COLUMN details, DROP COLUMN child_id;
ALTER TABLE public.children DROP COLUMN home_section, DROP COLUMN allergy_status, DROP COLUMN archived_at, DROP COLUMN last_name, DROP COLUMN birth_date, DROP COLUMN declared_age, DROP COLUMN first_visit_date;
ALTER TABLE public.members DROP COLUMN can_select_effectif_group;
-- Restore the prior authenticated frontend's permitted nonmedical entry points. Keep the legacy broad medical broadcast disabled.
GRANT EXECUTE ON FUNCTION public.effectif_list(text,date,text),public.effectif_submit(date,text,text,jsonb,text,text,boolean),public.effectif_correct(uuid,jsonb,text,text,text),public.effectif_remove_kid(uuid),private.effectif_list(text,date,text),private.effectif_submit(date,text,text,jsonb,text,text,boolean),private.effectif_correct(uuid,jsonb,text,text,text),private.effectif_remove_kid(uuid),public.submit_sunday_report(date,text,text,jsonb,text,text,boolean),private.submit_sunday_report(date,text,text,jsonb,text,text,boolean),public.correct_sunday_report(uuid,jsonb,text,text,text),private.correct_sunday_report(uuid,jsonb,text,text,text) TO authenticated;
REVOKE EXECUTE ON FUNCTION private.effectif_apply(date,text,text,text,jsonb,uuid),public.save_child_allergy(text,text,text[],text),private.save_child_allergy(text,text,text[],text) FROM PUBLIC,anon,authenticated;
COMMIT;
