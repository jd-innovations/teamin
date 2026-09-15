-- Functions get EXECUTE for PUBLIC by default, so revoking from anon alone
-- changes nothing. Revoke from PUBLIC and grant only to authenticated.
revoke execute on function public.join_group_by_code(text) from public;
revoke execute on function public.respond_to_event(uuid, public.event_response_choice, integer, text) from public;
revoke execute on function public.get_or_create_direct_conversation(uuid) from public;
revoke execute on function public.redeem_promo_code(text) from public;
revoke execute on function public.current_profile() from public;

grant execute on function public.join_group_by_code(text) to authenticated;
grant execute on function public.respond_to_event(uuid, public.event_response_choice, integer, text) to authenticated;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;
grant execute on function public.redeem_promo_code(text) to authenticated;
grant execute on function public.current_profile() to authenticated;

-- Default for future functions in public: no anonymous execution.
alter default privileges in schema public revoke execute on functions from public;
