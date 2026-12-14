-- 051: a person can move themselves to another position of the SAME role (never change role).
-- Team members move straight away; leadership roles send a request that Group Strategy confirms (decide_claim).
-- decide_claim now also clears the old position's email so claim_positions() cannot re-link the person to it.
create or replace function public.change_my_position(pid uuid, note text default null) returns text language plpgsql security definer set search_path = public as $f$
declare cur positions; p positions; em text := auth.jwt()->>'email'; nm text; st text; n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select count(*) into n from positions where user_id = auth.uid();
  if n <> 1 then raise exception 'Ask Group Strategy to change your position'; end if;
  select * into cur from positions where user_id = auth.uid();
  if cur.role in ('super_admin','group_strategy','executive') then raise exception 'Your position is changed by Group Strategy'; end if;
  if exists (select 1 from position_claims where user_id = auth.uid() and status = 'Pending') then raise exception 'You already have a request waiting for Group Strategy'; end if;
  select * into p from positions where id = pid for update;
  if p.id is null or p.user_id is not null or p.status = 'Archived' then raise exception 'That position is already taken. Choose another or ask Group Strategy.'; end if;
  if p.id = cur.id then raise exception 'That is your current position'; end if;
  if p.role <> cur.role then raise exception 'You can only move to a position with the same role as yours. Your role is set by Group Strategy.'; end if;
  select full_name into nm from profiles where id = auth.uid();
  if cur.role = 'employee' then
    update positions set user_id = null, email = case when lower(email) = lower(em) then null else email end where id = cur.id;
    update positions set user_id = auth.uid(), email = coalesce(email, em), status = 'Filled' where id = pid; st := 'Linked';
  else st := 'Pending'; end if;
  insert into position_claims(user_id, email, full_name, position_id, note, status) values (auth.uid(), em, nm, pid, coalesce(note, 'Wants to move from ' || coalesce(cur.title, 'current position')), st);
  insert into notifications(user_id, kind, title, body, link)
    select distinct a.user_id, 'claim', coalesce(nm, em) || case when st = 'Linked' then ' moved to ' else ' asks to move to ' end || coalesce(p.title, 'another position'), 'From ' || coalesce(cur.title, '—'), '/settings/people'
    from positions a where a.role in ('super_admin','group_strategy') and a.user_id is not null;
  return st;
end $f$;
revoke execute on function public.change_my_position(uuid, text) from public, anon;
grant execute on function public.change_my_position(uuid, text) to authenticated;

create or replace function public.decide_claim(cid uuid, approve boolean, pid uuid default null) returns text language plpgsql security definer set search_path = public as $f$
declare c position_claims; target uuid;
begin
  if not public.is_group_admin() then raise exception 'Only Group Strategy can decide'; end if;
  select * into c from position_claims where id = cid;
  if c.id is null then raise exception 'Not found'; end if;
  target := coalesce(pid, c.position_id);
  if approve then
    if target is null then raise exception 'Choose the position to link'; end if;
    update positions set user_id = null, email = case when lower(email) = lower(coalesce(c.email, '')) then null else email end where user_id = c.user_id;
    update positions set user_id = c.user_id, email = coalesce(c.email, email), status = 'Filled' where id = target;
    update position_claims set status = 'Approved', position_id = target, decided_by = auth.uid(), decided_at = now() where id = cid;
  else
    if c.status = 'Linked' then update positions set user_id = null where id = c.position_id and user_id = c.user_id; end if;
    update position_claims set status = 'Rejected', decided_by = auth.uid(), decided_at = now() where id = cid;
  end if;
  return 'ok';
end $f$;
