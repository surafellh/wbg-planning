-- 050: who can see whom, and whose changes.
--  1. People directory: people of my own unit, group leadership, and the owners of work in my unit (not everyone).
--  2. Activity lines: unit heads / planning heads / finance see the whole unit; department and division heads see their organisation
--     and below; team members see their own. Other lines still count in scores through activity_lines_scoring() (no names, owners or budgets).
--  3. Audit log and undo: scoped to the unit; changes to positions (access) can never be undone from there.

create or replace function public.my_unit_ids() returns uuid[] language sql stable security definer set search_path = public as $f$
  select coalesce(array_agg(distinct unit_id), '{}') from positions where user_id = auth.uid() and unit_id is not null $f$;

create or replace function public.my_lead_org_ids() returns uuid[] language sql stable security definer set search_path = public as $f$
  with recursive t as (
    select o.id from org_units o join positions p on p.org_unit_id = o.id where p.user_id = auth.uid() and p.role in ('dept_head','div_head')
    union
    select c.id from org_units c join t on c.parent_id = t.id)
  select coalesce(array_agg(id), '{}') from t $f$;

create or replace function public.my_visible_position_ids() returns uuid[] language sql stable security definer set search_path = public as $f$
  with mu as (select unnest(public.my_unit_ids()) u)
  select coalesce(array_agg(distinct x), '{}') from (
    select id x from positions where unit_id in (select u from mu)
    union select owner_position_id from objectives where unit_id in (select u from mu) and owner_position_id is not null
    union select k.owner_position_id from key_results k join objectives o on o.id = k.objective_id where o.unit_id in (select u from mu) and k.owner_position_id is not null
    union select owner_position_id from activity_plan_lines where unit_id in (select u from mu) and owner_position_id is not null
  ) s $f$;

-- 1. directory
drop policy if exists positions_r on public.positions;
create policy positions_r on public.positions for select to authenticated using (
  user_id = auth.uid()
  or (select public.sees_all())
  or role in ('super_admin','group_strategy','executive')
  or id in (select unnest(public.my_visible_position_ids())));
drop policy if exists profiles_r on public.profiles;
create policy profiles_r on public.profiles for select to authenticated using (
  id = auth.uid() or (select public.sees_all()) or exists (select 1 from public.positions p where p.user_id = profiles.id));

-- 2. activity lines
drop policy if exists activity_plan_lines_r on public.activity_plan_lines;
drop policy if exists activity_plan_lines_w on public.activity_plan_lines;
create policy activity_plan_lines_r on public.activity_plan_lines for select to authenticated using (
  (select public.sees_all())
  or exists (select 1 from public.positions p where p.user_id = auth.uid() and p.unit_id = activity_plan_lines.unit_id
             and (p.role in ('unit_head','planning_head','finance') or p.id = activity_plan_lines.owner_position_id))
  or (org_unit_id is not null and org_unit_id in (select unnest(public.my_lead_org_ids()))));
create policy activity_plan_lines_i on public.activity_plan_lines for insert to authenticated with check (public.can_plan_unit(unit_id));
create policy activity_plan_lines_u on public.activity_plan_lines for update to authenticated using (public.can_plan_unit(unit_id)) with check (public.can_plan_unit(unit_id));
create policy activity_plan_lines_d on public.activity_plan_lines for delete to authenticated using (public.can_plan_unit(unit_id));

create or replace function public.activity_lines_scoring() returns setof public.activity_plan_lines language sql stable security definer set search_path = public as $f$
  select a.id, a.unit_id, a.fiscal_year, null::text, 'Activity (details not shared)'::text, null::text, a.uom, a.target_logic, a.monthly, a.monthly_text, a.annual_target, null::numeric,
         a.key_result_id, a.source, a.sort, a.space, a.erp_activity_id, a.org_unit_id, null::uuid, null::text, null::text, a.actual_monthly, a.synced_at
  from activity_plan_lines a
  where not public.sees_all() and a.space = public.current_space() and public.can_see_unit(a.unit_id)
    and not exists (select 1 from positions o where o.id = a.owner_position_id and o.okr_excluded) $f$;
revoke execute on function public.activity_lines_scoring() from public, anon;
grant execute on function public.activity_lines_scoring() to authenticated;
revoke execute on function public.my_unit_ids(), public.my_lead_org_ids(), public.my_visible_position_ids() from public, anon;
grant execute on function public.my_unit_ids(), public.my_lead_org_ids(), public.my_visible_position_ids() to authenticated;

-- 3. audit log and undo
alter table public.audit_log add column if not exists unit_id uuid;
create or replace function public.row_unit(tbl text, r jsonb) returns uuid language plpgsql stable security definer set search_path = public as $f$
declare u uuid;
begin
  if r is null then return null; end if;
  if nullif(r->>'unit_id','') is not null then return (r->>'unit_id')::uuid; end if;
  if tbl = 'key_results' and nullif(r->>'objective_id','') is not null then select unit_id into u from objectives where id = (r->>'objective_id')::uuid; return u; end if;
  if nullif(r->>'position_id','') is not null then select unit_id into u from positions where id = (r->>'position_id')::uuid; return u; end if;
  return null;
end $f$;
revoke execute on function public.row_unit(text, jsonb) from public, anon;
grant execute on function public.row_unit(text, jsonb) to authenticated;
create or replace function public.audit_set_unit() returns trigger language plpgsql security definer set search_path = public as $f$
begin new.unit_id := public.row_unit(new.table_name, coalesce(new.new_data, new.old_data)); return new; end $f$;
drop trigger if exists audit_log_unit on public.audit_log;
create trigger audit_log_unit before insert on public.audit_log for each row execute function public.audit_set_unit();
update public.audit_log set unit_id = public.row_unit(table_name, coalesce(new_data, old_data)) where unit_id is null;
create index if not exists audit_log_unit_at on public.audit_log (unit_id, at desc);

drop policy if exists audit_r on public.audit_log;
create policy audit_r on public.audit_log for select to authenticated using (
  public.is_group_admin()
  or (table_name not in ('positions','org_units','profiles') and unit_id is not null
      and exists (select 1 from public.positions p where p.user_id = auth.uid() and p.unit_id = audit_log.unit_id and p.role in ('unit_head','planning_head'))));

create or replace function public.restore_row(tbl text, r jsonb) returns text language plpgsql set search_path to 'public' as $f$
declare cols text; cur jsonb; u_new uuid; u_old uuid; ok boolean;
begin
  if tbl in ('positions','org_units') then raise exception 'Access and organisation changes cannot be undone here - use People & access'; end if;
  if tbl not in ('group_pillars','group_goals','unit_pillars','unit_goals','objectives','key_results','projects','plan_lines','rescopes','scorecards','deliverables','activities','pmo_projects','need_schedule','strategy_statements','check_ins','kpis') then raise exception 'Table % cannot be restored', tbl; end if;
  if r ? 'id' then execute format('select to_jsonb(t) from %I t where id = ($1->>''id'')::uuid', tbl) into cur using r; end if;
  if not public.is_group_admin() then
    u_new := public.row_unit(tbl, r); u_old := public.row_unit(tbl, cur);
    if u_new is null or (cur is not null and u_old is distinct from u_new) then raise exception 'You can only undo changes inside your own unit'; end if;
    select exists (select 1 from positions where user_id = auth.uid() and unit_id = u_new and role in ('unit_head','planning_head')) into ok;
    if not ok then raise exception 'Only a unit head or planning head can undo changes in their unit'; end if;
  end if;
  select string_agg(quote_ident(c.column_name), ',') into cols from information_schema.columns c where c.table_schema = 'public' and c.table_name = tbl and r ? c.column_name;
  if cur is not null then
    execute format('update %I t set (%s) = (select %s from jsonb_populate_record(null::%I, $1)) where t.id = ($1->>''id'')::uuid', tbl, cols, cols, tbl) using r;
    return 'updated';
  end if;
  execute format('insert into %I (%s) select %s from jsonb_populate_record(null::%I, $1)', tbl, cols, cols, tbl) using r;
  return 'inserted';
end $f$;
