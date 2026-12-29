-- Lecture du dossier statistique confidentiel, uniquement les gestionnaires effectifs.
-- À appliquer sur TEST après vérification des rôles et sauvegarde ; aucune écriture de données.
begin;
create or replace function public.effectif_stats_allergies()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  if auth.uid() is null or private.effectif_can_manage() is not true then
    raise exception 'Accès interdit' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'child_name', a.child_name, 'section', a.section, 'allergens', a.allergens
  ) order by a.child_name,a.section),'[]'::jsonb)
  into result
  from public.child_allergies a;
  return result;
end;
$$;
revoke all on function public.effectif_stats_allergies() from public, anon, authenticated;
grant execute on function public.effectif_stats_allergies() to authenticated;
commit;
