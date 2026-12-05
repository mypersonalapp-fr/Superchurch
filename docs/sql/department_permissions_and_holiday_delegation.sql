create table private.department_officers (
 position text primary key check(position in ('head','deputy')),
 member_id uuid not null unique references public.members(id)
);
create table private.department_holidays (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members(id),
 starts_on date not null, ends_on date not null,
 check(ends_on>=starts_on)
);
alter table private.department_officers enable row level security;
alter table private.department_holidays enable row level security;
revoke all on private.department_officers,private.department_holidays from public,anon,authenticated;
create function private.department_position() returns text language sql stable security definer set search_path='' as $$
 select o.position from private.department_officers o join public.members m on m.id=o.member_id
 where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'
$$;
create function private.head_on_holiday() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.department_holidays h join private.department_officers o on o.member_id=h.member_id and o.position='head'
 where (now() at time zone 'Europe/Paris')::date between h.starts_on and h.ends_on)
$$;
create function private.can_final_approve(first_approver uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select m.id<>first_approver and
 ((o.position='head' and not private.head_on_holiday()) or (o.position='deputy' and private.head_on_holiday()))
 from public.members m join private.department_officers o on o.member_id=m.id
 where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'),false)
$$;
create function private.can_group_approve(target_group text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'
 and m.group_code=target_group and target_group in ('BBZ','SK1','SK2/CK','TTF/TTG')
 and not (coalesce(private.department_position(),'')='deputy' and private.head_on_holiday()))
$$;
create function private.can_publish_to(target text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role<>'Formation'
 and target in ('all','responsables','moniteurs','aides','BBZ','SK1','SK2/CK','TTF/TTG')
 and (m.is_admin or m.role='Administrateur' or (m.role='Responsable' and (private.department_position() in ('head','deputy') or target=m.group_code))))
$$;
create function private.can_department_stats() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role<>'Formation' and (m.is_admin or m.role='Administrateur' or private.department_position()='head'))
$$;
revoke all on function private.department_position(),private.head_on_holiday(),private.can_final_approve(uuid),private.can_group_approve(text),private.can_publish_to(text),private.can_department_stats() from public,anon,authenticated;
grant execute on function private.department_position(),private.can_final_approve(uuid),private.can_group_approve(text),private.can_publish_to(text),private.can_department_stats() to authenticated;
