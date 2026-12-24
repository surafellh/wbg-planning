-- 069: joining two seats of one person also carries the ERP number, the head role and the title, answers the waiting request, and cannot be done twice.
create or replace function public.merge_position(from_pos uuid, into_pos uuid) returns integer language plpgsql security definer set search_path to 'public' as $f$
declare a positions; b positions; n int := 0; c int; nm text; em text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into a from positions where id = from_pos; select * into b from positions where id = into_pos;
  if a.id is null or b.id is null or a.id = b.id then raise exception 'Pick two different positions'; end if;
  if not (public._may_role(a.role, a.unit_id) and public._may_role(b.role, b.unit_id)) then raise exception 'Only the unit head, the planning head, HR or Group Strategy can join two seats'; end if;
  if auth.uid() in (a.user_id, b.user_id) and not public.is_group_admin() then raise exception 'Someone else has to do this for you'; end if;
  if a.unit_id is distinct from b.unit_id then raise exception 'Both positions must be in the same unit'; end if;
  if b.status = 'Archived' then raise exception 'The target position is archived'; end if;
  if a.status = 'Archived' then raise exception 'This seat was already joined to another one. Refresh the page to see it'; end if;
  if b.user_id is not null and a.user_id is not null then raise exception 'Both positions are linked to a sign-in; unlink one first'; end if;
  nm := case when b.user_id is not null then coalesce(b.holder_name, a.holder_name) when a.user_id is not null then coalesce(a.holder_name, b.holder_name)
             when length(coalesce(a.holder_name, '')) > length(coalesce(b.holder_name, '')) then a.holder_name else coalesce(b.holder_name, a.holder_name) end;
  em := case when b.user_id is not null then coalesce(b.email, a.email) when a.user_id is not null then coalesce(a.email, b.email) else coalesce(b.email, a.email) end;
  update activities set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update activity_plan_lines set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update deliverable_files set owner_position_id = into_pos where owner_position_id = from_pos;
  update deliverables set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update key_results set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update key_results set updater_position_id = into_pos where updater_position_id = from_pos;
  update objectives set owner_position_id = into_pos where owner_position_id = from_pos; get diagnostics c = row_count; n := n + c;
  update okr_library set owner_position_id = into_pos where owner_position_id = from_pos;
  update project_phases set owner_position_id = into_pos where owner_position_id = from_pos;
  update positions set reports_to_position_id = into_pos where reports_to_position_id = from_pos;
  update positions set user_id = null, email = null, status = 'Archived', okr_excluded = true, plans_for_unit = false where id = from_pos;
  update positions set holder_name = nm, email = em, user_id = coalesce(a.user_id, b.user_id), erp_employee = coalesce(a.erp_employee, b.erp_employee), plans_for_unit = (b.plans_for_unit or a.plans_for_unit), status = 'Filled', okr_excluded = false where id = into_pos;
  -- the seat keeps its place in the ERP, and a head stays a head
  update positions set erp_employee_id = coalesce(b.erp_employee_id, a.erp_employee_id), erp_supervisor_id = coalesce(b.erp_supervisor_id, a.erp_supervisor_id), erp_dept_id = coalesce(b.erp_dept_id, a.erp_dept_id),
    role = case when b.role = 'employee' and a.role in ('dept_head', 'div_head') then a.role else b.role end, level = case when b.role = 'employee' and a.role in ('dept_head', 'div_head') then a.level else b.level end,
    title = case when b.title ~* '^team member' and a.title !~* '^team member' then a.title else b.title end where id = into_pos;
  -- the request that was waiting for this very seat is answered by joining the two
  update position_claims set status = 'Approved', position_id = into_pos, decided_by = auth.uid(), decided_at = now() where status = 'Pending' and position_id in (from_pos, into_pos) and user_id = coalesce(a.user_id, b.user_id);
  return n;
end $f$;
