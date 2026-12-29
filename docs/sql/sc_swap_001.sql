-- SC-SWAP-001. Echanges de services : uniquement planning publié.
-- Migration additive, aucune modification de données à l'installation.
begin;
create table private.sc_service_swaps (
 id uuid primary key default gen_random_uuid(),
 requester uuid not null references public.members(id) on delete cascade,
 recipient uuid not null references public.members(id) on delete cascade,
 own_service uuid not null, other_service uuid not null,
 own_snapshot jsonb not null, other_snapshot jsonb not null,
 group_code text not null,
 state text not null default 'pending_recipient' check (state in ('pending_recipient','pending_group','pending_head','approved','refused','cancelled','obsolete')),
 group_approver uuid references public.members(id) on delete set null,
 final_approver uuid references public.members(id) on delete set null,
 decision_by uuid references public.members(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(requester<>recipient), check(own_service<>other_service)
);
create table private.sc_service_swap_reservations (
 service_id uuid primary key, swap_id uuid not null references private.sc_service_swaps(id) on delete cascade
);
alter table private.sc_service_swaps enable row level security;
alter table private.sc_service_swap_reservations enable row level security;
revoke all on private.sc_service_swaps,private.sc_service_swap_reservations from public,anon,authenticated;
create index sc_service_swap_requester_idx on private.sc_service_swaps(requester,created_at desc);
create index sc_service_swap_recipient_idx on private.sc_service_swaps(recipient,created_at desc);
create index sc_service_swap_group_idx on private.sc_service_swaps(group_code,created_at desc);
create index sc_service_swap_reservation_swap_idx on private.sc_service_swap_reservations(swap_id);

create function private.sc_swap_member() returns uuid language sql stable security definer set search_path='' as $$
 select id from public.members where auth_user_id=auth.uid() and active and role<>'Formation'
$$;
create function private.sc_swap_snapshot(p public.planning_services) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',p.id,'member_id',p.member_id,'service_date',p.service_date,'slot',p.slot,'section',p.section,'group_code',p.group_code,'teacher',p.teacher,'counter',p.counter,'import_id',p.import_id)
$$;
create function private.sc_swap_valid(p_own uuid,p_other uuid,p_requester uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists (
 select 1 from public.planning_services a join public.planning_services b on b.id=p_other
 join public.members ma on ma.id=a.member_id join public.members mb on mb.id=b.member_id
 where a.id=p_own and a.member_id=p_requester and a.member_id<>b.member_id
   and a.service_date<>b.service_date and a.service_date >= (now() at time zone 'Europe/Paris')::date and b.service_date >= (now() at time zone 'Europe/Paris')::date
   and a.group_code=b.group_code and ma.active and mb.active and ma.auth_user_id is not null and mb.auth_user_id is not null
   and ma.role<>'Formation' and mb.role<>'Formation'
   and ((ma.role='Aide')=(mb.role='Aide')) and ((ma.role='Responsable')=(mb.role='Responsable'))
   and not exists(select 1 from public.absences x where x.cancelled_at is null and ((x.member_id=a.member_id and b.service_date between x.date_from and x.date_to) or (x.member_id=b.member_id and a.service_date between x.date_from and x.date_to)))
   and not exists(select 1 from public.planning_services x where (x.member_id=a.member_id and x.service_date=b.service_date) or (x.member_id=b.member_id and x.service_date=a.service_date))
   and not exists(select 1 from public.sunday_reports x where (x.service_date=a.service_date and x.slot=a.slot and x.section=a.section and x.group_code=a.group_code) or (x.service_date=b.service_date and x.slot=b.slot and x.section=b.section and x.group_code=b.group_code))
 )
$$;
create function private.sc_swap_current(r private.sc_service_swaps) returns boolean language sql stable security definer set search_path='' as $$
 select private.sc_swap_valid(r.own_service,r.other_service,r.requester)
 and exists(select 1 from public.planning_services p where p.id=r.own_service and private.sc_swap_snapshot(p)=r.own_snapshot)
 and exists(select 1 from public.planning_services p where p.id=r.other_service and private.sc_swap_snapshot(p)=r.other_snapshot)
$$;
create function private.sc_swap_notify(r private.sc_service_swaps,p_stage text) returns void language plpgsql security definer set search_path='' as $$
declare message_title text; message_body text;
begin
 message_title:=case p_stage when 'pending_recipient' then 'Nouvelle demande d’échange de service' when 'pending_group' then 'Échange : validation du groupe' when 'pending_head' then 'Échange : validation finale' when 'approved' then 'Échange de services validé' when 'cancelled' then 'Demande d’échange annulée' when 'obsolete' then 'Échange devenu indisponible' else 'Demande d’échange refusée' end;
 message_body:=case p_stage when 'pending_recipient' then 'Consulte Calendrier → Mes échanges. Le planning reste inchangé tant que toutes les validations ne sont pas obtenues.' when 'pending_group' then 'Le mono sollicité a accepté. Consulte Calendrier → Mes échanges.' when 'pending_head' then 'Le responsable du groupe a validé. Consulte Calendrier → Mes échanges.' when 'approved' then 'Les deux services ont été échangés. Consulte ton calendrier actualisé.' else 'Le planning n’a pas été modifié par cette demande. Consulte Calendrier → Mes échanges.' end;
 insert into public.notifications(member_id,kind,title,body,service_date)
 select distinct m.id,'info',message_title,message_body,(r.own_snapshot->>'service_date')::date
 from public.members m left join private.department_officers o on o.member_id=m.id
 where m.active and (
   (p_stage='pending_recipient' and (m.id=r.recipient or (m.role='Responsable' and m.group_code=r.group_code) or o.position='head'))
   or (p_stage='pending_group' and (m.id=r.requester or (m.role='Responsable' and m.group_code=r.group_code)))
   or (p_stage='pending_head' and (m.id in (r.requester,r.recipient) or o.position='head' or (o.position='deputy' and private.head_on_holiday())))
   or (p_stage in ('approved','refused','cancelled','obsolete') and (m.id in (r.requester,r.recipient) or (m.role='Responsable' and m.group_code=r.group_code) or o.position='head' or (o.position='deputy' and private.head_on_holiday())))
 );
end $$;
create function private.sc_swap_cleanup() returns void language plpgsql security definer set search_path='' as $$
declare r private.sc_service_swaps;
begin
 for r in select * from private.sc_service_swaps s where s.state in ('pending_recipient','pending_group','pending_head') and not private.sc_swap_current(s) for update skip locked loop
  update private.sc_service_swaps set state='obsolete',updated_at=now() where id=r.id;
  delete from private.sc_service_swap_reservations where swap_id=r.id;
  -- no notification flood from listing; actual next action informs participants
 end loop;
end $$;

create function private.sc_swap_candidates(p_service uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=private.sc_swap_member(); result jsonb;
begin
 if me is null then raise exception 'Accès interdit' using errcode='42501';end if;
 if not exists(select 1 from public.planning_services where id=p_service and member_id=me) then raise exception 'Service indisponible' using errcode='42501';end if;
 if exists(select 1 from private.sc_service_swap_reservations x join private.sc_service_swaps s on s.id=x.swap_id where x.service_id=p_service and private.sc_swap_current(s)) then return '[]'::jsonb;end if;
 select coalesce(jsonb_agg(q order by q.service_date,q.name),'[]'::jsonb) into result from (
  select s.id,s.service_date,s.slot,s.group_code,s.section,s.teacher,s.counter,m.first_name||coalesce(' '||m.last_name,'') as name
  from public.planning_services s join public.members m on m.id=s.member_id
  where private.sc_swap_valid(p_service,s.id,me) and not exists(select 1 from private.sc_service_swap_reservations x join private.sc_service_swaps r on r.id=x.swap_id where x.service_id=s.id and private.sc_swap_current(r))
  order by s.service_date,m.first_name limit 100
 ) q;
 return result;
end $$;

create function private.sc_swap_request(p_own uuid,p_other uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=private.sc_swap_member(); a public.planning_services; b public.planning_services; r private.sc_service_swaps;
begin
 if me is null then raise exception 'Accès interdit' using errcode='42501';end if;
 -- same order as final validation, and no competing requests for either service
 perform private.sc_swap_cleanup();
 perform id from public.planning_services where id in (p_own,p_other) order by id for update;
 select * into a from public.planning_services where id=p_own;
 select * into b from public.planning_services where id=p_other;
 if not private.sc_swap_valid(p_own,p_other,me) then raise exception 'Ces services ne peuvent plus être échangés';end if;
 if exists(select 1 from private.sc_service_swap_reservations where service_id in (p_own,p_other)) then raise exception 'Un échange est déjà en cours pour ce service';end if;
 insert into private.sc_service_swaps(requester,recipient,own_service,other_service,own_snapshot,other_snapshot,group_code)
 values(me,b.member_id,a.id,b.id,private.sc_swap_snapshot(a),private.sc_swap_snapshot(b),a.group_code) returning * into r;
 insert into private.sc_service_swap_reservations(service_id,swap_id) values(a.id,r.id),(b.id,r.id);
 perform private.sc_swap_notify(r,'pending_recipient');
 return jsonb_build_object('id',r.id,'state',r.state);
end $$;

create function private.sc_swap_list() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=private.sc_swap_member(); result jsonb;
begin
 if me is null then raise exception 'Accès interdit' using errcode='42501';end if;
 select coalesce(jsonb_agg(q order by q.created_at desc),'[]'::jsonb) into result from(
 select r.id,r.requester,r.recipient,ma.first_name as requester_name,mb.first_name as recipient_name,
 r.own_snapshot - 'member_id' - 'import_id' as own_service,r.other_snapshot - 'member_id' - 'import_id' as other_service,
 r.group_code,case when r.state in ('pending_recipient','pending_group','pending_head') and not private.sc_swap_current(r) then 'obsolete' else r.state end as state,r.created_at,r.updated_at,
 (r.state='pending_recipient' and r.recipient=me or r.state='pending_group' and private.can_group_approve(r.group_code) or r.state='pending_head' and private.can_final_approve(r.group_approver)) and private.sc_swap_current(r) as can_decide,
 r.requester=me and r.state in ('pending_recipient','pending_group','pending_head') and private.sc_swap_current(r) as can_cancel,
 case when private.head_on_holiday() then 'Gladys' else 'Afie' end as final_label
 from private.sc_service_swaps r join public.members ma on ma.id=r.requester join public.members mb on mb.id=r.recipient
 where me in (r.requester,r.recipient) or private.can_group_approve(r.group_code) or private.department_position()='head' or (private.department_position()='deputy' and private.head_on_holiday())
 order by r.created_at desc limit 200
 ) q;
 return result;
end $$;

create function private.sc_swap_action(p_id uuid,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=private.sc_swap_member(); r private.sc_service_swaps; next_state text; may_decide boolean;
begin
 if me is null then raise exception 'Accès interdit' using errcode='42501';end if;
 select * into r from private.sc_service_swaps where id=p_id for update;
 if not found or r.state not in ('pending_recipient','pending_group','pending_head') then raise exception 'Demande indisponible';end if;
 may_decide:=case r.state when 'pending_recipient' then me=r.recipient when 'pending_group' then private.can_group_approve(r.group_code) when 'pending_head' then private.can_final_approve(r.group_approver) else false end;
 if p_action='cancel' then if me<>r.requester then raise exception 'Accès interdit' using errcode='42501';end if;
 elsif p_action not in ('accept','refuse') or not coalesce(may_decide,false) then raise exception 'Accès interdit' using errcode='42501';end if;
 perform id from public.planning_services where id in (r.own_service,r.other_service) order by id for update;
 if not private.sc_swap_current(r) then next_state:='obsolete';
 elsif p_action='cancel' then next_state:='cancelled';
 elsif p_action='refuse' then next_state:='refused';
 elsif r.state='pending_recipient' then next_state:='pending_group';
 elsif r.state='pending_group' then next_state:='pending_head';
 else
  -- planning rows are protected by row locks; unique(member_id,service_date) also prevents conflicts.
  update public.planning_services p set member_id=case when p.id=r.own_service then r.recipient else r.requester end where p.id in(r.own_service,r.other_service);
  next_state:='approved';
 end if;
 update private.sc_service_swaps set state=next_state,updated_at=now(),group_approver=case when next_state='pending_head' then me else group_approver end,final_approver=case when next_state='approved' then me else final_approver end,decision_by=case when next_state in ('approved','refused','cancelled','obsolete') then me else decision_by end where id=r.id returning * into r;
 if next_state in ('approved','refused','cancelled','obsolete') then delete from private.sc_service_swap_reservations where swap_id=r.id;end if;
 perform private.sc_swap_notify(r,next_state);
 return jsonb_build_object('id',r.id,'state',r.state);
end $$;

-- Expose only narrow authenticated RPCs. The private helpers are not callable by clients.
create function public.sc_swap_candidates(p_service uuid) returns jsonb language sql stable set search_path='' as $$select private.sc_swap_candidates(p_service)$$;
create function public.sc_swap_request(p_own uuid,p_other uuid) returns jsonb language sql set search_path='' as $$select private.sc_swap_request(p_own,p_other)$$;
create function public.sc_swap_list() returns jsonb language sql stable set search_path='' as $$select private.sc_swap_list()$$;
create function public.sc_swap_action(p_id uuid,p_action text) returns jsonb language sql set search_path='' as $$select private.sc_swap_action(p_id,p_action)$$;
revoke all on function private.sc_swap_member(),private.sc_swap_snapshot(public.planning_services),private.sc_swap_valid(uuid,uuid,uuid),private.sc_swap_current(private.sc_service_swaps),private.sc_swap_notify(private.sc_service_swaps,text),private.sc_swap_cleanup() from public,anon,authenticated;
revoke all on function private.sc_swap_candidates(uuid),private.sc_swap_request(uuid,uuid),private.sc_swap_list(),private.sc_swap_action(uuid,text),public.sc_swap_candidates(uuid),public.sc_swap_request(uuid,uuid),public.sc_swap_list(),public.sc_swap_action(uuid,text) from public,anon,authenticated;
grant execute on function private.sc_swap_candidates(uuid),private.sc_swap_request(uuid,uuid),private.sc_swap_list(),private.sc_swap_action(uuid,text),public.sc_swap_candidates(uuid),public.sc_swap_request(uuid,uuid),public.sc_swap_list(),public.sc_swap_action(uuid,text) to authenticated;
commit;

