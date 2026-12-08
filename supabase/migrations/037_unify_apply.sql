-- Tools that build the unified organisation objectives from a reviewed grouping (one call per organisation).
-- The original ERP links of each person's objective are kept, so the grouping can be re-applied or undone.

alter table public.objectives add column if not exists erp_parent_objective_id uuid;
alter table public.objectives add column if not exists erp_level text;
alter table public.objectives add column if not exists erp_unit_goal_id uuid;
alter table public.objectives add column if not exists erp_original boolean default false;
update public.objectives set erp_parent_objective_id = parent_objective_id, erp_level = level, erp_unit_goal_id = unit_goal_id, erp_original = true
where erp_okr_id is not null and not erp_original;

-- objectives of an organisation, numbered the way the review listing numbers them
create or replace function public._uo_objs(org uuid) returns table(n int, id uuid) language sql stable as $$
  select (row_number() over (order by o.erp_okr_id, o.sort, o.id))::int, o.id from objectives o
  where o.space = 'demo' and o.org_unit_id = org and coalesce(o.status, '') <> 'Archived' and coalesce(o.state, 'active') = 'active'
    and coalesce(o.origin, '') <> 'unified'
$$;
create or replace function public._uo_krs(org uuid) returns table(code text, id uuid) language sql stable as $$
  select x.n || '.' || row_number() over (partition by x.n order by k.sort, k.id), k.id from public._uo_objs(org) x
  join key_results k on k.objective_id = x.id where coalesce(k.state, 'active') = 'active'
$$;

-- d = [{"t": objective text, "m": [member numbers], "k": [{"t": key result, "s": "sum"|"avg", "src": ["2.1", ...]}]}]
create or replace function public._uo_apply(org uuid, d jsonb) returns text language plpgsql as $$
declare
  ou record; owner uuid; i int; j int; uo jsonb; kr jsonb; oid uuid; kid uuid; srcs uuid[]; missing text := ''; used uuid[] := '{}'; r record;
begin
  select * into ou from org_units where id = org;
  -- undo an earlier grouping of this organisation
  update objectives o set parent_objective_id = o.erp_parent_objective_id, level = o.erp_level, unit_goal_id = o.erp_unit_goal_id
  where o.erp_original and o.space = 'demo' and o.parent_objective_id in (select id from objectives where space = 'demo' and org_unit_id = org and origin = 'unified');
  update objectives set parent_objective_id = null where space = 'demo' and parent_objective_id in (select id from objectives where space = 'demo' and org_unit_id = org and origin = 'unified');
  delete from objectives where space = 'demo' and org_unit_id = org and origin = 'unified';

  create temp table if not exists _m(n int, id uuid); truncate _m; insert into _m select * from public._uo_objs(org);
  create temp table if not exists _k(code text, id uuid); truncate _k; insert into _k select * from public._uo_krs(org);
  owner := coalesce((select p.id from positions p where p.org_unit_id = org and p.role in ('unit_head', 'dept_head', 'div_head') and coalesce(p.okr_excluded, false) = false order by p.sort limit 1),
                    (select o.owner_position_id from objectives o join _m on _m.id = o.id group by 1 order by count(*) desc limit 1));
  i := 0;
  for uo in select * from jsonb_array_elements(d) loop
    i := i + 1; oid := md5('demo-uo|' || org || '|' || i)::uuid;
    insert into objectives(id, unit_id, org_unit_id, fiscal_year, level, text, owner_position_id, status, sort, origin, space)
    values (oid, coalesce(ou.unit_id, org), org, '2026/27', ou.kind, uo->>'t', owner, 'Approved', i, 'unified', 'demo');
    update objectives o set parent_objective_id = oid, unit_goal_id = null, parent_kr_id = null, level = 'individual'
    from _m where _m.id = o.id and _m.n in (select (x)::int from jsonb_array_elements_text(uo->'m') x);
    j := 0;
    for kr in select * from jsonb_array_elements(coalesce(uo->'k', '[]')) loop
      j := j + 1; kid := md5('demo-uk|' || org || '|' || i || '|' || j)::uuid;
      select array_agg(_k.id) into srcs from _k where _k.code in (select x from jsonb_array_elements_text(kr->'src') x);
      if coalesce(array_length(srcs, 1), 0) <> jsonb_array_length(kr->'src') then missing := missing || ' bad-src:' || i || '.' || j; end if;
      used := used || coalesce(srcs, '{}');
      insert into key_results(id, objective_id, title, measure, rollup_method, rollup_of, erp_weight, weight, owner_position_id, kr_type, aggregation, direction, target_mode, state, sort, uom, space)
      select kid, oid, kr->>'t', 'rollup', case when kr->>'s' = 'sum' then 'sum' else 'average' end, srcs,
             (select sum(coalesce(erp_weight, weight, 0)) from key_results where id = any(srcs)), (select sum(coalesce(erp_weight, weight, 0)) from key_results where id = any(srcs)),
             owner, case when kr->>'s' = 'sum' then 'cumulative' else 'level' end, case when kr->>'s' = 'sum' then 'sum' else 'average' end, 'increase', 'annual', 'active', j,
             (select case when count(distinct coalesce(uom, '')) = 1 then max(uom) end from key_results where id = any(srcs)), 'demo';
    end loop;
  end loop;
  -- a member's key result not used above becomes an organisation key result of its own (same title)
  for r in select k.id, k.title, k.uom, coalesce(k.erp_weight, k.weight, 0) w, o.parent_objective_id uid
           from _k join key_results k on k.id = _k.id join objectives o on o.id = k.objective_id
           where not (k.id = any(used)) and o.parent_objective_id in (select id from objectives where org_unit_id = org and origin = 'unified') loop
    j := coalesce((select max(sort) from key_results where objective_id = r.uid), 0) + 1;
    insert into key_results(id, objective_id, title, measure, rollup_method, rollup_of, erp_weight, weight, owner_position_id, kr_type, aggregation, direction, target_mode, state, sort, uom, space)
    values (md5('demo-uk1|' || r.id)::uuid, r.uid, r.title, 'rollup', 'average', array[r.id], r.w, r.w, owner, 'level', 'average', 'increase', 'annual', 'active', j, r.uom, 'demo');
  end loop;
  for r in select _m.n from _m join objectives o on o.id = _m.id where o.parent_objective_id is null or o.parent_objective_id not in (select id from objectives where org_unit_id = org and origin = 'unified') loop
    missing := missing || ' unplaced:O' || r.n;
  end loop;
  return ou.name || ': ' || i || ' objectives, ' || (select count(*) from key_results k join objectives o on o.id = k.objective_id where o.org_unit_id = org and o.origin = 'unified') || ' key results' || missing;
end $$;
