-- Validé et appliqué TEST et production le 30/12/2026.
-- Gestion des fiches uniquement, correction des bilans transmis non autorisée à Abigaïl.
CREATE OR REPLACE FUNCTION public.effectif_admin_create_child(p_id uuid, p_values jsonb, p_generation bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
<<create_child>>
DECLARE me uuid:=private.my_member(); fp text; receipt private.effectif_submit_receipts%rowtype;
 today date:=(now() at time zone 'Europe/Paris')::date; first_name text; last_name text; birth date; child_age integer; sex text; grp text; home text; allergy text; visit_date date; allergens text[]; details text; instructions text; sec text; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_active_member() OR NOT private.effectif_can_manage() OR p_id IS NULL OR jsonb_typeof(p_values) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock_shared(907314208::bigint);
 IF p_generation IS DISTINCT FROM public.effectif_generation() THEN RAISE EXCEPTION 'Effectif réinitialisé. Actualise la page.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,1));
 fp:=md5(jsonb_build_array('admin_child_create',p_id,p_values,p_generation)::text);
 SELECT * INTO receipt FROM private.effectif_submit_receipts WHERE operation_id=p_id;
 IF FOUND THEN
  IF receipt.actor<>me OR receipt.fingerprint<>fp THEN RAISE EXCEPTION 'Identifiant d’opération réutilisé avec un contenu différent'; END IF;
  RETURN receipt.result;
 END IF;
 first_name:=btrim(coalesce(p_values->>'first_name',''));first_name:=upper(left(first_name,1))||substr(first_name,2);
 last_name:=nullif(btrim(coalesce(p_values->>'last_name','')),'');
 birth:=nullif(p_values->>'birth_date','')::date;visit_date:=nullif(p_values->>'first_visit_date','')::date;
 sex:=p_values->>'sex';grp:=p_values->>'group_code';home:=nullif(p_values->>'home_section','');allergy:=p_values->>'allergy_status';
 IF char_length(first_name) NOT BETWEEN 1 AND 40 OR char_length(coalesce(last_name,''))>80 OR sex IS NULL OR sex NOT IN ('F','G') OR grp IS NULL OR grp NOT IN ('BBZ','SK1','SK2/CK','TTF/TTG') OR allergy IS NULL OR allergy NOT IN ('unknown','no','yes') THEN RAISE EXCEPTION 'Fiche enfant invalide'; END IF;
 IF birth>today OR visit_date>today OR (birth IS NOT NULL AND visit_date<birth) THEN RAISE EXCEPTION 'Date invalide'; END IF;
 child_age:=CASE WHEN birth IS NOT NULL THEN extract(year FROM age(today,birth))::int ELSE nullif(p_values->>'age','')::int END;
 IF child_age IS NULL OR NOT (CASE grp WHEN 'BBZ' THEN child_age BETWEEN 3 AND 5 WHEN 'SK1' THEN child_age BETWEEN 6 AND 7 WHEN 'SK2/CK' THEN child_age BETWEEN 8 AND 11 WHEN 'TTF/TTG' THEN child_age BETWEEN 12 AND 13 ELSE false END) THEN RAISE EXCEPTION 'Âge incompatible avec le groupe'; END IF;
 home:=CASE grp WHEN 'BBZ' THEN 'BABIES' WHEN 'SK1' THEN 'SK1' WHEN 'TTF/TTG' THEN 'TOPTEENS' ELSE home END;
 IF grp='SK2/CK' AND home IS NOT NULL AND home NOT IN ('SK2','CHAMPIONS') THEN RAISE EXCEPTION 'Section invalide'; END IF;
 IF EXISTS(SELECT 1 FROM public.children c WHERE lower(btrim(c.first_name))=lower(create_child.first_name)) AND coalesce((p_values->>'confirm_homonym')::boolean,false) IS NOT TRUE THEN RAISE EXCEPTION 'Homonyme : confirme la création d’une fiche distincte'; END IF;
 details:=nullif(btrim(coalesce(p_values->>'allergy_details','')),'');instructions:=nullif(btrim(coalesce(p_values->>'allergy_instructions','')),'');
 IF allergy='yes' THEN
  IF jsonb_typeof(p_values->'allergens') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Allergènes obligatoires'; END IF;
  SELECT array_agg(value ORDER BY value) INTO allergens FROM jsonb_array_elements_text(p_values->'allergens') value;
  IF coalesce(cardinality(allergens),0) NOT BETWEEN 1 AND 8 OR EXISTS(SELECT 1 FROM unnest(allergens) a WHERE a IS NULL OR char_length(btrim(a)) NOT BETWEEN 1 AND 40) OR char_length(coalesce(details,''))>300 OR char_length(coalesce(instructions,''))>300 THEN RAISE EXCEPTION 'Fiche allergie invalide'; END IF;
 END IF;
 INSERT INTO public.children(id,first_name,last_name,sex,group_code,home_section,birth_date,declared_age,first_visit_date,allergy_status)
 VALUES(p_id,first_name,last_name,sex,grp,home,birth,child_age,visit_date,CASE WHEN allergy='yes' THEN 'unknown' ELSE allergy END);
 IF allergy='yes' THEN
  sec:=CASE WHEN grp='TTF/TTG' THEN CASE sex WHEN 'F' THEN 'TOPTEENS FILLES' ELSE 'TOPTEENS GARÇONS' END WHEN grp='SK2/CK' THEN coalesce(home,'SK2/CHAMPIONS') ELSE home END;
  INSERT INTO public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,details,created_by) VALUES(p_id,sec,p_id::text,first_name,allergens,instructions,details,me);
 END IF;
 INSERT INTO private.effectif_registry_changes(child_id,actor,reason,action,previous_values,new_values)
 SELECT p_id,me,'Création administrative sans présence','create','{}'::jsonb,to_jsonb(c)-'allergy_status' FROM public.children c WHERE c.id=p_id;
 result:=jsonb_build_object('id',p_id,'created',true);
 INSERT INTO private.effectif_submit_receipts(operation_id,actor,fingerprint,result) VALUES(p_id,me,fp,result);
 RETURN result;
END
$function$;

CREATE OR REPLACE FUNCTION public.effectif_admin_change_child(p_id uuid, p_action text, p_values jsonb, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE old_row public.children%rowtype; new_row public.children%rowtype;
BEGIN
 IF NOT private.is_active_member() OR NOT private.effectif_can_manage() THEN RAISE EXCEPTION 'Accès interdit'; END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.effectif_admin_edit_child(p_id uuid, p_first_name text, p_last_name text, p_birth_date date, p_age integer, p_archive boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if not private.is_active_member() or NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
if length(trim(coalesce(p_first_name,''))) not between 1 and 80 or length(coalesce(p_last_name,''))>100 or p_birth_date>(now() at time zone 'Europe/Paris')::date or (p_age is not null and p_age not between 0 and 17) then raise exception 'Fiche invalide'; end if;
update public.children set first_name=upper(left(trim(p_first_name),1))||substr(trim(p_first_name),2),last_name=nullif(trim(p_last_name),''),birth_date=p_birth_date,declared_age=p_age,archived_at=case when p_archive then coalesce(archived_at,now()) else null end where id=p_id;
if not found then raise exception 'Enfant introuvable'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_admin_transfer(p_id uuid, p_group text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old_group text;
begin
if not private.is_active_member() or NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
if p_group is null or p_group not in ('BBZ','SK1','SK2/CK','TTF/TTG') then raise exception 'Groupe invalide'; end if;
select group_code into old_group from public.children where id=p_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
if old_group=p_group then return; end if;
update public.children set group_code=p_group where id=p_id;
insert into public.effectif_group_history(child_id,old_group,new_group,changed_by) values(p_id,old_group,p_group,private.my_member());
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_admin_assign_section(p_id uuid, p_section text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if not private.is_active_member() or NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
if p_section is null or p_section not in ('SK2','CHAMPIONS') then raise exception 'Section invalide'; end if;
update public.children set home_section=p_section where id=p_id and group_code='SK2/CK';
if not found then raise exception 'Enfant non rattaché à SK2/Champions'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_admin_rectify_allergy(p_child_id uuid, p_status text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old_status text;
begin
if not private.is_active_member() or NOT private.effectif_can_manage() then raise exception 'Accès interdit'; end if;
if p_status is null or p_status not in ('no','unknown') or length(trim(coalesce(p_reason,''))) not between 1 and 200 then raise exception 'Statut ou motif invalide'; end if;
select allergy_status into old_status from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
delete from public.child_allergies where child_id=p_child_id;
update public.children set allergy_status=p_status where id=p_child_id;
insert into public.effectif_allergy_audit(child_id,changed_by,old_status,new_status,reason) values(p_child_id,private.my_member(),old_status,p_status,trim(p_reason));
end $function$;

CREATE OR REPLACE FUNCTION public.effectif_save_allergy(p_child_id uuid, p_date date, p_slot text, p_section text, p_allergens text[], p_instructions text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=private.my_member(); ch public.children%rowtype; managed boolean:=private.effectif_can_manage(); sec text;
begin
if me is null or not private.is_active_member() then raise exception 'Accès interdit'; end if;
select * into ch from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant inconnu'; end if;
if not managed then
 if p_date is null or p_slot is null or p_section is null or private.effectif_writable_group(p_date,p_slot,p_section) is null OR private.effectif_child_in_section(ch.group_code,ch.home_section,ch.sex,private.effectif_writable_group(p_date,p_slot,p_section),p_section) IS NOT TRUE then raise exception 'Service non autorisé'; end if;
 if p_date>(now() at time zone 'Europe/Paris')::date or (p_date+1<(now() at time zone 'Europe/Paris')::date AND NOT private.effectif_late_allowed(p_date,p_slot,p_section)) then raise exception 'Date hors délai'; end if;
 if exists(select 1 from public.child_allergies a where a.child_id=ch.id) then raise exception 'Une fiche allergie existe : modification réservée à la gestion des effectifs' using errcode='42501'; end if;
 sec:=p_section;
else
 sec:=CASE ch.group_code WHEN 'BBZ' THEN 'BABIES' WHEN 'SK1' THEN 'SK1' WHEN 'TTF/TTG' THEN CASE ch.sex WHEN 'F' THEN 'TOPTEENS FILLES' ELSE 'TOPTEENS GARÇONS' END WHEN 'SK2/CK' THEN coalesce(ch.home_section,'SK2/CHAMPIONS') END;
end if;
if coalesce(cardinality(p_allergens),0) not between 1 and 8 or exists(select 1 from unnest(p_allergens) a where a is null or length(trim(a)) not between 1 and 40) or length(coalesce(p_instructions,''))>300 then raise exception 'Fiche invalide'; end if;
insert into public.child_allergies(child_id,section,child_key,child_name,allergens,instructions,created_by) values(ch.id,sec,ch.id::text,left(ch.first_name,40),p_allergens,nullif(trim(p_instructions),''),me)
on conflict(child_id) where child_id is not null do update set allergens=excluded.allergens,instructions=excluded.instructions,updated_at=now(),created_by=me;
if managed then
 insert into public.effectif_allergy_audit(child_id,changed_by,old_status,new_status,reason) values(ch.id,me,ch.allergy_status,'yes','Fiche allergie actualisée');
end if;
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
if not private.effectif_can_manage() and not (
  private.effectif_writable_group(p_date,p_slot,p_section) is not null
  and p_date<=(now() at time zone 'Europe/Paris')::date
  and (p_date+1>=(now() at time zone 'Europe/Paris')::date or private.effectif_late_allowed(p_date,p_slot,p_section))
  and exists(select 1 from public.children c where c.id=p_child_id and private.effectif_child_in_section(c.group_code,c.home_section,c.sex,private.effectif_writable_group(p_date,p_slot,p_section),p_section))
 ) then raise exception 'Service non autorisé'; end if;
perform 1 from public.children where id=p_child_id for update;
if not found then raise exception 'Enfant introuvable'; end if;
if exists(select 1 from public.child_allergies where child_id=p_child_id) then raise exception 'Une fiche allergie existe : vérification administrative nécessaire avant changement de statut'; end if;
if private.effectif_can_manage() then
 insert into public.effectif_allergy_audit(child_id,changed_by,old_status,new_status,reason) select id,me,allergy_status,p_status,'Statut allergie actualisé' from public.children where id=p_child_id and allergy_status is distinct from p_status;
end if;
update public.children set allergy_status=p_status where id=p_child_id;
end $function$;
