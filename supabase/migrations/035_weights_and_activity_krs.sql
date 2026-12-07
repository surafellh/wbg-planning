-- Weights at every level, and key results measured by their operating-plan activities.
--
-- In the ERP, a key result's weight is its share of its owner's whole scorecard (each owner's key results add up to 100).
-- That is kept as erp_weight and drives the weights here:
--   key result in its objective  = its ERP weight ÷ the objective's total (a 0 weight takes the smallest weight beside it)
--   objective in its goal/parent = each level present takes a fixed share (unit 50, department 35, division 15, rescaled to the
--                                  levels present); inside a level, objectives split it by their share of the owner's scorecard
--   own key results vs objectives below = own key results ÷ (own + those below), kept between 30% and 70%
--   goal in its pillar           = half from the unit's effort on the goal (its objectives' weights), half from the weight
--                                  the Group gives the Group goal it serves; a goal with no objectives gets 0 until it has some
-- Each set is rounded to 2 decimals and adds up to exactly 100.

alter table public.key_results add column if not exists erp_weight numeric;
alter table public.key_results drop constraint if exists key_results_measure_check;
alter table public.key_results add constraint key_results_measure_check check (measure = any (array['plan','deliverables','children','manual','activities']));
update public.key_results set erp_weight = weight where erp_weight is null and erp_line_id is not null;

create or replace function public.rebalance_weights(sp text) returns void language plpgsql security invoker set search_path = public as $$
begin
  drop table if exists _ow;
  create temp table _ow as
  select o.id, o.unit_goal_id, o.parent_objective_id, coalesce(o.parent_objective_id, o.unit_goal_id) grp,
         case o.level when 'unit' then 3 when 'department' then 2 else 1 end f,
         case o.level when 'unit' then 50 when 'department' then 35 else 15 end t, o.level,
         (select sum(coalesce(k.erp_weight, k.weight)) from key_results k where k.objective_id = o.id and coalesce(k.state, 'active') = 'active') share,
         (select count(*) from key_results k where k.objective_id = o.id and coalesce(k.state, 'active') = 'active') nkr,
         null::numeric raw
  from objectives o where o.space = sp and coalesce(o.status, '') <> 'Archived' and coalesce(o.state, 'active') = 'active';
  -- an objective without a usable share takes the median share of the objectives beside it
  update _ow w set share = coalesce((select percentile_cont(0.5) within group (order by x.share) from _ow x where x.grp = w.grp and x.share > 0), 10)
  where coalesce(w.share, 0) <= 0;
  -- raw = the level's share of the group × the objective's share within its level
  update _ow w set raw = w.t::numeric / tt.tot * w.share / ls.tot
  from (select grp, sum(t) tot from (select distinct grp, level, t from _ow) d group by grp) tt,
       (select grp, level, sum(share) tot from _ow group by grp, level) ls
  where tt.grp is not distinct from w.grp and ls.grp is not distinct from w.grp and ls.level = w.level;

  -- objective weight in its goal (top objectives) or in its parent objective
  with n as (select id, grp, raw, round(100 * raw / sum(raw) over (partition by grp), 2) w,
                    row_number() over (partition by grp order by raw desc, id) rk from _ow where grp is not null),
       fix as (select id, w + case when rk = 1 then 100 - sum(w) over (partition by grp) else 0 end w from n)
  update objectives o set weight_to_parent = fix.w from fix where o.id = fix.id;

  -- share taken from the objective's own key results when it also has objectives below it
  update objectives o set own_weight = case when b.below = 0 or w.nkr = 0 then null
                                            else greatest(30, least(70, round(100.0 * w.nkr / (w.nkr + b.below)))) end
  from _ow w, lateral (select coalesce(sum(c.nkr), 0) below from _ow c where c.parent_objective_id = w.id) b
  where o.id = w.id;

  -- key result weight in its objective
  with k0 as (select k.id, k.objective_id, coalesce(k.erp_weight, k.weight, 0) b from key_results k join _ow w on w.id = k.objective_id
              where coalesce(k.state, 'active') = 'active'),
       k1 as (select id, objective_id, case when b > 0 then b else coalesce(min(nullif(b, 0)) over (partition by objective_id), 1) end b from k0),
       n as (select id, objective_id, b, round(100 * b / sum(b) over (partition by objective_id), 2) w,
                    row_number() over (partition by objective_id order by b desc, id) rk from k1),
       fix as (select id, w + case when rk = 1 then 100 - sum(w) over (partition by objective_id) else 0 end w from n)
  update key_results k set weight = fix.w from fix where k.id = fix.id;

  -- goal weight in its pillar
  with g as (select ug.id, ug.pillar_id,
                    coalesce((select sum(w.share * w.f) from _ow w where w.unit_goal_id = ug.id and w.parent_objective_id is null), 0) eff,
                    coalesce(gg.weight, 0) strat
             from unit_goals ug left join group_goals gg on gg.id = ug.group_goal_id where ug.space = sp),
       s as (select id, pillar_id, eff,
                    case when eff > 0 then 0.5 * eff / sum(eff) over (partition by pillar_id)
                         + 0.5 * coalesce(nullif(strat, 0) / nullif(sum(strat) filter (where eff > 0) over (partition by pillar_id), 0),
                                          1.0 / count(*) filter (where eff > 0) over (partition by pillar_id)) else 0 end sh from g),
       n as (select id, pillar_id, eff, round(100 * sh / nullif(sum(sh) over (partition by pillar_id), 0), 2) w,
                    row_number() over (partition by pillar_id order by sh desc, id) rk from s),
       fix as (select id, case when eff = 0 then 0 else w + case when rk = 1 then 100 - sum(w) over (partition by pillar_id) else 0 end end w from n)
  update unit_goals ug set weight = fix.w from fix where ug.id = fix.id;
  drop table if exists _ow;
end $$;

-- A key result with operating-plan activities is measured by them; its plan, actual and method follow the activities.
create or replace function public.link_kr_activities(sp text) returns void language plpgsql security invoker set search_path = public as $$
begin
  with a as (select key_result_id kr, count(*) n, min(coalesce(uom, '')) u1, max(coalesce(uom, '')) u2,
                    min(target_logic) l1, max(target_logic) l2, sum(annual_target) at, max(uom) uom
             from activity_plan_lines where space = sp and erp_activity_id is not null and key_result_id is not null group by 1)
  update key_results k set measure = 'activities', target_mode = 'monthly',
    aggregation = case when a.l1 <> a.l2 then 'average' when a.l1 = 'sum' then 'sum' when a.l1 like 'last%' then 'latest' else 'average' end,
    direction = case when a.l1 = a.l2 and a.l1 = 'last_regressive' then 'decrease' else 'increase' end,
    lower_is_better = (a.l1 = a.l2 and a.l1 = 'last_regressive'),
    uom = case when a.u1 = a.u2 then nullif(a.uom, '') else k.uom end,
    year_target = case when a.n = 1 or (a.l1 = 'sum' and a.l2 = 'sum' and a.u1 = a.u2) then a.at else null end
  from a where k.id = a.kr and k.space = sp;
  update key_results k set measure = 'manual' where k.space = sp and k.measure = 'activities'
    and not exists (select 1 from activity_plan_lines a where a.key_result_id = k.id and a.erp_activity_id is not null);
end $$;

grant execute on function public.rebalance_weights(text), public.link_kr_activities(text) to authenticated;

select public.rebalance_weights('demo');
select public.link_kr_activities('demo');
