-- 068: approval chain for progress updates, activity plans and key results; Group access on top of a role; departments people ask for.
-- Nothing changes for users until app_settings.approval_flow says {"on": true} (Studio → Configuration → Approvals).

-- 1. Group Strategy access added to someone's own role, so a planning head stays the head of their department ------------------
alter table positions add column if not exists group_access boolean not null default false;
alter table positions add column if not exists wants_org text;
alter table position_claims add column if not exists wants_org text;
create or replace function is_group_admin() returns boolean language sql stable security definer set search_path to 'public' as
$$ select exists(select 1 from positions where user_id = auth.uid() and status <> 'Archived' and (role in ('super_admin', 'group_strategy') or group_access)) $$;
create or replace function sees_all() returns boolean language sql stable security definer set search_path to 'public' as
$$ select exists(select 1 from positions where user_id = auth.uid() and (role in ('super_admin', 'group_strategy', 'executive') or group_access)) $$;
create or replace function _scope_of(p positions) returns text language sql stable security definer set search_path to 'public' as $$
  select case when p.status = 'Archived' then 'none' when p.role in ('super_admin', 'group_strategy') or p.group_access then 'group' when p.structure_scope is not null then p.structure_scope
    when p.role = 'unit_head' and public.is_hr_org(p.unit_id) then 'group' when p.role in ('dept_head', 'planning_head') and public.is_hr_org(p.unit_id) and public.is_hr_org(p.org_unit_id) then 'group'
    when p.role in ('unit_head', 'planning_head') then 'unit' when p.role in ('dept_head', 'div_head') and public.is_hr_org(p.org_unit_id) then 'unit' else 'none' end $$;
create or replace function set_group_access(pid uuid, v boolean) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_group_admin() then raise exception 'Only Group Strategy can give this access'; end if;
  if exists(select 1 from positions where id = pid and user_id = auth.uid()) then raise exception 'Someone else has to change your own access'; end if;
  update positions set group_access = coalesce(v, false) where id = pid; end $$;

-- 2. "My department is not created yet" ---------------------------------------------------------------------------------------
create or replace function _placed() returns trigger language plpgsql set search_path to 'public' as $$
begin if new.org_unit_id is distinct from old.org_unit_id then new.wants_org := null; end if; return new; end $$;
drop trigger if exists positions_placed on positions; create trigger positions_placed before update of org_unit_id on positions for each row execute function _placed();
/* Called right after join_app by the person who joined: only the name they gave is kept, for the people who create departments. */
create or replace function ask_department(p_name text) returns void language plpgsql security definer set search_path to 'public' as $$
declare nm text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 80); p positions; c position_claims;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if; if nm = '' then nm := 'Name not given'; end if;
  select * into p from positions where user_id = auth.uid() and status <> 'Archived' limit 1;
  update position_claims set wants_org = nm where user_id = auth.uid() and status = 'Pending' returning * into c;
  if p.id is not null then if p.org_unit_id is distinct from p.unit_id then return; end if; update positions set wants_org = nm where id = p.id; end if;
  if p.id is null and c.id is null then return; end if;
  perform _tell_approvers(coalesce(p.unit_id, c.unit_id), coalesce(p.holder_name, c.full_name) || ' needs a department that is not created yet', nm); end $$;
create or replace function settle_department(pid uuid, p_name text default null, p_kind text default 'department', p_parent uuid default null) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare p positions; o uuid;
begin
  select * into p from positions where id = pid; if p.id is null then raise exception 'Not found'; end if;
  if not public.can_edit_structure(p.unit_id) then raise exception 'HR, the planning head or Group Strategy creates departments'; end if;
  if p_name is null then update positions set wants_org = null where id = pid; return p.org_unit_id; end if;
  if p.user_id = auth.uid() and not public.is_group_admin() then raise exception 'Someone else has to place you'; end if;
  o := save_department(null, p.unit_id, coalesce(p_parent, p.unit_id), p_name, p_kind);
  update positions set org_unit_id = o, title = case when title ~* '^team member' then 'Team member · ' || trim(p_name) else title end where id = pid; return o; end $$;

-- 3. Who approves whom --------------------------------------------------------------------------------------------------------
create or replace function flow_on(k text default null) returns boolean language sql stable security definer set search_path to 'public' as
$$ select coalesce((select (value->>'on')::boolean and (k is null or coalesce((value->>k)::boolean, true)) from app_settings where key = 'approval_flow'), false) $$;
create or replace function _head_rank(r text) returns int language sql immutable as
$$ select coalesce(array_position(array['unit_head', 'executive', 'group_strategy', 'super_admin', 'dept_head', 'planning_head', 'finance', 'div_head'], r), 99) $$;
/* The nearest person above who can sign in: the person they report to, otherwise the head of their division, department, unit, then the unit's planning head. Null = Group Strategy decides. */
create or replace function approver_of(pid uuid) returns uuid language plpgsql stable security definer set search_path to 'public' as $$
declare p positions; b positions; c positions; o org_units; r uuid; n int := 0;
begin
  select * into p from positions where id = pid; if p.id is null then return null; end if; b := p;
  while b.reports_to_position_id is not null and n < 8 loop n := n + 1; select * into c from positions where id = b.reports_to_position_id; exit when c.id is null or c.id = pid;
    if c.status <> 'Archived' and c.user_id is not null and c.user_id is distinct from p.user_id then return c.id; end if; b := c; end loop;
  select * into o from org_units where id = b.org_unit_id; n := 0;
  while o.id is not null and n < 10 loop n := n + 1; r := null;
    select h.id into r from positions h where h.org_unit_id = o.id and h.level <> 'employee' and h.id <> pid and h.id <> b.id and h.status <> 'Archived' and h.user_id is not null and h.user_id is distinct from p.user_id
      and (o.id <> b.org_unit_id or b.level = 'employee' or _head_rank(h.role) < _head_rank(b.role)) and (o.kind in ('unit', 'group') or h.role not in ('super_admin', 'group_strategy', 'executive'))
      order by _head_rank(h.role), h.sort, h.id limit 1;
    -- the unit head cannot sign in yet: the unit's planning head stands in
    if r is null and o.kind = 'unit' and p.role <> 'unit_head' then select h.id into r from positions h where h.unit_id = o.id and h.role = 'planning_head' and h.id <> pid and h.status <> 'Archived' and h.user_id is not null and h.user_id is distinct from p.user_id order by h.sort, h.id limit 1; end if;
    if r is not null then return r; end if; select * into o from org_units where id = o.parent_id; end loop;
  return null; end $$;

create table if not exists plan_changes (
  id uuid primary key default gen_random_uuid(), space text not null default public.current_space(), batch uuid not null default gen_random_uuid(),
  kind text not null check (kind in ('result', 'activity_add', 'activity_edit', 'activity_drop', 'okr_edit')), fiscal_year text not null default '2026/27',
  unit_id uuid, org_unit_id uuid, position_id uuid not null references positions(id) on delete cascade, target_id uuid, month int check (month between 1 and 12), title text, person text,
  before jsonb, after jsonb, from_month int check (from_month between 1 and 12), reason text, note text,
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Returned', 'Withdrawn')), step int not null default 1, approver_id uuid,
  talk jsonb not null default '[]', trail jsonb not null default '[]', created_by uuid, created_at timestamptz not null default now(), decided_by uuid, decided_at timestamptz, decision text);
create index if not exists plan_changes_target on plan_changes(target_id, status); create index if not exists plan_changes_pos on plan_changes(position_id, status);
create unique index if not exists plan_changes_one_result on plan_changes(target_id, month) where kind = 'result' and status = 'Pending';
alter table plan_changes enable row level security; revoke all on plan_changes from anon, authenticated; grant select on plan_changes to authenticated;
drop policy if exists plan_changes_r on plan_changes; create policy plan_changes_r on plan_changes for select to authenticated using (
  (select sees_all()) or is_my_position(position_id) or is_my_position(approver_id) or org_unit_id in (select unnest(my_lead_org_ids()))
  or exists(select 1 from positions p where p.user_id = auth.uid() and p.unit_id = plan_changes.unit_id and (p.role in ('unit_head', 'planning_head') or p.plans_for_unit)));
drop policy if exists space_match on plan_changes; create policy space_match on plan_changes as restrictive for all to authenticated using (space = current_space()) with check (space = current_space());

/* Never one's own. The approver, whoever stands in for them (unit head, planning head), or Group Strategy. */
create or replace function can_decide(c plan_changes) returns boolean language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and not public.is_my_position(c.position_id) and c.created_by is distinct from auth.uid() and (public.is_my_position(c.approver_id) or public.is_group_admin()
    or (c.step = 1 and public.is_my_position(public.approver_of(c.position_id)))
    or exists(select 1 from positions me join positions o on o.id = c.position_id where me.user_id = auth.uid() and me.unit_id = c.unit_id and me.role in ('unit_head', 'planning_head') and _head_rank(me.role) < 90 and o.role <> 'unit_head')) $$;
create or replace function _my_name() returns text language sql stable security definer set search_path to 'public' as
$$ select coalesce((select holder_name from positions where user_id = auth.uid() and status <> 'Archived' limit 1), 'Someone') $$;
create or replace function _tell(users uuid[], t text, b text, l text) returns void language sql security definer set search_path to 'public' as $$
  insert into notifications(user_id, kind, title, body, link) select distinct u, 'approval', t, b, l from unnest(users) u where u is not null and u <> auth.uid()
    and coalesce((select (value->>'approval')::boolean from app_settings where key = 'notify'), true)
    and not exists(select 1 from notifications n where n.user_id = u and n.kind = 'approval' and n.title = t and n.read_at is null and n.created_at > now() - interval '1 day' and n.space = current_space()) $$;
create or replace function _deciders(ap uuid) returns uuid[] language sql stable security definer set search_path to 'public' as
$$ select case when ap is not null then array(select user_id from positions where id = ap) else array(select user_id from positions where user_id is not null and (role = 'group_strategy' or group_access) and status <> 'Archived') end $$;

/* Writes an approved change. Months before the start month stay as they were, unless a mistake is being corrected. */
create or replace function _apply_change(c plan_changes) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare a activity_plan_lines; x jsonb := c.after; ms numeric[]; nid uuid := c.target_id; k jsonb; kr key_results; q int; q0 int := (coalesce(c.from_month, 1) + 2) / 3; past boolean := coalesce(c.reason, '') <> 'correction'; p positions;
begin
  if c.kind like 'activity%' and c.kind <> 'activity_add' then select * into a from activity_plan_lines where id = c.target_id and space = c.space for update; if a.id is null then raise exception 'This activity is no longer in the plan'; end if; end if;
  if c.kind in ('activity_add', 'activity_edit') then
    select array_agg(case when a.id is not null and past and i < coalesce(c.from_month, 1) then coalesce(a.monthly[i], 0) else coalesce((x->'monthly'->>(i - 1))::numeric, 0) end order by i) into ms from generate_series(1, 12) i; end if;
  if c.kind = 'activity_add' then select * into p from positions where id = c.position_id;
    insert into activity_plan_lines(name, key_result_id, owner_position_id, responsible, org_unit_id, unit_id, uom, target_logic, monthly, annual_target, plan_name, fiscal_year, source, actual_monthly, space)
      values (x->>'name', (x->>'key_result_id')::uuid, p.id, p.holder_name, p.org_unit_id, p.unit_id, x->>'uom', x->>'target_logic', ms, (x->>'annual_target')::numeric, x->>'plan_name', c.fiscal_year, 'app', array_fill(null::numeric, array[12]), c.space) returning id into nid;
  elsif c.kind = 'activity_edit' then
    update activity_plan_lines set name = x->>'name', key_result_id = (x->>'key_result_id')::uuid, uom = x->>'uom', target_logic = x->>'target_logic', monthly = ms, annual_target = (x->>'annual_target')::numeric, plan_name = x->>'plan_name' where id = a.id;
  elsif c.kind = 'activity_drop' then
    if exists(select 1 from generate_series(1, 12) i where coalesce(a.actual_monthly[i], 0) <> 0 or (i < coalesce(c.from_month, 1) and coalesce(a.monthly[i], 0) <> 0)) then
      update activity_plan_lines set monthly = (select array_agg(case when i < coalesce(c.from_month, 1) then coalesce(a.monthly[i], 0) else 0 end order by i) from generate_series(1, 12) i),
        annual_target = case when a.target_logic = 'sum' then (select sum(coalesce(a.monthly[i], 0)) from generate_series(1, 12) i where i < coalesce(c.from_month, 1)) else a.annual_target end where id = a.id;
    else delete from activity_plan_lines where id = a.id; end if;
  elsif c.kind = 'okr_edit' then
    if not exists(select 1 from objectives where id = c.target_id and space = c.space) then raise exception 'This objective is no longer there'; end if;
    if length(trim(coalesce(x->>'text', ''))) > 2 then update objectives set text = trim(x->>'text') where id = c.target_id; end if;
    for k in select * from jsonb_array_elements(coalesce(x->'krs', '[]')) loop
      if k->>'id' is null then
        insert into key_results(objective_id, title, uom, aggregation, direction, kr_type, lower_is_better, year_target, target_mode, weight, measure, owner_position_id, sort, space)
          values (c.target_id, trim(k->>'title'), k->>'uom', coalesce(k->>'aggregation', 'latest'), 'increase', case when k->>'aggregation' = 'sum' then 'cumulative' else 'level' end, false, (k->>'year_target')::numeric, 'quarterly', (k->>'weight')::numeric, 'manual', c.position_id, 99, c.space) returning * into kr;
      else select * into kr from key_results where id = (k->>'id')::uuid and objective_id = c.target_id; continue when kr.id is null;
        update key_results set title = coalesce(nullif(trim(k->>'title'), ''), title), weight = coalesce((k->>'weight')::numeric, weight), state = case when k->>'state' in ('active', 'dropped') then k->>'state' else state end,
          state_reason = case when k->>'state' is distinct from kr.state then coalesce(c.note, c.reason) else state_reason end, state_at = case when k->>'state' is distinct from kr.state then now() else state_at end,
          year_target = case when measure = 'manual' and k ? 'quarters' then (k->>'year_target')::numeric else year_target end, target_mode = case when measure = 'manual' and k ? 'quarters' then 'quarterly' else target_mode end where id = kr.id; end if;
      if kr.measure = 'manual' and k ? 'quarters' then for q in 1..4 loop
        if past and q < q0 and exists(select 1 from kr_targets where kr_id = kr.id and quarter = q) then continue; end if;
        delete from kr_targets where kr_id = kr.id and quarter = q; if (k->'quarters'->>(q - 1)) is not null then insert into kr_targets(kr_id, quarter, target, space) values (kr.id, q, (k->'quarters'->>(q - 1))::numeric, c.space); end if; end loop; end if;
    end loop; end if;
  return nid; end $$;

/* Ask for changes to one's own plan. All items of one call are one request. */
create or replace function request_change(items jsonb, p_reason text default null, p_note text default null, p_from int default null, p_replaces uuid default null) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare i jsonb; x jsonb; a activity_plan_lines; ob objectives; p positions; b uuid := gen_random_uuid(); sp text := current_space(); ap uuid; ow uuid; bf jsonb; n int := 0; t text; kd text; old plan_changes; tg uuid; ids uuid[] := '{}'; ttl text; who text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not public.flow_on() then raise exception 'Approvals are switched off'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 or jsonb_array_length(items) > 400 then raise exception 'Nothing to send'; end if;
  if p_replaces is not null then select * into old from plan_changes where id = p_replaces and status in ('Returned', 'Pending') and is_my_position(position_id) and space = sp; end if;
  for i in select * from jsonb_array_elements(items) loop
    kd := i->>'kind'; x := i->'after'; tg := (i->>'target')::uuid; bf := null; a := null; ob := null;
    if kd = 'activity_add' then ow := (x->>'owner_position_id')::uuid; ttl := x->>'name';
    elsif kd in ('activity_edit', 'activity_drop') then select * into a from activity_plan_lines where id = tg and space = sp; if a.id is null then raise exception 'Activity not found'; end if; ow := a.owner_position_id; ttl := a.name;
      bf := jsonb_build_object('name', a.name, 'key_result_id', a.key_result_id, 'uom', a.uom, 'target_logic', a.target_logic, 'monthly', to_jsonb(a.monthly), 'annual_target', a.annual_target, 'plan_name', a.plan_name);
    elsif kd = 'okr_edit' then select * into ob from objectives where id = tg and space = sp; if ob.id is null then raise exception 'Objective not found'; end if; ow := ob.owner_position_id; ttl := ob.text;
      select jsonb_build_object('text', ob.text, 'krs', coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'title', k.title, 'uom', k.uom, 'weight', k.weight, 'state', k.state, 'year_target', k.year_target) order by k.sort), '[]')) into bf from key_results k where k.objective_id = tg and k.retired_at is null;
    else raise exception 'Unknown change'; end if;
    if not public.is_my_position(ow) then raise exception 'You can ask for changes to your own plan only'; end if;
    if kd in ('activity_add', 'activity_edit') then
      if length(trim(coalesce(x->>'name', ''))) < 2 then raise exception 'Write what the activity is'; end if;
      if jsonb_array_length(coalesce(x->'monthly', '[]')) <> 12 or not exists(select 1 from jsonb_array_elements_text(x->'monthly') m where m::numeric > 0) then raise exception '“%”: plan at least one month', x->>'name'; end if;
      if coalesce(x->>'target_logic', '') not in ('sum', 'average', 'last', 'last_regressive') then raise exception 'Choose how the year adds up'; end if;
      if x->>'key_result_id' is not null and not exists(select 1 from key_results k join objectives oo on oo.id = k.objective_id join positions pp on pp.id = ow where k.id = (x->>'key_result_id')::uuid and k.space = sp and oo.unit_id = pp.unit_id) then raise exception 'That key result is not in your unit'; end if; end if;
    if kd <> 'activity_add' then if coalesce(trim(p_reason), '') = '' then raise exception 'Say why the plan changes'; end if;
      update plan_changes set status = 'Withdrawn', decided_at = now(), decision = 'Replaced by a newer request' where target_id = tg and kind in ('activity_edit', 'activity_drop', 'okr_edit') and status in ('Pending', 'Returned'); end if;
    select * into p from positions where id = ow; ap := public.approver_of(ow);
    insert into plan_changes(batch, kind, unit_id, org_unit_id, position_id, person, target_id, title, before, after, from_month, reason, note, approver_id, created_by, talk, trail)
      values (b, kd, p.unit_id, p.org_unit_id, ow, p.holder_name, tg, left(ttl, 300), bf, x, p_from, p_reason, nullif(trim(p_note), ''), ap, auth.uid(), coalesce(old.talk, '[]'), coalesce(old.trail, '[]')) returning array_append(ids, id) into ids; n := n + 1;
  end loop;
  if old.id is not null then update plan_changes set status = 'Withdrawn', decided_at = now(), decision = 'Replaced by a newer request' where id = old.id and status <> 'Withdrawn'; end if;
  who := public._my_name(); t := who || case when kd = 'okr_edit' then ' asks to change an objective' when n = 1 and kd = 'activity_add' then ' sent an activity for approval' when kd = 'activity_add' then ' sent ' || n || ' activities for approval' else ' asks to change an activity' end;
  perform _tell(_deciders(ap), t, ttl, '/inbox');
  return jsonb_build_object('count', n, 'approver', (select holder_name from positions where id = ap)); end $$;

/* Approve or return. With a second step switched on, a plan change goes on to the unit's planning head. */
create or replace function decide_change(ids uuid[], ok boolean, p_note text default null) returns int language plpgsql security definer set search_path to 'public' as $$
declare c plan_changes; n int := 0; nt text := nullif(trim(p_note), ''); nid uuid; ph uuid; tr jsonb; lost text; ow uuid[] := '{}'; first text; a activity_plan_lines;
begin
  if not ok and nt is null then raise exception 'Write a short note so they know what to change'; end if;
  for c in select * from plan_changes where id = any(ids) and space = current_space() order by created_at for update loop
    if c.status <> 'Pending' then continue; end if; if not public.can_decide(c) then raise exception 'You cannot decide this one'; end if;
    tr := c.trail || jsonb_build_object('by', _my_name(), 'uid', auth.uid(), 'at', now(), 'ok', ok, 'note', nt, 'for', case when not public.is_my_position(c.approver_id) then (select holder_name from positions where id = c.approver_id) end);
    if ok and c.kind <> 'result' and c.step = 1 and coalesce((select (value->>'second')::boolean from app_settings where key = 'approval_flow'), false) and not public.is_group_admin() then
      select id into ph from positions where unit_id = c.unit_id and role = 'planning_head' and user_id is not null and user_id <> auth.uid() and status <> 'Archived' and id <> c.position_id limit 1;
      if ph is not null then update plan_changes set step = 2, approver_id = ph, trail = tr where id = c.id; perform _tell(_deciders(ph), 'Second approval: ' || (select holder_name from positions where id = c.position_id), c.title, '/inbox'); n := n + 1; continue; end if; end if;
    nid := c.target_id;
    if c.kind = 'result' then
      select * into a from activity_plan_lines where id = c.target_id;
      if ok and a.actual_monthly[c.month] is distinct from (c.after->>'v')::numeric and coalesce(c.after->>'held', '') = 'true' then perform _set_actual(c.target_id, c.month, (c.after->>'v')::numeric);
      elsif not ok and coalesce(c.after->>'held', '') <> 'true' and a.actual_monthly[c.month] is not distinct from (c.after->>'v')::numeric then perform _set_actual(c.target_id, c.month, (c.before->>'v')::numeric); end if;
    elsif ok then nid := _apply_change(c); end if;
    update plan_changes set status = case when ok then 'Approved' else 'Returned' end, decided_by = auth.uid(), decided_at = now(), decision = nt, trail = tr, target_id = coalesce(nid, target_id) where id = c.id;
    n := n + 1; ow := array_append(ow, c.position_id); first := coalesce(first, c.title); end loop;
  if n > 0 then perform _tell(array(select user_id from positions where id = any(ow)), case when ok then 'Approved by ' else 'Returned by ' end || _my_name() || case when n > 1 then ': ' || n || ' items' else '' end, coalesce(nt, first), '/inbox'); end if;
  return n; end $$;
create or replace function withdraw_change(cid uuid) returns void language plpgsql security definer set search_path to 'public' as $$
declare c plan_changes; begin
  select * into c from plan_changes where id = cid and space = current_space() for update; if c.id is null or not public.is_my_position(c.position_id) or c.status not in ('Pending', 'Returned') then raise exception 'This can no longer be taken back'; end if;
  if c.kind = 'result' and c.status = 'Pending' and coalesce(c.after->>'held', '') <> 'true' then perform _set_actual(c.target_id, c.month, (c.before->>'v')::numeric); end if;
  update plan_changes set status = 'Withdrawn', decided_at = now() where id = cid; end $$;
create or replace function say_change(cid uuid, p_text text) returns void language plpgsql security definer set search_path to 'public' as $$
declare c plan_changes; begin
  select * into c from plan_changes where id = cid and space = current_space() for update; if c.id is null or not (public.is_my_position(c.position_id) or public.can_decide(c)) then raise exception 'Not yours to discuss'; end if;
  if length(trim(coalesce(p_text, ''))) = 0 then return; end if;
  update plan_changes set talk = talk || jsonb_build_object('by', _my_name(), 'uid', auth.uid(), 'at', now(), 'text', left(trim(p_text), 1000)) where id = cid;
  perform _tell(case when public.is_my_position(c.position_id) then _deciders(c.approver_id) else array(select user_id from positions where id = c.position_id) end, _my_name() || ' wrote about: ' || left(c.title, 80), left(trim(p_text), 200), '/inbox'); end $$;
create or replace function my_approver() returns text language sql stable security definer set search_path to 'public' as
$$ select coalesce((select holder_name from positions where id = public.approver_of((select id from positions where user_id = auth.uid() and status <> 'Archived' order by _head_rank(role) limit 1))), 'Group Strategy') $$;

-- 4. Progress updates ----------------------------------------------------------------------------------------------------------
create or replace function _set_actual(aid uuid, m int, v numeric) returns void language sql security definer set search_path to 'public' as $$
  update activity_plan_lines set actual_monthly = (select array_agg(case when i = m then v else (coalesce(actual_monthly, array_fill(null::numeric, array[12])))[i] end order by i) from generate_series(1, 12) i), synced_at = now() where id = aid $$;
create or replace function record_activity_actual(aid uuid, m integer, v numeric) returns void language plpgsql security definer set search_path to 'public' as $$
declare a activity_plan_lines; own uuid; c plan_changes; p positions; cur numeric; held boolean; bf numeric; ap uuid; pend int;
begin
  select * into a from activity_plan_lines where id = aid and space = public.current_space() for update;
  if a.id is null then raise exception 'Activity not found'; end if;
  if m < 1 or m > 12 then raise exception 'Month must be 1 to 12'; end if;
  own := coalesce((select (x->>'pos')::uuid from jsonb_array_elements(a.past_owners) x where (x->>'until')::int >= m order by (x->>'until')::int limit 1), a.owner_position_id);
  if not (public.is_my_position(own) or public.can_plan_unit(a.unit_id)) then raise exception 'Only the person who had this activity that month, or a planner of the unit, can record its achievement'; end if;
  cur := a.actual_monthly[m]; select * into c from plan_changes where kind = 'result' and target_id = aid and month = m and status = 'Pending' and space = a.space for update;
  if not public.flow_on('results') or not public.is_my_position(own) then
    perform _set_actual(aid, m, v);
    if c.id is not null then update plan_changes set status = 'Approved', after = jsonb_build_object('v', v), decided_by = auth.uid(), decided_at = now(), decision = 'Recorded by ' || _my_name() where id = c.id; end if; return; end if;
  held := coalesce((select value->>'counts' from app_settings where key = 'approval_flow'), 'now') = 'approved';
  bf := case when c.id is not null then (c.before->>'v')::numeric else cur end;
  if c.id is null and v is not distinct from cur then return; end if;
  if not held then perform _set_actual(aid, m, v); end if;
  if v is not distinct from bf then update plan_changes set status = 'Withdrawn', decided_at = now() where id = c.id; return; end if;
  select * into p from positions where id = own; ap := public.approver_of(own);
  if c.id is not null then update plan_changes set after = jsonb_build_object('v', v, 'held', held, 'plan', a.monthly[m], 'uom', a.uom), approver_id = ap, created_by = auth.uid(), created_at = now() where id = c.id;
  else insert into plan_changes(kind, unit_id, org_unit_id, position_id, person, target_id, month, title, before, after, approver_id, created_by) values ('result', p.unit_id, p.org_unit_id, own, p.holder_name, aid, m, left(a.name, 300), jsonb_build_object('v', cur), jsonb_build_object('v', v, 'held', held, 'plan', a.monthly[m], 'uom', a.uom), ap, auth.uid()); end if;
  perform _tell(_deciders(ap), coalesce(p.holder_name, 'Someone') || ' recorded results to approve', null, '/inbox'); end $$;

-- 5. The database keeps to the chain too: one's own plan changes only through a request -------------------------------------------
drop policy if exists activity_plan_lines_i on activity_plan_lines; drop policy if exists activity_plan_lines_u on activity_plan_lines; drop policy if exists activity_plan_lines_d on activity_plan_lines;
create policy activity_plan_lines_i on activity_plan_lines for insert to authenticated with check ((can_plan_unit(unit_id) or (is_my_position(owner_position_id) and can_see_unit(unit_id))) and (is_group_admin() or not is_my_position(owner_position_id) or not flow_on('plan')));
create policy activity_plan_lines_u on activity_plan_lines for update to authenticated using ((can_plan_unit(unit_id) or is_my_position(owner_position_id)) and (is_group_admin() or not is_my_position(owner_position_id) or not flow_on('plan')))
  with check ((can_plan_unit(unit_id) or (is_my_position(owner_position_id) and can_see_unit(unit_id))) and (is_group_admin() or not is_my_position(owner_position_id) or not flow_on('plan')));
create policy activity_plan_lines_d on activity_plan_lines for delete to authenticated using ((can_plan_unit(unit_id) or is_my_position(owner_position_id)) and (is_group_admin() or not is_my_position(owner_position_id) or not flow_on('plan')));
create or replace function _no_self_approval() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin if new.status = 'Approved' and old.status in ('Submitted', 'Returned', 'Draft') and public.flow_on('okr') and public.is_my_position(new.owner_position_id) and not public.is_group_admin() then raise exception 'Someone else has to approve your own objective'; end if; return new; end $$;
drop trigger if exists objectives_no_self_approval on objectives; create trigger objectives_no_self_approval before update of status on objectives for each row execute function _no_self_approval();

do $$ declare f text; begin
  foreach f in array array['_placed()', '_apply_change(plan_changes)', '_tell(uuid[],text,text,text)', '_deciders(uuid)', '_set_actual(uuid,integer,numeric)', '_my_name()', '_no_self_approval()'] loop execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  foreach f in array array['set_group_access(uuid,boolean)', 'ask_department(text)', 'settle_department(uuid,text,text,uuid)', 'request_change(jsonb,text,text,integer,uuid)', 'decide_change(uuid[],boolean,text)', 'withdraw_change(uuid)', 'say_change(uuid,text)', 'my_approver()', 'approver_of(uuid)', 'can_decide(plan_changes)', 'flow_on(text)', 'record_activity_actual(uuid,integer,numeric)'] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop; end $$;
notify pgrst, 'reload schema';
