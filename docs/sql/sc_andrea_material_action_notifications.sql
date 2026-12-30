-- Appliqué en TEST et production le 30/12/2026. Aucune modification visuelle.
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS supply_request_id uuid REFERENCES public.supply_requests(id) ON DELETE CASCADE;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS supply_action text CHECK(supply_action IN ('manager_review','controller_review','buy','paper_invoice','reimburse'));
CREATE INDEX IF NOT EXISTS sc_notification_supply_request_idx ON public.notifications(supply_request_id) WHERE supply_request_id IS NOT NULL;
CREATE OR REPLACE FUNCTION private.supply_notify_action(p_member uuid,p_role text,p_req uuid,p_title text,p_body text,p_action text DEFAULT NULL,p_parties boolean DEFAULT false,p_owner boolean DEFAULT false)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
INSERT INTO public.notifications(member_id,kind,title,body,supply_request_id,supply_action)
SELECT DISTINCT m.id,'info',p_title,p_body,p_req,
CASE WHEN (p_role IS NOT NULL AND m.supply_role=p_role AND NOT coalesce(m.is_admin,false) AND m.role<>'Administrateur')
OR (p_role IS NULL AND p_owner AND m.id=p_member) THEN p_action ELSE NULL END
FROM public.members m WHERE m.active AND m.role<>'Formation'
AND ((p_owner AND m.id=p_member) OR (p_role IS NOT NULL AND m.supply_role=p_role AND NOT coalesce(m.is_admin,false) AND m.role<>'Administrateur')
OR (p_parties AND (m.supply_role IN ('manager','controller') OR coalesce(m.is_admin,false) OR m.role='Administrateur')));
$$;
REVOKE ALL ON FUNCTION private.supply_notify_action(uuid,text,uuid,text,text,text,boolean,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.supply_clear_completed_actions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 UPDATE public.notifications SET supply_action=NULL
 WHERE supply_request_id=NEW.id AND supply_action IS NOT NULL
 AND NOT (CASE supply_action
 WHEN 'manager_review' THEN NEW.status='pending'
 WHEN 'controller_review' THEN NEW.status='to_control'
 WHEN 'buy' THEN NEW.status='approved'
 WHEN 'paper_invoice' THEN NEW.status='bought' AND NEW.invoice_received_at IS NULL
 WHEN 'reimburse' THEN NEW.status='bought' AND NEW.invoice_received_at IS NOT NULL
 ELSE false END);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.supply_clear_completed_actions() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sc_supply_clear_completed_actions AFTER UPDATE OF status,invoice_received_at ON public.supply_requests FOR EACH ROW EXECUTE FUNCTION private.supply_clear_completed_actions();
CREATE OR REPLACE FUNCTION private.supply_create(p_needed_on date, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me public.members%rowtype; rid uuid; it jsonb;
BEGIN
 SELECT * INTO me FROM public.members WHERE id=private.supply_actor();
 IF NOT FOUND THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF p_needed_on IS NULL OR p_needed_on<private.supply_today() THEN RAISE EXCEPTION 'Date invalide'; END IF;
 IF coalesce(jsonb_typeof(p_items),'null')<>'array' THEN RAISE EXCEPTION 'Liste invalide'; END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Liste vide ou trop longue'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_items) x(item_id uuid,qty int) WHERE x.item_id IS NULL OR x.qty IS NULL OR x.qty NOT BETWEEN 1 AND 99 OR NOT EXISTS(SELECT 1 FROM public.supply_items i WHERE i.id=x.item_id)) OR (SELECT count(DISTINCT x.item_id) FROM jsonb_to_recordset(p_items) x(item_id uuid,qty int))<>jsonb_array_length(p_items) THEN RAISE EXCEPTION 'Article ou quantité invalide'; END IF;
 INSERT INTO public.supply_requests(member_id,group_code,needed_on) VALUES(me.id,me.group_code,p_needed_on) RETURNING id INTO rid;
 FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  INSERT INTO public.supply_request_items(request_id,item_id,qty) VALUES(rid,(it->>'item_id')::uuid,(it->>'qty')::int);
 END LOOP;
 INSERT INTO public.supply_events(request_id,by_member,text) VALUES(rid,me.id,'📨 Demande envoyée');
 PERFORM private.supply_notify_action(me.id,'manager',rid,'Nouvelle demande de matériel',initcap(lower(me.first_name))||' ('||coalesce(me.group_code,'Groupe inconnu')||') demande du matériel pour le '||to_char(p_needed_on,'DD/MM')||'.','manager_review',true,false);
 RETURN rid;
END $function$;

CREATE OR REPLACE FUNCTION private.supply_decide(p_id uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE ro text:=private.supply_role(); me uuid:=private.supply_actor(); r public.supply_requests; nm text;
BEGIN
 IF ro IS NULL OR ro NOT IN ('manager','controller') THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
 IF private.supply_deadline(r) IS NULL OR private.supply_deadline(r)<=clock_timestamp() THEN RAISE EXCEPTION 'Délai dépassé ou demande déjà traitée'; END IF;
 SELECT initcap(lower(first_name)) INTO nm FROM public.members WHERE id=r.member_id;
 IF p_action IN ('manager_ok','manager_refuse') THEN
  IF ro IS DISTINCT FROM 'manager' OR r.status<>'pending' THEN RAISE EXCEPTION 'Avis initial réservé à Andrea'; END IF;
  IF p_action='manager_ok' THEN
   UPDATE public.supply_requests SET status='to_control',manager_id=me,manager_at=clock_timestamp(),reason=NULL WHERE id=p_id;
   PERFORM private.supply_event(p_id,'👍 Avis favorable d''Andrea : 24 h pour Afie');
   PERFORM private.supply_notify_action(r.member_id,'controller',p_id,'Demande à contrôler','La demande de matériel de '||nm||' a reçu l''avis favorable d''Andrea. Tu disposes de 24 h.','controller_review',false,false);
  ELSE
   UPDATE public.supply_requests SET status='refused',manager_id=me,manager_at=now(),reason='Demande refusée par Andrea',closed_at=now() WHERE id=p_id;
   PERFORM private.supply_event(p_id,'🚫 Refusée par Andrea');
   PERFORM private.supply_notify(r.member_id,'Demande refusée','Ta demande de matériel n''a pas été acceptée.');
  END IF;
 ELSIF p_action IN ('controller_ok','controller_refuse') THEN
  IF ro IS DISTINCT FROM 'controller' OR r.status<>'to_control' OR r.manager_at IS NULL OR r.manager_id IS NULL THEN RAISE EXCEPTION 'La validation finale requiert l''avis favorable d''Andrea'; END IF;
  IF p_action='controller_ok' THEN
   UPDATE public.supply_requests SET status='approved',controller_id=me,controller_at=clock_timestamp(),auto_approved=false,reason=NULL WHERE id=p_id;
   PERFORM private.supply_event(p_id,'✅ Validée par Afie : le mono peut acheter');
   PERFORM private.supply_notify_action(r.member_id,NULL,p_id,'Tu peux acheter !','Ta demande de matériel est validée. Retrouve ta liste dans « Mes achats ».','buy',false,true);
  ELSE
   UPDATE public.supply_requests SET status='refused',controller_id=me,controller_at=clock_timestamp(),reason='Demande refusée par Afie',closed_at=now() WHERE id=p_id;
   PERFORM private.supply_event(p_id,'🚫 Refusée par Afie');
   PERFORM private.supply_notify(r.member_id,'Demande refusée','Ta demande de matériel n''a pas été acceptée.');
  END IF;
 ELSE RAISE EXCEPTION 'Action inconnue'; END IF;
END $function$;

CREATE OR REPLACE FUNCTION private.supply_buy_priced(p_id uuid, p_prices jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me uuid:=private.supply_actor(); r public.supply_requests; total numeric; t date:=private.supply_today(); due date; expected int; provided int;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id AND member_id=me FOR UPDATE;
 IF NOT FOUND OR r.status<>'approved' THEN RAISE EXCEPTION 'Action impossible'; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.supply_receipts p WHERE p.request_id=p_id) THEN RAISE EXCEPTION 'Photo de facture obligatoire'; END IF;
 IF r.auto_approved OR r.manager_id IS NULL OR r.manager_at IS NULL OR r.controller_id IS NULL OR r.controller_at IS NULL OR r.controller_at<r.manager_at THEN RAISE EXCEPTION 'Ancienne autorisation incomplète : annule la demande et recommence'; END IF;
 IF coalesce(jsonb_typeof(p_prices),'null')<>'array' THEN RAISE EXCEPTION 'Prix invalides'; END IF;
 SELECT count(*) INTO expected FROM public.supply_request_items WHERE request_id=p_id;
 SELECT count(DISTINCT x.item_id) INTO provided FROM jsonb_to_recordset(p_prices) x(item_id uuid,unit_price numeric);
 IF expected<1 OR provided<>expected OR jsonb_array_length(p_prices)<>expected OR EXISTS(
  SELECT 1 FROM jsonb_to_recordset(p_prices) x(item_id uuid,unit_price numeric)
  WHERE x.item_id IS NULL OR x.unit_price IS NULL OR x.unit_price<0 OR x.unit_price>5000 OR round(x.unit_price,2)<>x.unit_price OR NOT EXISTS(SELECT 1 FROM public.supply_request_items ri WHERE ri.request_id=p_id AND ri.item_id=x.item_id)
 ) THEN RAISE EXCEPTION 'Un prix valide est obligatoire pour chaque article'; END IF;
 SELECT sum(ri.qty*x.unit_price) INTO total FROM public.supply_request_items ri JOIN jsonb_to_recordset(p_prices) x(item_id uuid,unit_price numeric) ON x.item_id=ri.item_id WHERE ri.request_id=p_id;
 IF total IS NULL OR total<=0 OR total>5000 THEN RAISE EXCEPTION 'Montant total invalide'; END IF;
 UPDATE public.supply_request_items ri SET unit_price=x.unit_price FROM jsonb_to_recordset(p_prices) x(item_id uuid,unit_price numeric) WHERE ri.request_id=p_id AND ri.item_id=x.item_id;
 due:=t+((7-extract(dow FROM t)::int)%7);
 UPDATE public.supply_requests SET status='bought',amount=round(total,2),spent_on=t,invoice_due=due,grace_until=due+7,receipt_attached_at=now() WHERE id=p_id;
 PERFORM private.supply_event(p_id,'🛍️ Achat fait : '||to_char(round(total,2),'FM999990D00')||' €');
 PERFORM private.supply_notify_action(r.member_id,'manager',p_id,'Achat de matériel effectué','Photo disponible. Original papier attendu le '||to_char(due,'DD/MM')||'.','paper_invoice',false,false);
END $function$;

CREATE OR REPLACE FUNCTION private.supply_invoice_received(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r public.supply_requests;
BEGIN
 IF private.supply_role() IS DISTINCT FROM 'manager' THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'bought' THEN RAISE EXCEPTION 'Action impossible'; END IF;
 IF r.invoice_received_at IS NULL THEN
  UPDATE public.supply_requests SET invoice_received_at=now() WHERE id=p_id;
  PERFORM private.supply_event(p_id,'🧾 Original papier reçu par Andrea');
  PERFORM private.supply_notify_action(r.member_id,'manager',p_id,'Remboursement à effectuer','Original reçu. Clôture le dossier après remboursement effectif.','reimburse',false,false);
 END IF;
END $function$;

CREATE OR REPLACE FUNCTION private.supply_reimburse(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me uuid:=private.supply_actor(); r public.supply_requests;
BEGIN
 IF private.supply_role() IS DISTINCT FROM 'manager' THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'bought' OR r.invoice_received_at IS NULL THEN RAISE EXCEPTION 'Facture reçue obligatoire avant remboursement'; END IF;
 UPDATE public.supply_requests SET status='reimbursed',reimbursed_at=now(),reimbursed_by=me,closed_at=now() WHERE id=p_id;
 PERFORM private.supply_event(p_id,'🎉 Remboursé : dossier fermé');
 PERFORM private.supply_notify_action(r.member_id,NULL,p_id,'Dossier de matériel clôturé','Achat de matériel de '||to_char(r.amount,'FM999990D00')||' € remboursé et archivé.',NULL,true,true);
END $function$;
