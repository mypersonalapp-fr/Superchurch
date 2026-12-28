-- Activation distincte. UNIQUEMENT après approbation et vérification des demandes/destinataires.
-- En QA, n'utiliser que des données fictives, jamais de notifications réelles.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM cron.job WHERE jobname='sc-material-24h-refusal' AND command='select private.supply_sweep();' AND schedule='* * * * *') THEN RAISE EXCEPTION 'Tâche SC-MAT-001 introuvable ou incohérente'; END IF;
END $$;
SELECT cron.alter_job(jobid,active=>true) FROM cron.job WHERE jobname='sc-material-24h-refusal';
COMMIT;
