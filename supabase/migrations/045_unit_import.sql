-- 045: a unit head can load their own unit's ERP export rows (OKRs, key results, activities) without being a Group admin.
-- Additive: one new function. import_rows (Group admins, whole organisation) is unchanged.
-- Safety: the caller must be a Group admin or the unit head / planning head of that unit; every row must belong to that unit
-- (and, unless "below" is on, to the unit's own level, not its departments); rows are in the caller's current space; existing rows of
-- another unit are never overwritten.
create or replace function public.import_unit_rows(tbl text, rows jsonb, unit uuid, below boolean default false) returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare n int; cols text; sets text; cond text; allowed uuid[]; sp text := public.current_space();
begin
  if not (public.is_group_admin() or exists(select 1 from positions where user_id = auth.uid() and unit_id = unit and role in ('unit_head','planning_head'))) then
    raise exception 'Only the unit head, the planning head or a Group admin can load this unit'; end if;
  if tbl not in ('org_units','positions','objectives','key_results','activity_plan_lines') then raise exception 'Table % cannot be loaded here', tbl; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) = 0 then return 0; end if;
  if exists(select 1 from jsonb_array_elements(rows) x where coalesce(x->>'space', sp) <> sp) then raise exception 'Rows are for another space'; end if;
  select array_agg(id) into allowed from org_units where id = unit or (below and unit_id = unit);
  if tbl = 'org_units' then
    if not below then raise exception 'Departments can only be loaded with "include departments below"'; end if;
    if exists(select 1 from jsonb_array_elements(rows) x where (x->>'unit_id')::uuid is distinct from unit) then raise exception 'A department is not of this unit'; end if;
  elsif tbl = 'positions' then
    if exists(select 1 from jsonb_array_elements(rows) x where (x->>'unit_id')::uuid is distinct from unit) then raise exception 'A person is not of this unit'; end if;
  elsif tbl in ('objectives','activity_plan_lines') then
    if exists(select 1 from jsonb_array_elements(rows) x where (x->>'unit_id')::uuid is distinct from unit
        or (x->>'org_unit_id')::uuid is null or not ((x->>'org_unit_id')::uuid = any(allowed))) then raise exception 'A row is outside this unit''s part'; end if;
  else
    if exists(select 1 from jsonb_array_elements(rows) x where not exists(select 1 from objectives o where o.id = (x->>'objective_id')::uuid and o.unit_id = unit and o.org_unit_id = any(allowed))) then
      raise exception 'A key result belongs to an objective outside this unit''s part'; end if;
  end if;
  select string_agg(quote_ident(k),',') into cols from (select distinct jsonb_object_keys(x) k from jsonb_array_elements(rows) x) s
    where exists(select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=tbl and c.column_name=s.k);
  if tbl in ('positions','org_units') then
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict (id) do nothing', tbl, cols, cols, tbl) using rows;
  else
    select string_agg(format('%1$I=coalesce(excluded.%1$I,t.%1$I)',c),',') into sets from unnest(string_to_array(replace(cols,'"',''),',')) c where c <> 'id';
    cond := case tbl when 'key_results' then 'exists(select 1 from public.objectives o where o.id = t.objective_id and o.unit_id = $2)' else 't.unit_id = $2' end;
    execute format('insert into public.%I as t (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict (id) do update set %s where %s', tbl, cols, cols, tbl, sets, cond) using rows, unit;
  end if;
  get diagnostics n = row_count;
  insert into import_log(source, rows_read, rows_created, note) values ('unit-import:' || tbl, jsonb_array_length(rows), n, unit::text);
  return n;
end $function$;
grant execute on function public.import_unit_rows(text, jsonb, uuid, boolean) to authenticated;
revoke execute on function public.import_unit_rows(text, jsonb, uuid, boolean) from anon;
