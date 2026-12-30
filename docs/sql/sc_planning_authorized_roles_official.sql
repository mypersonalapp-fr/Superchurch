-- Appliqué en production le 30/12/2026.
CREATE OR REPLACE FUNCTION private.planning_import_directory()
 RETURNS TABLE(id uuid, first_name text, last_name text, group_code text, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select m.id,m.first_name,m.last_name,m.group_code,m.role from public.members m where auth.uid() is not null and private.is_active_member() and private.can_plan() and m.active and m.role in ('Responsable','Moniteur','Aide')
$function$;
CREATE OR REPLACE FUNCTION private.validate_planning_import()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a jsonb; m public.members%rowtype; d date; g text; slot text; seen text[]:=array[]::text[]; cseen text[]:=array[]::text[]; k text; ck text;
begin
if auth.uid() is null or not private.is_active_member() or not private.can_plan() then raise exception 'Accès interdit'; end if;
for a in select value from jsonb_array_elements(new.assignments) loop
 if a->>'section' in ('TOPTEENS FILLES','TOPTEENS GARÇONS') and (a->>'group_code' is distinct from 'TTF/TTG' or a->>'slot' is distinct from 'morning') then raise exception 'Section Topteens incompatible'; end if;
 if a->>'training_name' is not null then
 insert into private.planning_missing_profiles (identity_key,display_name) values (lower(trim(a->>'training_name')),trim(a->>'training_name')) on conflict (identity_key) do nothing;
 if length(trim(a->>'training_name')) not between 1 and 100 or (a - array['training_name','service_date','slot','group_code','section','teacher','counter']) <> '{}'::jsonb or coalesce((a->>'teacher')::boolean,false) or coalesce((a->>'counter')::boolean,false) or not ((a->>'service_date')::date between new.month_start-15 and (new.month_start+interval '1 month')::date+14) or coalesce(a->>'slot','') not in ('morning','afternoon') or coalesce(a->>'group_code','') not in ('BBZ','SK1','SK2/CK','TTF/TTG') or coalesce(a->>'section','') not in ('BABIES','SK1','SK2','CHAMPIONS','TOPTEENS','TOPTEENS FILLES','TOPTEENS GARÇONS','BABIES/SK1','SK2/CHAMPIONS') then raise exception 'Formation invalide'; end if;
 k:=lower(trim(a->>'training_name'))||'|'||(a->>'service_date'); if k=any(seen) then raise exception 'Formation en double'; end if; seen:=array_append(seen,k); continue; end if;
 if jsonb_typeof(a)<>'object' or (a - array['member_id','service_date','slot','group_code','section','teacher','counter']) <> '{}'::jsonb or not (a ?& array['member_id','service_date','slot','group_code','section','teacher']) or jsonb_typeof(a->'teacher')<>'boolean' or (a ? 'counter' and jsonb_typeof(a->'counter')<>'boolean') then raise exception 'Affectation invalide'; end if;
 select * into m from public.members where id=(a->>'member_id')::uuid and active and role in ('Responsable','Moniteur','Aide','Formation');
 if not found then raise exception 'Membre inconnu ou inactif'; end if;
 d:=(a->>'service_date')::date; g:=a->>'group_code'; slot:=a->>'slot';
 if d is null or g is null or slot is null or not (d between new.month_start-15 and (new.month_start+interval '1 month')::date+14) or g not in ('BBZ','SK1','SK2/CK','TTF/TTG') or slot not in ('morning','afternoon') or coalesce(a->>'section','') not in ('BABIES','SK1','SK2','CHAMPIONS','TOPTEENS','TOPTEENS FILLES','TOPTEENS GARÇONS','BABIES/SK1','SK2/CHAMPIONS') then raise exception 'Date ou groupe invalide'; end if;
 if (a->>'teacher')::boolean and m.role in ('Aide','Formation') then raise exception 'Enseignant non autorisé'; end if;
 if coalesce((a->>'counter')::boolean,false) then
   if m.role not in ('Moniteur','Responsable') then raise exception 'Effectif réservé aux moniteurs et responsables'; end if;
   ck:=d::text||'|'||slot||'|'||(a->>'section'); if ck=any(cseen) then raise exception 'Un seul effectif par équipe'; end if; cseen:=array_append(cseen,ck);
 end if;
 k:=m.id::text||'|'||d::text; if k=any(seen) then raise exception 'Affectation en double'; end if; seen:=array_append(seen,k);
end loop;
return new;
end $function$;
ALTER POLICY planning_archive_insert ON storage.objects WITH CHECK (bucket_id='planning-archive' and (storage.foldername(name))[1]=(select auth.uid())::text and private.can_plan());
ALTER POLICY planning_archive_read ON storage.objects USING (bucket_id='planning-archive' and private.can_plan());
