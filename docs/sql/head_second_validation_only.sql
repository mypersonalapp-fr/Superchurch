create or replace function private.can_group_approve(target_group text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.role='Responsable'
 and m.group_code=target_group and target_group in ('BBZ','SK1','SK2/CK','TTF/TTG')
 and coalesce(private.department_position(),'')<>'head'
 and not (coalesce(private.department_position(),'')='deputy' and private.head_on_holiday()))
$$;