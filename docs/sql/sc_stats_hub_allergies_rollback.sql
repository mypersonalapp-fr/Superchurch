-- Only reverse the new read function; no records are modified.
begin;
drop function if exists public.effectif_stats_allergies();
commit;
