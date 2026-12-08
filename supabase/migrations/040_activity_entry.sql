-- Activity plans entered in the app (source 'app') count like ERP activities, and owners record their monthly achievement.

-- an activity's owner (or a planner of its unit) records what was achieved in a month (1 = Jul … 12 = Jun); null clears it
create or replace function public.record_activity_actual(aid uuid, m int, v numeric) returns void language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select * into a from activity_plan_lines where id = aid and space = public.current_space();
  if a.id is null then raise exception 'Activity not found'; end if;
  if m < 1 or m > 12 then raise exception 'Month must be 1 to 12'; end if;
  if not (public.is_my_position(a.owner_position_id) or public.can_plan_unit(a.unit_id)) then raise exception 'Only the activity owner or a planner of the unit can record its achievement'; end if;
  update activity_plan_lines set actual_monthly = (select array_agg(case when i = m then v else (coalesce(actual_monthly, array_fill(null::numeric, array[12])))[i] end order by i) from generate_series(1, 12) i),
    synced_at = now() where id = aid;
end $$;
grant execute on function public.record_activity_actual(uuid, int, numeric) to authenticated;

-- key results are measured by ERP and app activities alike
do $$
begin
  execute replace(replace(pg_get_functiondef('public.link_kr_activities(text)'::regprocedure),
    'a.erp_activity_id is not null', '(a.erp_activity_id is not null or a.source = ''app'')'),
    'space = sp and erp_activity_id is not null', 'space = sp and (erp_activity_id is not null or source = ''app'')');
end $$;
