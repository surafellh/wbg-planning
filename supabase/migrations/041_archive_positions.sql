-- Archive people who have left: the position is kept for history but hidden, its sign-in is unlinked,
-- and the person's objectives (with their key results and activities) leave every list and score. Restore undoes it.
alter table public.positions drop constraint if exists positions_status_check;
alter table public.positions add constraint positions_status_check check (status = any (array['Filled', 'Vacant', 'Acting', 'Archived']));
alter table public.objectives add column if not exists archived_with_position boolean not null default false;

-- an archived position is never claimed by a sign-in again
create or replace function public.claim_positions() returns integer language plpgsql security definer set search_path to 'public' as $$
declare n int; begin
  update positions set user_id = auth.uid() where user_id is null and email is not null and lower(email) = lower(auth.jwt()->>'email') and status <> 'Archived';
  get diagnostics n = row_count; return n; end $$;

create or replace function public.archive_position(pid uuid, archive boolean) returns void language plpgsql security invoker set search_path = public as $$
begin
  if archive then
    update positions set status = 'Archived', okr_excluded = true, user_id = null where id = pid;
    update objectives set status = 'Archived', archived_with_position = true where owner_position_id = pid and coalesce(status, '') <> 'Archived';
  else
    update positions set status = 'Filled', okr_excluded = false where id = pid;
    update objectives set status = 'Approved', archived_with_position = false where owner_position_id = pid and archived_with_position;
  end if;
end $$;
grant execute on function public.archive_position(uuid, boolean) to authenticated;

-- Gebrewahd and Daniel Azenaw have left their departments
update public.objectives set archived_with_position = true where owner_position_id in (select id from public.positions where holder_name in ('Gebrewahd Hadgu Shibeshi', 'Daniel Azenaw Wureta')) and status = 'Archived';
select public.archive_position(id, true) from public.positions where holder_name in ('Gebrewahd Hadgu Shibeshi', 'Daniel Azenaw Wureta');
