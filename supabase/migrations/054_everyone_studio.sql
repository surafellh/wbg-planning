-- Everyone gets Studio: team members plan their own activities (own lines only).
drop policy if exists activity_plan_lines_i on public.activity_plan_lines;
drop policy if exists activity_plan_lines_u on public.activity_plan_lines;
drop policy if exists activity_plan_lines_d on public.activity_plan_lines;
create policy activity_plan_lines_i on public.activity_plan_lines for insert to authenticated
  with check (public.can_plan_unit(unit_id) or (public.is_my_position(owner_position_id) and public.can_see_unit(unit_id)));
create policy activity_plan_lines_u on public.activity_plan_lines for update to authenticated
  using (public.can_plan_unit(unit_id) or public.is_my_position(owner_position_id))
  with check (public.can_plan_unit(unit_id) or (public.is_my_position(owner_position_id) and public.can_see_unit(unit_id)));
create policy activity_plan_lines_d on public.activity_plan_lines for delete to authenticated
  using (public.can_plan_unit(unit_id) or public.is_my_position(owner_position_id));
update public.app_settings set value = jsonb_set(value, '{studio}', (value->'studio') || '["employee"]'::jsonb)
 where key='windows' and not (value->'studio') ? 'employee';
