-- Retour arrière conservateur : n'efface aucune présence exceptionnelle.
begin;
do $$ begin
 if exists(select 1 from public.child_attendance where extract(isodow from service_date)<>7)
    or exists(select 1 from public.sunday_reports where not is_test and extract(isodow from service_date)<>7)
 then raise exception 'Retour arrière impossible sans perdre la compatibilité des historiques exceptionnels : conserver les gardes et revenir au frontend précédent'; end if;
end $$;
drop trigger effectif_exceptional_report_guard on public.sunday_reports;
drop trigger effectif_exceptional_attendance_guard on public.child_attendance;
alter table public.sunday_reports add constraint sunday_reports_service_date_check check (is_test or extract(dow from service_date)=0);
alter table public.child_attendance add constraint child_attendance_service_date_check check (extract(isodow from service_date)=7);
drop function private.effectif_guard_exceptional_report();
drop function private.effectif_guard_exceptional_attendance();
do $patch$ declare src text:=pg_get_functiondef('private.submit_sunday_report(date,text,text,jsonb,text,text,boolean)'::regprocedure);
begin
 execute replace(replace(src,'Le bilan se remplit le jour du service programmé','Le bilan se remplit le jour du dimanche'),'Délai dépassé : le bilan se modifie jusqu’au lendemain soir','Délai dépassé : le bilan se modifie jusqu’au lundi soir');
end $patch$;
commit;