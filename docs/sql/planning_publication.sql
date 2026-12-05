-- Planning publié, notifications, archive Excel 30 jours.
-- Ajouts uniquement : aucune table existante n'est modifiée.
-- Règle d'accès : administratrice, responsable du département (head) ou adjointe (deputy), comme planning_imports.

-- 1. Planning publié (conservé : jamais supprimé par l'archive)
create table public.planning_services (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  slot text not null check (slot in ('morning','afternoon')),
  group_code text not null check (group_code in ('BBZ','SK1','SK2/CK','TTF/TTG')),
  section text not null check (section in ('BABIES','SK1','SK2','CHAMPIONS','TOPTEENS','BABIES/SK1','SK2/CHAMPIONS')),
  member_id uuid not null references public.members(id),
  teacher boolean not null default false,
  import_id uuid references public.planning_imports(id),
  published_by uuid not null default auth.uid() references auth.users(id),
  published_at timestamptz not null default now(),
  unique (member_id, service_date)
);
create index planning_services_date_idx on public.planning_services (service_date);
alter table public.planning_services enable row level security;
revoke all on public.planning_services from anon, authenticated;
grant select on public.planning_services to authenticated;
-- Chaque membre lit ses propres services ; le planning complet passe par planning_month().
create policy planning_services_own_read on public.planning_services for select to authenticated
  using (member_id in (select id from public.members where auth_user_id=(select auth.uid()) and active));

-- 2. Notifications (conservées 6 mois, jamais les données métier associées)
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  kind text not null check (kind in ('planning_published','planning_teacher','info')),
  title text not null check (char_length(title)<=120),
  body text not null check (char_length(body)<=500),
  service_date date,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_member_idx on public.notifications (member_id, created_at desc);
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_own_read on public.notifications for select to authenticated
  using (member_id in (select id from public.members where auth_user_id=(select auth.uid())));
create policy notifications_own_mark_read on public.notifications for update to authenticated
  using (member_id in (select id from public.members where auth_user_id=(select auth.uid())))
  with check (member_id in (select id from public.members where auth_user_id=(select auth.uid())));

-- 3. Abonnements push (envoi par fonction serveur, étape suivante)
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
create policy push_own on public.push_subscriptions for all to authenticated
  using (member_id in (select id from public.members where auth_user_id=(select auth.uid()) and active))
  with check (member_id in (select id from public.members where auth_user_id=(select auth.uid()) and active));

-- 4. Archive du fichier Excel importé : supprimé dès la publication du planning, au plus tard après 30 jours
create table public.planning_import_files (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  import_id uuid references public.planning_imports(id) on delete set null,
  uploaded_by uuid not null default auth.uid() references auth.users(id),
  uploaded_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
alter table public.planning_import_files enable row level security;
revoke all on public.planning_import_files from anon, authenticated;
grant select, insert on public.planning_import_files to authenticated;
create policy planning_files_read on public.planning_import_files for select to authenticated
  using (private.is_active_member() and (private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false)));
create policy planning_files_insert on public.planning_import_files for insert to authenticated
  with check (uploaded_by=(select auth.uid()) and private.is_active_member() and (private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false)));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('planning-archive','planning-archive',false,5242880,array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;
create policy planning_archive_insert on storage.objects for insert to authenticated
  with check (bucket_id='planning-archive' and (storage.foldername(name))[1]=(select auth.uid())::text
    and private.is_active_member() and (private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false)));
create policy planning_archive_read on storage.objects for select to authenticated
  using (bucket_id='planning-archive' and private.is_active_member() and (private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false)));
-- Aucune politique de suppression côté navigateur : seule la fonction serveur de purge supprime.

-- 5. Planning complet d'un mois, lisible par tout membre actif
create or replace function private.planning_month(p_month date)
returns table(service_date date, slot text, group_code text, section text, member_id uuid, first_name text, last_name text, role text, teacher boolean)
language sql stable security definer set search_path='' as $$
  select s.service_date,s.slot,s.group_code,s.section,m.id,m.first_name,m.last_name,m.role,s.teacher
  from public.planning_services s join public.members m on m.id=s.member_id
  where auth.uid() is not null and private.is_active_member()
    and s.service_date >= date_trunc('month',p_month)::date and s.service_date < (date_trunc('month',p_month)+interval '1 month')::date
  order by s.service_date,s.slot,s.section
$$;
create or replace function public.planning_month(p_month date)
returns table(service_date date, slot text, group_code text, section text, member_id uuid, first_name text, last_name text, role text, teacher boolean)
language sql stable security invoker set search_path='' as $$ select * from private.planning_month(p_month) $$;
revoke all on function public.planning_month(date) from public, anon;
grant execute on function public.planning_month(date) to authenticated;
revoke all on function private.planning_month(date) from public, anon;
grant execute on function private.planning_month(date) to authenticated;

-- 6. Publication : copie le brouillon, remplace le mois seulement si demandé, notifie chaque mono
create or replace function private.publish_planning(p_import uuid, p_replace boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.planning_imports%rowtype; n_services int; n_notif int; existing int;
begin
  if auth.uid() is null or not private.is_active_member()
     or not (private.is_admin() or coalesce(private.department_position() in ('head','deputy'),false)) then
    raise exception 'Accès interdit';
  end if;
  select * into d from public.planning_imports where id=p_import;
  if not found then raise exception 'Brouillon introuvable'; end if;
  select count(*) into existing from public.planning_services
    where service_date >= d.month_start and service_date < (d.month_start + interval '1 month')::date;
  if existing>0 and not p_replace then raise exception 'Un planning est déjà publié pour ce mois'; end if;
  delete from public.planning_services
    where service_date >= d.month_start and service_date < (d.month_start + interval '1 month')::date;
  insert into public.planning_services (service_date,slot,group_code,section,member_id,teacher,import_id,published_by)
    select (a->>'service_date')::date,a->>'slot',a->>'group_code',a->>'section',(a->>'member_id')::uuid,(a->>'teacher')::boolean,d.id,auth.uid()
    from jsonb_array_elements(d.assignments) a;
  get diagnostics n_services = row_count;
  insert into public.notifications (member_id,kind,title,body,service_date)
    select s.member_id,
      case when s.teacher then 'planning_teacher' else 'planning_published' end,
      case when s.teacher then 'Tu enseignes ce dimanche' else 'Nouveau planning publié' end,
      case when s.teacher then 'Tu es désigné(e) pour enseigner le '||string_agg(to_char(s.service_date,'DD/MM'),', ' order by s.service_date)||'.'
           else 'Ton planning de '||to_char(d.month_start,'MM/YYYY')||' est disponible.' end,
      min(s.service_date)
    from public.planning_services s where s.import_id=d.id
    group by s.member_id, s.teacher;
  get diagnostics n_notif = row_count;
  -- Le planning est implanté : le fichier Excel source est marqué à supprimer (purge serveur).
  update public.planning_import_files set expires_at=now() where import_id=d.id;
  return jsonb_build_object('services',n_services,'notifications',n_notif);
end $$;
create or replace function public.publish_planning(p_import uuid, p_replace boolean default false)
returns jsonb language sql security invoker set search_path='' as $$ select private.publish_planning(p_import,p_replace) $$;
revoke all on function public.publish_planning(uuid,boolean) from public, anon;
grant execute on function public.publish_planning(uuid,boolean) to authenticated;
revoke all on function private.publish_planning(uuid,boolean) from public, anon;
grant execute on function private.publish_planning(uuid,boolean) to authenticated;

-- 7. Nettoyage quotidien des notifications de plus de 6 mois (jamais les données métier)
create extension if not exists pg_cron;
select cron.schedule('purge-old-notifications','15 3 * * *',$$delete from public.notifications where created_at < now() - interval '6 months'$$);


-- 8. Purge du fichier Excel : fonction serveur purge-planning-archive (Edge Function), appelée toutes les heures.
create extension if not exists pg_net;
select cron.schedule('purge-planning-archive','5 * * * *',$$select net.http_post(url:='https://ssjtajnqcdyfhzafllwh.supabase.co/functions/v1/purge-planning-archive',headers:='{"Content-Type":"application/json"}'::jsonb,body:='{}'::jsonb)$$);
