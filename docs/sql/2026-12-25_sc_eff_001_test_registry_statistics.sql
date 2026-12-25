-- SC-EFF-001, TEST only. No children or existing records are modified by this migration.
CREATE TABLE private.effectif_registry_changes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE RESTRICT,
 actor uuid NOT NULL REFERENCES public.members(id), reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 200),
 action text NOT NULL, previous_values jsonb NOT NULL, new_values jsonb NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.effectif_registry_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.effectif_registry_changes FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.effectif_admin_change_child(p_id uuid,p_action text,p_values jsonb,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE old_row public.children%rowtype; new_row public.children%rowtype;
BEGIN
 IF NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF char_length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Motif obligatoire (200 caractères maximum)'; END IF;
 SELECT * INTO old_row FROM public.children WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Enfant introuvable'; END IF;
 IF p_action='edit' THEN
   IF (p_values->>'birth_date') IS NULL AND (p_values->>'age') IS NULL THEN RAISE EXCEPTION 'Un âge ou une date de naissance est obligatoire'; END IF;
   PERFORM public.effectif_admin_edit_child(p_id,p_values->>'first_name',p_values->>'last_name',(p_values->>'birth_date')::date,(p_values->>'age')::int,coalesce((p_values->>'archive')::boolean,false));
 ELSIF p_action='transfer' THEN
   PERFORM public.effectif_admin_transfer(p_id,p_values->>'group');
 ELSIF p_action='section' THEN
   PERFORM public.effectif_admin_assign_section(p_id,p_values->>'section');
 ELSE RAISE EXCEPTION 'Action invalide'; END IF;
 SELECT * INTO new_row FROM public.children WHERE id=p_id;
 IF to_jsonb(old_row) IS DISTINCT FROM to_jsonb(new_row) THEN
   INSERT INTO private.effectif_registry_changes(child_id,actor,reason,action,previous_values,new_values)
   VALUES(p_id,private.my_member(),btrim(p_reason),p_action,to_jsonb(old_row)-'allergy_status',to_jsonb(new_row)-'allergy_status');
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.effectif_admin_child_history(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 RETURN jsonb_build_object('attendance', coalesce((SELECT jsonb_agg(jsonb_build_object('date',a.service_date,'slot',a.slot,'group',a.group_code,'present',a.present) ORDER BY a.service_date DESC,a.slot) FROM public.child_attendance a WHERE a.child_id=p_id),'[]'::jsonb),
 'changes',coalesce((SELECT jsonb_agg(jsonb_build_object('date',c.changed_at,'actor',m.first_name,'reason',c.reason,'action',c.action,'before',c.previous_values,'after',c.new_values) ORDER BY c.changed_at DESC) FROM private.effectif_registry_changes c LEFT JOIN public.members m ON m.id=c.actor WHERE c.child_id=p_id),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.effectif_admin_change_child(uuid,text,jsonb,text), public.effectif_admin_child_history(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_admin_change_child(uuid,text,jsonb,text), public.effectif_admin_child_history(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.effectif_admin_edit_child(uuid,text,text,date,integer,boolean),public.effectif_admin_transfer(uuid,text),public.effectif_admin_assign_section(uuid,text) FROM PUBLIC,anon,authenticated;

-- Flatten historical report rows, using historical individual group if known.
CREATE OR REPLACE FUNCTION private.effectif_report_rows(p_from date,p_to date,p_group text,p_section text,p_slot text,p_sex text,p_new text,p_presence text)
RETURNS TABLE(service_date date,slot text,section text,group_code text,child_id text,kid jsonb,present boolean,is_new boolean)
LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT r.service_date,r.slot,r.section,coalesce(k->>'group_code',a.group_code,r.group_code),k->>'child_id',k,
 coalesce((k->>'present')::boolean,true),coalesce((k->>'new')::boolean,false)
 FROM public.sunday_reports r CROSS JOIN LATERAL jsonb_array_elements(r.kids) k
 LEFT JOIN public.child_attendance a ON a.child_id::text=k->>'child_id' AND a.service_date=r.service_date AND a.slot=r.slot
 WHERE NOT r.is_test AND r.service_date BETWEEN p_from AND p_to
 AND (p_group IS NULL OR coalesce(k->>'group_code',a.group_code,r.group_code)=p_group)
 AND (p_section IS NULL OR r.section=p_section)
 AND (p_slot IS NULL OR r.slot=p_slot) AND (p_sex IS NULL OR k->>'s'=p_sex)
 AND (p_new IS NULL OR coalesce((k->>'new')::boolean,false)=(p_new='yes'))
 AND (p_presence IS NULL OR coalesce((k->>'present')::boolean,true)=(p_presence='present'))
$$;
REVOKE ALL ON FUNCTION private.effectif_report_rows(date,date,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.effectif_admin_overview(p_from date,p_to date,p_group text,p_section text,p_slot text,p_sex text,p_new text,p_presence text,p_period text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>3660 OR p_period NOT IN ('day','month','year') THEN RAISE EXCEPTION 'Filtres invalides'; END IF;
 WITH rows AS MATERIALIZED (SELECT * FROM private.effectif_report_rows(p_from,p_to,p_group,p_section,p_slot,p_sex,p_new,p_presence)),
 summary AS (SELECT jsonb_build_object('attendance',count(*) FILTER(WHERE present),'unique_children',count(DISTINCT child_id) FILTER(WHERE present),'girls',count(*) FILTER(WHERE present AND kid->>'s'='F'),'boys',count(*) FILTER(WHERE present AND kid->>'s'='G'),'new_children',count(*) FILTER(WHERE present AND is_new),'absences',count(*) FILTER(WHERE NOT present),'unknown_identity',count(*) FILTER(WHERE child_id IS NULL),'unknown_slot',count(*) FILTER(WHERE slot IS NULL)) v FROM rows),
 trends AS (SELECT date_trunc(p_period,service_date::timestamp)::date period,count(*) FILTER(WHERE present) attendance,count(DISTINCT child_id) FILTER(WHERE present) unique_children FROM rows GROUP BY 1)
 SELECT v||jsonb_build_object('trend',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY period) FROM trends t),'[]'::jsonb)) INTO result FROM summary;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.effectif_admin_export_v2(p_from date,p_to date,p_group text,p_section text,p_slot text,p_sex text,p_new text,p_presence text,p_medical boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT private.is_active_member() OR NOT private.is_admin() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>366 THEN RAISE EXCEPTION 'Période invalide (366 jours maximum)'; END IF;
 WITH rows AS (SELECT f.*,jsonb_build_object('n',f.kid->>'n','last_name',f.kid->>'last_name','declared_age',f.kid->'declared_age','birth_date',f.kid->>'birth_date','s',f.kid->>'s','group_code',f.group_code,'present',f.present,'new',f.is_new,'first_visit_date',coalesce(f.kid->>'first_visit_date',c.first_visit_date::text)) ||
 CASE WHEN p_medical THEN jsonb_build_object('allergy_status',coalesce(c.allergy_status,'unknown'),'allergens',al.allergens,'details',al.details,'instructions',al.instructions) ELSE '{}'::jsonb END AS export_kid
 FROM private.effectif_report_rows(p_from,p_to,p_group,p_section,p_slot,p_sex,p_new,p_presence) f
 LEFT JOIN public.children c ON c.id::text=f.child_id
 LEFT JOIN public.child_allergies al ON p_medical AND al.child_id=c.id),
 reports AS (SELECT service_date,slot,section,jsonb_agg(export_kid ORDER BY export_kid->>'n') kids FROM rows GROUP BY service_date,slot,section)
 SELECT coalesce(jsonb_agg(to_jsonb(reports) ORDER BY service_date,slot,section),'[]'::jsonb) INTO result FROM reports;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.effectif_admin_overview(date,date,text,text,text,text,text,text,text),public.effectif_admin_export_v2(date,date,text,text,text,text,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_admin_overview(date,date,text,text,text,text,text,text,text),public.effectif_admin_export_v2(date,date,text,text,text,text,text,text,boolean) TO authenticated;

-- Capture per-child presence changes, not medical details.
ALTER TABLE public.effectif_correction_history ADD COLUMN IF NOT EXISTS previous_states jsonb;
ALTER TABLE public.effectif_correction_history ADD COLUMN IF NOT EXISTS new_states jsonb;
CREATE OR REPLACE FUNCTION private.effectif_log_correction()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF new.corrected_at IS NOT NULL AND new.corrected_at IS DISTINCT FROM old.corrected_at AND NOT new.is_test THEN
 INSERT INTO public.effectif_correction_history(report_id,changed_by,reason,previous_counts,new_counts,previous_states,new_states)
 VALUES(new.id,new.corrected_by,new.correction_reason,
 jsonb_build_object('present',old.present_count,'girls',old.girls,'boys',old.boys,'status',old.status),
 jsonb_build_object('present',new.present_count,'girls',new.girls,'boys',new.boys,'status',new.status),
 (SELECT coalesce(jsonb_agg(jsonb_build_object('child_id',k->>'child_id','n',k->>'n','s',k->>'s','present',coalesce(k->'present','true'::jsonb))),'[]'::jsonb) FROM jsonb_array_elements(old.kids) k),
 (SELECT coalesce(jsonb_agg(jsonb_build_object('child_id',k->>'child_id','n',k->>'n','s',k->>'s','present',coalesce(k->'present','true'::jsonb))),'[]'::jsonb) FROM jsonb_array_elements(new.kids) k));
 END IF;
 RETURN new;
END $$;

-- Corrections have their own operation receipt and optimistic revision, like initial submissions.
CREATE OR REPLACE FUNCTION public.effectif_correct_v2(p_id uuid,p_kids jsonb,p_status text,p_comment text,p_reason text,p_operation_id uuid,p_expected_revision timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE me uuid:=private.my_member(); rep public.sunday_reports%rowtype; actual timestamptz; response jsonb; fp text; receipt private.effectif_submit_receipts%rowtype;
BEGIN
 IF me IS NULL OR NOT private.is_active_member() OR NOT private.is_admin() OR p_operation_id IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO rep FROM public.sunday_reports WHERE id=p_id AND NOT is_test;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bilan introuvable'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_operation_id::text,1));
 PERFORM pg_advisory_xact_lock(hashtextextended(rep.service_date::text||'|'||rep.slot||'|'||rep.section,0));
 fp:=md5(jsonb_build_array('correction',p_id,p_kids,p_status,p_comment,p_reason,p_expected_revision)::text);
 SELECT * INTO receipt FROM private.effectif_submit_receipts WHERE operation_id=p_operation_id;
 IF FOUND THEN
   IF receipt.actor<>me OR receipt.fingerprint<>fp THEN RAISE EXCEPTION 'Identifiant d’opération réutilisé avec un contenu différent'; END IF;
   RETURN receipt.result;
 END IF;
 SELECT coalesce(updated_at,submitted_at) INTO actual FROM public.sunday_reports WHERE id=p_id FOR UPDATE;
 IF actual IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Le bilan a changé. Recharge avant correction.'; END IF;
 response:=private.correct_sunday_report(p_id,p_kids,p_status,p_comment,p_reason);
 INSERT INTO private.effectif_submit_receipts(operation_id,actor,fingerprint,result) VALUES(p_operation_id,me,fp,response);
 RETURN response;
END $$;
REVOKE ALL ON FUNCTION public.effectif_correct_v2(uuid,jsonb,text,text,text,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_correct_v2(uuid,jsonb,text,text,text,uuid,timestamptz) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.correct_sunday_report(uuid,jsonb,text,text,text),private.correct_sunday_report(uuid,jsonb,text,text,text) FROM PUBLIC,anon,authenticated;

ALTER TABLE public.child_allergies ADD COLUMN IF NOT EXISTS details text CHECK (details IS NULL OR char_length(details)<=300);
CREATE OR REPLACE FUNCTION public.effectif_save_allergy_v2(p_child_id uuid,p_date date,p_slot text,p_section text,p_allergens text[],p_instructions text,p_details text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF char_length(coalesce(p_details,''))>300 THEN RAISE EXCEPTION 'Précisions trop longues'; END IF;
 PERFORM public.effectif_save_allergy(p_child_id,p_date,p_slot,p_section,p_allergens,p_instructions);
 UPDATE public.child_allergies SET details=nullif(btrim(p_details),'') WHERE child_id=p_child_id;
END $$;
REVOKE ALL ON FUNCTION public.effectif_save_allergy_v2(uuid,date,text,text,text[],text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.effectif_save_allergy_v2(uuid,date,text,text,text[],text,text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_child_allergy(uuid),private.delete_child_allergy(uuid) FROM PUBLIC,anon,authenticated;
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
      perform public.effectif_save_allergy_v2(cid,p_date,p_slot,p_section,array(select jsonb_array_elements_text(k->'allergens')),k->>'allergy_instructions',k->>'allergy_details');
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

