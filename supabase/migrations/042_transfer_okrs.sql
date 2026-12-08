-- Transfer objectives and key results to another person (and optionally under another objective).
-- The key results and operating-plan activities the old owner held on them move with them; recorded results stay.
-- Security invoker: only planners of the units involved can do it (row-level security applies).

create or replace function public.transfer_objective(oid uuid, to_pos uuid, to_parent uuid default null) returns void language plpgsql security invoker set search_path = public as $$
declare o record; p record;
begin
  select * into o from objectives where id = oid; select * into p from positions where id = to_pos;
  if o.id is null or p.id is null then raise exception 'Objective or person not found'; end if;
  if p.status = 'Archived' then raise exception 'Cannot transfer to an archived position'; end if;
  update objectives set owner_position_id = to_pos, status = case when archived_with_position then 'Approved' else status end, archived_with_position = false,
    org_unit_id = case when level = 'individual' or origin = 'erp' then p.org_unit_id else org_unit_id end, unit_id = p.unit_id,
    parent_objective_id = coalesce(to_parent, parent_objective_id), unit_goal_id = case when to_parent is not null then null else unit_goal_id end,
    review_note = concat_ws(E'\n', review_note, 'Transferred ' || to_char(now(), 'YYYY-MM-DD') || ' from ' || coalesce((select holder_name from positions where id = o.owner_position_id), 'unassigned') || ' to ' || coalesce(p.holder_name, p.title))
  where id = oid;
  update key_results set owner_position_id = to_pos where objective_id = oid and (owner_position_id = o.owner_position_id or owner_position_id is null);
  update activity_plan_lines set owner_position_id = to_pos, org_unit_id = p.org_unit_id, responsible = p.holder_name
  where owner_position_id is not distinct from o.owner_position_id and key_result_id in (select id from key_results where objective_id = oid);
end $$;

create or replace function public.transfer_kr(kid uuid, to_pos uuid, to_obj uuid default null) returns void language plpgsql security invoker set search_path = public as $$
declare k record; p record;
begin
  select * into k from key_results where id = kid; select * into p from positions where id = to_pos;
  if k.id is null or p.id is null then raise exception 'Key result or person not found'; end if;
  if p.status = 'Archived' then raise exception 'Cannot transfer to an archived position'; end if;
  update key_results set owner_position_id = to_pos, objective_id = coalesce(to_obj, objective_id),
    sort = case when to_obj is not null and to_obj <> k.objective_id then coalesce((select max(sort) from key_results where objective_id = to_obj), 0) + 1 else sort end
  where id = kid;
  update activity_plan_lines set owner_position_id = to_pos, org_unit_id = p.org_unit_id, responsible = p.holder_name
  where key_result_id = kid and owner_position_id is not distinct from k.owner_position_id;
end $$;

-- everything a person owns (for someone who is leaving, or already archived — their archived objectives come back under the new owner): their objectives, organisation objectives they own as a head,
-- and their key results on other people's objectives
create or replace function public.transfer_all(from_pos uuid, to_pos uuid) returns int language plpgsql security invoker set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from objectives where owner_position_id = from_pos and (coalesce(status, '') <> 'Archived' or archived_with_position) loop
    perform public.transfer_objective(r.id, to_pos, null); n := n + 1; end loop;
  for r in select id from key_results where owner_position_id = from_pos loop
    perform public.transfer_kr(r.id, to_pos, null); n := n + 1; end loop;
  return n;
end $$;

grant execute on function public.transfer_objective(uuid, uuid, uuid), public.transfer_kr(uuid, uuid, uuid), public.transfer_all(uuid, uuid) to authenticated;
