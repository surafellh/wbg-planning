-- Tools for the unified organisation objectives (see 036/037): read the review format, and build the unit level.
create table if not exists public._uo_log(org text primary key, txt text, at timestamptz default now());
alter table public._uo_log enable row level security;

-- Review format, one block per organisation:
--   @Unit/Organisation
--   U unified objective text : member numbers (people's objectives, as numbered by _uo_objs)
--   K organisation key result : sum|avg : source codes (people's key results, as numbered by _uo_krs)
create or replace function public._uo_apply_text(txt text) returns setof text language plpgsql as $$
#variable_conflict use_column
declare ln text; cur_unit text; cur_org text; d jsonb := null; uo jsonb; parts text[]; oid_ uuid; buf text := '';
begin
  for ln in select x from regexp_split_to_table(txt || E'\n@END/END', E'\n') x loop
    ln := btrim(ln); if ln = '' or left(ln, 1) = '#' then continue; end if;
    if left(ln, 1) = '@' then
      if cur_org is not null then
        if uo is not null then d := d || jsonb_build_array(uo); end if;
        select ou.id into oid_ from org_units ou join org_units u on u.id = coalesce(ou.unit_id, ou.id) where u.name = cur_unit and ou.name = cur_org;
        if oid_ is null then return next 'NO ORG ' || cur_unit || '/' || cur_org; else
          insert into public._uo_log as l (org, txt) values (cur_unit || '/' || cur_org, buf) on conflict (org) do update set txt = excluded.txt, at = now();
          return next public._uo_apply(oid_, d); end if;
      end if;
      exit when ln = '@END/END';
      cur_unit := btrim(split_part(substr(ln, 2), '/', 1)); cur_org := btrim(substr(ln, length(split_part(substr(ln, 2), '/', 1)) + 3));
      d := '[]'::jsonb; uo := null; buf := ''; continue;
    end if;
    buf := buf || ln || E'\n';
    if left(ln, 2) = 'U ' then
      if uo is not null then d := d || jsonb_build_array(uo); end if;
      parts := regexp_match(substr(ln, 3), '^(.*) : ([0-9 ]+)$');
      if parts is null then return next 'BAD LINE ' || ln; continue; end if;
      uo := jsonb_build_object('t', btrim(parts[1]), 'm', to_jsonb(string_to_array(btrim(parts[2]), ' ')::int[]), 'k', '[]'::jsonb);
    elsif left(ln, 2) = 'K ' then
      parts := regexp_match(substr(ln, 3), '^(.*) : (sum|avg) : ([0-9. ]+)$');
      if parts is null then return next 'BAD LINE ' || ln; continue; end if;
      uo := jsonb_set(uo, '{k}', (uo->'k') || jsonb_build_array(jsonb_build_object('t', btrim(parts[1]), 's', parts[2], 'src', to_jsonb(regexp_split_to_array(btrim(parts[3]), '\s+')))));
    else return next 'BAD LINE ' || ln; end if;
  end loop;
end $$;

-- the goal a person's objective served in the ERP cascade (its own, or its nearest ancestor's)
create or replace function public._uo_root_goal(oid uuid) returns uuid language sql stable as $$
  with recursive up as (select id, erp_parent_objective_id p, erp_unit_goal_id g, 0 d from objectives where id = oid
    union all select o.id, o.erp_parent_objective_id, o.erp_unit_goal_id, up.d + 1 from objectives o join up on o.id = up.p where up.d < 12)
  select g from up where g is not null order by d limit 1
$$;
-- the goal most of a unified objective's members served
create or replace function public._uo_major_goal(uoid uuid) returns uuid language sql stable as $$
  select public._uo_root_goal(c.id) g from objectives c where c.parent_objective_id = uoid and c.level = 'individual'
  group by 1 order by (public._uo_root_goal(c.id) is null), count(*) desc, sum((select count(*) from key_results k where k.objective_id = c.id)) desc limit 1
$$;

-- Unit objectives (one per goal the unit head's objectives or the unit's departments serve, worded as the goal)
-- and the division → department → unit → goal links.
create or replace function public._uo_cascade(uname text) returns text language plpgsql as $$
declare un record; owner uuid; g record; uoid uuid; x record; par uuid; r record; j int; n_u int := 0; n_link int := 0;
begin
  select * into un from org_units where name = uname and kind = 'unit';
  update objectives o set parent_objective_id = o.erp_parent_objective_id, level = o.erp_level, unit_goal_id = o.erp_unit_goal_id
  where o.erp_original and o.space = 'demo' and o.parent_objective_id in (select id from objectives where space = 'demo' and org_unit_id = un.id and origin = 'unified');
  update objectives set parent_objective_id = null where space = 'demo' and parent_objective_id in (select id from objectives where space = 'demo' and org_unit_id = un.id and origin = 'unified');
  delete from objectives where space = 'demo' and org_unit_id = un.id and origin = 'unified';

  owner := coalesce((select p.id from positions p where p.org_unit_id = un.id and p.role = 'unit_head' and coalesce(p.okr_excluded, false) = false order by p.sort limit 1),
                    (select o.owner_position_id from objectives o where o.org_unit_id = un.id and o.erp_original and o.space = 'demo' group by 1 order by count(*) desc limit 1));
  create temp table if not exists _ug(goal uuid); truncate _ug;
  -- goals of the departments that report to the unit (divisions sit under their department)
  insert into _ug select distinct public._uo_major_goal(o.id) from objectives o join org_units ou on ou.id = o.org_unit_id
    left join org_units p on p.id = ou.parent_id
    where o.space = 'demo' and o.origin = 'unified' and o.unit_id = un.id and ou.id <> un.id
      and (p.kind = 'unit' or not exists (select 1 from objectives z where z.org_unit_id = ou.parent_id and z.origin = 'unified' and z.space = 'demo'));
  insert into _ug select distinct public._uo_root_goal(o.id) from objectives o where o.space = 'demo' and o.org_unit_id = un.id and o.erp_original
    and coalesce(o.status, '') <> 'Archived' and coalesce(o.state, 'active') = 'active';
  delete from _ug where goal is null;

  for g in select distinct ug.id, ug.name, ug.code, ug.sort from _ug join unit_goals ug on ug.id = _ug.goal order by ug.code, ug.sort loop
    n_u := n_u + 1; uoid := md5('demo-uu|' || un.id || '|' || g.id)::uuid;
    insert into objectives(id, unit_id, org_unit_id, fiscal_year, level, text, owner_position_id, status, sort, origin, unit_goal_id, space)
    values (uoid, un.id, un.id, '2026/27', 'unit', regexp_replace(g.name, '^[A-Z]{2}-P[0-9]-G[0-9]\.\s*', ''), owner, 'Approved', n_u, 'unified', g.id, 'demo');
    update objectives o set parent_objective_id = uoid, unit_goal_id = null, parent_kr_id = null, level = 'individual'
    where o.space = 'demo' and o.org_unit_id = un.id and o.erp_original and coalesce(o.status, '') <> 'Archived' and coalesce(o.state, 'active') = 'active'
      and public._uo_root_goal(o.id) = g.id;
    j := 0;
    for r in select k.id, k.title, k.uom, coalesce(k.erp_weight, k.weight, 0) w from key_results k join objectives o on o.id = k.objective_id
             where o.parent_objective_id = uoid and coalesce(k.state, 'active') = 'active' order by o.sort, k.sort loop
      j := j + 1;
      insert into key_results(id, objective_id, title, measure, rollup_method, rollup_of, erp_weight, weight, owner_position_id, kr_type, aggregation, direction, target_mode, state, sort, uom, space)
      values (md5('demo-uk1|' || r.id)::uuid, uoid, r.title, 'rollup', 'average', array[r.id], r.w, r.w, owner, 'level', 'average', 'increase', 'annual', 'active', j, r.uom, 'demo')
      on conflict (id) do update set objective_id = excluded.objective_id;
    end loop;
  end loop;

  for x in select o.id, o.org_unit_id, ou.parent_id, p.kind pkind, public._uo_major_goal(o.id) g from objectives o join org_units ou on ou.id = o.org_unit_id
           left join org_units p on p.id = ou.parent_id where o.space = 'demo' and o.origin = 'unified' and o.unit_id = un.id and ou.id <> un.id order by (p.kind = 'unit') desc loop
    par := null;
    if x.pkind is distinct from 'unit' and exists (select 1 from objectives where org_unit_id = x.parent_id and origin = 'unified' and space = 'demo') then
      -- under the parent organisation's objective that holds most of its members' ERP parents
      select e.parent_objective_id into par from objectives c join objectives e on e.id = c.erp_parent_objective_id
      where c.parent_objective_id = x.id and e.parent_objective_id in (select id from objectives where org_unit_id = x.parent_id and origin = 'unified')
      group by 1 order by count(*) desc limit 1;
      if par is null then select id into par from objectives where org_unit_id = x.parent_id and origin = 'unified' and space = 'demo'
        order by (public._uo_major_goal(id) is not distinct from x.g) desc, sort limit 1; end if;
    end if;
    if par is null then par := md5('demo-uu|' || un.id || '|' || x.g)::uuid;
      if not exists (select 1 from objectives where id = par) then
        select id into par from objectives where org_unit_id = un.id and origin = 'unified' and space = 'demo' order by sort limit 1; end if;
    end if;
    update objectives set parent_objective_id = par, unit_goal_id = null where id = x.id; n_link := n_link + 1;
  end loop;
  return un.name || ': ' || n_u || ' unit objectives, ' || n_link || ' department/division objectives linked';
end $$;
