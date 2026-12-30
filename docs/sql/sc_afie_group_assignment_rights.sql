-- Appliqué en TEST et production le 30/12/2026, audit existant conservé.
CREATE OR REPLACE FUNCTION private.admin_edit_member(target_id uuid, changes jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.members%rowtype; new_email text; new_group text; new_role text; new_active boolean; new_first text; new_last text; new_birth date; new_phone text; new_gender text;
begin
-- Direction: seuls le groupe et le rôle opérationnel sont modifiables.
if auth.uid() is null then raise exception 'Accès interdit' using errcode='42501';end if;
if not private.is_admin() and coalesce(private.department_position()='head',false) then
  if changes is null or jsonb_typeof(changes)<>'object' or changes- array['group_code','role'] <> '{}'::jsonb or changes='{}'::jsonb then raise exception 'Champs interdits' using errcode='42501'; end if;
  select * into m from public.members where id=target_id for update;
  if not found then raise exception 'Fiche introuvable'; end if;
  if not m.active or m.is_admin or m.role='Administrateur' or exists(select 1 from private.department_officers o where o.member_id=m.id) then raise exception 'Compte protégé' using errcode='42501'; end if;
  if (changes?'group_code' and jsonb_typeof(changes->'group_code')<>'string') or (changes?'role' and jsonb_typeof(changes->'role')<>'string') then raise exception 'Affectation invalide'; end if;
  new_group:=coalesce(changes->>'group_code',m.group_code); new_role:=coalesce(changes->>'role',m.role);
  if new_group not in ('BBZ','SK1','SK2/CK','TTF/TTG') or new_role not in ('Responsable','Moniteur','Aide','Formation') then raise exception 'Affectation invalide'; end if;
  update public.members set group_code=new_group,role=new_role where id=m.id;
  return;
end if;
if auth.uid() is null or not private.is_admin() then raise exception 'Accès interdit' using errcode='42501';end if;
if changes is null or jsonb_typeof(changes)<>'object' or changes- array['first_name','last_name','phone','email','group_code','role','active','birth_date','gender'] <> '{}'::jsonb then raise exception 'Champs interdits';end if;
select * into m from public.members where id=target_id for update;
if not found then raise exception 'Fiche introuvable';end if;
new_email:=case when changes?'email' then nullif(lower(trim(changes->>'email')),'') else m.email end;
new_first:=case when changes?'first_name' then lower(trim(changes->>'first_name')) else m.first_name end;
new_last:=case when changes?'last_name' then upper(trim(changes->>'last_name')) else m.last_name end;
new_phone:=case when changes?'phone' then nullif(trim(changes->>'phone'),'') else m.phone end;
new_gender:=case when changes?'gender' then nullif(trim(changes->>'gender'),'') else m.gender end;
if new_gender is not null and new_gender not in ('H','F') then raise exception 'Valeur invalide';end if;
new_group:=coalesce(changes->>'group_code',m.group_code);new_role:=coalesce(changes->>'role',m.role);new_active:=coalesce((changes->>'active')::boolean,m.active);
if new_first is null or length(new_first) not between 1 and 100 or length(new_last)>100 or length(new_phone)>30 or (new_email is not null and (length(new_email)>254 or new_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')) then raise exception 'Coordonnées invalides';end if;
if new_email is distinct from m.email and (m.auth_user_id is not null or exists(select 1 from auth.users u where lower(u.email)=new_email)) then raise exception 'Adresse de connexion protégée ou déjà utilisée';end if;
if new_group not in ('BBZ','SK1','SK2/CK','TTF/TTG','Superchurch','Formation','Administration') or new_role not in ('Responsable','Moniteur','Aide','Formation','Administrateur') then raise exception 'Affectation invalide';end if;
if (m.is_admin or m.role='Administrateur') and (not new_active or new_role<>m.role or new_group<>m.group_code) then raise exception 'Compte administrateur protégé';end if;
if new_role='Administrateur' and m.role<>'Administrateur' then raise exception 'Privilège protégé';end if;
if exists(select 1 from private.department_officers o where o.member_id=m.id) and (new_group<>m.group_code or new_role<>m.role) then raise exception 'Affectation de direction protégée';end if;
if changes?'birth_date' then
new_birth:=(changes->>'birth_date')::date;
if new_birth is null or new_birth<date '1900-01-01' or new_birth>current_date then raise exception 'Date invalide';end if;
update public.member_personal set birth_date=new_birth where user_id=m.auth_user_id;
if not found then raise exception 'Profil personnel non activé';end if;
end if;
update public.members set first_name=new_first,last_name=new_last,phone=new_phone,email=new_email,group_code=new_group,role=new_role,active=new_active,gender=new_gender where id=m.id;
end $function$;
