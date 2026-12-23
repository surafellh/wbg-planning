-- 066: joining works like the weekly tracker: pick your unit and department from a list and start working. A leadership role is confirmed by the unit head,
-- the planning head or Group Strategy, or on the spot with an approval code; until then the person already has team-member access.

insert into app_settings(key, value) values ('join', '{"domains":["wagwagoelectric.com","geezinstitute.com","wanzalogistics.com","niyatconsultancy.com","niyatconsultnacy.com","trucksload.net"]}') on conflict (key) do nothing;
alter table position_claims add column if not exists unit_id uuid, add column if not exists org_unit_id uuid, add column if not exists want_role text;

-- secrets and wrong tries: no policy, so only the functions below can read them
create table if not exists app_private (key text primary key, value text); alter table app_private enable row level security; revoke all on app_private from anon, authenticated;
create table if not exists code_attempts (user_id uuid not null, at timestamptz not null default now()); alter table code_attempts enable row level security; revoke all on code_attempts from anon, authenticated;

create or replace function public.fiscal_month_now() returns integer language sql stable set search_path to 'public' as $f$
  select case when d < date '2026-08-07' then 1 when d < date '2026-09-11' then 2 else least(12, 3 + (d - date '2026-09-11') / 30) end from (select (now() at time zone 'Africa/Addis_Ababa')::date d) x $f$;

create or replace function public.join_options() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when auth.uid() is null then null else jsonb_build_object(
    'domain_ok', exists(select 1 from app_settings, jsonb_array_elements_text(value->'domains') d where key = 'join' and lower(d) = split_part(lower(auth.jwt()->>'email'), '@', 2)),
    'units', (select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'departments', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'kind', d.kind, 'parent', case when d.parent_id <> u.id then (select name from org_units x where x.id = d.parent_id) end) order by d.name), '[]'::jsonb)
        from org_units d where d.unit_id = u.id and d.id <> u.id and d.active is not false)) order by u.sort, u.name) from org_units u where u.kind = 'unit' and u.active is not false and u.pilot)) end $f$;

/* Seats that may already be this person's: the plan was loaded from the ERP under their name. Same unit first. */
create or replace function public.join_matches(p_name text, p_unit uuid) returns table(id uuid, holder_name text, title text, org text, org_unit_id uuid, unit text, unit_id uuid, role text, other_email boolean, vacant boolean)
language sql stable security definer set search_path to 'public', 'extensions' as $f$
  select p.id, p.holder_name, p.title, o.name, o.id, u.name, u.id, p.role, p.email is not null and lower(p.email) <> lower(auth.jwt()->>'email'), p.holder_name is null
  from positions p join org_units o on o.id = p.org_unit_id left join org_units u on u.id = p.unit_id
  where auth.uid() is not null and length(trim(coalesce(p_name, ''))) >= 3 and p.user_id is null and p.status <> 'Archived' and p.role not in ('super_admin', 'group_strategy', 'executive')
    and ((p.holder_name is not null and similarity(lower(p.holder_name), lower(trim(p_name))) > (case when p.unit_id = p_unit then 0.3 else 0.5 end))
      or (p.holder_name is not null and p.unit_id = p_unit and split_part(lower(trim(p.holder_name)), ' ', 1) = split_part(lower(trim(p_name)), ' ', 1))
      or (p.holder_name is null and p.unit_id = p_unit))
  order by p.holder_name is null, p.unit_id is distinct from p_unit, similarity(lower(coalesce(p.holder_name, '')), lower(trim(p_name))) desc limit 12 $f$;

create or replace function public._tell_approvers(u uuid, t text, b text) returns void language sql security definer set search_path to 'public' as $f$
  insert into notifications(user_id, kind, title, body, link)
  select distinct on (a.user_id) a.user_id, 'claim', t, b, case when a.role in ('super_admin', 'group_strategy') then '/studio/people' else '/studio/team' end
  from positions a where a.user_id is not null and a.user_id <> auth.uid() and (a.role in ('super_admin', 'group_strategy') or (a.unit_id = u and a.role in ('unit_head', 'planning_head'))) $f$;
revoke execute on function public._tell_approvers(uuid, text, text) from public, anon, authenticated;

create or replace function public._level_of(r text) returns text language sql immutable set search_path to 'public' as $f$
  select case r when 'unit_head' then 'unit' when 'planning_head' then 'department' when 'finance' then 'department' when 'dept_head' then 'department' when 'div_head' then 'division' else 'employee' end $f$;

create or replace function public.join_app(p_unit uuid, p_org uuid, p_name text, p_role text default 'employee', p_seat uuid default null, p_title text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare em text := lower(auth.jwt()->>'email'); nm text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'); o org_units; s positions; ok boolean; pid uuid; cid uuid; m int := public.fiscal_month_now(); own boolean := false;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists(select 1 from positions where user_id = auth.uid()) then return jsonb_build_object('status', 'already'); end if;
  if length(nm) < 3 then raise exception 'Write your full name'; end if;
  select * into o from org_units where id = coalesce(p_org, p_unit); if o.id is null or o.active is false or coalesce(o.unit_id, o.id) <> p_unit or o.kind = 'group' then raise exception 'Choose your unit and department from the list'; end if;
  if p_role not in ('employee', 'div_head', 'dept_head', 'planning_head', 'finance', 'unit_head') then raise exception 'Unknown role'; end if;
  ok := (public.join_options()->>'domain_ok')::boolean; update profiles set full_name = nm where id = auth.uid();
  if p_seat is not null then select * into s from positions where id = p_seat for update;
    if s.id is null or s.user_id is not null or s.status = 'Archived' or s.role in ('super_admin', 'group_strategy', 'executive') then raise exception 'That seat is no longer free. Choose another, or continue without one'; end if; end if;
  -- not a company address: a person has to let them in
  if not ok then
    if exists(select 1 from position_claims where user_id = auth.uid() and status = 'Pending') then raise exception 'Your request is already waiting'; end if;
    insert into position_claims(user_id, email, full_name, position_id, note, status, unit_id, org_unit_id, want_role) values (auth.uid(), em, nm, p_seat, p_note, 'Pending', p_unit, o.id, p_role) returning id into cid;
    perform _tell_approvers(p_unit, nm || ' asks to join ' || o.name, em || ' is not a company address'); return jsonb_build_object('status', 'waiting', 'claim', cid); end if;
  -- the seat is theirs straight away when it is a team-member seat that nobody else's email is on
  own := s.id is not null and s.role = 'employee' and (s.email is null or lower(s.email) = em) and (s.holder_name is not null or s.unit_id = p_unit);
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
end $f$;

create or replace function public.can_decide_claim(c position_claims) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select public.is_group_admin() or exists(select 1 from positions me where me.user_id = auth.uid() and me.user_id <> c.user_id and c.unit_id is not null and me.unit_id = c.unit_id
    and ((me.role = 'unit_head' and coalesce(c.want_role, 'employee') <> 'unit_head') or (me.role = 'planning_head' and coalesce(c.want_role, 'employee') in ('employee', 'dept_head', 'div_head', 'finance')))) $f$;
revoke execute on function public.can_decide_claim(position_claims) from public, anon; grant execute on function public.can_decide_claim(position_claims) to authenticated;

create or replace function public._apply_claim(c position_claims, target uuid, by_ uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare cur positions; r text := coalesce(c.want_role, 'employee'); t positions;
begin
  select * into cur from positions where user_id = c.user_id;
  if target is not null then select * into t from positions where id = target for update;
    if t.user_id is not null and t.user_id <> c.user_id then raise exception 'That seat is taken by someone else now'; end if;
    if t.status = 'Archived' then raise exception 'That seat is archived'; end if; end if;
  if t.id is not null and t.id is distinct from cur.id then
    -- into the chosen seat; what they added while waiting comes along and the temporary seat goes
    if cur.id is not null then
      update activity_plan_lines set owner_position_id = t.id where owner_position_id = cur.id; update objectives set owner_position_id = t.id where owner_position_id = cur.id; update key_results set owner_position_id = t.id where owner_position_id = cur.id;
      update deliverables set owner_position_id = t.id where owner_position_id = cur.id; update ontime_tasks set owner_position_id = t.id where owner_position_id = cur.id; update activities set owner_position_id = t.id where owner_position_id = cur.id;
      update position_claims set position_id = t.id where position_id = cur.id;
      update positions set user_id = null, email = null, status = 'Archived', okr_excluded = true where id = cur.id; end if;
    update positions set user_id = c.user_id, email = coalesce(c.email, email), status = 'Filled', okr_excluded = false, holder_name = case when t.holder_name is null then c.full_name else t.holder_name end,
      from_month = case when t.holder_name is null then public.fiscal_month_now() else from_month end, from_fy = case when t.holder_name is null then '2026/27' else from_fy end where id = t.id;
    cur.id := t.id;
  elsif cur.id is null then
    insert into positions(org_unit_id, unit_id, title, level, role, holder_name, user_id, email, status, sort) select coalesce(c.org_unit_id, c.unit_id), c.unit_id, 'Team member · ' || o.name, _level_of(r), r, c.full_name, c.user_id, c.email, 'Filled', 99
      from org_units o where o.id = coalesce(c.org_unit_id, c.unit_id) returning id into cur.id;
    if cur.id is null then raise exception 'Choose the position to link'; end if;
  end if;
  if c.want_role is not null and r <> 'employee' and not exists(select 1 from positions where id = cur.id and role in ('super_admin', 'group_strategy', 'executive')) then update positions set role = r, level = _level_of(r) where id = cur.id; end if;
  update position_claims set status = 'Approved', position_id = cur.id, decided_by = by_, decided_at = now() where id = c.id;
  insert into notifications(user_id, kind, title, link) values (c.user_id, 'claim', 'Your access is confirmed', '/today');
end $f$;
revoke execute on function public._apply_claim(position_claims, uuid, uuid) from public, anon, authenticated;

create or replace function public.decide_claim(cid uuid, approve boolean, pid uuid default null) returns text language plpgsql security definer set search_path to 'public' as $f$
declare c position_claims; t positions;
begin
  select * into c from position_claims where id = cid for update; if c.id is null then raise exception 'Not found'; end if;
  if not public.can_decide_claim(c) then raise exception 'Only the unit head, the planning head or Group Strategy can decide this'; end if;
  if approve then
    if c.status not in ('Pending') then raise exception 'Already decided'; end if;
    if coalesce(pid, c.position_id) is not null and not public.is_group_admin() then select * into t from positions where id = coalesce(pid, c.position_id);
      if t.unit_id is distinct from c.unit_id or t.role in ('unit_head', 'super_admin', 'group_strategy', 'executive') then raise exception 'Group Strategy decides on that seat'; end if; end if;
    perform _apply_claim(c, coalesce(pid, c.position_id), auth.uid());
  else
    if c.status = 'Linked' then update positions set user_id = null, email = null where id = c.position_id and user_id = c.user_id; end if;
    update position_claims set status = 'Rejected', decided_by = auth.uid(), decided_at = now() where id = cid;
  end if;
  return 'ok';
end $f$;

/* The approval code: known to Group Strategy only, typed on the new leader's own screen. Stored as a hash; five wrong tries lock it for 15 minutes. */
create or replace function public.set_join_code(code text) returns void language plpgsql security definer set search_path to 'public', 'extensions' as $f$
begin
  if not public.is_group_admin() then raise exception 'Only Group Strategy can set the code'; end if;
  if nullif(trim(coalesce(code, '')), '') is null then delete from app_private where key = 'join_code'; return; end if;
  if length(trim(code)) < 6 then raise exception 'Use at least 6 characters'; end if;
  insert into app_private values ('join_code', crypt(trim(code), gen_salt('bf'))) on conflict (key) do update set value = excluded.value;
end $f$;
create or replace function public.join_code_on() returns boolean language sql stable security definer set search_path to 'public' as $f$ select auth.uid() is not null and exists(select 1 from app_private where key = 'join_code') $f$;
create or replace function public.approve_with_code(cid uuid, code text) returns text language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare c position_claims; h text;
begin
  select * into c from position_claims where id = cid and user_id = auth.uid() and status = 'Pending' for update; if c.id is null then raise exception 'Nothing is waiting for approval'; end if;
  select value into h from app_private where key = 'join_code'; if h is null then return 'off'; end if;
  if (select count(*) from code_attempts where user_id = auth.uid() and at > now() - interval '15 minutes') >= 5 then return 'locked'; end if;
  if crypt(trim(coalesce(code, '')), h) <> h then insert into code_attempts(user_id) values (auth.uid()); return 'wrong'; end if;
  delete from code_attempts where user_id = auth.uid(); perform _apply_claim(c, c.position_id, auth.uid()); return 'ok';
end $f$;

drop policy if exists position_claims_r on position_claims;
create policy position_claims_r on position_claims for select to authenticated using (user_id = auth.uid() or public.can_decide_claim(position_claims));

-- the older search also offered archived seats: linking to one gave access without any work or score
create or replace function public.unlinked_positions(q text) returns table(id uuid, holder_name text, title text, org text, unit text, role text) language sql stable security definer set search_path to 'public' as $f$
  select p.id, p.holder_name, p.title, o.name, u.name, p.role from positions p join org_units o on o.id = p.org_unit_id left join org_units u on u.id = p.unit_id
  where p.user_id is null and p.status <> 'Archived' and auth.uid() is not null and length(trim(q)) >= 2 and p.role not in ('super_admin', 'group_strategy', 'executive')
    and (p.holder_name ilike '%' || trim(q) || '%' or p.title ilike '%' || trim(q) || '%') order by p.holder_name nulls last limit 25 $f$;

do $do$ declare f text; begin foreach f in array array['join_options()', 'join_matches(text,uuid)', 'join_app(uuid,uuid,text,text,uuid,text,text)', 'decide_claim(uuid,boolean,uuid)', 'set_join_code(text)', 'join_code_on()', 'approve_with_code(uuid,text)', 'fiscal_month_now()', 'unlinked_positions(text)'] loop
  execute format('revoke execute on function public.%s from public, anon; grant execute on function public.%s to authenticated', f, f); end loop; end $do$;

-- ---------- notes and evidence on activities: only for people who can see the activity ----------
-- space_match was permissive here, so any signed-in user could read, change or delete every note and evidence row
do $do$ declare t text; begin foreach t in array array['activity_notes', 'activity_evidence'] loop
  continue when to_regclass('public.' || t) is null;
  execute format('drop policy if exists space_match on %I', t); execute format('create policy space_match on %I as restrictive for all using (space = public.current_space()) with check (space = public.current_space())', t);
  execute format('drop policy if exists activity_visible on %I', t); execute format('create policy activity_visible on %I as restrictive for all to authenticated using (exists (select 1 from activity_plan_lines a where a.id = activity_id)) with check (exists (select 1 from activity_plan_lines a where a.id = activity_id))', t);
end loop; end $do$;
