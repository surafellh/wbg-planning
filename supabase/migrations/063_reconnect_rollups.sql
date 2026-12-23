-- 063: combined key results (measure 'rollup') get their team key results back in Live.
-- "Load my unit" (046) copied them with rollup_of = null, so unit and department key results had nothing to draw from and no
-- result reached the objectives, goals and pillars. This file fixes that function and adds the tools to repair what is already loaded.
-- Only key results whose list is EMPTY are ever filled; a list that has something in it is never touched. No targets, results or
-- activities are changed. Running this file changes no data by itself: see "Repair" at the end.

-- What each empty combined key result in Live should draw from. Read only.
--   'demo'  = the Live copies (live_id) of exactly the key results it draws from in Demo
--   'title' = only when Demo gives nothing: key results with the same title on the personal objectives directly under its objective
--   'none'  = nothing found; to be linked by hand
create or replace function public.rollup_link_preview(unit uuid default null)
returns table(kr_id uuid, unit_id uuid, title text, sources uuid[], how text)
language sql stable security definer set search_path = public as $$
  with r as (
    select k.id, k.title, k.objective_id, o.unit_id from key_results k join objectives o on o.id = k.objective_id
    where k.space = 'live' and o.space = 'live' and k.measure = 'rollup' and coalesce(cardinality(k.rollup_of), 0) = 0
      and k.retired_at is null and coalesce(o.status, '') <> 'Archived' and ($1 is null or o.unit_id = $1)
  ), demo as (
    select r.id, array_agg(distinct s.id) src from r
    join key_results d on d.space = 'demo' and d.measure = 'rollup' and public.live_id(d.id) = r.id
    cross join lateral unnest(d.rollup_of) x
    join key_results s on s.id = public.live_id(x) and s.space = 'live' and s.id <> r.id
    group by 1
  ), title as (
    select r.id, array_agg(distinct s.id) src from r
    join objectives c on c.parent_objective_id = r.objective_id and c.level = 'individual' and c.space = 'live' and coalesce(c.status, '') <> 'Archived'
    join key_results s on s.objective_id = c.id and s.space = 'live' and s.retired_at is null and s.measure <> 'rollup'
      and lower(regexp_replace(btrim(s.title), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(r.title), '\s+', ' ', 'g'))
    where not exists (select 1 from demo where demo.id = r.id)
    group by 1
  )
  select r.id, r.unit_id, r.title, coalesce(demo.src, title.src), case when demo.id is not null then 'demo' when title.id is not null then 'title' else 'none' end
  from r left join demo on demo.id = r.id left join title on title.id = r.id
$$;

-- Every link filled is written here, so it can be undone.
create table if not exists public.rollup_link_log (
  kr_id uuid not null, unit_id uuid, sources uuid[] not null, how text not null, done_at timestamptz not null default now(), done_by uuid default auth.uid());
alter table public.rollup_link_log enable row level security;
revoke all on public.rollup_link_log from anon, authenticated;

-- Fills the empty lists found by the preview. Returns how many were filled.
create or replace function public.apply_rollup_links(unit uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with p as (select * from public.rollup_link_preview($1) where sources is not null),
  u as (update key_results k set rollup_of = p.sources from p where k.id = p.kr_id and coalesce(cardinality(k.rollup_of), 0) = 0 returning k.id)
  insert into rollup_link_log(kr_id, unit_id, sources, how) select p.kr_id, p.unit_id, p.sources, p.how from p join u on u.id = p.kr_id;
  get diagnostics n = row_count; return n;
end $$;
-- Not callable from the app: only from "Load my unit" (which checks who is asking) and the SQL editor.
revoke execute on function public.rollup_link_preview(uuid), public.apply_rollup_links(uuid) from public, anon, authenticated;

-- "Load my unit", unchanged except that it now fills the links at the end.
create or replace function public.copy_unit_to_live(unit uuid, below boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare allowed uuid[]; n_p int; n_g int; n_o int; n_k int; n_a int; n_l int;
begin
  if public.current_space() <> 'live' then raise exception 'Switch to Live first'; end if;
  if not (public.is_group_admin() or exists(select 1 from positions where user_id = auth.uid() and unit_id = unit and role in ('unit_head','planning_head'))) then
    raise exception 'Only the unit head, the planning head or a Group admin can load this unit'; end if;
  select array_agg(id) into allowed from org_units where id = unit or (below and unit_id = unit);

  insert into unit_pillars select (jsonb_populate_record(null::unit_pillars, to_jsonb(p) || jsonb_build_object('id', live_id(p.id), 'space', 'live'))).*
    from unit_pillars p where p.space = 'demo' and p.unit_id = unit on conflict (id) do nothing;
  get diagnostics n_p = row_count;
  insert into unit_goals select (jsonb_populate_record(null::unit_goals, to_jsonb(g) || jsonb_build_object('id', live_id(g.id), 'space', 'live', 'pillar_id', live_id(g.pillar_id)))).*
    from unit_goals g where g.space = 'demo' and g.unit_id = unit on conflict (id) do nothing;
  get diagnostics n_g = row_count;

  insert into objectives select (jsonb_populate_record(null::objectives, to_jsonb(o) || jsonb_build_object(
      'id', live_id(o.id), 'space', 'live', 'library_id', null, 'parent_kr_id', null,
      'unit_goal_id', case when exists(select 1 from unit_goals ug where ug.id = live_id(o.unit_goal_id)) then live_id(o.unit_goal_id) end,
      'parent_objective_id', case when o.parent_objective_id is not null and (
          exists(select 1 from objectives p where p.id = o.parent_objective_id and p.space = 'demo' and p.unit_id = unit and p.org_unit_id = any(allowed) and p.status <> 'Archived')
          or exists(select 1 from objectives l where l.id = live_id(o.parent_objective_id))) then live_id(o.parent_objective_id) end))).*
    from objectives o where o.space = 'demo' and o.unit_id = unit and o.org_unit_id = any(allowed) and o.status <> 'Archived'
    on conflict (id) do nothing;
  get diagnostics n_o = row_count;

  insert into key_results select (jsonb_populate_record(null::key_results, to_jsonb(k) || jsonb_build_object(
      'id', live_id(k.id), 'space', 'live', 'objective_id', live_id(k.objective_id), 'library_id', null, 'rollup_of', null))).*
    from key_results k join objectives o on o.id = k.objective_id
    where k.space = 'demo' and o.space = 'demo' and o.unit_id = unit and o.org_unit_id = any(allowed) and o.status <> 'Archived'
    on conflict (id) do nothing;
  get diagnostics n_k = row_count;

  update objectives lo set parent_kr_id = live_id(d.parent_kr_id) from objectives d
    where lo.id = live_id(d.id) and lo.space = 'live' and lo.parent_kr_id is null and d.space = 'demo' and d.unit_id = unit and d.parent_kr_id is not null
      and exists(select 1 from key_results kk where kk.id = live_id(d.parent_kr_id));

  insert into kr_targets select (jsonb_populate_record(null::kr_targets, to_jsonb(t) || jsonb_build_object('kr_id', live_id(t.kr_id), 'space', 'live'))).*
    from kr_targets t where t.space = 'demo' and exists(select 1 from key_results k where k.id = live_id(t.kr_id)) and t.kr_id in (select kd.id from key_results kd join objectives od on od.id = kd.objective_id where od.unit_id = unit and od.org_unit_id = any(allowed))
    on conflict do nothing;
  insert into kr_month_targets select (jsonb_populate_record(null::kr_month_targets, to_jsonb(t) || jsonb_build_object('kr_id', live_id(t.kr_id), 'space', 'live'))).*
    from kr_month_targets t where t.space = 'demo' and exists(select 1 from key_results k where k.id = live_id(t.kr_id)) and t.kr_id in (select kd.id from key_results kd join objectives od on od.id = kd.objective_id where od.unit_id = unit and od.org_unit_id = any(allowed))
    on conflict do nothing;
  insert into kr_plan_links select (jsonb_populate_record(null::kr_plan_links, to_jsonb(t) || jsonb_build_object('kr_id', live_id(t.kr_id), 'space', 'live'))).*
    from kr_plan_links t where t.space = 'demo' and exists(select 1 from key_results k where k.id = live_id(t.kr_id)) and t.kr_id in (select kd.id from key_results kd join objectives od on od.id = kd.objective_id where od.unit_id = unit and od.org_unit_id = any(allowed))
    on conflict do nothing;

  insert into activity_plan_lines select (jsonb_populate_record(null::activity_plan_lines, to_jsonb(a) || jsonb_build_object(
      'id', live_id(a.id), 'space', 'live',
      'key_result_id', case when exists(select 1 from key_results k where k.id = live_id(a.key_result_id)) then live_id(a.key_result_id) end))).*
    from activity_plan_lines a where a.space = 'demo' and a.unit_id = unit and a.org_unit_id = any(allowed)
    on conflict (id) do nothing;
  get diagnostics n_a = row_count;

  -- the unit's combined key results draw from the Live copies of the same team key results as in Demo
  n_l := public.apply_rollup_links(unit);

  insert into import_log(source, rows_read, rows_created, note) values ('copy-unit-to-live', n_o + n_k + n_a, n_o + n_k + n_a, unit::text);
  return jsonb_build_object('pillars', n_p, 'goals', n_g, 'objectives', n_o, 'key_results', n_k, 'activities', n_a, 'links', n_l);
end $f$;
revoke execute on function public.copy_unit_to_live(uuid, boolean) from anon, public;
grant execute on function public.copy_unit_to_live(uuid, boolean) to authenticated;

-- Repair of what is already in Live (run by hand, in this order):
--   1. look:   select coalesce(u.name, 'ALL UNITS') unit, count(*) filter (where how = 'demo') from_demo, count(*) filter (where how = 'title') from_title,
--                     count(*) filter (where how = 'none') not_found from public.rollup_link_preview() p left join public.org_units u on u.id = p.unit_id group by rollup(u.name) order by 1;
--   2. repair: select public.apply_rollup_links();
--   undo:      update public.key_results k set rollup_of = null from public.rollup_link_log l where l.kr_id = k.id and k.rollup_of = l.sources;
