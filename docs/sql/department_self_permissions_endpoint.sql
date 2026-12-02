create or replace function private.can_group_approve(target_group text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'
 and m.group_code=target_group and target_group in ('BBZ','SK1','SK2/CK','TTF/TTG')
 and coalesce(private.department_position(),'')<>'head'
 and not (coalesce(private.department_position(),'')='deputy' and private.head_on_holiday()))
$$;
create function private.my_department_permissions() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('position',private.department_position(),'final_approval_available',coalesce((private.department_position()='head' and not private.head_on_holiday()) or (private.department_position()='deputy' and private.head_on_holiday()),false),'group_approval',private.can_group_approve(m.group_code),'publish_targets',coalesce((select jsonb_agg(t) from unnest(array['all','responsables','moniteurs','aides','BBZ','SK1','SK2/CK','TTF/TTG']) t where private.can_publish_to(t)),'[]'::jsonb),'statistics',private.can_department_stats())
 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role<>'Formation'
$$;
revoke all on function private.my_department_permissions() from public,anon,authenticated;
grant execute on function private.my_department_permissions() to authenticated;
grant usage on schema private to authenticated;
create function public.my_department_permissions() returns jsonb language sql stable security invoker set search_path='' as $$ select private.my_department_permissions() $$;
revoke all on function public.my_department_permissions() from public,anon,authenticated;
grant execute on function public.my_department_permissions() to authenticated;
