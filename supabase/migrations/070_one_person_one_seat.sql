-- 070: one person, one seat. Choosing an existing seat never creates a second one, short forms of names (G/ = Gebre, W/ = Wolde, H/ = Haile...) match, and a refused request gives the seat back as it was.
alter table position_claims add column if not exists prior jsonb;
create or replace function public.name_key(t text) returns text language sql immutable set search_path to 'public' as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(t, '')), '\mg\s*/\s*', 'gebre', 'g'), '\mw\s*/\s*', 'wolde', 'g'), '\mh\s*/\s*', 'haile', 'g'), '\mt\s*/\s*', 'tekle', 'g'), '\mk\s*/\s*', 'kidane', 'g'), '[^[:alnum:]]+', ' ', 'g')) $$;
create or replace function public._restore_seat(c position_claims) returns void language sql security definer set search_path to 'public' as $$
  update positions set user_id = null, email = c.prior->>'email', holder_name = c.prior->>'holder_name', title = c.prior->>'title', role = c.prior->>'role', level = c.prior->>'level', status = c.prior->>'status',
    okr_excluded = coalesce((c.prior->>'okr_excluded')::boolean, false), org_unit_id = (c.prior->>'org_unit_id')::uuid, unit_id = (c.prior->>'unit_id')::uuid where c.prior is not null and id = c.position_id and user_id = c.user_id $$;
revoke all on function public._restore_seat(position_claims) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.join_app(p_unit uuid, p_org uuid, p_name text, p_role text DEFAULT 'employee'::text, p_seat uuid DEFAULT NULL::uuid, p_title text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare em text := lower(auth.jwt()->>'email'); nm text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'); o org_units; s positions; ok boolean; pid uuid; cid uuid; m int := public.fiscal_month_now(); own boolean := false; mine boolean := false;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if; if not public.from_tracker() then raise exception 'Open Planning from the weekly tracker'; end if;
  if exists(select 1 from positions where user_id = auth.uid()) then return jsonb_build_object('status', 'already'); end if;
  if length(nm) < 3 then raise exception 'Write your full name'; end if;
  select * into o from org_units where id = coalesce(p_org, p_unit); if o.id is null or o.active is false or coalesce(o.unit_id, o.id) <> p_unit or o.kind = 'group' then raise exception 'Choose your unit and department from the list'; end if;
  if p_role not in ('employee', 'div_head', 'dept_head', 'planning_head', 'finance', 'unit_head') then raise exception 'Unknown role'; end if;
  ok := coalesce((public.join_options()->>'domain_ok')::boolean, false); update profiles set full_name = nm where id = auth.uid();
  if p_seat is not null then select * into s from positions where id = p_seat for update;
    if s.id is null or s.user_id is not null or s.status = 'Archived' or s.role in ('super_admin', 'group_strategy', 'executive') then raise exception 'That seat is no longer free. Choose another, or continue without one'; end if; end if;
  -- not a company address: a person has to let them in
  delete from position_claims where user_id = auth.uid() and status = 'Pending'; if not ok then
    if exists(select 1 from position_claims where user_id = auth.uid() and status = 'Pending') then raise exception 'Your request is already waiting'; end if;
    insert into position_claims(user_id, email, full_name, position_id, note, status, unit_id, org_unit_id, want_role) values (auth.uid(), em, nm, p_seat, p_note, 'Pending', p_unit, o.id, p_role) returning id into cid;
    perform _tell_approvers(p_unit, nm || ' asks to join ' || o.name, em || ' is not a company address'); return jsonb_build_object('status', 'waiting', 'claim', cid); end if;
  -- the seat is theirs straight away when it is a team-member seat that nobody else's email is on
  own := s.id is not null and s.role = 'employee' and (s.email is null or lower(s.email) = em) and (s.holder_name is not null or s.unit_id = p_unit);
  -- a head's seat, or one with another email on it, is never doubled: the person sits in it with team-member rights until the role is confirmed, or waits
  if s.id is not null and not own then
    mine := s.holder_name is not null and s.unit_id = p_unit and (s.email is null or lower(s.email) = em) and (split_part(name_key(s.holder_name), ' ', 1) = split_part(name_key(nm), ' ', 1) or similarity(name_key(s.holder_name), name_key(nm)) > 0.5);
    insert into position_claims(user_id, email, full_name, position_id, note, status, unit_id, org_unit_id, want_role, prior) values (auth.uid(), em, nm, s.id, p_note, 'Pending', s.unit_id, s.org_unit_id, s.role,
      case when mine then jsonb_build_object('holder_name', s.holder_name, 'email', s.email, 'title', s.title, 'role', s.role, 'level', s.level, 'status', s.status, 'okr_excluded', s.okr_excluded, 'org_unit_id', s.org_unit_id, 'unit_id', s.unit_id) end) returning id into cid;
    if mine then update positions set user_id = auth.uid(), email = em, status = 'Filled', okr_excluded = false, role = 'employee', level = 'employee' where id = s.id; end if;
    perform _tell_approvers(s.unit_id, nm || case when mine then ' took the seat of ' || s.holder_name || ' and asks for the role to be confirmed' else ' asks for a seat: ' || coalesce(s.holder_name, s.title) end, p_note);
    return jsonb_build_object('status', case when mine then 'role_waiting' else 'waiting' end, 'claim', cid, 'position', case when mine then s.id end); end if;
  if own then
    update positions set user_id = auth.uid(), email = em, status = 'Filled', okr_excluded = false, from_month = case when s.holder_name is null then m else from_month end, from_fy = case when s.holder_name is null then '2026/27' else from_fy end,
      holder_name = case when s.holder_name is null or length(nm) > length(s.holder_name) then nm else s.holder_name end, title = coalesce(nullif(trim(p_title), ''), title),
      org_unit_id = o.id, unit_id = p_unit where id = s.id; pid := s.id;
    insert into position_claims(user_id, email, full_name, position_id, note, status, unit_id, org_unit_id, want_role) values (auth.uid(), em, nm, pid, concat_ws(' · ', p_note, case when s.org_unit_id <> o.id then 'was listed under another department' end), 'Linked', p_unit, o.id, 'employee');
  else
    insert into positions(org_unit_id, unit_id, title, level, role, holder_name, user_id, email, status, from_month, from_fy, sort)
      values (o.id, p_unit, coalesce(nullif(trim(p_title), ''), 'Team member · ' || o.name), 'employee', 'employee', nm, auth.uid(), em, 'Filled', null, null, 99) returning id into pid;
    if p_role = 'employee' and s.id is null then insert into position_claims(user_id, email, full_name, position_id, note, status, unit_id, org_unit_id, want_role) values (auth.uid(), em, nm, pid, p_note, 'Linked', p_unit, o.id, 'employee'); end if;
  end if;
  if p_role <> 'employee' or (s.id is not null and not own) then
    insert into position_claims(user_id, email, full_name, position_id, note, status, unit_id, org_unit_id, want_role) values (auth.uid(), em, nm, case when not own then s.id end, p_note, 'Pending', p_unit, o.id, case when s.id is not null and not own then s.role else p_role end) returning id into cid; end if;
  perform _tell_approvers(p_unit, nm || ' joined ' || o.name || case when cid is not null then ' and asks for a role to be confirmed' else '' end, p_note);
  return jsonb_build_object('status', case when cid is null then 'in' else 'role_waiting' end, 'claim', cid, 'position', pid);
end $function$;
CREATE OR REPLACE FUNCTION public.decide_claim(cid uuid, approve boolean, pid uuid DEFAULT NULL::uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c position_claims; t positions;
begin
  select * into c from position_claims where id = cid for update; if c.id is null then raise exception 'Not found'; end if;
  if not public.can_decide_claim(c) then raise exception 'Only the unit head, the planning head or Group Strategy can decide this'; end if;
  if approve then if not public._may_role(case when c.prior is not null then coalesce(c.want_role, 'employee') else coalesce((select role from positions where id = coalesce(pid, c.position_id)), c.want_role, 'employee') end, c.unit_id) then raise exception 'You cannot give that role'; end if;
    if c.status not in ('Pending') then raise exception 'Already decided'; end if;
    if coalesce(pid, c.position_id) is not null and not public.is_group_admin() then select * into t from positions where id = coalesce(pid, c.position_id);
      if t.unit_id is distinct from c.unit_id or (c.prior is not null and c.want_role = 'unit_head') or t.role in ('unit_head', 'super_admin', 'group_strategy', 'executive') then raise exception 'Group Strategy decides on that seat'; end if; end if;
    perform _apply_claim(c, coalesce(pid, c.position_id), auth.uid());
  else
    if c.prior is not null and c.status = 'Pending' then perform public._restore_seat(c); end if;
    if c.status = 'Linked' then update positions set user_id = null, email = null where id = c.position_id and user_id = c.user_id; end if;
    update position_claims set status = 'Rejected', decided_by = auth.uid(), decided_at = now() where id = cid;
  end if;
  return 'ok';
end $function$;
CREATE OR REPLACE FUNCTION public.place_waiting(cid uuid, p_org uuid, p_seat uuid DEFAULT NULL::uuid, p_title text DEFAULT NULL::text, p_role text DEFAULT 'employee'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c position_claims; o org_units; s positions; r text; nid uuid;
begin
  select * into c from position_claims where id = cid for update; if c.id is null or c.status <> 'Pending' then raise exception 'Already decided'; end if;
  if not public.can_decide_claim(c) then raise exception 'Only the unit head, the planning head, HR or Group Strategy can let people in'; end if;
  if c.prior is not null and (p_seat is null or p_seat = c.position_id) then p_seat := null; -- they stay in the seat they already have
  elsif c.prior is not null then perform public._restore_seat(c); end if;
  if p_seat is not null then select * into s from positions where id = p_seat; if s.id is null or s.user_id is not null then raise exception 'That seat is taken'; end if; end if;
  select * into o from org_units where id = coalesce(s.org_unit_id, p_org); if o.id is null then raise exception 'Choose the department'; end if;
  r := coalesce(s.role, p_role, 'employee');
  if r not in ('employee', 'div_head', 'dept_head', 'planning_head', 'finance', 'unit_head') and not public.is_group_admin() or not public._may_role(r, coalesce(o.unit_id, o.id)) then raise exception 'You cannot give that role in that unit'; end if;
  update position_claims set unit_id = coalesce(o.unit_id, o.id), org_unit_id = o.id, want_role = case when s.id is null then r end where id = cid returning * into c;
  perform public._apply_claim(c, p_seat, auth.uid());
  select position_id into nid from position_claims where id = cid;
  if nullif(trim(p_title), '') is not null then update positions set title = trim(p_title) where id = nid; end if;
  update positions set org_unit_id = o.id, unit_id = coalesce(o.unit_id, o.id) where id = nid and org_unit_id <> o.id;
  return nid;
end $function$;
CREATE OR REPLACE FUNCTION public.join_matches(p_name text, p_unit uuid)
 RETURNS TABLE(id uuid, holder_name text, title text, org text, org_unit_id uuid, unit text, unit_id uuid, role text, other_email boolean, vacant boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select p.id, p.holder_name, p.title, o.name, o.id, u.name, u.id, p.role, p.email is not null and lower(p.email) <> lower(auth.jwt()->>'email'), p.holder_name is null
  from positions p join org_units o on o.id = p.org_unit_id left join org_units u on u.id = p.unit_id
  where auth.uid() is not null and length(trim(coalesce(p_name, ''))) >= 3 and p.user_id is null and p.status <> 'Archived' and p.role not in ('super_admin', 'group_strategy', 'executive')
    and ((p.holder_name is not null and similarity(name_key(p.holder_name), name_key(p_name)) > (case when p.unit_id = p_unit then 0.3 else 0.5 end))
      or (p.holder_name is not null and p.unit_id = p_unit and split_part(lower(trim(p.holder_name)), ' ', 1) = split_part(lower(trim(p_name)), ' ', 1))
      or (p.holder_name is null and p.unit_id = p_unit))
  order by p.holder_name is null, p.unit_id is distinct from p_unit, similarity(name_key(coalesce(p.holder_name, '')), name_key(p_name)) desc limit 12 $function$;
notify pgrst, 'reload schema';
