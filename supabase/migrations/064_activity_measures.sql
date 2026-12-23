-- 064: a key result follows its activities by itself, whoever adds them (needed so that everyone can add an activity plan).
-- The broken links between organisation and people's key results are handled by 063_reconnect_rollups.sql.

-- 1. a key result switches to "measured by its activities" by itself as soon as an activity is linked to it, whoever adds the activity.
--    Roll-up key results keep their sources (an activity linked straight to one is one more source).
create or replace function public.sync_kr_measure(kid uuid) returns void language plpgsql security definer set search_path to 'public' as $f$
declare a record; k key_results;
begin
  select * into k from key_results where id = kid;
  if k.id is null or k.measure not in ('manual', 'activities') then return; end if;
  -- a key result somebody reports by hand (it has check-ins) keeps its own measure
  if k.measure = 'manual' and exists(select 1 from check_ins where kr_id = kid) then return; end if;
  select count(*) n, min(coalesce(uom, '')) u1, max(coalesce(uom, '')) u2, min(target_logic) l1, max(target_logic) l2, sum(annual_target) at, max(uom) uom into a
    from activity_plan_lines where key_result_id = kid and (erp_activity_id is not null or source = 'app');
  if a.n = 0 then
    if k.measure = 'activities' then update key_results set measure = 'manual' where id = kid; end if; return; end if;
  update key_results set measure = 'activities', target_mode = 'monthly',
    aggregation = case when a.l1 <> a.l2 then 'average' when a.l1 = 'sum' then 'sum' when a.l1 like 'last%' then 'latest' else 'average' end,
    direction = case when a.l1 = a.l2 and a.l1 = 'last_regressive' then 'decrease' else 'increase' end,
    lower_is_better = (a.l1 = a.l2 and a.l1 = 'last_regressive'),
    uom = case when a.u1 = a.u2 then nullif(a.uom, '') else uom end,
    year_target = case when a.n = 1 or (a.l1 = 'sum' and a.l2 = 'sum' and a.u1 = a.u2) then a.at else null end
  where id = kid;
end $f$;
revoke execute on function public.sync_kr_measure(uuid) from public, anon, authenticated;
create or replace function public.trg_activity_measure() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op <> 'INSERT' and old.key_result_id is not null and (tg_op = 'DELETE' or old.key_result_id is distinct from new.key_result_id) then perform sync_kr_measure(old.key_result_id); end if;
  if tg_op <> 'DELETE' and new.key_result_id is not null then perform sync_kr_measure(new.key_result_id); end if;
  return null;
end $f$;
revoke execute on function public.trg_activity_measure() from public, anon, authenticated;
drop trigger if exists activity_measure_ins on activity_plan_lines;
create trigger activity_measure_ins after insert or delete on activity_plan_lines for each row execute function public.trg_activity_measure();
drop trigger if exists activity_measure_upd on activity_plan_lines;
create trigger activity_measure_upd after update of key_result_id, target_logic, uom, annual_target on activity_plan_lines for each row execute function public.trg_activity_measure();

-- the whole-space version (used by imports) no longer turns a roll-up into an activity measure
create or replace function public.link_kr_activities(sp text) returns void language plpgsql security invoker set search_path to 'public' as $f$
begin
  with a as (select key_result_id kr, count(*) n, min(coalesce(uom, '')) u1, max(coalesce(uom, '')) u2,
                    min(target_logic) l1, max(target_logic) l2, sum(annual_target) at, max(uom) uom
             from activity_plan_lines where space = sp and (erp_activity_id is not null or source = 'app') and key_result_id is not null group by 1)
  update key_results k set measure = 'activities', target_mode = 'monthly',
    aggregation = case when a.l1 <> a.l2 then 'average' when a.l1 = 'sum' then 'sum' when a.l1 like 'last%' then 'latest' else 'average' end,
    direction = case when a.l1 = a.l2 and a.l1 = 'last_regressive' then 'decrease' else 'increase' end,
    lower_is_better = (a.l1 = a.l2 and a.l1 = 'last_regressive'),
    uom = case when a.u1 = a.u2 then nullif(a.uom, '') else k.uom end,
    year_target = case when a.n = 1 or (a.l1 = 'sum' and a.l2 = 'sum' and a.u1 = a.u2) then a.at else null end
  from a where k.id = a.kr and k.space = sp and k.measure in ('manual', 'activities');
  update key_results k set measure = 'manual' where k.space = sp and k.measure = 'activities'
    and not exists (select 1 from activity_plan_lines a where a.key_result_id = k.id and (a.erp_activity_id is not null or a.source = 'app'));
end $f$;
