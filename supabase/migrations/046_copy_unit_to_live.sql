-- 046: a unit head copies their unit's strategy links, OKRs, key results and activity plan from Demo into Live with one call.
-- Additive. Ids in Live are derived from the Demo id (live_id), so pressing again only adds what is missing and never overwrites Live data.
create or replace function public.live_id(u uuid) returns uuid language sql immutable as $$
  select (substr(h,1,8)||'-'||substr(h,9,4)||'-5'||substr(h,14,3)||'-8'||substr(h,18,3)||'-'||substr(h,21,12))::uuid from (select md5(u::text||':live') h) x $$;

create or replace function public.copy_unit_to_live(unit uuid, below boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare allowed uuid[]; n_p int; n_g int; n_o int; n_k int; n_a int; n_t int;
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

  insert into import_log(source, rows_read, rows_created, note) values ('copy-unit-to-live', n_o + n_k + n_a, n_o + n_k + n_a, unit::text);
  return jsonb_build_object('pillars', n_p, 'goals', n_g, 'objectives', n_o, 'key_results', n_k, 'activities', n_a);
end $f$;
revoke execute on function public.copy_unit_to_live(uuid, boolean) from anon, public;
grant execute on function public.copy_unit_to_live(uuid, boolean) to authenticated;
