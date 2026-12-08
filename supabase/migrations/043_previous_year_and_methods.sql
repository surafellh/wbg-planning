-- Demo data clean-up (applied 2026-12-08):
-- 1. Previous plan out: OKRs of calendar 2026 (fiscal_year '2026', Jan–Dec 2026; Geez Planning & MEAL, L&D, Finance & Admin)
--    and the undated OKR created before the fiscal year (Deres, March 2026); activities of the two operating plans that start in
--    January 2026. Combined key results and unified objectives left empty were removed; the unit level was rebuilt.
delete from activity_plan_lines where space = 'demo' and erp_activity_id in (12689, 13383, 17684, 17685, 17686, 17687, 17688, 17689);
delete from objectives where space = 'demo' and erp_okr_id in (265, 5307, 5308, 5309, 5315, 5316, 5317, 5318, 5319, 5391, 5392, 5393, 5394) and coalesce(origin, '') <> 'unified';
update key_results k set rollup_of = (select array_agg(s) from unnest(k.rollup_of) s where exists (select 1 from key_results x where x.id = s)) where k.space = 'demo' and k.measure = 'rollup';
delete from key_results where space = 'demo' and measure = 'rollup' and (rollup_of is null or cardinality(rollup_of) = 0);
delete from objectives u using org_units ou where ou.id = u.org_unit_id and u.space = 'demo' and u.origin = 'unified' and ou.kind <> 'unit'
  and not exists (select 1 from objectives c where c.parent_objective_id = u.id) and not exists (select 1 from key_results k where k.objective_id = u.id);
select public._uo_cascade('Geez ED Tech'); select public._uo_cascade('Wagwago Electric');
-- 2. A year target that is the total of the months (12 monthly reports = 12) means the plan is added up, not averaged.
update activity_plan_lines a set target_logic = 'sum' where a.space = 'demo' and a.source in ('erp', 'app') and a.target_logic = 'average' and a.annual_target is not null
  and (select count(*) from unnest(a.monthly) v where v > 0) > 1
  and abs(a.annual_target - (select sum(v) from unnest(a.monthly) v where v > 0)) < 0.01
  and abs(a.annual_target - (select avg(v) from unnest(a.monthly) v where v > 0)) > 0.01;
select public.link_kr_activities('demo'); select public.rebalance_weights('demo');
