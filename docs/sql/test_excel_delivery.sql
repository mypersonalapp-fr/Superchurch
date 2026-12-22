-- ONLY Superchurch Test. Never apply to production.
create table private.sc_test_config (singleton boolean primary key default true check(singleton), simulation boolean not null default true check(simulation), afie_id uuid references public.members(id));
insert into private.sc_test_config(afie_id) select id from public.members where lower(first_name)='afie' and lower(last_name)='lusa';
create table private.sc_test_batches (id uuid primary key default gen_random_uuid(), month text not null check(month ~ '^[0-9]{4}-[0-9]{2}$'), payload jsonb not null, created_at timestamptz not null default now(), actor uuid not null);
create table private.sc_test_targets (batch uuid references private.sc_test_batches(id), identity text, label text not null, member_id uuid references public.members(id), items jsonb not null, reason text, primary key(batch,identity));
create table private.sc_test_journal (batch uuid references private.sc_test_batches(id), identity text, member_id uuid, status text not null check(status in ('blocked','simulated','resynchronized')), reason text, actor uuid not null, at timestamptz not null default now(), fingerprint text not null, primary key(batch,identity,fingerprint));
alter table private.sc_test_config enable row level security;
alter table private.sc_test_batches enable row level security;
alter table private.sc_test_targets enable row level security;
alter table private.sc_test_journal enable row level security;
revoke all on private.sc_test_config,private.sc_test_batches,private.sc_test_targets,private.sc_test_journal from public,anon,authenticated;
create function private.sc_test_reason(mid uuid) returns text language sql stable set search_path='' as $$
 select case when mid is null then 'Fiche inexistante ou correspondance non résolue'
 when m.id is null then 'Fiche inexistante'
 else nullif(concat_ws(' · ',case when not m.active then 'Fiche inactive' end,
 case when nullif(trim(m.email),'') is null then 'E-mail manquant' when m.email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then 'E-mail invalide' end,
 case when m.auth_user_id is null then 'Compte non rattaché' when u.email_confirmed_at is null then 'Compte non confirmé' when not exists(select 1 from public.member_personal p where p.user_id=m.auth_user_id) then 'Profil de connexion incomplet' end,
 case when nullif(trim(m.last_name),'') is null then 'Nom de famille manquant' end),'') end
 from (select mid) x left join public.members m on m.id=x.mid left join auth.users u on u.id=m.auth_user_id
$$;
create function private.sc_test_api(action text, data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me public.members%rowtype; privileged boolean; bid uuid; batch_row private.sc_test_batches%rowtype; target_row private.sc_test_targets%rowtype; rec record; mid uuid; why text; fp text; result jsonb; k text; label text; v_payload jsonb; ids uuid[];
begin
 if auth.uid() is null or not exists(select 1 from private.sc_test_config where singleton and simulation) then raise exception 'Simulation indisponible' using errcode='42501'; end if;
 select * into me from public.members where auth_user_id=auth.uid() and active;
 if me.id is null then raise exception 'Compte test non rattaché' using errcode='42501'; end if;
 privileged:=me.is_admin or exists(select 1 from private.sc_test_config where afie_id=me.id);
 if action='personal' then
  select coalesce(jsonb_agg(distinct item),'[]'::jsonb) into result from private.sc_test_targets t join private.sc_test_batches b on b.id=t.batch cross join lateral jsonb_array_elements(t.items) item where t.member_id=me.id and b.id in (select distinct on(month) id from private.sc_test_batches order by month,created_at desc,id);
  return jsonb_build_object('items',result,'days',(select coalesce(jsonb_agg(distinct item),'[]'::jsonb) from (select distinct on(month) payload from private.sc_test_batches order by month,created_at desc,id) b cross join lateral jsonb_array_elements(b.payload->'days') item));
 end if;
 if not privileged then raise exception 'Réservé à Admin et Afie' using errcode='42501'; end if;
 if action='directory' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'first_name',first_name,'last_name',last_name,'group_code',group_code,'role',role,'active',active,'reason',private.sc_test_reason(id)) order by first_name,last_name),'[]') from public.members);
 end if;
 if action='publish' then
  v_payload:=data->'payload';
  if jsonb_typeof(v_payload->'services') is distinct from 'array' or jsonb_typeof(v_payload->'meetings') is distinct from 'array' or jsonb_typeof(v_payload->'days') is distinct from 'array' or length(v_payload::text)>1000000 then raise exception 'Import invalide'; end if;
  perform pg_advisory_xact_lock(hashtext('sc_test_'||(data->>'month')));
  select id into bid from private.sc_test_batches where month=data->>'month' and private.sc_test_batches.payload=v_payload;
  if bid is null then
   insert into private.sc_test_batches(month,payload,actor) values(data->>'month',v_payload,me.id) returning id into bid;
   -- Group by resolved identity; preserve unresolved raw label and every mission.
   for rec in select x->>'identity' as identity, min(x->>'label') as label, min(x->>'member_id') as member_id, jsonb_agg(distinct (x-'identity'-'label'-'member_id')) as items from jsonb_array_elements(v_payload->'services') x group by x->>'identity' loop
    mid:=null;
    if rec.member_id is not null then select id into mid from public.members where id=rec.member_id::uuid and active; end if;
    insert into private.sc_test_targets values(bid,case when mid is null then rec.identity else 'member:'||mid end,rec.label,mid,rec.items,private.sc_test_reason(mid))
    on conflict(batch,identity) do update set items=(select jsonb_agg(distinct x) from jsonb_array_elements(sc_test_targets.items||excluded.items) x);
   end loop;
   -- Meetings / collective assignments are routed by the CURRENT directory, never rotation.
   for rec in select m.id,concat_ws(' ',m.first_name,m.last_name) as label, jsonb_agg(distinct x) as items from public.members m cross join lateral jsonb_array_elements(v_payload->'meetings') x where m.active and (x->>'audience'='all' or (x->>'audience'='leaders' and m.role='Responsable') or (x->>'audience'='group' and m.group_code=x->>'group') or (x->>'audience'='moniteurs' and m.role in ('Moniteur','Responsable','Aide','Formation'))) group by m.id,m.first_name,m.last_name loop
    insert into private.sc_test_targets values(bid,'member:'||rec.id,rec.label,rec.id,rec.items,private.sc_test_reason(rec.id))
    on conflict(batch,identity) do update set items=(select jsonb_agg(distinct x) from jsonb_array_elements(sc_test_targets.items||excluded.items) x);
   end loop;
   insert into private.sc_test_journal select bid,identity,member_id,case when reason is null then 'simulated' else 'blocked' end,reason,me.id,now(),md5(coalesce(member_id::text,'')||coalesce(reason,'')) from private.sc_test_targets where batch=bid;
  end if;
 elsif action='resync' then
  bid:=(data->>'batch')::uuid;k:=data->>'identity';
  select * into batch_row from private.sc_test_batches where id=bid;
  if batch_row.id is null or batch_row.id<>(select id from private.sc_test_batches where month=batch_row.month order by created_at desc,id limit 1) then raise exception 'Version plus récente disponible : actualiser'; end if;
  perform pg_advisory_xact_lock(hashtext('sc_test_'||batch_row.month));
  select * into target_row from private.sc_test_targets where batch=bid and identity=k for update;
  if not found then raise exception 'Alerte introuvable'; end if;
  mid:=coalesce(target_row.member_id,nullif(data->>'member_id','')::uuid);
  if target_row.member_id is not null and data->>'member_id' is not null and target_row.member_id<>(data->>'member_id')::uuid then raise exception 'Rattachement déjà établi'; end if;
  why:=private.sc_test_reason(mid);fp:=md5(coalesce(mid::text,'')||coalesce(why,''));
  if why is null then
   update private.sc_test_targets set member_id=mid,reason=null where batch=bid and identity=k;
   insert into private.sc_test_journal values(bid,k,mid,'resynchronized',null,me.id,now(),fp) on conflict do nothing;
  else
   update private.sc_test_targets set reason=why where batch=bid and identity=k;
   insert into private.sc_test_journal values(bid,k,mid,'blocked',why,me.id,now(),fp) on conflict do nothing;
  end if;
 elsif action='state' then
  select id into bid from private.sc_test_batches where month=data->>'month' order by created_at desc,id limit 1;
 else raise exception 'Action inconnue';
 end if;
 if bid is null then return jsonb_build_object('batch',null,'targets','[]'::jsonb,'journal','[]'::jsonb,'days','[]'::jsonb); end if;
 return jsonb_build_object('batch',bid,'targets',(select coalesce(jsonb_agg(to_jsonb(t) order by t.label),'[]') from private.sc_test_targets t where batch=bid),'journal',(select coalesce(jsonb_agg(to_jsonb(j) order by at),'[]') from private.sc_test_journal j where batch=bid),'days',(select payload->'days' from private.sc_test_batches where id=bid));
end $$;
revoke all on function private.sc_test_reason(uuid) from public,anon,authenticated;
revoke all on function private.sc_test_api(text,jsonb) from public,anon,authenticated;
grant execute on function private.sc_test_api(text,jsonb) to authenticated;
create function public.sc_test_api(action text,data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.sc_test_api(action,data)$$;
revoke all on function public.sc_test_api(text,jsonb) from public,anon,authenticated;
grant execute on function public.sc_test_api(text,jsonb) to authenticated;
