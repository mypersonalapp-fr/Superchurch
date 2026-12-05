-- Effectif : ouvert à toute la personne désignée jusqu'au lundi soir (Paris), correction possible,
-- et correction par la direction avec mention « Corrigé par … » (additif : aucune suppression).
alter table public.sunday_reports
  add column if not exists updated_at timestamptz,
  add column if not exists corrected_by uuid references public.members(id),
  add column if not exists corrected_at timestamptz,
  add column if not exists correction_reason text;

-- Mes effectifs : état, contenu et droit de modifier (jusqu'au lundi soir inclus)
create or replace function private.counter_duties_v2()
returns table(service_date date, slot text, section text, group_code text, submitted boolean,
  report_id uuid, kids jsonb, status text, comment text, can_edit boolean, corrected_by_name text, corrected_at timestamptz)
language sql stable security definer set search_path to '' as $$
  with t as (select (now() at time zone 'Europe/Paris')::date d)
  select s.service_date,s.slot,s.section,s.group_code,(r.id is not null),
    r.id,r.kids,r.status,r.comment,
    (t.d>=s.service_date and t.d<=s.service_date+1),
    (select initcap(m.first_name) from public.members m where m.id=r.corrected_by), r.corrected_at
  from public.planning_services s cross join t
  left join public.sunday_reports r on r.service_date=s.service_date and r.slot=s.slot and r.section=s.section and not r.is_test
  where s.counter and s.member_id=private.my_member()
    and s.service_date>=t.d-8 and s.service_date<=t.d+21
  order by s.service_date,s.slot $$;
create or replace function public.counter_duties_v2() returns table(service_date date, slot text, section text, group_code text, submitted boolean,
  report_id uuid, kids jsonb, status text, comment text, can_edit boolean, corrected_by_name text, corrected_at timestamptz)
language sql stable set search_path to '' as $$ select * from private.counter_duties_v2() $$;

-- Envoi / modification par la personne désignée : du dimanche au lundi soir
create or replace function private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null then raise exception 'Accès interdit'; end if;
  if p_test then
    if not private.is_admin() then raise exception 'Les essais sont réservés à l’admin'; end if;
    if p_slot not in ('morning','afternoon') then raise exception 'Créneau invalide'; end if;
    grp:=case p_section when 'BABIES' then 'BBZ' when 'BABIES/SK1' then 'BBZ' when 'SK1' then 'SK1' when 'SK2' then 'SK2/CK' when 'CHAMPIONS' then 'SK2/CK' when 'SK2/CHAMPIONS' then 'SK2/CK' when 'TOPTEENS' then 'TTF/TTG' else null end;
    if grp is null then raise exception 'Section invalide'; end if;
  else
    select * into s from public.planning_services x where x.service_date=p_date and x.slot=p_slot and x.section=p_section and x.counter and x.member_id=me;
    if not found then raise exception 'Tu n’es pas désigné(e) pour cet effectif'; end if;
    if p_date > today then raise exception 'Le bilan se remplit le jour du dimanche'; end if;
    if today > p_date+1 then raise exception 'Délai dépassé : le bilan se modifie jusqu’au lundi soir'; end if;
    grp:=s.group_code;
  end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if;
  end loop;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status||coalesce(' — '||c,''),500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $$;

-- Correction par la direction (Afie, Ashley admin) : trace « Corrigé par … » + motif
create or replace function private.correct_sunday_report(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid:=private.my_member(); rep public.sunday_reports%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); why text:=nullif(trim(coalesce(p_reason,'')),''); who text;
begin
  if me is null or not (me in (select private.report_recipients()) or private.is_admin()) then raise exception 'Accès interdit'; end if;
  select * into rep from public.sunday_reports where id=p_id; if not found then raise exception 'Bilan introuvable'; end if;
  if why is null or char_length(why)>100 then raise exception 'Indique le motif de la correction (100 caractères max)'; end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if;
  end loop;
  update public.sunday_reports set present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=me,corrected_at=now(),correction_reason=why where id=p_id;
  select first_name into who from public.members where id=me;
  insert into public.notifications(member_id,kind,title,body,service_date)
    select x,'bilan_received',left('Bilan corrigé par '||initcap(who)||' · '||rep.section,120),left(n||' enfants ('||nf||' F, '||ng||' G). Motif : '||why,500),rep.service_date
    from (select rep.author_id x union select private.report_recipients()) q where x<>me;
  return jsonb_build_object('id',p_id,'present',n,'girls',nf,'boys',ng);
end $$;
create or replace function public.correct_sunday_report(p_id uuid,p_kids jsonb,p_status text,p_comment text,p_reason text) returns jsonb
language sql set search_path to '' as $$ select private.correct_sunday_report(p_id,p_kids,p_status,p_comment,p_reason) $$;
