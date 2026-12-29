-- SC-MAT-FACT-001. Production authorized by Ashley 29 December 2026.
-- Production schema and zero existing material requests/items/events verified before migration.
-- No historical rows are deleted or rewritten. Back up schema and supply_* data before applying.
BEGIN;
ALTER TABLE public.supply_requests ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE public.supply_requests ADD COLUMN IF NOT EXISTS receipt_attached_at timestamptz;
ALTER TABLE public.supply_requests ADD COLUMN IF NOT EXISTS receipt_deleted_at timestamptz;
CREATE TABLE private.supply_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.supply_requests(id) ON DELETE CASCADE,
 jpeg bytea NOT NULL CHECK(octet_length(jpeg) BETWEEN 4 AND 1000000),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.supply_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.supply_receipts FROM PUBLIC,anon,authenticated;

ALTER TABLE public.supply_request_items ADD COLUMN IF NOT EXISTS unit_price numeric(12,2);
ALTER TABLE public.supply_request_items ADD CONSTRAINT supply_request_items_unit_price_check CHECK(unit_price IS NULL OR (unit_price>=0 AND unit_price<=5000));
ALTER TABLE public.supply_requests DROP CONSTRAINT supply_requests_status_check;
ALTER TABLE public.supply_requests ADD CONSTRAINT supply_requests_status_check CHECK(status IN ('pending','to_control','approved','refused','bought','reimbursed','closed','cancelled','refund_refused'));

-- Active, authenticated operational member; no user metadata or client-selected role.
CREATE OR REPLACE FUNCTION private.supply_actor() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT m.id FROM public.members m WHERE m.auth_user_id=auth.uid() AND m.active AND m.role<>'Formation' LIMIT 1
$$;
CREATE OR REPLACE FUNCTION private.supply_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT CASE WHEN coalesce(m.is_admin,false) OR m.role='Administrateur' THEN 'admin' ELSE m.supply_role END
 FROM public.members m WHERE m.id=private.supply_actor()
$$;
CREATE OR REPLACE FUNCTION private.supply_deadline(r public.supply_requests) RETURNS timestamptz LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT CASE WHEN r.status='pending' THEN r.created_at+interval '24 hours'
  WHEN r.status='to_control' THEN coalesce(r.manager_at,r.created_at)+interval '24 hours' ELSE NULL END
$$;
-- Notification recipients follow the same active operational role restrictions.
CREATE OR REPLACE FUNCTION private.supply_notify(p_member uuid,p_title text,p_body text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
 INSERT INTO public.notifications(member_id,kind,title,body)
 SELECT m.id,'info',p_title,p_body FROM public.members m WHERE m.id=p_member AND m.active AND m.role<>'Formation'
$$;
CREATE OR REPLACE FUNCTION private.supply_notify_role(p_role text,p_title text,p_body text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
 INSERT INTO public.notifications(member_id,kind,title,body)
 SELECT m.id,'info',p_title,p_body FROM public.members m WHERE m.active AND m.role<>'Formation' AND m.supply_role=p_role AND NOT coalesce(m.is_admin,false) AND m.role<>'Administrateur'
$$;
CREATE OR REPLACE FUNCTION private.supply_notify_parties(p_member uuid,p_title text,p_body text,p_owner boolean DEFAULT true) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
 INSERT INTO public.notifications(member_id,kind,title,body)
 SELECT DISTINCT m.id,'info',p_title,p_body FROM public.members m
 WHERE m.active AND m.role<>'Formation' AND ((p_owner AND m.id=p_member) OR m.supply_role IN ('manager','controller') OR coalesce(m.is_admin,false) OR m.role='Administrateur')
$$;

-- Service scheduled below; the consultation RPCs never mutate a request.
CREATE OR REPLACE FUNCTION private.supply_sweep() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE x record;
BEGIN
 FOR x IN UPDATE public.supply_requests r SET status='refused',auto_approved=false,reason='Absence de réponse dans les 24 heures',closed_at=now()
 WHERE r.status IN ('pending','to_control') AND private.supply_deadline(r)<=now() RETURNING r.id,r.member_id
 LOOP
  INSERT INTO public.supply_events(request_id,text) VALUES(x.id,'⏰ Refus automatique : délai de 24 h dépassé');
  PERFORM private.supply_notify_parties(x.member_id,'Demande refusée automatiquement','Le délai de réponse de 24 h est dépassé.',true);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION private.supply_create(p_needed_on date,p_items jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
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
 PERFORM private.supply_notify_parties(me.id,'Nouvelle demande de matériel',initcap(lower(me.first_name))||' ('||coalesce(me.group_code,'Groupe inconnu')||') demande du matériel pour le '||to_char(p_needed_on,'DD/MM')||'.',false);
 RETURN rid;
END $$;

CREATE OR REPLACE FUNCTION private.supply_decide(p_id uuid,p_action text,p_note text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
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
   PERFORM private.supply_notify_role('controller','Demande à contrôler','La demande de matériel de '||nm||' a reçu l''avis favorable d''Andrea. Tu disposes de 24 h.');
  ELSE
   UPDATE public.supply_requests SET status='refused',manager_id=me,manager_at=now(),reason='Demande refusée par Andrea',closed_at=now() WHERE id=p_id;
   PERFORM private.supply_event(p_id,'🚫 Refusée par Andrea');
   PERFORM private.supply_notify(r.member_id,'Demande refusée','Ta demande de matériel n''a pas été acceptée.');
  END IF;
 ELSIF p_action IN ('controller_ok','controller_refuse') THEN
  IF ro IS DISTINCT FROM 'controller' OR r.status<>'to_control' OR r.manager_at IS NULL OR r.manager_id IS NULL THEN RAISE EXCEPTION 'La validation finale requiert l''avis favorable d''Andrea'; END IF;
  IF p_action='controller_ok' THEN
   UPDATE public.supply_requests SET status='approved',controller_id=me,controller_at=now(),auto_approved=false,reason=NULL WHERE id=p_id;
   PERFORM private.supply_event(p_id,'✅ Validée par Afie : le mono peut acheter');
   PERFORM private.supply_notify(r.member_id,'Tu peux acheter !','Ta demande de matériel est validée. Retrouve ta liste dans « Mes achats ».');
  ELSE
   UPDATE public.supply_requests SET status='refused',controller_id=me,controller_at=now(),reason='Demande refusée par Afie',closed_at=now() WHERE id=p_id;
   PERFORM private.supply_event(p_id,'🚫 Refusée par Afie');
   PERFORM private.supply_notify(r.member_id,'Demande refusée','Ta demande de matériel n''a pas été acceptée.');
  END IF;
 ELSE RAISE EXCEPTION 'Action inconnue'; END IF;
END $$;

CREATE OR REPLACE FUNCTION private.supply_edit(p_id uuid,p_items jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.supply_requests;
BEGIN
 IF private.supply_role() IS DISTINCT FROM 'manager' THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' OR private.supply_deadline(r)<=clock_timestamp() THEN RAISE EXCEPTION 'Action impossible'; END IF;
 IF coalesce(jsonb_typeof(p_items),'null')<>'array' THEN RAISE EXCEPTION 'Liste invalide'; END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Liste vide ou trop longue'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_items) x(item_id uuid,qty int) WHERE x.item_id IS NULL OR x.qty IS NULL OR x.qty NOT BETWEEN 1 AND 99 OR NOT EXISTS(SELECT 1 FROM public.supply_items i WHERE i.id=x.item_id)) OR (SELECT count(DISTINCT x.item_id) FROM jsonb_to_recordset(p_items) x(item_id uuid,qty int))<>jsonb_array_length(p_items) THEN RAISE EXCEPTION 'Article ou quantité invalide'; END IF;
 DELETE FROM public.supply_request_items WHERE request_id=p_id;
 INSERT INTO public.supply_request_items(request_id,item_id,qty) SELECT p_id,x.item_id,x.qty FROM jsonb_to_recordset(p_items) x(item_id uuid,qty int);
 PERFORM private.supply_event(p_id,'✏️ Liste ajustée par Andrea');
 PERFORM private.supply_notify(r.member_id,'Ta demande a été modifiée','Andrea a modifié ta demande de matériel avant de l''envoyer à Afie.');
END $$;

-- A price for each approved item, server-side cent arithmetic, no arbitrary total.
CREATE OR REPLACE FUNCTION private.supply_buy_priced(p_id uuid,p_prices jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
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
 PERFORM private.supply_notify_role('manager','Achat de matériel effectué','Photo disponible. Original papier attendu le '||to_char(due,'DD/MM')||'.');
END $$;
-- The validated prices and receipt are committed atomically. No direct file URL.
CREATE OR REPLACE FUNCTION private.supply_buy_with_receipt(p_id uuid,p_prices jsonb,p_jpeg_base64 text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE me uuid:=private.supply_actor(); r public.supply_requests; b bytea;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id AND member_id=me FOR UPDATE;
 IF NOT FOUND OR r.status<>'approved' THEN RAISE EXCEPTION 'Action impossible'; END IF;
 IF p_jpeg_base64 IS NULL OR char_length(p_jpeg_base64)>1333336 OR p_jpeg_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' THEN RAISE EXCEPTION 'Photo JPEG invalide ou trop lourde'; END IF;
 BEGIN b:=decode(p_jpeg_base64,'base64'); EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Photo JPEG invalide'; END;
 IF octet_length(b)<4 OR octet_length(b)>1000000 OR substring(b from 1 for 3)<>decode('ffd8ff','hex') OR substring(b from octet_length(b)-1 for 2)<>decode('ffd9','hex') THEN RAISE EXCEPTION 'Photo JPEG invalide ou trop lourde'; END IF;
 INSERT INTO private.supply_receipts(request_id,jpeg) VALUES(p_id,b);
 PERFORM private.supply_buy_priced(p_id,p_prices);
END $$;

CREATE OR REPLACE FUNCTION private.supply_receipt(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE me uuid:=private.supply_actor(); ro text:=private.supply_role(); r public.supply_requests; b bytea;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id;
 IF NOT FOUND OR (r.member_id<>me AND coalesce(ro,'') NOT IN ('manager','controller','admin')) THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 IF r.closed_at IS NOT NULL AND r.closed_at+interval '30 days'<=now() THEN RETURN jsonb_build_object('available',false,'expired',true); END IF;
 SELECT jpeg INTO b FROM private.supply_receipts WHERE request_id=p_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('available',false,'expired',false); END IF;
 RETURN jsonb_build_object('available',true,'mime','image/jpeg','base64',replace(encode(b,'base64'),E'\n',''),'expires_at',CASE WHEN r.closed_at IS NULL THEN NULL ELSE r.closed_at+interval '30 days' END);
END $$;

-- Physically delete image rows independently of the app being open.
-- The dossier, expense, approval history and event log remain.
CREATE OR REPLACE FUNCTION private.supply_purge_receipts() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE n integer;
BEGIN
 WITH expired AS(
  DELETE FROM private.supply_receipts p USING public.supply_requests r
  WHERE p.request_id=r.id AND r.closed_at IS NOT NULL AND r.closed_at+interval '30 days'<=now()
  RETURNING p.request_id
 )
 UPDATE public.supply_requests r SET receipt_deleted_at=coalesce(r.receipt_deleted_at,now()) FROM expired x WHERE r.id=x.request_id;
 GET DIAGNOSTICS n=ROW_COUNT;RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.supply_buy_with_receipt(p_id uuid,p_prices jsonb,p_jpeg_base64 text) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT private.supply_buy_with_receipt(p_id,p_prices,p_jpeg_base64) $$;
CREATE OR REPLACE FUNCTION public.supply_receipt(p_id uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT private.supply_receipt(p_id) $$;
REVOKE ALL ON FUNCTION private.supply_buy_with_receipt(uuid,jsonb,text),private.supply_receipt(uuid),public.supply_buy_with_receipt(uuid,jsonb,text),public.supply_receipt(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.supply_buy_with_receipt(uuid,jsonb,text),private.supply_receipt(uuid),public.supply_buy_with_receipt(uuid,jsonb,text),public.supply_receipt(uuid) TO authenticated;
REVOKE ALL ON FUNCTION private.supply_purge_receipts() FROM PUBLIC,anon,authenticated;
-- Internal definer helpers cannot be called by ordinary clients.
REVOKE ALL ON FUNCTION private.supply_req_json(public.supply_requests),private.supply_notify(uuid,text,text),private.supply_notify_role(text,text,text),private.supply_event(uuid,text) FROM PUBLIC,anon,authenticated;

-- Old clients cannot bypass the item-price contract.
CREATE OR REPLACE FUNCTION private.supply_buy(p_id uuid,p_amount numeric) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN RAISE EXCEPTION 'Mets à jour Superchurch pour renseigner chaque prix'; END $$;

CREATE OR REPLACE FUNCTION private.supply_invoice_received(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.supply_requests;
BEGIN
 IF private.supply_role() IS DISTINCT FROM 'manager' THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'bought' THEN RAISE EXCEPTION 'Action impossible'; END IF;
 IF r.invoice_received_at IS NULL THEN
  UPDATE public.supply_requests SET invoice_received_at=now() WHERE id=p_id;
  PERFORM private.supply_event(p_id,'🧾 Original papier reçu par Andrea');
  PERFORM private.supply_notify_role('manager','Remboursement à effectuer','Original reçu. Clôture le dossier après remboursement effectif.');
 END IF;
END $$;
CREATE OR REPLACE FUNCTION private.supply_reimburse(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE me uuid:=private.supply_actor(); r public.supply_requests;
BEGIN
 IF private.supply_role() IS DISTINCT FROM 'manager' THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'bought' OR r.invoice_received_at IS NULL THEN RAISE EXCEPTION 'Facture reçue obligatoire avant remboursement'; END IF;
 UPDATE public.supply_requests SET status='reimbursed',reimbursed_at=now(),reimbursed_by=me,closed_at=now() WHERE id=p_id;
 PERFORM private.supply_event(p_id,'🎉 Remboursé : dossier fermé');
 PERFORM private.supply_notify(r.member_id,'Tu as été remboursé','Ton achat de matériel de '||to_char(r.amount,'FM999990D00')||' € est remboursé.');
END $$;
CREATE OR REPLACE FUNCTION private.supply_refuse_refund(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.supply_requests;
BEGIN
 IF private.supply_role() IS DISTINCT FROM 'manager' THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'bought' OR r.invoice_received_at IS NOT NULL THEN RAISE EXCEPTION 'Action impossible'; END IF;
 UPDATE public.supply_requests SET status='refund_refused',reason='Facture non remise',closed_at=now() WHERE id=p_id;
 PERFORM private.supply_event(p_id,'🚫 Remboursement refusé : facture non remise');
 PERFORM private.supply_notify(r.member_id,'Remboursement refusé','Aucune facture n''a été remise à Andrea.');
END $$;
CREATE OR REPLACE FUNCTION private.supply_reopen(p_id uuid,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.supply_requests; why text:=nullif(btrim(coalesce(p_reason,'')),'');
BEGIN
 IF private.supply_role() IS DISTINCT FROM 'manager' THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF why IS NULL THEN RAISE EXCEPTION 'Choisis une raison'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 -- Only historical automatically-closed dossiers, not intentional refund refusals.
 IF NOT FOUND OR r.status<>'closed' THEN RAISE EXCEPTION 'Action impossible'; END IF;
 UPDATE public.supply_requests SET status='bought',reopened=true,closed_at=NULL WHERE id=p_id;
 PERFORM private.supply_event(p_id,'🔓 Rouvert · '||left(why,120));
 PERFORM private.supply_notify(r.member_id,'Dossier rouvert','Ton dossier de matériel est rouvert. Apporte ta facture à Andrea.');
END $$;

CREATE OR REPLACE FUNCTION private.supply_cancel(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE me uuid:=private.supply_actor(); r public.supply_requests;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id AND member_id=me FOR UPDATE;
 IF NOT FOUND OR r.status NOT IN ('pending','to_control','approved') THEN RAISE EXCEPTION 'Action impossible'; END IF;
 UPDATE public.supply_requests SET status='cancelled',reason='Demande annulée par le moniteur',closed_at=now() WHERE id=p_id;
 PERFORM private.supply_event(p_id,'↩ Demande annulée par le moniteur');
 PERFORM private.supply_notify_parties(r.member_id,'Demande de matériel annulée','Une demande de matériel a été annulée par le moniteur.',false);
END $$;
CREATE OR REPLACE FUNCTION private.supply_cancel_manager(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.supply_requests;
BEGIN
 IF private.supply_role() IS DISTINCT FROM 'manager' THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 SELECT * INTO r FROM public.supply_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.status NOT IN ('pending','to_control','approved') THEN RAISE EXCEPTION 'Action impossible'; END IF;
 UPDATE public.supply_requests SET status='cancelled',reason='Demande annulée par Andrea',closed_at=now() WHERE id=p_id;
 PERFORM private.supply_event(p_id,'↩ Demande annulée par Andrea');
 PERFORM private.supply_notify_parties(r.member_id,'Demande de matériel annulée','La demande de matériel a été annulée par Andrea.',true);
END $$;

CREATE OR REPLACE FUNCTION private.supply_req_json(r public.supply_requests) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT jsonb_build_object('id',r.id,'member_id',r.member_id,'who',initcap(lower(m.first_name)),'group',r.group_code,'needed_on',r.needed_on,'status',r.status,'auto',r.auto_approved,'approval_verified',not r.auto_approved AND r.manager_id IS NOT NULL AND r.manager_at IS NOT NULL AND r.controller_id IS NOT NULL AND r.controller_at IS NOT NULL AND r.controller_at>=r.manager_at,'note',r.note,'reason',r.reason,'amount',r.amount,'spent_on',r.spent_on,'invoice_due',r.invoice_due,'invoice_received',r.invoice_received_at IS NOT NULL,'receipt_attached_at',r.receipt_attached_at,'receipt_deleted_at',r.receipt_deleted_at,'receipt_available',EXISTS(SELECT 1 FROM private.supply_receipts p WHERE p.request_id=r.id AND (r.closed_at IS NULL OR r.closed_at+interval '30 days'>now())), 'receipt_expires_at',CASE WHEN r.receipt_attached_at IS NOT NULL AND r.closed_at IS NOT NULL THEN r.closed_at+interval '30 days' END,'grace_until',r.grace_until,'reopened',r.reopened,'reimbursed_at',r.reimbursed_at,'created_at',r.created_at,'manager_at',r.manager_at,'decision_due_at',private.supply_deadline(r),
 'items',coalesce((SELECT jsonb_agg(jsonb_build_object('item_id',i.id,'name',i.name,'emoji',i.emoji,'qty',ri.qty,'unit_price',ri.unit_price) ORDER BY i.sort,i.name) FROM public.supply_request_items ri JOIN public.supply_items i ON i.id=ri.item_id WHERE ri.request_id=r.id),'[]'::jsonb),
 'events',coalesce((SELECT jsonb_agg(jsonb_build_object('at',e.at,'text',e.text) ORDER BY e.at,e.id) FROM public.supply_events e WHERE e.request_id=r.id),'[]'::jsonb))
 FROM public.members m WHERE m.id=r.member_id
$$;
CREATE OR REPLACE FUNCTION private.supply_my() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE me uuid:=private.supply_actor();
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 RETURN coalesce((SELECT jsonb_agg(private.supply_req_json(r) ORDER BY r.created_at DESC) FROM public.supply_requests r WHERE r.member_id=me),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION private.supply_queue() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE ro text:=private.supply_role();
BEGIN
 IF ro IS NULL OR ro NOT IN ('manager','controller','admin') THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 RETURN jsonb_build_object('role',ro,'requests',coalesce((SELECT jsonb_agg(private.supply_req_json(r) ORDER BY r.created_at) FROM public.supply_requests r WHERE r.status IN ('pending','to_control','approved')),'[]'::jsonb));
END $$;
CREATE OR REPLACE FUNCTION private.supply_folders() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE ro text:=private.supply_role();
BEGIN
 IF ro IS NULL OR ro NOT IN ('manager','controller','admin') THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 RETURN jsonb_build_object('role',ro,'today',private.supply_today(),'requests',coalesce((SELECT jsonb_agg(private.supply_req_json(r) ORDER BY r.spent_on DESC NULLS LAST,r.created_at DESC) FROM public.supply_requests r WHERE r.status IN ('bought','reimbursed','closed','refused','cancelled','refund_refused')),'[]'::jsonb));
END $$;
CREATE OR REPLACE FUNCTION private.supply_stats() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE ro text:=private.supply_role();
BEGIN
 IF ro IS NULL OR ro NOT IN ('manager','controller','admin') THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 -- Preserve report scope: active purchases and actual reimbursements. Refusals stay archived and do not inflate payable totals.
 RETURN coalesce((SELECT jsonb_agg(x) FROM (SELECT jsonb_build_object('month',to_char(spent_on,'YYYY-MM'),'group',coalesce(group_code,'?'),'spent',sum(amount),'reimbursed',coalesce(sum(amount) FILTER(WHERE status='reimbursed'),0),'n',count(*)) x FROM public.supply_requests WHERE status='reimbursed' GROUP BY to_char(spent_on,'YYYY-MM'),coalesce(group_code,'?')) q),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION private.supply_add_item(p_name text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE n text:=btrim(coalesce(p_name,'')); me uuid:=private.supply_actor(); r public.supply_items;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'Accès interdit'; END IF;
 IF char_length(n)<2 OR char_length(n)>40 THEN RAISE EXCEPTION 'Nom trop court ou trop long'; END IF;
 SELECT * INTO r FROM public.supply_items WHERE lower(name)=lower(n);
 IF NOT FOUND THEN INSERT INTO public.supply_items(name,created_by) VALUES(upper(left(n,1))||substr(n,2),me) RETURNING * INTO r; END IF;
 RETURN jsonb_build_object('id',r.id,'name',r.name,'emoji',r.emoji,'category',r.category);
END $$;

-- The public Data API wrappers are invokers; all authority resides in the checked private functions.
CREATE OR REPLACE FUNCTION public.supply_buy_priced(p_id uuid,p_prices jsonb) RETURNS void LANGUAGE sql SET search_path TO '' AS $$ SELECT private.supply_buy_priced(p_id,p_prices) $$;
CREATE OR REPLACE FUNCTION public.supply_cancel(p_id uuid) RETURNS void LANGUAGE sql SET search_path TO '' AS $$ SELECT private.supply_cancel(p_id) $$;
CREATE OR REPLACE FUNCTION public.supply_cancel_manager(p_id uuid) RETURNS void LANGUAGE sql SET search_path TO '' AS $$ SELECT private.supply_cancel_manager(p_id) $$;
CREATE OR REPLACE FUNCTION public.supply_refuse_refund(p_id uuid) RETURNS void LANGUAGE sql SET search_path TO '' AS $$ SELECT private.supply_refuse_refund(p_id) $$;
REVOKE ALL ON FUNCTION private.supply_actor(),private.supply_deadline(public.supply_requests),private.supply_notify_parties(uuid,text,text,boolean),private.supply_sweep() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.supply_buy_priced(uuid,jsonb),private.supply_cancel(uuid),private.supply_cancel_manager(uuid),private.supply_refuse_refund(uuid),public.supply_buy_priced(uuid,jsonb),public.supply_cancel(uuid),public.supply_cancel_manager(uuid),public.supply_refuse_refund(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.supply_cancel(uuid),private.supply_cancel_manager(uuid),private.supply_refuse_refund(uuid),public.supply_cancel(uuid),public.supply_cancel_manager(uuid),public.supply_refuse_refund(uuid) TO authenticated;
REVOKE ALL ON FUNCTION private.supply_buy_priced(uuid,jsonb),public.supply_buy_priced(uuid,jsonb) FROM authenticated;
-- No new direct table rights. Existing catalog is read-only under RLS.
REVOKE ALL ON TABLE public.supply_requests,public.supply_request_items,public.supply_events FROM PUBLIC,anon,authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON TABLE public.supply_items FROM PUBLIC,anon,authenticated;

-- The test project already has pg_cron, and no existing supply sweep job.
-- Register INACTIVE in the same transaction: no unexpected real notifications on deployment.
-- The separate reviewed activation script enables the automatic refusals.
SELECT cron.alter_job(cron.schedule('sc-material-24h-refusal','* * * * *','select private.supply_sweep();'),active=>false);
SELECT cron.alter_job(cron.schedule('sc-material-receipt-purge','* * * * *','select private.supply_purge_receipts();'),active=>false);
NOTIFY pgrst, 'reload schema';
-- The official archive must not be deleted using the obsolete global reset endpoint.
REVOKE EXECUTE ON FUNCTION public.supply_reset_all(),private.supply_reset_all() FROM PUBLIC,anon,authenticated;
COMMIT;

