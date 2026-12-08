-- Unified organisation objectives (one set per unit, department and division) above people's own ERP objectives.
-- People keep their objectives (level 'individual', under the unified one they serve). Organisation key results combine
-- people's key results: 'sum' where the team split one target between them, 'average' otherwise.

alter table public.key_results drop constraint if exists key_results_measure_check;
alter table public.key_results add constraint key_results_measure_check check (measure = any (array['plan','deliverables','children','manual','activities','rollup']));
alter table public.key_results add column if not exists rollup_of uuid[];
alter table public.key_results add column if not exists rollup_method text check (rollup_method in ('sum','average'));

-- an ERP objective is linked to a goal only while it has no parent (a person's objective under a unified one keeps its parent)
create or replace function public.link_unit_goal() returns trigger language plpgsql as $$
declare g uuid;
begin
  if new.unit_goal_id is null and new.erp_okr_id is not null and new.parent_objective_id is null and new.parent_kr_id is null then
    select x.id into g from public.unit_goals x where x.space = new.space and x.unit_id = new.unit_id
      and public.objective_key(new.erp_okr_id, new.text) = any(x.objective_keys) limit 1;
    new.unit_goal_id := g;
  end if;
  if new.unit_goal_id is not null then new.parent_objective_id := null; new.parent_kr_id := null; end if;
  return new;
end $$;

create or replace function public.rebalance_weights(sp text) returns void language plpgsql security invoker set search_path = public as $$
begin
  drop table if exists _ow;
  create temp table _ow as
  select o.id, o.unit_goal_id, o.parent_objective_id, coalesce(o.parent_objective_id, o.unit_goal_id) grp,
         case o.level when 'unit' then 3 when 'department' then 2 else 1 end f,
         case o.level when 'unit' then 50 when 'department' then 35 else 15 end t, o.level, o.origin,
         -- a unified organisation objective weighs what its members (people's objectives) weigh in their owners' scorecards
         case when o.origin = 'unified' then (select sum(coalesce(k.erp_weight, k.weight)) from key_results k join objectives c on c.id = k.objective_id
                                              where c.parent_objective_id = o.id and c.level = 'individual' and coalesce(k.state, 'active') = 'active')
              else (select sum(coalesce(k.erp_weight, k.weight)) from key_results k where k.objective_id = o.id and coalesce(k.state, 'active') = 'active') end share,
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
  from _ow w, lateral (select coalesce(sum(c.nkr), 0) below from _ow c where c.parent_objective_id = w.id and c.level <> 'individual') b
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

