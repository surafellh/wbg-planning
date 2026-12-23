-- 067: who may edit the structure (Group Strategy, HR and planning), one login through the weekly tracker, and a waiting list that is placed with one step.

-- 1. Who may edit the structure and the people in it. 'group' = every unit, 'unit' = their own unit. Automatic unless set on the person:
--    Group Strategy and the heads in Group HR: every unit. Unit heads, planning heads and the HR head of a unit: that unit.
alter table positions add column if not exists structure_scope text check (structure_scope in ('none', 'unit', 'group'));

create or replace function public.is_hr_org(o uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists(select 1 from org_units where id = o and name ~* '\m(hr|human)\M') $f$;
create or replace function public._scope_of(p positions) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when p.status = 'Archived' then 'none' when p.role in ('super_admin', 'group_strategy') then 'group' when p.structure_scope is not null then p.structure_scope
    when p.role = 'unit_head' and public.is_hr_org(p.unit_id) then 'group' when p.role in ('dept_head', 'planning_head') and public.is_hr_org(p.unit_id) and public.is_hr_org(p.org_unit_id) then 'group'
    when p.role in ('unit_head', 'planning_head') then 'unit' when p.role in ('dept_head', 'div_head') and public.is_hr_org(p.org_unit_id) then 'unit' else 'none' end $f$;
create or replace function public.structure_scope() returns text language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select s from (select public._scope_of(p) s from positions p where p.user_id = auth.uid()) x order by array_position(array['group', 'unit', 'none'], s) limit 1), 'none') $f$;
create or replace function public.can_edit_structure(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select u is not null and exists(select 1 from positions p where p.user_id = auth.uid() and (public._scope_of(p) = 'group' or (public._scope_of(p) = 'unit' and p.unit_id = u))) $f$;
create or replace function public.can_manage_orgs(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$ select public.can_edit_structure(u) $f$;
/* roles an editor may give or change: Group roles only by Group Strategy, unit and planning heads only by editors of every unit */
create or replace function public._may_role(r text, u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select public.is_group_admin() or (public.can_edit_structure(u) and (r in ('employee', 'div_head', 'dept_head', 'finance') or (r in ('planning_head', 'unit_head') and public.structure_scope() = 'group'))) $f$;
revoke execute on function public.is_hr_org(uuid), public._scope_of(positions), public._may_role(text, uuid) from public, anon, authenticated;
revoke execute on function public.structure_scope(), public.can_edit_structure(uuid), public.can_manage_orgs(uuid) from public, anon;
grant execute on function public.structure_scope(), public.can_edit_structure(uuid), public.can_manage_orgs(uuid) to authenticated;

drop policy if exists positions_structure_r on positions;
create policy positions_structure_r on positions for select to authenticated using ((select public.structure_scope()) = 'group');

create or replace function public._check_move(pid uuid, org uuid) returns void language plpgsql stable security definer set search_path to 'public' as $f$
declare p positions; o org_units; me positions; scope uuid[]; ok text[];
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into p from positions where id = pid; select * into o from org_units where id = org;
  if p.id is null or o.id is null then raise exception 'Not found'; end if;
  if p.status = 'Archived' then raise exception 'This person is archived'; end if;
  if public.is_group_admin() then return; end if;
  if p.user_id = auth.uid() then raise exception 'Someone else has to move you: your leader, HR or Group Strategy'; end if;
  if public.can_edit_structure(p.unit_id) and public.can_edit_structure(coalesce(o.unit_id, o.id)) and public._may_role(p.role, p.unit_id) then return; end if;
  select * into me from positions where user_id = auth.uid() and role in ('unit_head', 'planning_head', 'dept_head', 'div_head') order by array_position(array['unit_head', 'planning_head', 'dept_head', 'div_head'], role) limit 1;
  if me.id is null then raise exception 'Only a leader of the department, HR, the planning head or Group Strategy can move people'; end if;
  if me.role in ('unit_head', 'planning_head') then scope := array(select id from org_units where unit_id = me.unit_id or id = me.unit_id);
    ok := case when me.role = 'unit_head' then array['employee', 'finance', 'dept_head', 'div_head', 'planning_head'] else array['employee', 'finance', 'dept_head', 'div_head'] end;
  else scope := public.my_lead_org_ids(); ok := case when me.role = 'dept_head' then array['employee', 'div_head'] else array['employee'] end; end if;
  if not (p.org_unit_id = any(scope)) or not (o.id = any(scope)) then raise exception 'You can move people inside your own department or unit. Group HR or Group Strategy moves people between units'; end if;
  if not (p.role = any(ok)) then raise exception 'You cannot move a position at that level'; end if;
end $f$;
revoke execute on function public._check_move(uuid, uuid) from public, anon, authenticated;

/* correct a department that was recorded wrongly (the whole year goes with the person) */
create or replace function public.set_position_org(pid uuid, org uuid) returns text language plpgsql security definer set search_path to 'public' as $f$
begin
  perform public._check_move(pid, org);
  update positions p set org_unit_id = o.id, unit_id = coalesce(o.unit_id, o.id), title = case when p.title ~* '^team member' then 'Team member · ' || o.name else p.title end,
    reports_to_position_id = case when p.unit_id is distinct from coalesce(o.unit_id, o.id) then null else p.reports_to_position_id end from org_units o where p.id = pid and o.id = org;
  return 'ok';
end $f$;

create or replace function public.set_reports_to(pid uuid, boss uuid) returns text language plpgsql security definer set search_path to 'public' as $f$
declare p positions; b positions; x uuid; n int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into p from positions where id = pid; if p.id is null then raise exception 'Not found'; end if;
  if not public.can_edit_structure(p.unit_id) then raise exception 'Only the unit head, the planning head, HR or Group Strategy can change who someone reports to'; end if;
  if boss is not null then
    select * into b from positions where id = boss; if b.id is null then raise exception 'Boss not found'; end if;
    if b.unit_id is distinct from p.unit_id and public.structure_scope() <> 'group' then raise exception 'Choose someone in the same unit'; end if;
    x := boss; while x is not null and n < 20 loop if x = pid then raise exception 'That would make a loop'; end if; select reports_to_position_id into x from positions where id = x; n := n + 1; end loop;
  end if;
  update positions set reports_to_position_id = boss where id = pid; return 'ok';
end $f$;

/* add a person or change name, title, role, email and manager */
create or replace function public.save_person(p_id uuid, p_org uuid, p_name text, p_title text, p_role text, p_email text, p_boss uuid) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare p positions; o org_units; u uuid; nm text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), ''); em text := nullif(lower(trim(coalesce(p_email, ''))), ''); lv text; nid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_id is not null then select * into p from positions where id = p_id for update; if p.id is null then raise exception 'Not found'; end if; end if;
  select * into o from org_units where id = coalesce(p_org, p.org_unit_id); if o.id is null then raise exception 'Choose the department'; end if; u := coalesce(o.unit_id, o.id);
  if not public.can_edit_structure(u) or (p.id is not null and not public.can_edit_structure(p.unit_id)) then raise exception 'Only the unit head, the planning head, HR or Group Strategy can edit people'; end if;
  if nm is null and p.id is null then raise exception 'Write the name'; end if;
  if p.id is not null and not public._may_role(p.role, p.unit_id) then raise exception 'That position is changed by Group Strategy'; end if;
  if p.id is null or p_role is distinct from p.role then
    if p.user_id = auth.uid() and not public.is_group_admin() then raise exception 'Someone else has to change your own role'; end if;
    if p_role not in ('employee', 'div_head', 'dept_head', 'planning_head', 'finance', 'unit_head') or not public._may_role(p_role, u) then raise exception 'You cannot give that role'; end if; end if;
  if em is distinct from lower(p.email) then
    if em is not null and em !~ '^\S+@\S+\.\S+$' then raise exception 'That email does not look right'; end if;
    if p.user_id is not null and not public.is_group_admin() then raise exception 'They already use the app with that email. Group Strategy can change it'; end if;
    if em is not null and exists(select 1 from positions where lower(email) = em and status <> 'Archived' and id is distinct from p_id) then raise exception 'That email already belongs to someone else in the app'; end if; end if;
  lv := case when p.id is not null and p_role = p.role then p.level else public._level_of(p_role) end;
  if p.id is null then
    insert into positions(org_unit_id, unit_id, title, level, role, holder_name, email, status, sort, from_month, from_fy) values (o.id, u, coalesce(nullif(trim(p_title), ''), 'Team member · ' || o.name), lv, p_role, nm, em, 'Filled', 99, public.fiscal_month_now(), '2026/27') returning id into nid;
  else
    nid := p.id; if o.id <> p.org_unit_id then perform public.set_position_org(p.id, o.id); end if;
    update positions set holder_name = coalesce(nm, holder_name), title = coalesce(nullif(trim(p_title), ''), title), role = p_role, level = lv, email = em, status = case when coalesce(nm, holder_name) is null then status else 'Filled' end where id = p.id; end if;
  if p_boss is distinct from (select reports_to_position_id from positions where id = nid) then perform public.set_reports_to(nid, p_boss); end if;
  return nid;
end $f$;
revoke execute on function public.save_person(uuid, uuid, text, text, text, text, uuid) from public, anon; grant execute on function public.save_person(uuid, uuid, text, text, text, text, uuid) to authenticated;

-- one person listed twice: editors may join the two seats too (first version: 057, group admin only)
create or replace function public.merge_position(from_pos uuid, into_pos uuid) returns integer language plpgsql security definer set search_path to 'public' as $f$
declare a positions; b positions; n int := 0; c int; nm text; em text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into a from positions where id = from_pos; select * into b from positions where id = into_pos;
  if a.id is null or b.id is null or a.id = b.id then raise exception 'Pick two different positions'; end if;
  if not (public._may_role(a.role, a.unit_id) and public._may_role(b.role, b.unit_id)) then raise exception 'Only the unit head, the planning head, HR or Group Strategy can join two seats'; end if;
  if auth.uid() in (a.user_id, b.user_id) and not public.is_group_admin() then raise exception 'Someone else has to do this for you'; end if;
  if a.unit_id is distinct from b.unit_id then raise exception 'Both positions must be in the same unit'; end if;
  if b.status = 'Archived' then raise exception 'The target position is archived'; end if;
  if b.user_id is not null and a.user_id is not null then raise exception 'Both positions are linked to a sign-in; unlink one first'; end if;
  nm := case when b.user_id is not null then coalesce(b.holder_name, a.holder_name) when a.user_id is not null then coalesce(a.holder_name, b.holder_name)
             when length(coalesce(a.holder_name, '')) > length(coalesce(b.holder_name, '')) then a.holder_name else coalesce(b.holder_name, a.holder_name) end;
  em := case when b.user_id is not null then coalesce(b.email, a.email) when a.user_id is not null then coalesce(a.email, b.email) else coalesce(b.email, a.email) end;
  update activities set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update activity_plan_lines set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update deliverable_files set owner_position_id = into_pos where owner_position_id = from_pos;
  update deliverables set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update key_results set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update key_results set updater_position_id = into_pos where updater_position_id = from_pos;
  update objectives set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update okr_library set owner_position_id = into_pos where owner_position_id = from_pos;
  update project_phases set owner_position_id = into_pos where owner_position_id = from_pos;
  update positions set reports_to_position_id = into_pos where reports_to_position_id = from_pos;
  update positions set user_id = null, email = null, status = 'Archived', okr_excluded = true, plans_for_unit = false where id = from_pos;
  update positions set holder_name = nm, email = em, user_id = coalesce(a.user_id, b.user_id), erp_employee = coalesce(a.erp_employee, b.erp_employee), plans_for_unit = (b.plans_for_unit or a.plans_for_unit), status = 'Filled', okr_excluded = false where id = into_pos;
  return n;
end $f$;
revoke execute on function public.merge_position(uuid, uuid) from public, anon; grant execute on function public.merge_position(uuid, uuid) to authenticated;

-- 2. One login. The function tracker-sign-in checks the weekly tracker session and marks the account with the confirmed email.
--    Without that mark an account opens nothing: no seat is linked and nobody can join.
create or replace function public.from_tracker() returns boolean language sql stable set search_path to 'public' as $f$
  select coalesce(auth.uid() is not null and lower(auth.jwt()->>'email') = lower(auth.jwt()->'app_metadata'->>'tracker'), false) $f$;
create or replace function public.claim_positions() returns integer language plpgsql security definer set search_path to 'public' as $f$
declare n int;
begin
  if not public.from_tracker() then return 0; end if;
  update positions set user_id = auth.uid() where user_id is null and email is not null and lower(email) = lower(auth.jwt()->>'email') and status <> 'Archived';
  get diagnostics n = row_count; return n;
end $f$;
do $do$ declare d text := pg_get_functiondef('public.join_app(uuid,uuid,text,text,uuid,text,text)'::regprocedure); a text := 'if auth.uid() is null then raise exception ''Sign in first''; end if;'; b text := 'if not ok then';
begin
  if position('from_tracker' in d) = 0 then
    if position(a in d) = 0 or position(b in d) = 0 then raise exception 'join_app is not the expected version'; end if;
    d := replace(replace(d, a, a || ' if not public.from_tracker() then raise exception ''Open Planning from the weekly tracker''; end if;'), b, 'delete from position_claims where user_id = auth.uid() and status = ''Pending''; ' || b);
    execute d; end if;
end $do$;
create or replace function public.claim_position(pid uuid, note text default null) returns text language plpgsql security definer set search_path to 'public' as $f$
begin raise exception 'Open Planning from the weekly tracker and choose your unit and department'; end $f$;

-- 3. The waiting list
create or replace function public._tell_approvers(u uuid, t text, b text) returns void language sql security definer set search_path to 'public' as $f$
  insert into notifications(user_id, kind, title, body, link)
  select distinct on (a.user_id) a.user_id, 'claim', t, b, '/studio/team?tab=structure&place=1' || coalesce('&unit=' || u::text, '')
  from positions a where a.user_id is not null and a.user_id <> auth.uid() and (public._scope_of(a) = 'group' or (public._scope_of(a) = 'unit' and a.unit_id = u)) $f$;
revoke execute on function public._tell_approvers(uuid, text, text) from public, anon, authenticated;

/* called when someone without a seat opens the app: they wait here, with the unit and department the tracker knows */
create or replace function public.arrive() returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare em text := lower(auth.jwt()->>'email'); pl jsonb := auth.jwt()->'app_metadata'->'place'; nm text; u uuid; o uuid; c position_claims;
begin
  if auth.uid() is null or not public.from_tracker() then return jsonb_build_object('status', 'outside'); end if;
  perform public.claim_positions();
  if exists(select 1 from positions where user_id = auth.uid()) then return jsonb_build_object('status', 'in'); end if;
  select * into c from position_claims where user_id = auth.uid() and status = 'Pending' order by created_at desc limit 1;
  if c.id is null then
    nm := coalesce(nullif(trim(auth.jwt()->'user_metadata'->>'full_name'), ''), em);
    select id into u from org_units where kind = 'unit' and active is not false and code = pl->>'unit';
    select id into o from org_units where unit_id = u and id <> u and active is not false and lower(name) in (select lower(x) from jsonb_array_elements_text(case when jsonb_typeof(pl->'departments') = 'array' then pl->'departments' else '[]'::jsonb end) x) limit 1;
    insert into position_claims(user_id, email, full_name, note, status, unit_id, org_unit_id) values (auth.uid(), em, nm, nullif(concat_ws(' · ', nullif(pl->>'title', ''), (select string_agg(x, ', ') from jsonb_array_elements_text(case when jsonb_typeof(pl->'departments') = 'array' then pl->'departments' else '[]'::jsonb end) x)), ''), 'Pending', u, o) returning * into c;
    perform public._tell_approvers(u, nm || ' is waiting for a place', coalesce(c.note, em));
  end if;
  return jsonb_build_object('status', 'waiting', 'claim', c.id, 'unit', c.unit_id, 'org', c.org_unit_id, 'name', c.full_name);
end $f$;
revoke execute on function public.arrive() from public, anon; grant execute on function public.arrive() to authenticated;

create or replace function public.can_decide_claim(c position_claims) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select public.is_group_admin() or coalesce(c.user_id <> auth.uid() and (public.structure_scope() = 'group' or public.can_edit_structure(c.unit_id)), false) $f$;

/* let someone in: into a department as a new seat, or into a seat that is already there with its plan */
create or replace function public.place_waiting(cid uuid, p_org uuid, p_seat uuid default null, p_title text default null, p_role text default 'employee') returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare c position_claims; o org_units; s positions; r text; nid uuid;
begin
  select * into c from position_claims where id = cid for update; if c.id is null or c.status <> 'Pending' then raise exception 'Already decided'; end if;
  if not public.can_decide_claim(c) then raise exception 'Only the unit head, the planning head, HR or Group Strategy can let people in'; end if;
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
end $f$;
revoke execute on function public.place_waiting(uuid, uuid, uuid, text, text) from public, anon; grant execute on function public.place_waiting(uuid, uuid, uuid, text, text) to authenticated;
do $do$ declare d text := pg_get_functiondef('public.decide_claim(uuid,boolean,uuid)'::regprocedure); a text := 'if approve then'; begin
  if position('_may_role' in d) = 0 then d := replace(d, a, a || ' if not public._may_role(coalesce((select role from positions where id = coalesce(pid, c.position_id)), c.want_role, ''employee''), c.unit_id) then raise exception ''You cannot give that role''; end if;'); execute d; end if; end $do$;

-- an account without a seat sees nobody (before: the names of the Group roles)
drop policy if exists positions_r on positions;
create policy positions_r on positions for select to authenticated using (user_id = (select auth.uid()) or (select public.sees_all())
  or (role in ('super_admin', 'group_strategy', 'executive') and (select public.has_position())) or id in (select unnest(public.my_visible_position_ids())));
