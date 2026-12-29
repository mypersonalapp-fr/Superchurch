-- Backup of production function definitions (metadata only) prior to 29 December 2026 release. Do not execute as a whole; use coordinated rollback.
-- private.absence_recipients(p_group text, p_exclude uuid) ACL {postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.absence_recipients(p_group text, p_exclude uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.id from public.members m
  where m.active and m.auth_user_id is not null and m.id <> p_exclude
    and (m.is_admin or m.can_plan or m.notify_absences
         or exists (select 1 from private.department_officers o where o.member_id = m.id)
         or (m.role = 'Responsable' and m.group_code = p_group))
$function$;

-- private.can_plan() ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.can_plan()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_active_member() and (
    private.is_admin()
    or coalesce(private.department_position() in ('head','deputy'),false)
    or exists (select 1 from public.members m where m.auth_user_id=auth.uid() and m.active and m.can_plan)
  )
$function$;

-- private.can_read_reports(p_group text) ACL {=X/postgres,postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.can_read_reports(p_group text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_active_member() and (private.effectif_can_manage() or exists (select 1 from private.report_recipients() r where r=private.my_member())) $function$;

-- private.can_see_absence(p_member uuid) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.can_see_absence(p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_active_member() and (
    private.is_admin() or private.can_plan()
    or exists (select 1 from public.members me where me.auth_user_id = auth.uid() and me.active and me.id = p_member)
    or exists (select 1 from public.members me join public.members t on t.id = p_member
               where me.auth_user_id = auth.uid() and me.active and me.role = 'Responsable' and me.group_code = t.group_code)
  )
$function$;

-- private.effectif_can_manage() ACL {postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.effectif_can_manage()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT auth.uid() IS NOT NULL AND private.is_active_member() AND
 (private.is_admin() OR EXISTS(SELECT 1 FROM private.effectif_managers m WHERE m.member_id=private.my_member()))
$function$;

-- private.effectif_can_read_allergy(p_child uuid, p_section text) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.effectif_can_read_allergy(p_child uuid, p_section text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select coalesce(private.is_active_member() and (private.is_admin() or exists(select 1 from public.planning_services s where s.member_id=private.my_member() and s.service_date between (now() at time zone 'Europe/Paris')::date-1 and (now() at time zone 'Europe/Paris')::date and (case when p_child is null then s.section=p_section else exists(select 1 from public.children c where c.id=p_child and private.effectif_child_in_section(c.group_code,c.home_section,c.sex,s.group_code,s.section)) end))),false)
$function$;

-- private.report_recipients() ACL null
CREATE OR REPLACE FUNCTION private.report_recipients()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.id from public.members m
  where m.active and (m.is_admin or m.can_view_stats or exists (select 1 from private.department_officers o where o.member_id=m.id)) $function$;

-- private.supply_add_item(p_name text) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_add_item(p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n text := btrim(coalesce(p_name,'')); me uuid := private.my_member(); r public.supply_items;
begin
 if me is null then raise exception 'Accès interdit'; end if;
 if char_length(n) < 2 or char_length(n) > 40 then raise exception 'Nom trop court ou trop long'; end if;
 select * into r from public.supply_items where lower(name)=lower(n);
 if not found then insert into public.supply_items(name,created_by) values (upper(left(n,1))||substr(n,2),me) returning * into r; end if;
 return jsonb_build_object('id',r.id,'name',r.name,'emoji',r.emoji,'category',r.category);
end $function$;

-- private.supply_buy(p_id uuid, p_amount numeric) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_buy(p_id uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me public.members%rowtype; r public.supply_requests; t date := private.supply_today(); due date;
begin
 select * into me from public.members where auth_user_id=auth.uid() and active;
 if not found then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 select * into r from public.supply_requests where id=p_id and member_id=me.id for update;
 if not found or r.status<>'approved' then raise exception 'Action impossible'; end if;
 if p_amount is null or p_amount<=0 or p_amount>5000 then raise exception 'Montant invalide'; end if;
 due := t + ((7 - extract(dow from t)::int) % 7);
 update public.supply_requests set status='bought', amount=round(p_amount,2), spent_on=t, invoice_due=due, grace_until=due+7 where id=p_id;
 perform private.supply_event(p_id,'🛍️ Achat fait : '||to_char(round(p_amount,2),'FM999990D00')||' €');
 perform private.supply_notify_role('manager',initcap(lower(me.first_name))||' a dépensé '||to_char(round(p_amount,2),'FM999990D00')||' €','Achat fait par '||initcap(lower(me.first_name))||'. Facture papier attendue le '||to_char(due,'DD/MM')||'.');
end $function$;

-- private.supply_cancel(p_id uuid) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_cancel(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid; r public.supply_requests;
begin
 select m.id into me from public.members m where m.auth_user_id=auth.uid() and m.active limit 1;
 if me is null then raise exception 'Accès interdit'; end if;
 select * into r from public.supply_requests where id=p_id for update;
 if not found then raise exception 'Demande introuvable'; end if;
 if r.member_id<>me then raise exception 'Accès interdit'; end if;
 if r.status not in ('pending','refused') then raise exception 'Tu ne peux plus supprimer : la demande est déjà traitée'; end if;
 delete from public.supply_requests where id=p_id;
end $function$;

-- private.supply_create(p_needed_on date, p_items jsonb) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_create(p_needed_on date, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me public.members%rowtype; rid uuid; it jsonb; n int := 0;
begin
 select * into me from public.members where auth_user_id=auth.uid() and active and role<>'Formation';
 if not found then raise exception 'Accès interdit'; end if;
 if p_needed_on is null or p_needed_on < private.supply_today() then raise exception 'Date invalide'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 40 then raise exception 'Liste vide'; end if;
 insert into public.supply_requests(member_id,group_code,needed_on) values (me.id,me.group_code,p_needed_on) returning id into rid;
 for it in select * from jsonb_array_elements(p_items) loop
  insert into public.supply_request_items(request_id,item_id,qty) values (rid,(it->>'item_id')::uuid,(it->>'qty')::int);
  n := n + 1;
 end loop;
 insert into public.supply_events(request_id,by_member,text) values (rid,me.id,'📨 Demande envoyée');
 perform private.supply_notify_role('manager','Nouvelle demande de matériel',initcap(lower(me.first_name))||' ('||me.group_code||') demande du matériel pour le '||to_char(p_needed_on,'DD/MM')||'.');
 return rid;
end $function$;

-- private.supply_decide(p_id uuid, p_action text, p_note text) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_decide(p_id uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ro text := private.supply_role(); me uuid := private.my_member(); r public.supply_requests; nm text; nt text := nullif(btrim(coalesce(p_note,'')),'');
begin
 if ro is null then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 select * into r from public.supply_requests where id=p_id for update;
 if not found then raise exception 'Demande introuvable'; end if;
 select initcap(lower(first_name)) into nm from public.members where id=r.member_id;
 if p_action in ('manager_ok','manager_refuse') then
  if ro not in ('manager','admin') or r.status<>'pending' then raise exception 'Action impossible'; end if;
  if p_action='manager_ok' then
   update public.supply_requests set status='to_control', manager_id=me, manager_at=now() where id=p_id;
   perform private.supply_event(p_id,'👍 Validée par Andrea, en attente du contrôle d''Afie');
   perform private.supply_notify_role('controller','Demande à contrôler','La demande de matériel de '||nm||' est validée par Andrea. À toi de la contrôler.');
  else
   update public.supply_requests set status='refused', manager_id=me, manager_at=now() where id=p_id;
   perform private.supply_event(p_id,'🚫 Refusée par Andrea');
   perform private.supply_notify(r.member_id,'Demande refusée','Ta demande de matériel n''a pas été acceptée.');
  end if;
 elsif p_action in ('controller_ok','controller_refuse','controller_remark') then
  if ro not in ('controller','admin') or r.status not in ('to_control','pending') then raise exception 'Action impossible'; end if;
  if p_action='controller_ok' then
   update public.supply_requests set status='approved', controller_id=me, controller_at=now() where id=p_id;
   perform private.supply_event(p_id,'✅ Validée par Afie : le mono peut acheter');
   perform private.supply_notify(r.member_id,'Tu peux acheter !','Ta demande de matériel est validée. Retrouve ta liste dans « Mes achats ».');
  elsif p_action='controller_refuse' then
   update public.supply_requests set status='refused', controller_id=me, controller_at=now() where id=p_id;
   perform private.supply_event(p_id,'🚫 Refusée par Afie');
   perform private.supply_notify(r.member_id,'Demande refusée','Ta demande de matériel n''a pas été acceptée.');
  else
   if nt is null then raise exception 'Écris ta remarque'; end if;
   update public.supply_requests set note=left(nt,300), controller_id=me where id=p_id;
   perform private.supply_event(p_id,'💬 Remarque d''Afie : '||left(nt,300));
   perform private.supply_notify_role('manager','Remarque sur une demande','Remarque d''Afie sur la demande de '||nm||' : '||left(nt,300));
   perform private.supply_notify(r.member_id,'Remarque sur ta demande','Andrea reprend contact avec toi.');
  end if;
 else raise exception 'Action inconnue'; end if;
end $function$;

-- private.supply_edit(p_id uuid, p_items jsonb) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_edit(p_id uuid, p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ro text := private.supply_role(); r public.supply_requests; added text; removed text; bad int;
begin
 if ro not in ('manager','admin') then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 select * into r from public.supply_requests where id=p_id for update;
 if not found then raise exception 'Demande introuvable'; end if;
 if r.status<>'pending' then raise exception 'Action impossible'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 40 then raise exception 'Liste vide'; end if;
 select count(*) into bad from jsonb_to_recordset(p_items) as x(item_id uuid, qty int) where x.qty is null or x.qty not between 1 and 99 or not exists (select 1 from public.supply_items i where i.id=x.item_id);
 if bad>0 then raise exception 'Article ou quantité invalide'; end if;
 select string_agg(i.name,', ' order by i.name) into added from (select distinct x.item_id from jsonb_to_recordset(p_items) as x(item_id uuid, qty int)) n join public.supply_items i on i.id=n.item_id where n.item_id not in (select item_id from public.supply_request_items where request_id=p_id);
 select string_agg(i.name,', ' order by i.name) into removed from public.supply_request_items ri join public.supply_items i on i.id=ri.item_id where ri.request_id=p_id and ri.item_id not in (select x.item_id from jsonb_to_recordset(p_items) as x(item_id uuid, qty int));
 delete from public.supply_request_items where request_id=p_id;
 insert into public.supply_request_items(request_id,item_id,qty) select p_id, x.item_id, sum(x.qty)::int from jsonb_to_recordset(p_items) as x(item_id uuid, qty int) group by x.item_id;
 perform private.supply_event(p_id,'✏️ Modifiée par Andrea'||coalesce(' · ajouté : '||added,'')||coalesce(' · retiré : '||removed,''));
 perform private.supply_notify(r.member_id,'Ta demande a été modifiée','Andrea a modifié ta demande de matériel avant de l''envoyer à Afie.');
end $function$;

-- private.supply_event(p_req uuid, p_text text) ACL {postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_event(p_req uuid, p_text text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 insert into public.supply_events(request_id,by_member,text) values (p_req,(select m.id from public.members m where m.auth_user_id=auth.uid() and m.active limit 1),p_text) $function$;

-- private.supply_folders() ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_folders()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ro text := private.supply_role(); res jsonb;
begin
 if ro is null then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 select coalesce(jsonb_agg(private.supply_req_json(r) order by r.spent_on desc, r.created_at desc),'[]'::jsonb) into res from (select * from public.supply_requests where status in ('bought','reimbursed','closed') order by spent_on desc, created_at desc limit 500) r;
 return jsonb_build_object('role',ro,'today',private.supply_today(),'requests',res);
end $function$;

-- private.supply_invoice_received(p_id uuid) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_invoice_received(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ro text := private.supply_role(); r public.supply_requests;
begin
 if ro not in ('manager','admin') then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 select * into r from public.supply_requests where id=p_id for update;
 if not found or r.status<>'bought' then raise exception 'Action impossible'; end if;
 if r.invoice_received_at is null then
  update public.supply_requests set invoice_received_at=now() where id=p_id;
  perform private.supply_event(p_id,'🧾 Facture papier reçue par Andrea');
 end if;
end $function$;

-- private.supply_my() ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_my()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := private.my_member(); res jsonb;
begin
 if me is null then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 select coalesce(jsonb_agg(private.supply_req_json(r) order by r.created_at desc),'[]'::jsonb) into res from (select * from public.supply_requests where member_id=me order by created_at desc limit 100) r;
 return res;
end $function$;

-- private.supply_notify(p_member uuid, p_title text, p_body text) ACL {postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_notify(p_member uuid, p_title text, p_body text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 insert into public.notifications(member_id,kind,title,body) values (p_member,'info',p_title,p_body) $function$;

-- private.supply_notify_role(p_role text, p_title text, p_body text) ACL {postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_notify_role(p_role text, p_title text, p_body text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 insert into public.notifications(member_id,kind,title,body) select m.id,'info',p_title,p_body from public.members m where m.active and m.supply_role=p_role $function$;

-- private.supply_queue() ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ro text := private.supply_role(); res jsonb;
begin
 if ro is null then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 select coalesce(jsonb_agg(private.supply_req_json(r) order by r.created_at),'[]'::jsonb) into res from (select * from public.supply_requests where status in ('pending','to_control') order by created_at limit 100) r;
 return jsonb_build_object('role',ro,'requests',res);
end $function$;

-- private.supply_reimburse(p_id uuid) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_reimburse(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ro text := private.supply_role(); me uuid := private.my_member(); r public.supply_requests;
begin
 if ro not in ('manager','admin') then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 select * into r from public.supply_requests where id=p_id for update;
 if not found or r.status<>'bought' then raise exception 'Action impossible'; end if;
 if not r.reopened and r.invoice_received_at is null and private.supply_today() < r.invoice_due then raise exception 'Le remboursement se fait le dimanche, ou dès que la facture est reçue'; end if;
 update public.supply_requests set status='reimbursed', reimbursed_at=now(), reimbursed_by=me, closed_at=now() where id=p_id;
 perform private.supply_event(p_id,'🎉 Remboursé : dossier fermé');
 perform private.supply_notify(r.member_id,'Tu as été remboursé','Ton achat de matériel de '||to_char(r.amount,'FM999990D00')||' € est remboursé.');
end $function$;

-- private.supply_reopen(p_id uuid, p_reason text) ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_reopen(p_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ro text := private.supply_role(); r public.supply_requests; why text := nullif(btrim(coalesce(p_reason,'')),'');
begin
 if ro not in ('manager','admin') then raise exception 'Accès interdit'; end if;
 if why is null then raise exception 'Choisis une raison'; end if;
 select * into r from public.supply_requests where id=p_id for update;
 if not found or r.status<>'closed' then raise exception 'Action impossible'; end if;
 update public.supply_requests set status='bought', reopened=true, closed_at=null where id=p_id;
 perform private.supply_event(p_id,'🔓 Rouvert · '||left(why,120));
 perform private.supply_notify(r.member_id,'Dossier rouvert','Ton dossier de matériel est rouvert. Apporte ta facture à Andrea.');
end $function$;

-- private.supply_req_json(r supply_requests) ACL {postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_req_json(r supply_requests)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',r.id,'member_id',r.member_id,'who',initcap(lower(m.first_name)),'group',r.group_code,'needed_on',r.needed_on,'status',r.status,'auto',r.auto_approved,'note',r.note,'amount',r.amount,'spent_on',r.spent_on,'invoice_due',r.invoice_due,'invoice_received',r.invoice_received_at is not null,'grace_until',r.grace_until,'reopened',r.reopened,'reimbursed_at',r.reimbursed_at,'created_at',r.created_at,
  'items',coalesce((select jsonb_agg(jsonb_build_object('item_id',i.id,'name',i.name,'emoji',i.emoji,'qty',ri.qty) order by i.sort,i.name) from public.supply_request_items ri join public.supply_items i on i.id=ri.item_id where ri.request_id=r.id),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(jsonb_build_object('at',e.at,'text',e.text) order by e.at) from public.supply_events e where e.request_id=r.id),'[]'::jsonb))
 from public.members m where m.id=r.member_id $function$;

-- private.supply_reset_all() ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_reset_all()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n int;
begin
 if not private.is_admin() then raise exception 'Accès interdit'; end if;
 select count(*) into n from public.supply_requests;
 delete from public.supply_requests where id is not null;
 return n;
end $function$;

-- private.supply_role() ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select case when private.is_admin() then 'admin' else (select m.supply_role from public.members m where m.auth_user_id=auth.uid() and m.active limit 1) end $function$;

-- private.supply_stats() ACL {postgres=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ro text := private.supply_role();
begin
 if ro is null then raise exception 'Accès interdit'; end if;
 perform private.supply_sweep();
 return coalesce((select jsonb_agg(x) from (select jsonb_build_object('month',to_char(spent_on,'YYYY-MM'),'group',coalesce(group_code,'?'),'spent',sum(amount),'reimbursed',coalesce(sum(amount) filter (where status='reimbursed'),0),'n',count(*)) x from public.supply_requests where status in ('bought','reimbursed') group by to_char(spent_on,'YYYY-MM'),coalesce(group_code,'?')) q),'[]'::jsonb);
end $function$;

-- private.supply_sweep() ACL {postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_sweep()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare x record; t date := private.supply_today();
begin
 for x in update public.supply_requests set status='approved', auto_approved=true
   where status in ('pending','to_control') and created_at < now() - interval '48 hours' returning id, member_id loop
  insert into public.supply_events(request_id,text) values (x.id,'⏰ 48 h dépassées : la demande passe en « À acheter »');
  perform private.supply_notify(x.member_id,'Tu peux acheter !','Le délai de 48 h est passé : ta demande de matériel est à acheter. Retrouve ta liste dans « Mes achats ».');
 end loop;
 for x in update public.supply_requests set status='closed', closed_at=now()
   where status='bought' and not reopened and grace_until < t returning id, member_id loop
  insert into public.supply_events(request_id,text) values (x.id,'🔒 Fermé automatiquement : facture non remise après la semaine de délai');
 end loop;
end $function$;

-- private.supply_today() ACL {postgres=X/postgres}
CREATE OR REPLACE FUNCTION private.supply_today()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ select (now() at time zone 'Europe/Paris')::date $function$;

-- public.effectif_can_manage() ACL {postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}
CREATE OR REPLACE FUNCTION public.effectif_can_manage()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT private.effectif_can_manage()
$function$;

-- public.supply_add_item(p_name text) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_add_item(p_name text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_add_item(p_name) $function$;

-- public.supply_buy(p_id uuid, p_amount numeric) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_buy(p_id uuid, p_amount numeric)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_buy(p_id,p_amount) $function$;

-- public.supply_cancel(p_id uuid) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_cancel(p_id uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_cancel(p_id) $function$;

-- public.supply_create(p_needed_on date, p_items jsonb) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_create(p_needed_on date, p_items jsonb)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_create(p_needed_on,p_items) $function$;

-- public.supply_decide(p_id uuid, p_action text, p_note text) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_decide(p_id uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_decide(p_id,p_action,p_note) $function$;

-- public.supply_edit(p_id uuid, p_items jsonb) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_edit(p_id uuid, p_items jsonb)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_edit(p_id,p_items) $function$;

-- public.supply_folders() ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_folders()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_folders() $function$;

-- public.supply_invoice_received(p_id uuid) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_invoice_received(p_id uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_invoice_received(p_id) $function$;

-- public.supply_my() ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_my()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_my() $function$;

-- public.supply_queue() ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_queue()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_queue() $function$;

-- public.supply_reimburse(p_id uuid) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_reimburse(p_id uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_reimburse(p_id) $function$;

-- public.supply_reopen(p_id uuid, p_reason text) ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_reopen(p_id uuid, p_reason text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_reopen(p_id,p_reason) $function$;

-- public.supply_reset_all() ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_reset_all()
 RETURNS integer
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_reset_all() $function$;

-- public.supply_role() ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_role()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ select private.supply_role() $function$;

-- public.supply_stats() ACL {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
CREATE OR REPLACE FUNCTION public.supply_stats()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.supply_stats() $function$;

