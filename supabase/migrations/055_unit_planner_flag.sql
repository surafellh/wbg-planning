-- "Edits the whole unit's plan": a leader can hand a person cross-department edit rights until they plan on their own.
alter table public.positions add column if not exists plans_for_unit boolean not null default false;
create or replace function public.can_plan_unit(u uuid) returns boolean
language sql stable security definer set search_path to 'public' as
$$ select public.is_group_admin() or exists(select 1 from positions where user_id=auth.uid() and unit_id=u and (role in ('unit_head','planning_head','finance','dept_head','div_head') or plans_for_unit)) $$;
drop policy if exists activity_plan_lines_r on public.activity_plan_lines;
create policy activity_plan_lines_r on public.activity_plan_lines for select to authenticated using (
  (select public.sees_all())
  or exists (select 1 from positions p where p.user_id=auth.uid() and p.unit_id=activity_plan_lines.unit_id
             and (p.role in ('unit_head','planning_head','finance') or p.plans_for_unit or p.id=activity_plan_lines.owner_position_id))
  or (org_unit_id is not null and org_unit_id in (select unnest(public.my_lead_org_ids()))));
create or replace function public.set_unit_planner(pid uuid, v boolean) returns text
language plpgsql security definer set search_path to 'public' as $$
declare p positions;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into p from positions where id=pid;
  if p.id is null then raise exception 'Not found'; end if;
  if not (public.is_group_admin() or exists(select 1 from positions m where m.user_id=auth.uid() and m.unit_id=p.unit_id and m.role in ('unit_head','planning_head'))) then
    raise exception 'Only the unit head, planning head or Group Strategy can give this'; end if;
  if p.user_id = auth.uid() and not public.is_group_admin() then raise exception 'You cannot change your own access'; end if;
  update positions set plans_for_unit = v where id=pid; return 'ok';
end $$;
revoke execute on function public.set_unit_planner(uuid, boolean) from anon, public;
grant execute on function public.set_unit_planner(uuid, boolean) to authenticated;
