-- Isolated PostgreSQL fixture only. No live connection and no real users or notifications.
CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA cron;
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
GRANT USAGE ON SCHEMA public,private,auth TO authenticated,anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.members(id uuid PRIMARY KEY,auth_user_id uuid UNIQUE,first_name text,group_code text,role text NOT NULL,active boolean NOT NULL DEFAULT true,is_admin boolean NOT NULL DEFAULT false,supply_role text CHECK(supply_role IS NULL OR supply_role IN ('manager','controller')));
CREATE TABLE public.notifications(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,member_id uuid REFERENCES public.members(id),kind text,title text,body text);
CREATE TABLE public.supply_items(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,name text NOT NULL CHECK(char_length(name) BETWEEN 2 AND 40),emoji text NOT NULL DEFAULT '➕',sort integer NOT NULL DEFAULT 100,created_by uuid REFERENCES public.members(id) ON DELETE SET NULL,created_at timestamptz NOT NULL DEFAULT now(),category text NOT NULL DEFAULT 'Ajouts de l''équipe');
CREATE TABLE public.supply_requests(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,group_code text,needed_on date NOT NULL,status text NOT NULL DEFAULT 'pending',auto_approved boolean NOT NULL DEFAULT false,manager_id uuid REFERENCES public.members(id) ON DELETE SET NULL,manager_at timestamptz,controller_id uuid REFERENCES public.members(id) ON DELETE SET NULL,controller_at timestamptz,note text,amount numeric CHECK(amount IS NULL OR amount>0 AND amount<=5000),spent_on date,invoice_due date,grace_until date,reopened boolean NOT NULL DEFAULT false,reimbursed_at timestamptz,reimbursed_by uuid REFERENCES public.members(id) ON DELETE SET NULL,closed_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),invoice_received_at timestamptz,CONSTRAINT supply_requests_status_check CHECK(status IN ('pending','to_control','approved','refused','bought','reimbursed','closed')));
CREATE TABLE public.supply_request_items(request_id uuid NOT NULL REFERENCES public.supply_requests(id) ON DELETE CASCADE,item_id uuid NOT NULL REFERENCES public.supply_items(id),qty integer NOT NULL CHECK(qty BETWEEN 1 AND 99),PRIMARY KEY(request_id,item_id));
CREATE TABLE public.supply_events(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,request_id uuid NOT NULL REFERENCES public.supply_requests(id) ON DELETE CASCADE,at timestamptz NOT NULL DEFAULT now(),by_member uuid REFERENCES public.members(id) ON DELETE SET NULL,text text NOT NULL);
ALTER TABLE public.supply_items ENABLE ROW LEVEL SECURITY; ALTER TABLE public.supply_requests ENABLE ROW LEVEL SECURITY; ALTER TABLE public.supply_request_items ENABLE ROW LEVEL SECURITY; ALTER TABLE public.supply_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.supply_items TO authenticated;
CREATE FUNCTION private.is_active_member() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$ SELECT EXISTS(SELECT 1 FROM public.members WHERE auth_user_id=auth.uid() AND active) $$;
CREATE POLICY supply_items_read ON public.supply_items FOR SELECT TO authenticated USING(private.is_active_member());
CREATE FUNCTION private.my_member() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$ SELECT id FROM public.members WHERE auth_user_id=auth.uid() AND active LIMIT 1 $$;
CREATE FUNCTION private.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$ SELECT EXISTS(SELECT 1 FROM public.members WHERE auth_user_id=auth.uid() AND active AND (is_admin OR role='Administrateur')) $$;
-- pg_cron metadata fixture: records the schedule; never runs commands or sends anything.
CREATE TABLE cron.job(jobid bigserial PRIMARY KEY,jobname text UNIQUE,schedule text,command text,active boolean DEFAULT true);
CREATE FUNCTION cron.schedule(text,text,text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job(jobname,schedule,command) VALUES($1,$2,$3) ON CONFLICT(jobname) DO UPDATE SET schedule=excluded.schedule,command=excluded.command RETURNING jobid $$;
CREATE FUNCTION cron.unschedule(text) RETURNS boolean LANGUAGE sql AS $$ WITH d AS (DELETE FROM cron.job WHERE jobname=$1 RETURNING 1) SELECT EXISTS(SELECT * FROM d) $$;
CREATE OR REPLACE FUNCTION private.supply_today()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ select (now() at time zone 'Europe/Paris')::date $function$;
CREATE OR REPLACE FUNCTION private.supply_event(p_req uuid, p_text text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 insert into public.supply_events(request_id,by_member,text) values (p_req,(select m.id from public.members m where m.auth_user_id=auth.uid() and m.active limit 1),p_text) $function$;
CREATE OR REPLACE FUNCTION private.supply_notify(p_member uuid, p_title text, p_body text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 insert into public.notifications(member_id,kind,title,body) values (p_member,'info',p_title,p_body) $function$;
CREATE OR REPLACE FUNCTION private.supply_notify_role(p_role text, p_title text, p_body text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 insert into public.notifications(member_id,kind,title,body) select m.id,'info',p_title,p_body from public.members m where m.active and m.supply_role=p_role $function$;

CREATE FUNCTION cron.alter_job(job_id bigint,schedule text DEFAULT NULL,command text DEFAULT NULL,database text DEFAULT NULL,username text DEFAULT NULL,active boolean DEFAULT NULL) RETURNS void LANGUAGE sql AS $$ UPDATE cron.job j SET active=coalesce($6,j.active),schedule=coalesce($2,j.schedule),command=coalesce($3,j.command) WHERE j.jobid=$1 $$;

