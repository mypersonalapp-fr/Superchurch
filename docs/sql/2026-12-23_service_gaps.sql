-- « Signaler un manque » : un mono de service signale qu'une personne de son service n'est pas arrivée.
-- Ajouts uniquement. Règles : seulement le jour du service (heure de Paris), seulement les personnes du même service
-- (même date, même créneau, même section). La personne absente est prévenue et justifie ; responsables du groupe,
-- équipe de coordination (planning / absences) et administration sont alertés ; remplacement avec motif et trace.

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'planning_published','planning_teacher','info','message','minutes','absence','absence_unjustified','absence_reminder',
  'planning_counter','bilan_received','service_gap','service_gap_alert','service_gap_update']));

create table public.service_gaps (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  slot text not null,
  group_code text not null,
  section text not null,
  absent_member_id uuid not null references public.members(id),
  reported_by uuid not null references public.members(id),
  reported_at timestamptz not null default now(),
  reason text check (reason in ('Maladie','Imprévu','Oubli','Autre')),
  comment text check (char_length(comment)<=300),
  justified_at timestamptz,
  replacement_member_id uuid references public.members(id),
  replaced_by uuid references public.members(id),
  replaced_at timestamptz,
  replace_reason text check (char_length(replace_reason)<=300),
  unique (absent_member_id, service_date)
);
alter table public.service_gaps enable row level security;
revoke all on public.service_gaps from anon, authenticated;
-- Aucun accès direct : tout passe par les fonctions ci-dessous.

create or replace function private.paris_today() returns date language sql stable set search_path='' as
$$ select (now() at time zone 'Europe/Paris')::date $$;

create or replace function private.me() returns uuid language sql stable security definer set search_path='' as
$$ select id from public.members where auth_user_id=(select auth.uid()) and active and role<>'Formation' $$;

-- Personnes qui reçoivent l'alerte et peuvent décider du remplacement pour un groupe donné.
create or replace function private.gap_managers(p_group text) returns table(id uuid) language sql stable security definer set search_path='' as $$
  select m.id from public.members m
  where m.active and m.role<>'Formation' and (
    m.is_admin or m.role='Administrateur' or m.can_plan or m.notify_absences
    or exists(select 1 from private.department_officers o where o.member_id=m.id)
    or (m.role='Responsable' and m.group_code=p_group))
$$;
create or replace function private.can_manage_gap(p_group text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.gap_managers(p_group) g where g.id=private.me())
$$;

create or replace function private.nice(n text) returns text language sql immutable set search_path='' as $$ select initcap(lower(coalesce(n,''))) $$;

-- Mon service d'aujourd'hui, mes collègues de service, et les manques déjà signalés.
create or replace function private.my_service_today() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=private.me(); s public.planning_services%rowtype; d date:=private.paris_today();
begin
  if me is null then return null; end if;
  select * into s from public.planning_services where member_id=me and service_date=d;
  if not found then return null; end if;
  return jsonb_build_object('date',d,'slot',s.slot,'section',s.section,'group',s.group_code,
    'mates',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'first_name',m.first_name,'last_name',m.last_name,'role',m.role,
        'reported',exists(select 1 from public.service_gaps g where g.absent_member_id=m.id and g.service_date=d)) order by m.first_name)
      from public.planning_services p join public.members m on m.id=p.member_id
      where p.service_date=d and p.slot=s.slot and p.section=s.section and p.member_id<>me and m.active),'[]'::jsonb));
end $$;

create or replace function private.report_service_gap(p_absent uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=private.me(); d date:=private.paris_today(); mine public.planning_services%rowtype; theirs public.planning_services%rowtype;
  gid uuid; who text; rep text; mgr record; dtxt text;
begin
  if auth.uid() is null or me is null then raise exception 'Accès interdit'; end if;
  select * into mine from public.planning_services where member_id=me and service_date=d;
  if not found then raise exception 'Tu n’es pas de service aujourd’hui'; end if;
  select * into theirs from public.planning_services where member_id=p_absent and service_date=d and slot=mine.slot and section=mine.section;
  if not found or p_absent=me then raise exception 'Cette personne n’est pas dans ton service'; end if;
  if exists(select 1 from public.service_gaps where absent_member_id=p_absent and service_date=d) then raise exception 'Déjà signalé'; end if;
  insert into public.service_gaps(service_date,slot,group_code,section,absent_member_id,reported_by)
    values(d,theirs.slot,theirs.group_code,theirs.section,p_absent,me) returning id into gid;
  select private.nice(first_name) into who from public.members where id=p_absent;
  select private.nice(first_name) into rep from public.members where id=me;
  dtxt:=to_char(d,'DD/MM');
  insert into public.notifications(member_id,kind,title,body,service_date)
    values(p_absent,'service_gap','On t’attend à ton service','Ton équipe ('||theirs.section||') t’attend ce dimanche '||dtxt||'. Ouvre le calendrier et justifie ton absence.',d);
  insert into public.notifications(member_id,kind,title,body,service_date)
    select g.id,'service_gap_alert','Manque en '||theirs.section||' : '||who,who||' n’est pas arrivé(e) à son service ('||theirs.section||', '||dtxt||'). Signalé par '||rep||'. Un remplaçant est à décider.',d
    from private.gap_managers(theirs.group_code) g where g.id<>p_absent;
  return jsonb_build_object('id',gid);
end $$;

create or replace function private.justify_service_gap(p_gap uuid, p_reason text, p_comment text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=private.me(); g public.service_gaps%rowtype; who text;
begin
  if me is null then raise exception 'Accès interdit'; end if;
  select * into g from public.service_gaps where id=p_gap and absent_member_id=me;
  if not found then raise exception 'Introuvable'; end if;
  if g.justified_at is not null then raise exception 'Déjà justifié'; end if;
  if p_reason not in ('Maladie','Imprévu','Oubli','Autre') then raise exception 'Motif invalide'; end if;
  update public.service_gaps set reason=p_reason, comment=nullif(left(trim(coalesce(p_comment,'')),300),''), justified_at=now() where id=p_gap;
  select private.nice(first_name) into who from public.members where id=me;
  insert into public.notifications(member_id,kind,title,body,service_date)
    select m.id,'service_gap_update',who||' a justifié son absence','Motif : '||p_reason||coalesce(' — '||nullif(left(trim(coalesce(p_comment,'')),300),''),'')||'. ('||g.section||', '||to_char(g.service_date,'DD/MM')||')',g.service_date
    from private.gap_managers(g.group_code) m where m.id<>me;
end $$;

-- Pour les responsables / coordination / administration : manques du jour (et non remplacés des 7 derniers jours).
create or replace function private.service_gaps_open() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=private.me();
begin
  if me is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'date',g.service_date,'section',g.section,'group',g.group_code,
      'absent_id',g.absent_member_id,'absent',private.nice(a.first_name),'reported_by',private.nice(r.first_name),'reported_at',g.reported_at,
      'reason',g.reason,'comment',g.comment,'justified',g.justified_at is not null,
      'replacement',private.nice(x.first_name),'replacement_id',g.replacement_member_id) order by g.reported_at desc)
    from public.service_gaps g join public.members a on a.id=g.absent_member_id join public.members r on r.id=g.reported_by
    left join public.members x on x.id=g.replacement_member_id
    where g.service_date>=private.paris_today()-7 and private.can_manage_gap(g.group_code)),'[]'::jsonb);
end $$;

create or replace function private.gap_candidates(p_gap uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g public.service_gaps%rowtype;
begin
  select * into g from public.service_gaps where id=p_gap;
  if not found or not private.can_manage_gap(g.group_code) then raise exception 'Accès interdit'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'first_name',private.nice(m.first_name),'group',m.group_code,'role',m.role) order by m.group_code,m.first_name)
    from public.members m where m.active and m.role in ('Moniteur','Responsable','Aide') and m.id<>g.absent_member_id
      and not exists(select 1 from public.planning_services p where p.member_id=m.id and p.service_date=g.service_date)
      and not exists(select 1 from public.absences a where a.member_id=m.id and a.cancelled_at is null and g.service_date between a.date_from and a.date_to)),'[]'::jsonb);
end $$;

create or replace function private.replace_service_gap(p_gap uuid, p_replacement uuid, p_motif text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=private.me(); g public.service_gaps%rowtype; ps public.planning_services%rowtype; who text; rep text; by_ text; txt text;
begin
  select * into g from public.service_gaps where id=p_gap;
  if not found or not private.can_manage_gap(g.group_code) then raise exception 'Accès interdit'; end if;
  if g.replacement_member_id is not null then raise exception 'Déjà remplacé'; end if;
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
end $$;

-- Passerelles publiques (les fonctions privées vérifient tout elles-mêmes)
create or replace function public.my_service_today() returns jsonb language sql stable set search_path='' as $$ select private.my_service_today() $$;
create or replace function public.report_service_gap(p_absent uuid) returns jsonb language sql set search_path='' as $$ select private.report_service_gap(p_absent) $$;
create or replace function public.justify_service_gap(p_gap uuid,p_reason text,p_comment text) returns void language sql set search_path='' as $$ select private.justify_service_gap(p_gap,p_reason,p_comment) $$;
create or replace function public.service_gaps_open() returns jsonb language sql stable set search_path='' as $$ select private.service_gaps_open() $$;
create or replace function public.gap_candidates(p_gap uuid) returns jsonb language sql stable set search_path='' as $$ select private.gap_candidates(p_gap) $$;
create or replace function public.replace_service_gap(p_gap uuid,p_replacement uuid,p_motif text) returns void language sql set search_path='' as $$ select private.replace_service_gap(p_gap,p_replacement,p_motif) $$;
-- Mon manque à justifier (la personne absente)
create or replace function private.my_open_gap() returns jsonb language sql stable security definer set search_path='' as $$
  select (select jsonb_build_object('id',g.id,'section',g.section,'date',g.service_date,'justified',g.justified_at is not null,'reason',g.reason)
    from public.service_gaps g where g.absent_member_id=private.me() and g.service_date=private.paris_today())
$$;
create or replace function public.my_open_gap() returns jsonb language sql stable set search_path='' as $$ select private.my_open_gap() $$;

do $$ declare f text; begin
  foreach f in array array['private.paris_today()','private.me()','private.gap_managers(text)','private.can_manage_gap(text)','private.nice(text)','private.my_service_today()','private.report_service_gap(uuid)','private.justify_service_gap(uuid,text,text)','private.service_gaps_open()','private.gap_candidates(uuid)','private.replace_service_gap(uuid,uuid,text)','private.my_open_gap()',
    'public.my_service_today()','public.report_service_gap(uuid)','public.justify_service_gap(uuid,text,text)','public.service_gaps_open()','public.gap_candidates(uuid)','public.replace_service_gap(uuid,uuid,text)','public.my_open_gap()'] loop
    execute 'revoke all on function '||f||' from public, anon';
    execute 'grant execute on function '||f||' to authenticated';
  end loop; end $$;

-- Ajout : « Pas besoin de remplaçant » (colonnes closed_at, closed_by, close_reason ; fonction close_service_gap).
-- Appliqué en base par la migration service_gaps_sans_remplacant (service_gaps_open et replace_service_gap mises à jour).
