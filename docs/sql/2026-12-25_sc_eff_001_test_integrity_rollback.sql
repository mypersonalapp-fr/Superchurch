CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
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
    if k ? 'present' and jsonb_typeof(k->'present') <> 'boolean' then raise exception 'Appel incomplet'; end if;
    if k->>'present'='false' and not (k ? 'child_id') then raise exception 'Enfant absent sans identifiant'; end if;
    if not p_test and not (k ? 'child_id') and k ? 'declared_age' and k->>'declared_age' is not null then
      if (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Âge ou naissance invalide'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date)
      values(gen_random_uuid(),k->>'n',k->>'s',grp,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end) returning id into cid;
      if k->>'allergy_status' in ('no','unknown') then update public.children set allergy_status=k->>'allergy_status' where id=cid; end if;
k:=k||jsonb_build_object('child_id',cid);
    end if;
    if not p_test and k ? 'child_id' then
      cid := (k->>'child_id')::uuid;
      if not exists(select 1 from public.children ch where ch.id=cid and ch.group_code=grp and ch.sex=k->>'s') then raise exception 'Identifiant enfant invalide'; end if;
      insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,grp,p_date,p_slot,coalesce((k->>'present')::boolean,true)) on conflict(child_id,service_date,slot) do update set present=excluded.present;
    end if;
    if not p_test and k ? 'allergens' then
 if not (k ? 'child_id') or jsonb_typeof(k->'allergens')<>'array' then raise exception 'Fiche allergie invalide'; end if;
 perform public.effectif_save_allergy((k->>'child_id')::uuid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions');
 k:=(k-'allergens'-'allergy_instructions')||jsonb_build_object('al',true);
end if;
enriched:=enriched||jsonb_build_array(k);
    if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  p_kids:=enriched;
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
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_registry(p_date date, p_slot text, p_section text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); grp text; result jsonb;
begin
if me is null then raise exception 'Accès interdit'; end if;
select s.group_code into grp from public.planning_services s where s.service_date=p_date and s.slot=p_slot and s.section=p_section and s.counter and s.member_id=me limit 1;
if grp is null then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
select coalesce(jsonb_agg(jsonb_build_object('child_id',c.id,'allergy_status',c.allergy_status,'n',c.first_name,'s',c.sex,'last_name',c.last_name,'birth_date',c.birth_date,'declared_age',case when c.birth_date is not null then extract(year from age(p_date,c.birth_date))::int else c.declared_age end,'present',a.present) order by c.first_name,c.last_name,c.id),'[]'::jsonb) into result from public.children c left join public.child_attendance a on a.child_id=c.id and a.service_date=p_date and a.slot=p_slot where (case p_section when 'BABIES/SK1' then c.group_code in ('BBZ','SK1') when 'SK2/CHAMPIONS' then c.group_code='SK2/CK' when 'SK2' then c.group_code='SK2/CK' and c.home_section='SK2' when 'CHAMPIONS' then c.group_code='SK2/CK' and c.home_section='CHAMPIONS' else c.group_code=grp end) and (c.archived_at is null or a.child_id is not null);
return result;
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_save_allergy(p_child_id uuid, p_date date, p_slot text, p_section text, p_allergens text[], p_instructions text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); ch public.children%rowtype;
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
select * into ch from public.children where id=p_child_id;
if not found then raise exception 'Enfant inconnu'; end if;
if not exists(select 1 from public.planning_services s where s.member_id=me and s.counter and s.service_date=p_date and s.slot=p_slot and s.section=p_section and s.group_code=ch.group_code) then raise exception 'Service non autorisé'; end if;
if p_date>(now() at time zone 'Europe/Paris')::date or p_date+1<(now() at time zone 'Europe/Paris')::date then raise exception 'Date hors délai'; end if;
if coalesce(cardinality(p_allergens),0) not between 1 and 8 or exists(select 1 from unnest(p_allergens) a where a is null or length(trim(a)) not between 1 and 40) or length(coalesce(p_instructions,''))>300 then raise exception 'Fiche invalide'; end if;
insert into public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,created_by) values(ch.id,p_section,ch.id::text,ch.first_name,p_allergens,nullif(trim(p_instructions),''),me)
on conflict(child_id) where child_id is not null do update set allergens=excluded.allergens,instructions=excluded.instructions,updated_at=now(),created_by=me;
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_set_allergy_status(p_child_id uuid, p_date date, p_slot text, p_section text, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member();
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
if p_status is null or p_status not in ('no','unknown') then raise exception 'Statut invalide'; end if;
if not private.is_admin() and not exists(select 1 from public.planning_services s join public.children c on c.group_code=s.group_code where c.id=p_child_id and s.member_id=me and s.counter and s.service_date=p_date and s.slot=p_slot and s.section=p_section and p_date between (now() at time zone 'Europe/Paris')::date-1 and (now() at time zone 'Europe/Paris')::date) then raise exception 'Service non autorisé'; end if;
perform 1 from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
if exists(select 1 from public.child_allergies where child_id=p_child_id) then raise exception 'Une fiche allergie existe : vérification administrative nécessaire avant changement de statut'; end if;
update public.children set allergy_status=p_status where id=p_child_id;
end $function$;

CREATE OR REPLACE FUNCTION private.effectif_can_read_allergy(p_child uuid, p_section text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select coalesce(private.is_active_member() and (private.is_admin() or exists(select 1 from public.planning_services s where s.member_id=private.my_member() and s.service_date between (now() at time zone 'Europe/Paris')::date-1 and (now() at time zone 'Europe/Paris')::date and (case when p_child is null then s.section=p_section else exists(select 1 from public.children c where c.id=p_child and (case s.section when 'BABIES/SK1' then c.group_code in ('BBZ','SK1') when 'SK2/CHAMPIONS' then c.group_code='SK2/CK' when 'SK2' then c.group_code='SK2/CK' and c.home_section='SK2' when 'CHAMPIONS' then c.group_code='SK2/CK' and c.home_section='CHAMPIONS' else c.group_code=s.group_code end)) end))),false)
$function$;

CREATE OR REPLACE FUNCTION private.save_child_allergy(p_section text, p_name text, p_allergens text[], p_instructions text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k text:=regexp_replace(lower(translate(coalesce(p_name,''),'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ','aaaeeeeiioouuucaaaeeeeiioouuuc')),'[^a-z0-9]','','g'); me uuid; a text[]; fresh boolean; nm text;
begin
if auth.uid() is null or not private.is_active_member() then raise exception 'Accès interdit' using errcode='42501';end if;
select id into me from public.members where auth_user_id=auth.uid();
if k='' then raise exception 'Prénom invalide';end if;
select coalesce(array_agg(left(trim(x),40)) filter (where trim(x)<>''),'{}') into a from unnest(coalesce(p_allergens,'{}')) x;
if cardinality(a)>8 then raise exception 'Trop d''allergènes';end if;
if cardinality(a)=0 and coalesce(trim(p_instructions),'')='' then raise exception 'Précise l''allergie';end if;
nm:=left(trim(p_name),40);
insert into public.child_allergies(section,child_key,child_name,allergens,instructions,created_by) values(p_section,k,nm,a,nullif(left(trim(coalesce(p_instructions,'')),300),''),me)
on conflict(section,child_key) do update set allergens=excluded.allergens,instructions=excluded.instructions,child_name=excluded.child_name,created_by=excluded.created_by,updated_at=now()
returning (xmax=0) into fresh;
if fresh then
 insert into public.notifications(member_id,kind,title,body)
 select m.id,'info','Nouvelle alerte allergie',left(nm||' ('||p_section||') : '||coalesce(nullif(array_to_string(a,', '),''),'voir la fiche')||'. Ouvre l''effectif pour la fiche.',500)
 from public.members m where m.active and m.auth_user_id is not null and m.id<>me;
end if;
end $function$;

CREATE OR REPLACE FUNCTION private.correct_sunday_report(p_id uuid, p_kids jsonb, p_status text, p_comment text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); rep public.sunday_reports%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); why text:=nullif(trim(coalesce(p_reason,'')),''); who text;
begin
  if me is null or not (me in (select private.report_recipients()) or private.is_admin()) then raise exception 'Accès interdit'; end if;
  select * into rep from public.sunday_reports where id=p_id for update; if not found then raise exception 'Bilan introuvable'; end if;
  if why is null or char_length(why)>100 then raise exception 'Indique le motif de la correction (100 caractères max)'; end if;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if k ? 'present' and jsonb_typeof(k->'present')<>'boolean' then raise exception 'Appel incomplet'; end if;
if not rep.is_test and k ? 'child_id' then
 if not exists(select 1 from public.children ch where ch.id=(k->>'child_id')::uuid and ch.sex=k->>'s' and (ch.group_code=rep.group_code or exists(select 1 from jsonb_array_elements(rep.kids) old_k where old_k->>'child_id'=ch.id::text))) then raise exception 'Identifiant enfant invalide'; end if;
 insert into public.child_attendance(child_id,group_code,service_date,slot,present) values((k->>'child_id')::uuid,rep.group_code,rep.service_date,rep.slot,coalesce((k->>'present')::boolean,true)) on conflict(child_id,service_date,slot) do update set present=excluded.present;
end if;
if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  update public.sunday_reports set present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=me,corrected_at=now(),correction_reason=why where id=p_id;
  select first_name into who from public.members where id=me;
  insert into public.notifications(member_id,kind,title,body,service_date)
    select x,'bilan_received',left('Bilan corrigé par '||initcap(who)||' · '||rep.section,120),left(n||' enfants ('||nf||' F, '||ng||' G). Motif : '||why,500),rep.service_date
    from (select rep.author_id x union select private.report_recipients()) q where x<>me;
  return jsonb_build_object('id',p_id,'present',n,'girls',nf,'boys',ng);
end $function$;

GRANT EXECUTE ON FUNCTION private.submit_sunday_report(date,text,text,jsonb,text,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_sunday_report(date,text,text,jsonb,text,text,boolean) TO authenticated;
DROP FUNCTION IF EXISTS public.effectif_submit_v2(date,text,text,jsonb,text,text,uuid,timestamptz);
DROP FUNCTION IF EXISTS public.effectif_duties();
DROP FUNCTION IF EXISTS private.effectif_child_in_section(text,text,text,text,text);
-- Keep private receipts (no child data), to preserve the record of committed operations.
