-- 065: people move, join and leave without losing anyone's results; departments can be added, renamed, moved, merged and removed.

-- ---------- 1. history ----------
alter table positions add column if not exists erp_employee_id integer, add column if not exists erp_supervisor_id integer, add column if not exists erp_dept_id integer;
alter table org_units add column if not exists erp_dept_id integer;
-- since which fiscal month (1 = Jul) the person holds this seat in this department; empty = the whole year
alter table positions add column if not exists from_month integer check (from_month between 1 and 12), add column if not exists from_fy text;
-- earlier owners of an activity: [{"pos": position id, "until": last fiscal month it was theirs}]
alter table activity_plan_lines add column if not exists past_owners jsonb not null default '[]'::jsonb;

create table if not exists position_history (
  id uuid primary key default gen_random_uuid(),
  position_id uuid not null references positions(id) on delete cascade,
  org_unit_id uuid not null references org_units(id), unit_id uuid references org_units(id),
  title text, role text not null, level text not null, holder_name text,
  fiscal_year text not null default '2026/27', from_month integer not null check (from_month between 1 and 12), to_month integer not null check (to_month between 1 and 12),
  reason text, created_by uuid, created_at timestamptz not null default now(), check (to_month >= from_month));
create index if not exists position_history_pos on position_history(position_id);
create index if not exists position_history_org on position_history(org_unit_id);
alter table position_history enable row level security;
drop trigger if exists position_history_audit on position_history;
create trigger position_history_audit after insert or update or delete on position_history for each row execute function public.audit();

-- people now in my unit who worked elsewhere earlier this year: their earlier work must stay readable, or their score would depend on who looks
create or replace function public.moved_people_ids() returns uuid[] language sql stable security definer set search_path to 'public' as $f$
  select coalesce(array_agg(distinct p.id), '{}') from positions p join position_history h on h.position_id = p.id
  where p.user_id = auth.uid() or p.unit_id in (select unit_id from positions where user_id = auth.uid() and role in ('unit_head', 'planning_head'))
    or p.org_unit_id = any(public.my_lead_org_ids()) $f$;
revoke execute on function public.moved_people_ids() from public, anon; grant execute on function public.moved_people_ids() to authenticated;

create or replace function public.my_visible_position_ids() returns uuid[] language sql stable security definer set search_path to 'public' as $f$
  with mu as (select unnest(public.my_unit_ids()) u)
  select coalesce(array_agg(distinct x), '{}') from (
    select id x from positions where unit_id in (select u from mu)
    union select owner_position_id from objectives where unit_id in (select u from mu) and owner_position_id is not null
    union select k.owner_position_id from key_results k join objectives o on o.id = k.objective_id where o.unit_id in (select u from mu) and k.owner_position_id is not null
    union select owner_position_id from activity_plan_lines where unit_id in (select u from mu) and owner_position_id is not null
    union select position_id from position_history where unit_id in (select u from mu)
  ) s $f$;

drop policy if exists position_history_r on position_history;
create policy position_history_r on position_history for select to authenticated
  using ((select public.sees_all()) or position_id in (select unnest(public.my_visible_position_ids())));
revoke all on position_history from anon; revoke insert, update, delete on position_history from authenticated;

drop policy if exists objectives_moved_r on objectives;
create policy objectives_moved_r on objectives for select to authenticated using (owner_position_id in (select unnest(public.moved_people_ids())));
drop policy if exists key_results_moved_r on key_results;
create policy key_results_moved_r on key_results for select to authenticated using (owner_position_id in (select unnest(public.moved_people_ids())));
drop policy if exists activity_plan_lines_past_r on activity_plan_lines;
create policy activity_plan_lines_past_r on activity_plan_lines for select to authenticated using (
  owner_position_id in (select unnest(public.moved_people_ids()))
  or (past_owners <> '[]'::jsonb and exists (select 1 from jsonb_array_elements(past_owners) x
        where (x->>'pos')::uuid in (select unnest(public.moved_people_ids())) or public.is_my_position((x->>'pos')::uuid))));

-- same columns as the table, in its order (past_owners is last)
create or replace function public.activity_lines_scoring() returns setof activity_plan_lines language sql stable security definer set search_path to 'public' as $f$
  select a.id, a.unit_id, a.fiscal_year, null::text, 'Activity (details not shared)'::text, null::text, a.uom, a.target_logic, a.monthly, a.monthly_text, a.annual_target, null::numeric,
         a.key_result_id, a.source, a.sort, a.space, a.erp_activity_id, a.org_unit_id, null::uuid, null::text, null::text, a.actual_monthly, a.synced_at, '[]'::jsonb
  from activity_plan_lines a
  where not public.sees_all() and a.space = public.current_space() and public.can_see_unit(a.unit_id)
    and not exists (select 1 from positions o where o.id = a.owner_position_id and o.okr_excluded and o.status <> 'Archived') $f$;

-- achievement of a month is recorded by whoever owned the activity in that month (or a planner of the unit)
create or replace function public.record_activity_actual(aid uuid, m integer, v numeric) returns void language plpgsql security definer set search_path to 'public' as $f$
declare a record; own uuid;
begin
  select * into a from activity_plan_lines where id = aid and space = public.current_space();
  if a.id is null then raise exception 'Activity not found'; end if;
  if m < 1 or m > 12 then raise exception 'Month must be 1 to 12'; end if;
  own := coalesce((select (x->>'pos')::uuid from jsonb_array_elements(a.past_owners) x where (x->>'until')::int >= m order by (x->>'until')::int limit 1), a.owner_position_id);
  if not (public.is_my_position(own) or public.can_plan_unit(a.unit_id)) then raise exception 'Only the person who had this activity that month, or a planner of the unit, can record its achievement'; end if;
  update activity_plan_lines set actual_monthly = (select array_agg(case when i = m then v else (coalesce(actual_monthly, array_fill(null::numeric, array[12])))[i] end order by i) from generate_series(1, 12) i),
    synced_at = now() where id = aid;
end $f$;

-- ---------- 2. who may do what ----------
create or replace function public.can_manage_orgs(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select public.is_group_admin() or exists(select 1 from positions where user_id = auth.uid() and unit_id = u and role in ('unit_head', 'planning_head')) $f$;
revoke execute on function public.can_manage_orgs(uuid) from public, anon; grant execute on function public.can_manage_orgs(uuid) to authenticated;

/* Raises when the caller may not move this person to this organisation (same rule as set_position_org). */
create or replace function public._check_move(pid uuid, org uuid) returns void language plpgsql stable security definer set search_path to 'public' as $f$
declare p positions; o org_units; me positions; scope uuid[]; ok text[];
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into p from positions where id = pid; select * into o from org_units where id = org;
  if p.id is null or o.id is null then raise exception 'Not found'; end if;
  if p.status = 'Archived' then raise exception 'This person is archived'; end if;
  if public.is_group_admin() then return; end if;
  if p.user_id = auth.uid() then raise exception 'Ask your leader or Group Strategy to move you'; end if;
  select * into me from positions where user_id = auth.uid() and role in ('unit_head', 'planning_head', 'dept_head', 'div_head') order by array_position(array['unit_head', 'planning_head', 'dept_head', 'div_head'], role) limit 1;
  if me.id is null then raise exception 'Only a leader of the department can move people'; end if;
  if me.role in ('unit_head', 'planning_head') then scope := array(select id from org_units where unit_id = me.unit_id or id = me.unit_id);
    ok := case when me.role = 'unit_head' then array['employee', 'finance', 'dept_head', 'div_head', 'planning_head'] else array['employee', 'finance', 'dept_head', 'div_head'] end;
  else scope := public.my_lead_org_ids(); ok := case when me.role = 'dept_head' then array['employee', 'div_head'] else array['employee'] end; end if;
  if not (p.org_unit_id = any(scope)) or not (o.id = any(scope)) then raise exception 'You can move people inside your own department or unit. Group Strategy moves people between units'; end if;
  if not (p.role = any(ok)) then raise exception 'You cannot move a position at that level'; end if;
end $f$;
revoke execute on function public._check_move(uuid, uuid) from public, anon, authenticated;

-- ---------- 3. transfer, replace, leave ----------
/* Activities of from_pos that still have something planned from month m on go to to_pos; the months before stay with from_pos. Both spaces. */
create or replace function public._handover(from_pos uuid, to_pos uuid, m integer) returns integer language plpgsql security definer set search_path to 'public' as $f$
declare n int;
begin
  update activity_plan_lines a set owner_position_id = to_pos, responsible = (select holder_name from positions where id = to_pos),
    past_owners = case when m > 1 then a.past_owners || jsonb_build_array(jsonb_build_object('pos', from_pos, 'until', m - 1)) else a.past_owners end
  where a.owner_position_id = from_pos and exists (select 1 from generate_series(m, 12) i where coalesce(a.monthly[i], 0) > 0);
  get diagnostics n = row_count; return n;
end $f$;
revoke execute on function public._handover(uuid, uuid, integer) from public, anon, authenticated;

create or replace function public._add_history(p positions, m integer, why text) returns void language plpgsql security definer set search_path to 'public' as $f$
declare st int := case when p.from_month is not null and p.from_fy = '2026/27' then p.from_month else coalesce((select max(to_month) + 1 from position_history where position_id = p.id and fiscal_year = '2026/27'), 1) end;
begin
  if m > st then insert into position_history(position_id, org_unit_id, unit_id, title, role, level, holder_name, from_month, to_month, reason, created_by)
    values (p.id, p.org_unit_id, p.unit_id, p.title, p.role, p.level, p.holder_name, st, m - 1, why, auth.uid()); end if;
end $f$;
revoke execute on function public._add_history(positions, integer, text) from public, anon, authenticated;

/* Move a person to another department or unit from a fiscal month on. rest: 'handover' (remaining planned work goes to handover, or to a vacant seat
   of the old department when nobody is named) or 'drop' (the remaining plan is set to zero). What was done before the move stays with the person and the old department. */
create or replace function public.transfer_person(pid uuid, to_org uuid, from_m integer, handover uuid default null, rest text default 'handover', new_title text default null, new_role text default null, boss uuid default null, reason text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare p positions; o org_units; h positions; seat uuid; r text; l text; n int := 0; was_head boolean;
begin
  perform _check_move(pid, to_org);
  select * into p from positions where id = pid for update; select * into o from org_units where id = to_org;
  if p.org_unit_id = to_org then raise exception 'They are already in that department'; end if;
  if from_m is null or from_m < 1 or from_m > 12 then raise exception 'Choose the month the move starts'; end if;
  if p.from_month is not null and p.from_fy = '2026/27' and from_m < p.from_month then raise exception 'They joined their current department later than that month'; end if;
  if exists(select 1 from position_history where position_id = pid and fiscal_year = '2026/27' and to_month >= from_m) then raise exception 'An earlier move already covers that month'; end if;
  if rest not in ('handover', 'drop') then raise exception 'Unknown choice for the remaining work'; end if;
  if new_role is not null and new_role not in ('employee', 'dept_head', 'div_head', 'planning_head', 'finance', 'unit_head') then raise exception 'Unknown role'; end if;
  if new_role is not null and new_role <> 'employee' and not public.is_group_admin() then raise exception 'Leadership roles are given by Group Strategy'; end if;
  was_head := p.role in ('unit_head', 'dept_head', 'div_head', 'planning_head', 'finance');
  if handover is not null then select * into h from positions where id = handover; if h.id is null or h.status = 'Archived' or h.id = pid then raise exception 'Choose someone else to take over the work'; end if; seat := h.id; end if;
  perform _add_history(p, from_m, coalesce(reason, 'Transfer'));
  -- the seat they leave: needed when nobody takes over, or when they headed the organisation and own its objectives
  if seat is null and (rest = 'handover' or was_head) and (was_head or exists(select 1 from activity_plan_lines a where a.owner_position_id = pid and exists(select 1 from generate_series(from_m, 12) i where coalesce(a.monthly[i], 0) > 0))) then
    insert into positions(org_unit_id, unit_id, title, level, role, status, sort) values (p.org_unit_id, p.unit_id, p.title, p.level, p.role, 'Vacant', p.sort) returning id into seat; end if;
  if rest = 'handover' and seat is not null then n := _handover(pid, seat, from_m);
  elsif rest = 'drop' then
    update activity_plan_lines a set monthly = (select array_agg(case when i >= from_m then 0 else coalesce(a.monthly[i], 0) end order by i) from generate_series(1, 12) i)
      where a.owner_position_id = pid and exists(select 1 from generate_series(from_m, 12) i where coalesce(a.monthly[i], 0) > 0); get diagnostics n = row_count; end if;
  -- the organisation's own objectives stay with the organisation
  if was_head and seat is not null then
    update key_results k set owner_position_id = seat from objectives x where x.id = k.objective_id and x.level <> 'individual' and x.org_unit_id = p.org_unit_id and k.owner_position_id = pid;
    update objectives set owner_position_id = seat where owner_position_id = pid and level <> 'individual' and org_unit_id = p.org_unit_id;
    update positions set reports_to_position_id = seat where reports_to_position_id = pid; end if;
  r := coalesce(new_role, case when was_head then 'employee' else p.role end);
  l := case r when 'unit_head' then 'unit' when 'planning_head' then 'department' when 'finance' then 'department' when 'dept_head' then 'department' when 'div_head' then 'division' when 'employee' then 'employee' else p.level end;
  update positions set org_unit_id = o.id, unit_id = coalesce(o.unit_id, o.id), from_month = from_m, from_fy = '2026/27', reports_to_position_id = boss, plans_for_unit = false, role = r, level = l,
    title = coalesce(nullif(trim(new_title), ''), case when p.title ~* '^team member' then 'Team member · ' || o.name else p.title end) where id = pid;
  return jsonb_build_object('activities', n, 'seat', seat);
end $f$;

/* Someone leaves and is replaced (new_name) or the seat stays empty (no name). The successor starts with nothing charged for the months before. */
create or replace function public.replace_person(pid uuid, from_m integer, new_name text default null, new_email text default null, reason text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare p positions; nid uuid; nm text := nullif(trim(coalesce(new_name, '')), ''); em text := nullif(lower(trim(coalesce(new_email, ''))), '');
begin
  select * into p from positions where id = pid for update; if p.id is null then raise exception 'Not found'; end if;
  perform _check_move(pid, p.org_unit_id);
  if p.role in ('super_admin', 'group_strategy', 'executive') then raise exception 'This position is changed in People & access'; end if;
  if from_m is null or from_m < 1 or from_m > 12 then raise exception 'Choose the month the change starts'; end if;
  if p.from_month is not null and p.from_fy = '2026/27' and from_m < p.from_month then raise exception 'They joined later than that month'; end if;
  if em is not null and exists(select 1 from positions where lower(email) = em and status <> 'Archived' and id <> pid) then raise exception 'That email already belongs to someone else. Use Transfer to move them here'; end if;
  perform _add_history(p, from_m, coalesce(reason, case when nm is null then 'Left' else 'Replaced by ' || nm end));
  insert into positions(org_unit_id, unit_id, title, level, role, holder_name, email, status, sort, from_month, from_fy, reports_to_position_id, plans_for_unit, erp_dept_id)
    values (p.org_unit_id, p.unit_id, p.title, p.level, p.role, nm, em, case when nm is null then 'Vacant' else 'Filled' end, p.sort, from_m, '2026/27', p.reports_to_position_id, p.plans_for_unit, p.erp_dept_id) returning id into nid;
  perform _handover(pid, nid, from_m);
  update objectives set owner_position_id = nid where owner_position_id = pid and status <> 'Archived';
  update key_results set owner_position_id = nid where owner_position_id = pid and retired_at is null; update key_results set updater_position_id = nid where updater_position_id = pid;
  update deliverables set owner_position_id = nid where owner_position_id = pid and month >= from_m; update ontime_tasks set owner_position_id = nid where owner_position_id = pid;
  update positions set reports_to_position_id = nid where reports_to_position_id = pid;
  -- not excluded from measurement: what they did until they left still counts for the department
  update positions set status = 'Archived', user_id = null, email = null, okr_excluded = false, plans_for_unit = false where id = pid;
  return nid;
end $f$;

-- ---------- 4. departments ----------
create or replace function public.save_department(p_id uuid, p_unit uuid, p_parent uuid, p_name text, p_kind text default 'department') returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare o org_units; par org_units; nm text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'); u uuid := p_unit; nid uuid;
begin
  if p_id is not null then select * into o from org_units where id = p_id; if o.id is null then raise exception 'Not found'; end if; u := coalesce(o.unit_id, o.id); end if;
  if u is null or not public.can_manage_orgs(u) then raise exception 'Only the unit head, the planning head or Group Strategy can change departments'; end if;
  if length(nm) < 2 then raise exception 'Write the name'; end if;
  if o.id is not null and o.kind in ('unit', 'group') then
    if not public.is_group_admin() then raise exception 'Unit names are changed by Group Strategy'; end if;
    update org_units set name = nm, erp_name = coalesce(erp_name, o.name) where id = p_id; return p_id; end if;
  if p_kind not in ('department', 'division') then raise exception 'Choose department or division'; end if;
  select * into par from org_units where id = coalesce(p_parent, u);
  if par.id is null or coalesce(par.unit_id, par.id) <> u then raise exception 'It must sit inside the same unit'; end if;
  if exists(select 1 from org_units where unit_id = u and id is distinct from p_id and id <> u and lower(name) = lower(nm) and active is not false) then raise exception 'There is already a "%" in this unit', nm; end if;
  if p_id is null then insert into org_units(name, kind, parent_id, unit_id, active, pilot, sort) values (nm, p_kind, par.id, u, true, false, 99) returning id into nid; return nid; end if;
  if exists(with recursive t as (select p_id id union select c.id from org_units c join t on c.parent_id = t.id) select 1 from t where id = par.id) then raise exception 'It cannot sit under itself'; end if;
  -- the ERP keeps matching by the old name after a rename
  update org_units set name = nm, erp_name = case when o.name <> nm then coalesce(erp_name, o.name) else erp_name end, kind = p_kind, parent_id = par.id, active = true where id = p_id;
  return p_id;
end $f$;

/* Everything of one department goes into another of the same unit (people, objectives, activities, divisions, history), then the empty one is removed. */
create or replace function public.merge_departments(from_org uuid, into_org uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare a org_units; b org_units; np int; no_ int; na int;
begin
  select * into a from org_units where id = from_org; select * into b from org_units where id = into_org;
  if a.id is null or b.id is null or a.id = b.id then raise exception 'Choose two different departments'; end if;
  if a.kind in ('unit', 'group') then raise exception 'A whole unit cannot be merged'; end if;
  if a.unit_id is distinct from coalesce(b.unit_id, b.id) then raise exception 'Both must be in the same unit'; end if;
  if not public.can_manage_orgs(a.unit_id) then raise exception 'Only the unit head, the planning head or Group Strategy can change departments'; end if;
  if exists(with recursive t as (select a.id id union select c.id from org_units c join t on c.parent_id = t.id) select 1 from t where id = b.id) then raise exception 'It cannot be merged into a division below it'; end if;
  update positions set org_unit_id = b.id where org_unit_id = a.id; get diagnostics np = row_count;
  update objectives set org_unit_id = b.id where org_unit_id = a.id; get diagnostics no_ = row_count;
  update activity_plan_lines set org_unit_id = b.id where org_unit_id = a.id; get diagnostics na = row_count;
  update position_history set org_unit_id = b.id where org_unit_id = a.id;
  update org_units set parent_id = b.id where parent_id = a.id;
  update position_claims set org_unit_id = b.id where org_unit_id = a.id;
  perform _remove_org(a.id);
  return jsonb_build_object('people', np, 'objectives', no_, 'activities', na);
end $f$;
alter table position_claims add column if not exists unit_id uuid, add column if not exists org_unit_id uuid, add column if not exists want_role text;

create or replace function public._remove_org(oid uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  -- the foreign keys cascade to people and objectives, so an organisation that still holds anything is never deleted
  if exists(select 1 from positions where org_unit_id = oid) or exists(select 1 from objectives where org_unit_id = oid) or exists(select 1 from org_units where parent_id = oid)
     or exists(select 1 from activity_plan_lines where org_unit_id = oid) or exists(select 1 from position_history where org_unit_id = oid) then raise exception 'It still holds people, objectives, activities or divisions'; end if;
  delete from org_units where id = oid;
end $f$;
revoke execute on function public._remove_org(uuid) from public, anon, authenticated;

create or replace function public.delete_department(oid uuid, move_to uuid default null) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare a org_units;
begin
  select * into a from org_units where id = oid; if a.id is null then raise exception 'Not found'; end if;
  if a.kind in ('unit', 'group') then raise exception 'A whole unit is not deleted here'; end if;
  if not public.can_manage_orgs(a.unit_id) then raise exception 'Only the unit head, the planning head or Group Strategy can change departments'; end if;
  if move_to is not null then return public.merge_departments(oid, move_to); end if;
  begin perform _remove_org(oid); exception when raise_exception then raise exception 'This department still holds people, objectives, activities or divisions. Choose where they go'; end;
  return jsonb_build_object('people', 0, 'objectives', 0, 'activities', 0);
end $f$;

do $do$ declare f text; begin foreach f in array array['transfer_person(uuid,uuid,integer,uuid,text,text,text,uuid,text)', 'replace_person(uuid,integer,text,text,text)', 'save_department(uuid,uuid,uuid,text,text)', 'merge_departments(uuid,uuid)', 'delete_department(uuid,uuid)'] loop
  execute format('revoke execute on function public.%s from public, anon; grant execute on function public.%s to authenticated', f, f); end loop; end $do$;
