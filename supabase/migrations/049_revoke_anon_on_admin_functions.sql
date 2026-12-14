-- These functions are SECURITY INVOKER (row-level security already stops anyone who is not allowed), but a signed-out visitor
-- has no reason to call them at all.
revoke execute on function public.archive_position(uuid, boolean) from anon, public;
revoke execute on function public.transfer_all(uuid, uuid) from anon, public;
revoke execute on function public.transfer_kr(uuid, uuid, uuid) from anon, public;
revoke execute on function public.transfer_objective(uuid, uuid, uuid) from anon, public;
revoke execute on function public.link_kr_activities(text) from anon, public;
grant execute on function public.archive_position(uuid, boolean), public.transfer_all(uuid, uuid), public.transfer_kr(uuid, uuid, uuid), public.transfer_objective(uuid, uuid, uuid), public.link_kr_activities(text) to authenticated;
