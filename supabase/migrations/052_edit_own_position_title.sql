-- 052: a person can edit the title of their own position (nothing else: not the role, organisation or email).
drop function if exists public.change_my_position(uuid, text);
create or replace function public.set_my_position_title(t text) returns text language plpgsql security definer set search_path = public as $f$
declare n int; v text := btrim(coalesce(t, ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(v) < 2 or length(v) > 120 then raise exception 'Use 2 to 120 characters for the position title'; end if;
  select count(*) into n from positions where user_id = auth.uid();
  if n <> 1 then raise exception 'Ask Group Strategy to change your position title'; end if;
  update positions set title = v where user_id = auth.uid();
  return v;
end $f$;
revoke execute on function public.set_my_position_title(text) from public, anon;
grant execute on function public.set_my_position_title(text) to authenticated;
