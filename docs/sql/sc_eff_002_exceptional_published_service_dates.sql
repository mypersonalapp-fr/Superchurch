-- SC-EFF-002 : une date exceptionnelle ne donne accès qu'à un service réellement publié.
-- Les contraintes historiques bloquaient le vendredi/lundi même avec un planning valide.
-- Le dimanche conserve sa logique existante. Les corrections historiques restent possibles après dépublication.
begin;
create or replace function private.effectif_guard_exceptional_report()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.is_test or extract(isodow from new.service_date)=7 then return new; end if;
  if tg_op='UPDATE' then
    if not old.is_test and (new.service_date,new.slot,new.section,new.group_code) is not distinct from
       (old.service_date,old.slot,old.section,old.group_code) then return new; end if;
  end if;
  if not exists (
    select 1 from public.planning_services s where s.service_date=new.service_date
    and s.slot=new.slot and s.section=new.section and s.group_code=new.group_code
    and s.counter and s.member_id=new.author_id
  ) then raise exception 'Date exceptionnelle : aucun effectif attribué dans le planning publié'; end if;
  return new;
end $$;
create or replace function private.effectif_guard_exceptional_attendance()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if extract(isodow from new.service_date)=7 then return new; end if;
  if tg_op='UPDATE' then
    if (new.child_id,new.service_date,new.slot,new.group_code) is not distinct from
       (old.child_id,old.service_date,old.slot,old.group_code) then return new; end if;
  end if;
  if new.slot is null then raise exception 'Un créneau est obligatoire pour un service exceptionnel'; end if;
  -- Pour une correction, conserver la section historique même si l'enfant a changé de groupe.
  if exists (
    select 1 from public.sunday_reports r cross join lateral jsonb_array_elements(r.kids) k
    where not r.is_test and r.service_date=new.service_date and r.slot=new.slot
    and k->>'child_id'=new.child_id::text and coalesce(k->>'group_code',r.group_code)=new.group_code
  ) then return new; end if;
  if not exists (
    select 1 from public.planning_services s join public.children c on c.id=new.child_id
    where s.service_date=new.service_date and s.slot=new.slot and s.counter and s.member_id is not null
    and c.group_code=new.group_code
    and private.effectif_child_in_section(new.group_code,c.home_section,c.sex,s.group_code,s.section)
  ) then raise exception 'Date exceptionnelle : aucune présence autorisée par le planning publié'; end if;
  return new;
end $$;
revoke all on function private.effectif_guard_exceptional_report() from public, anon, authenticated;
revoke all on function private.effectif_guard_exceptional_attendance() from public, anon, authenticated;
alter table public.sunday_reports drop constraint sunday_reports_service_date_check;
alter table public.child_attendance drop constraint child_attendance_service_date_check;
create trigger effectif_exceptional_report_guard before insert or update on public.sunday_reports
for each row execute function private.effectif_guard_exceptional_report();
create trigger effectif_exceptional_attendance_guard before insert or update on public.child_attendance
for each row execute function private.effectif_guard_exceptional_attendance();
-- Le délai de saisie reste le jour du service et le lendemain, même hors dimanche.
do $patch$ declare src text:=pg_get_functiondef('private.submit_sunday_report(date,text,text,jsonb,text,text,boolean)'::regprocedure);
begin
  if position('Le bilan se remplit le jour du dimanche' in src)=0 or position('Délai dépassé : le bilan se modifie jusqu’au lundi soir' in src)=0 then
    raise exception 'Version de la fonction de transmission inattendue : ne pas écraser';
  end if;
  execute replace(replace(src,'Le bilan se remplit le jour du dimanche','Le bilan se remplit le jour du service programmé'),'Délai dépassé : le bilan se modifie jusqu’au lundi soir','Délai dépassé : le bilan se modifie jusqu’au lendemain soir');
end $patch$;
commit;