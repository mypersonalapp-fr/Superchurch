-- Candidat : droits Gladys, vérifié contre les définitions officielles le 30/12/2026.
-- Ne pas exécuter sans validation de la migration officielle.
CREATE OR REPLACE FUNCTION private.gap_managers(p_group text)
 RETURNS TABLE(id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.id from public.members m
  where m.active and m.role<>'Formation' and (
    m.is_admin or m.role='Administrateur' or m.can_plan or m.notify_absences
    or exists(select 1 from private.department_officers o where o.member_id=m.id and (o.position<>'deputy' or private.head_on_holiday()))
    or (m.role='Responsable' and m.group_code=p_group))
$function$;

CREATE OR REPLACE FUNCTION private.replace_service_gap(p_gap uuid, p_replacement uuid, p_motif text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.me(); g public.service_gaps%rowtype; ps public.planning_services%rowtype; who text; rep text; by_ text; txt text;
begin
  if private.department_position()='deputy' and not private.head_on_holiday() then raise exception 'Validation finale réservée à Afie hors vacances'; end if;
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

CREATE OR REPLACE FUNCTION private.close_service_gap(p_gap uuid, p_motif text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.me(); g public.service_gaps%rowtype; who text; by_ text; txt text; mo text:=nullif(left(trim(coalesce(p_motif,'')),300),'');
begin
  if private.department_position()='deputy' and not private.head_on_holiday() then raise exception 'Validation finale réservée à Afie hors vacances'; end if;
  select * into g from public.service_gaps where id=p_gap;
  if not found or not private.can_manage_gap(g.group_code) then raise exception 'Accès interdit'; end if;
  if g.replacement_member_id is not null or g.closed_at is not null then raise exception 'Déjà traité'; end if;
  update public.service_gaps set closed_at=now(), closed_by=me, close_reason=mo where id=p_gap;
  select private.nice(first_name) into who from public.members where id=g.absent_member_id;
  select private.nice(first_name) into by_ from public.members where id=me;
  txt:='Pas de remplaçant nécessaire pour '||who||' ('||g.section||', '||to_char(g.service_date,'DD/MM')||')'||coalesce('. Motif : '||mo,'')||'. Décidé par '||by_||'.';
  insert into public.notifications(member_id,kind,title,body,service_date)
    select distinct x.id,'service_gap_update','Pas de remplaçant nécessaire',txt,g.service_date from (
      select g.absent_member_id id union select g.reported_by union select id from private.gap_managers(g.group_code)) x where x.id<>me;
end $function$;

CREATE OR REPLACE FUNCTION private.absence_recipients(p_group text, p_exclude uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT m.id FROM public.members m
 WHERE m.active AND m.auth_user_id IS NOT NULL AND m.id<>p_exclude
 AND (m.is_admin OR m.notify_absences
      OR EXISTS (SELECT 1 FROM private.department_officers o WHERE o.member_id=m.id AND o.position<>'deputy')
      OR (m.role='Responsable' AND m.group_code=p_group));
$function$;

CREATE OR REPLACE FUNCTION private.planning_import_directory()
 RETURNS TABLE(id uuid, first_name text, last_name text, group_code text, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select m.id,m.first_name,m.last_name,m.group_code,m.role from public.members m where auth.uid() is not null and private.is_active_member() and (private.is_admin() or private.department_position()='head') and m.active and m.role in ('Responsable','Moniteur','Aide')
$function$;

CREATE OR REPLACE FUNCTION private.edit_post(p_id uuid, p_title text, p_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); p public.posts%rowtype; priv boolean:=private.is_admin() or coalesce(private.department_position()='head',false);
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
declare me uuid:=private.my_member(); p public.posts%rowtype; priv boolean:=private.is_admin() or coalesce(private.department_position()='head',false);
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
 privileged:=private.is_admin() or coalesce(private.department_position()='head',false);
 if not (privileged or po.author_id=me.id) then raise exception 'Accès interdit';end if;
 return query select m.first_name,m.last_name,m.group_code,r.read_at from public.members m left join public.post_reads r on r.post_id=po.id and r.member_id=m.id
 where m.active and m.auth_user_id is not null and m.id is distinct from po.author_id and (po.audience='all' or m.group_code=po.group_code) order by m.first_name,m.last_name;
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
  if p_kind='minutes' then
    if private.department_position()='deputy' then p_audience:='group'; p_group:=me.group_code;
    else p_audience:='all'; p_group:=null; end if;
  end if;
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
