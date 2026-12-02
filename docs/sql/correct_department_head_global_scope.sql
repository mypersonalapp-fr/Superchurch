create or replace function private.can_group_approve(target_group text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'
 and target_group in ('BBZ','SK1','SK2/CK','TTF/TTG')
 and ((private.department_position()='head' and not private.head_on_holiday())
 or (m.group_code=target_group and coalesce(private.department_position(),'')<>'head'
 and not (coalesce(private.department_position(),'')='deputy' and private.head_on_holiday()))))
$$;
create or replace function private.my_department_permissions() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('position',private.department_position(),'final_approval_available',coalesce((private.department_position()='head' and not private.head_on_holiday()) or (private.department_position()='deputy' and private.head_on_holiday()),false),'group_approval',exists(select 1 from unnest(array['BBZ','SK1','SK2/CK','TTF/TTG']) t where private.can_group_approve(t)),'group_approval_targets',coalesce((select jsonb_agg(t) from unnest(array['BBZ','SK1','SK2/CK','TTF/TTG']) t where private.can_group_approve(t)),'[]'::jsonb),'publish_targets',coalesce((select jsonb_agg(t) from unnest(array['all','responsables','moniteurs','aides','BBZ','SK1','SK2/CK','TTF/TTG']) t where private.can_publish_to(t)),'[]'::jsonb),'statistics',private.can_department_stats())
 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role<>'Formation'
$$;
alter table public.members drop constraint members_group_code_check;
alter table public.members add constraint members_group_code_check check(group_code in ('BBZ','SK1','SK2/CK','TTF/TTG','Formation','Administration','Superchurch'));
