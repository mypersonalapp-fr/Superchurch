-- SC-SWAP-001 rollback (only if no actual request has been persisted). 
begin;
do $$begin if exists(select 1 from private.sc_service_swaps) then raise exception 'Archive préalable requise : des demandes existent';end if;end$$;
drop function public.sc_swap_candidates(uuid),public.sc_swap_request(uuid,uuid),public.sc_swap_list(),public.sc_swap_action(uuid,text);
drop function private.sc_swap_candidates(uuid),private.sc_swap_request(uuid,uuid),private.sc_swap_list(),private.sc_swap_action(uuid,text),private.sc_swap_cleanup(),private.sc_swap_notify(private.sc_service_swaps,text),private.sc_swap_current(private.sc_service_swaps),private.sc_swap_valid(uuid,uuid,uuid),private.sc_swap_snapshot(public.planning_services),private.sc_swap_member();
drop table private.sc_service_swap_reservations,private.sc_service_swaps;
commit;

