-- Restore legacy callable endpoints only if reverting the matching TEST frontend.
GRANT EXECUTE ON FUNCTION public.effectif_admin_edit_child(uuid,text,text,date,integer,boolean),public.effectif_admin_transfer(uuid,text),public.effectif_admin_assign_section(uuid,text) TO authenticated;
DROP FUNCTION IF EXISTS public.effectif_admin_change_child(uuid,text,jsonb,text);
DROP FUNCTION IF EXISTS public.effectif_admin_child_history(uuid);
DROP FUNCTION IF EXISTS public.effectif_admin_overview(date,date,text,text,text,text,text,text,text);
DROP FUNCTION IF EXISTS public.effectif_admin_export_v2(date,date,text,text,text,text,text,text,boolean);
DROP FUNCTION IF EXISTS private.effectif_report_rows(date,date,text,text,text,text,text,text);
-- Preserve private.effectif_registry_changes for audit continuity.
CREATE OR REPLACE FUNCTION private.effectif_log_correction()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if new.corrected_at is not null and new.corrected_at is distinct from old.corrected_at and not new.is_test then
insert into public.effectif_correction_history(report_id,changed_by,reason,previous_counts,new_counts) values(new.id,new.corrected_by,new.correction_reason,jsonb_build_object('present',old.present_count,'girls',old.girls,'boys',old.boys,'status',old.status),jsonb_build_object('present',new.present_count,'girls',new.girls,'boys',new.boys,'status',new.status));
end if;return new;
end $function$
;
GRANT EXECUTE ON FUNCTION public.correct_sunday_report(uuid,jsonb,text,text,text),private.correct_sunday_report(uuid,jsonb,text,text,text) TO authenticated;
DROP FUNCTION IF EXISTS public.effectif_correct_v2(uuid,jsonb,text,text,text,uuid,timestamptz);

CREATE OR REPLACE FUNCTION private.submit_sunday_report(p_date date, p_slot text, p_section text, p_kids jsonb, p_status text, p_comment text, p_test boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cid uuid; ch public.children%rowtype; origin text; home text; old_k jsonb; enriched jsonb:='[]'::jsonb; me uuid:=private.my_member(); s public.planning_services%rowtype; k jsonb; nf int:=0; ng int:=0; n int:=0; c text:=nullif(trim(coalesce(p_comment,'')),''); who text; rid uuid; grp text; ex uuid; today date:=(now() at time zone 'Europe/Paris')::date;
begin
  if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
  if p_test then raise exception 'Les bilans de démonstration sont désactivés'; end if;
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
  perform pg_advisory_xact_lock(hashtextextended(p_date::text||'|'||p_slot||'|'||p_section,0));
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test;
  if p_status not in ('RAS','Compliqué') then raise exception 'Statut invalide'; end if;
  if p_status='Compliqué' and c is null then raise exception 'Explique en quelques mots ce qui était compliqué'; end if;
  if c is not null and char_length(c)>100 then raise exception '100 caractères maximum'; end if;
  if jsonb_typeof(p_kids)<>'array' or jsonb_array_length(p_kids)>200 then raise exception 'Liste invalide'; end if;
  for k in select value from jsonb_array_elements(p_kids) loop
    if jsonb_typeof(k)<>'object' or coalesce(k->>'n','')='' or char_length(k->>'n')>40 or (k->>'s') not in ('F','G') then raise exception 'Enfant invalide'; end if;
    if jsonb_typeof(k->'present') is distinct from 'boolean' then raise exception 'Appel incomplet'; end if;
    if k->>'present'='false' and not (k ? 'child_id') then raise exception 'Enfant absent sans identifiant'; end if;
    if not (k ? 'child_id') then
      if not (k ? 'client_id') or (k->>'declared_age') is null or (k->>'declared_age')::int not between 0 and 17 or (k->>'birth_date')::date > p_date then raise exception 'Identifiant, âge ou naissance invalide'; end if;
      cid:=(k->>'client_id')::uuid;
      origin:=case when p_section='BABIES/SK1' then k->>'group_code' else grp end;
      home:=case when p_section='BABIES/SK1' then case origin when 'BBZ' then 'BABIES' when 'SK1' then 'SK1' end when p_section in ('SK2','CHAMPIONS') then p_section when p_section='SK2/CHAMPIONS' then nullif(k->>'home_section','') when p_section like 'TOPTEENS%' then 'TOPTEENS' else p_section end;
      if private.effectif_child_in_section(origin,home,k->>'s',grp,p_section) is not true then raise exception 'Groupe d’origine invalide'; end if;
      insert into public.children(id,first_name,sex,group_code,last_name,birth_date,declared_age,first_visit_date,home_section,allergy_status)
      values(cid,trim(k->>'n'),k->>'s',origin,nullif(trim(k->>'last_name'),''),(k->>'birth_date')::date,(k->>'declared_age')::int,case when k->>'new'='true' then p_date else null end,home,case when k->>'allergy_status'='no' then 'no' else 'unknown' end);
      k:=k||jsonb_build_object('child_id',cid);
    end if;
    cid:=(k->>'child_id')::uuid;
    select * into ch from public.children where id=cid;
    if not found or ch.sex<>k->>'s' then raise exception 'Identifiant enfant invalide'; end if;
    select old.value into old_k from public.sunday_reports r cross join lateral jsonb_array_elements(r.kids) old where r.id=ex and old.value->>'child_id'=cid::text;
    if old_k is null and (ch.archived_at is not null or private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,grp,p_section) is not true) then raise exception 'Enfant hors périmètre'; end if;
    if exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=cid::text) then raise exception 'Enfant en double'; end if;
    if k ? 'allergens' then
      if jsonb_typeof(k->'allergens')<>'array' then raise exception 'Fiche allergie invalide'; end if;
      perform public.effectif_save_allergy(cid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions');
    end if;
    origin:=coalesce(old_k->>'group_code',(select a.group_code from public.child_attendance a where a.child_id=cid and a.service_date=p_date and a.slot=p_slot),ch.group_code);
    k:=jsonb_build_object('child_id',cid,'n',coalesce(old_k->>'n',ch.first_name),'last_name',coalesce(old_k->>'last_name',ch.last_name),'birth_date',coalesce(old_k->>'birth_date',ch.birth_date::text),'declared_age',coalesce(old_k->'declared_age',to_jsonb(case when ch.birth_date is not null then extract(year from age(p_date,ch.birth_date))::int else ch.declared_age end)),'s',ch.sex,'group_code',origin,'home_section',coalesce(old_k->>'home_section',ch.home_section),'present',(k->>'present')::boolean,'new',coalesce((old_k->>'new')::boolean,(k ? 'client_id' and ch.first_visit_date=p_date),false),'first_visit_date',ch.first_visit_date);
    insert into public.child_attendance(child_id,group_code,service_date,slot,present) values(cid,origin,p_date,p_slot,(k->>'present')::boolean) on conflict(child_id,service_date,slot) do update set present=excluded.present;
enriched:=enriched||jsonb_build_array(k);
    if coalesce((k->>'present')::boolean,true) then n:=n+1; if k->>'s'='F' then nf:=nf+1; else ng:=ng+1; end if; end if;
  end loop;
  if exists(select 1 from public.children registry_child where registry_child.archived_at is null and private.effectif_child_in_section(registry_child.group_code,registry_child.home_section,registry_child.sex,grp,p_section) and not exists(select 1 from jsonb_array_elements(enriched) e where e->>'child_id'=registry_child.id::text)) then raise exception 'Appel incomplet : enfant du registre non vérifié'; end if;
  p_kids:=enriched;
  select r.id into ex from public.sunday_reports r where r.service_date=p_date and r.slot=p_slot and r.section=p_section and not r.is_test and not p_test;
  select first_name into who from public.members where id=me;
  if ex is not null then
    update public.sunday_reports set author_id=me,present_count=n,girls=nf,boys=ng,kids=p_kids,status=p_status,comment=c,updated_at=now(),corrected_by=null,corrected_at=null,correction_reason=null where id=ex;
    rid:=ex;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left('Bilan corrigé '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status,500),p_date
      from private.report_recipients() r where r<>me;
  else
    insert into public.sunday_reports(service_date,slot,section,group_code,author_id,present_count,girls,boys,kids,status,comment,is_test)
      values(p_date,p_slot,p_section,grp,me,n,nf,ng,p_kids,p_status,c,p_test) returning id into rid;
    insert into public.notifications(member_id,kind,title,body,service_date)
      select r,'bilan_received',left((case when p_test then '🧪 Essai · ' else '' end)||'Bilan '||p_section||' : '||n||' enfants',120),left(initcap(who)||' : '||nf||' F, '||ng||' G. '||p_status,500),p_date
      from private.report_recipients() r where p_test or r<>me;
  end if;
  return jsonb_build_object('id',rid,'present',n,'girls',nf,'boys',ng);
end $function$;


GRANT EXECUTE ON FUNCTION public.delete_child_allergy(uuid),private.delete_child_allergy(uuid) TO authenticated;
DROP FUNCTION IF EXISTS public.effectif_save_allergy_v2(uuid,date,text,text,text[],text,text);
-- Keep allergy details to avoid loss on rollback.
