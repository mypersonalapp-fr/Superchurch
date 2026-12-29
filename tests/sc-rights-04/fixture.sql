CREATE SCHEMA auth; CREATE SCHEMA private;
CREATE ROLE anon; CREATE ROLE authenticated;
GRANT USAGE ON SCHEMA public,private,auth TO anon,authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('app.uid',true),'')::uuid$$;
CREATE TABLE public.members(id uuid PRIMARY KEY,auth_user_id uuid,first_name text,last_name text,group_code text,role text,active boolean,is_admin boolean,can_plan boolean,can_view_stats boolean,can_export boolean,can_select_effectif_group boolean,notify_absences boolean,supply_role text);
CREATE TABLE private.department_officers(member_id uuid UNIQUE REFERENCES public.members(id),position text PRIMARY KEY);
CREATE TABLE private.department_holidays(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),member_id uuid REFERENCES public.members(id),starts_on date,ends_on date);
CREATE TABLE private.effectif_managers(member_id uuid PRIMARY KEY REFERENCES public.members(id));
CREATE TABLE public.planning_services(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),service_date date,slot text,group_code text,section text,member_id uuid,teacher boolean DEFAULT false,counter boolean DEFAULT false,training_name text,UNIQUE(member_id,service_date));
CREATE TABLE public.absences(member_id uuid,date_from date,date_to date,cancelled_at timestamptz);
CREATE TABLE public.service_gaps(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),service_date date,slot text,group_code text,section text,absent_member_id uuid,reported_by uuid,replacement_member_id uuid,replaced_by uuid,replaced_at timestamptz,replace_reason text,closed_at timestamptz,closed_by uuid,close_reason text);
CREATE TABLE public.posts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kind text,title text,body text,meeting_date date,audience text,group_code text,author_id uuid,author_name text);
CREATE TABLE public.post_reads(post_id uuid,member_id uuid,read_at timestamptz);
CREATE TABLE public.notifications(member_id uuid,kind text,title text,body text,post_id uuid,service_date date);
CREATE TABLE public.children(id uuid PRIMARY KEY,group_code text,home_section text,sex text,first_name text,allergy_status text);
CREATE TABLE public.child_allergies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),child_id uuid,section text,child_key text,child_name text,allergens text[],instructions text,created_by uuid,updated_at timestamptz,details text);
CREATE UNIQUE INDEX one_allergy ON public.child_allergies(child_id) WHERE child_id IS NOT NULL;
CREATE TABLE public.sunday_reports(id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.effectif_kids(id uuid PRIMARY KEY,first_name text);
CREATE TABLE public.effectif_marks(kid_id uuid);
CREATE VIEW public.effectif_stats WITH (security_invoker=true) AS SELECT k.first_name FROM public.effectif_kids k JOIN public.effectif_marks m ON m.kid_id=k.id;
CREATE TABLE public.effectif_allergy_audit(id uuid);
CREATE TABLE public.effectif_group_history(id uuid);
ALTER TABLE public.effectif_kids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.effectif_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.effectif_allergy_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.effectif_group_history ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.effectif_kids,public.effectif_marks,public.effectif_stats,public.sunday_reports,public.posts TO authenticated,anon;
GRANT SELECT ON public.effectif_allergy_audit,public.effectif_group_history TO authenticated;
CREATE FUNCTION private.my_member() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT id FROM public.members WHERE auth_user_id=auth.uid() AND active LIMIT 1 $$;
CREATE FUNCTION private.is_active_member() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.members WHERE auth_user_id=auth.uid() AND active AND role<>'Formation') $$;
CREATE FUNCTION private.nice(v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT initcap(v) $$;
CREATE FUNCTION private.effectif_child_in_section(p_group text,p_home text,p_sex text,p_service_group text,p_section text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT p_group=p_service_group OR(p_section='BABIES/SK1' AND p_group IN ('BBZ','SK1')) $$;
CREATE FUNCTION private.effectif_late_allowed(p_date date,p_slot text,p_section text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.counter_duties_v2() RETURNS jsonb LANGUAGE sql AS $$ SELECT '[]'::jsonb $$;
CREATE FUNCTION public.set_monthly_verse(p_month date,p_text text) RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;
CREATE OR REPLACE FUNCTION private.department_position()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select o.position from private.department_officers o join public.members m on m.id=o.member_id
 where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'
$function$;
CREATE OR REPLACE FUNCTION private.head_on_holiday()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select exists(select 1 from private.department_officers o join public.members m on m.id=o.member_id where o.position='head' and m.active and m.role='Responsable') and not exists(select 1 from private.department_officers o join public.members m on m.id=o.member_id where o.position='head' and m.active and m.role='Responsable' and not exists(select 1 from private.department_holidays h where h.member_id=m.id and (now() at time zone 'Europe/Paris')::date between h.starts_on and h.ends_on))
$function$;
CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from public.members where auth_user_id = (select auth.uid()) and active and (is_admin or role = 'Administrateur')) $function$;
CREATE OR REPLACE FUNCTION private.can_plan()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT private.is_active_member() AND (
  private.is_admin() OR coalesce(private.department_position()='head',false)
  OR EXISTS (SELECT 1 FROM public.members m WHERE m.auth_user_id=auth.uid() AND m.active AND m.can_plan)
 );
$function$;
CREATE OR REPLACE FUNCTION private.can_department_stats()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role<>'Formation' and (m.is_admin or m.role='Administrateur' or private.department_position()='head'))
$function$;
CREATE OR REPLACE FUNCTION private.effectif_can_manage()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT auth.uid() IS NOT NULL AND private.is_active_member() AND
 (private.is_admin() OR EXISTS(SELECT 1 FROM private.effectif_managers m WHERE m.member_id=private.my_member()))
$function$;
CREATE OR REPLACE FUNCTION private.effectif_writable_group(p_date date, p_slot text, p_section text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT s.group_code FROM public.planning_services s
 WHERE auth.uid() IS NOT NULL AND private.is_active_member()
 AND s.service_date=p_date AND s.slot=p_slot AND s.section=p_section
 AND s.group_code IN ('BBZ','SK1','SK2/CK','TTF/TTG')
 AND ((s.counter AND s.member_id=private.my_member()) OR (private.effectif_can_manage() AND s.member_id IS NOT NULL))
 ORDER BY (s.counter AND s.member_id=private.my_member()) DESC,s.counter DESC,s.group_code,s.id LIMIT 1
$function$;
CREATE OR REPLACE FUNCTION private.me()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select id from public.members where auth_user_id=(select auth.uid()) and active and role<>'Formation' $function$;
CREATE OR REPLACE FUNCTION private.can_publish_to(target text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role<>'Formation'
 and target in ('all','responsables','moniteurs','aides','BBZ','SK1','SK2/CK','TTF/TTG')
 and (m.is_admin or m.role='Administrateur' or (m.role='Responsable' and (private.department_position() in ('head','deputy') or target=m.group_code))))
$function$;
CREATE OR REPLACE FUNCTION private.can_group_approve(target_group text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'
 and m.group_code=target_group and target_group in ('BBZ','SK1','SK2/CK','TTF/TTG')
 and coalesce(private.department_position(),'')<>'head'
 and not (coalesce(private.department_position(),'')='deputy' and private.head_on_holiday()))
$function$;
CREATE OR REPLACE FUNCTION private.can_final_approve(first_approver uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select coalesce((select m.id<>first_approver and ((o.position='head' and not exists(select 1 from private.department_holidays h where h.member_id=m.id and (now() at time zone 'Europe/Paris')::date between h.starts_on and h.ends_on)) or (o.position='deputy' and private.head_on_holiday())) from public.members m join private.department_officers o on o.member_id=m.id where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'),false)
$function$;
CREATE OR REPLACE FUNCTION private.gap_managers(p_group text)
 RETURNS TABLE(id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.id from public.members m
  where m.active and m.role<>'Formation' and (
    m.is_admin or m.role='Administrateur' or m.can_plan or m.notify_absences
    or exists(select 1 from private.department_officers o where o.member_id=m.id)
    or (m.role='Responsable' and m.group_code=p_group))
$function$;
CREATE OR REPLACE FUNCTION private.can_manage_gap(p_group text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from private.gap_managers(p_group) g where g.id=private.me())
$function$;
CREATE OR REPLACE FUNCTION private.supply_actor()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT m.id FROM public.members m WHERE m.auth_user_id=auth.uid() AND m.active AND m.role<>'Formation' LIMIT 1
$function$;
CREATE OR REPLACE FUNCTION private.supply_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT CASE WHEN coalesce(m.is_admin,false) OR m.role='Administrateur' THEN 'admin' ELSE m.supply_role END
 FROM public.members m WHERE m.id=private.supply_actor()
$function$;
CREATE OR REPLACE FUNCTION private.contact_report_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select auth.uid() is not null and exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and (m.is_admin or m.id='8cb414e0-3c4b-416c-a90a-18936ac12b73'::uuid)) $function$;
CREATE OR REPLACE FUNCTION private.absence_recipients(p_group text, p_exclude uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT m.id FROM public.members m
 WHERE m.active AND m.auth_user_id IS NOT NULL AND m.id<>p_exclude
 AND (m.is_admin OR m.notify_absences
      OR EXISTS (SELECT 1 FROM private.department_officers o WHERE o.member_id=m.id)
      OR (m.role='Responsable' AND m.group_code=p_group));
$function$;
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
  if p_kind='minutes' then p_audience:='all'; p_group:=null; end if;
  if p_audience not in ('group','all') then raise exception 'Destinataires invalides'; end if;
  if p_audience='group' then
    if p_group is null or p_group='' then raise exception 'Choisis un groupe'; end if;
    if not privileged and p_group<>me.group_code then raise exception 'Tu ne peux écrire qu''à ton groupe'; end if;
  else
    if not privileged and p_kind='message' then raise exception 'Message à tous réservé à la direction'; end if;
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
declare me uuid:=private.my_member(); p public.posts%rowtype; priv boolean:=private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false);
begin
  if me is null then raise exception 'Accès interdit'; end if;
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
declare me uuid:=private.my_member(); p public.posts%rowtype; priv boolean:=private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false);
begin
  if me is null then raise exception 'Accès interdit'; end if;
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
 privileged:=private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false);
 if not (privileged or po.author_id=me.id) then raise exception 'Accès interdit';end if;
 return query select m.first_name,m.last_name,m.group_code,r.read_at from public.members m left join public.post_reads r on r.post_id=po.id and r.member_id=m.id
 where m.active and m.auth_user_id is not null and m.id is distinct from po.author_id and (po.audience='all' or m.group_code=po.group_code) order by m.first_name,m.last_name;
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
    from public.members m where m.active and m.role in ('Moniteur','Responsable','Aide') and m.id<>g.absent_member_id
      and not exists(select 1 from public.planning_services p where p.member_id=m.id and p.service_date=g.service_date)
      and not exists(select 1 from public.absences a where a.member_id=m.id and a.cancelled_at is null and g.service_date between a.date_from and a.date_to)),'[]'::jsonb);
end $function$;
CREATE OR REPLACE FUNCTION private.replace_service_gap(p_gap uuid, p_replacement uuid, p_motif text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.me(); g public.service_gaps%rowtype; ps public.planning_services%rowtype; who text; rep text; by_ text; txt text;
begin
  select * into g from public.service_gaps where id=p_gap;
  if not found or not private.can_manage_gap(g.group_code) then raise exception 'Accès interdit'; end if;
  if g.replacement_member_id is not null or g.closed_at is not null then raise exception 'Déjà traité'; end if;
  if length(trim(coalesce(p_motif,'')))<3 then raise exception 'Motif obligatoire'; end if;
  if not exists(select 1 from public.members where id=p_replacement and active and role in ('Moniteur','Responsable','Aide')) then raise exception 'Remplaçant invalide'; end if;
  if exists(select 1 from public.planning_services where member_id=p_replacement and service_date=g.service_date) then raise exception 'Déjà de service ce jour'; end if;
  select * into ps from public.planning_services where member_id=g.absent_member_id and service_date=g.service_date;
  if not found then raise exception 'Service introuvable'; end if;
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
CREATE OR REPLACE FUNCTION public.effectif_save_allergy(p_child_id uuid, p_date date, p_slot text, p_section text, p_allergens text[], p_instructions text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); ch public.children%rowtype;
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
select * into ch from public.children where id=p_child_id;
if not found then raise exception 'Enfant inconnu'; end if;
if private.effectif_writable_group(p_date,p_slot,p_section) is null OR private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,private.effectif_writable_group(p_date,p_slot,p_section),p_section) IS NOT TRUE then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or (p_date+1<(now() at time zone 'Europe/Paris')::date AND NOT private.effectif_late_allowed(p_date,p_slot,p_section)) then raise exception 'Date hors délai'; end if;
if coalesce(cardinality(p_allergens),0) not between 1 and 8 or exists(select 1 from unnest(p_allergens) a where a is null or length(trim(a)) not between 1 and 40) or length(coalesce(p_instructions,''))>300 then raise exception 'Fiche invalide'; end if;
insert into public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,created_by) values(ch.id,p_section,ch.id::text,ch.first_name,p_allergens,nullif(trim(p_instructions),''),me)
on conflict(child_id) where child_id is not null do update set allergens=excluded.allergens,instructions=excluded.instructions,updated_at=now(),created_by=me;
end $function$;
CREATE OR REPLACE FUNCTION public.effectif_can_select_group()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select coalesce((select m.active and (m.is_admin or m.can_select_effectif_group) from public.members m where m.id=private.my_member()),false)
$function$;
CREATE FUNCTION public.effectif_can_manage() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT private.effectif_can_manage() $$;
CREATE POLICY effectif_kids_admin_read ON public.effectif_kids FOR SELECT TO authenticated USING(private.is_admin());
CREATE POLICY effectif_marks_admin_read ON public.effectif_marks FOR SELECT TO authenticated USING(private.is_admin());
CREATE POLICY allergy_audit_admin ON public.effectif_allergy_audit FOR SELECT TO authenticated USING(private.is_admin());
CREATE POLICY group_history_admin ON public.effectif_group_history FOR SELECT TO authenticated USING(private.is_admin());
