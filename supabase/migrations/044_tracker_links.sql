-- 044: Link weekly-tracker tasks to ERP operating-plan activities.
-- The tracker task is a read-only snapshot; the ERP activity stays the measure (its monthly plan and actual).
-- A link is evidence only: it shows what weekly work delivered an activity. It never changes a score.
-- Additive only. One new table, nothing existing is changed.

create table if not exists public.tracker_task_links (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.org_units(id) on delete cascade,
  tracker_unit text not null,                 -- the tracker's own unit id, e.g. 'group-strategy-office'
  tracker_ref text not null,                  -- the tracker task code, e.g. 'GSO-0029'
  title text not null, owner_name text, dept text, goal text,
  pct numeric, status text, last_week date,   -- last state seen in the tracker (snapshot)
  activity_line_id uuid references public.activity_plan_lines(id) on delete set null,
  state text not null default 'unlinked' check (state in ('unlinked', 'suggested', 'confirmed', 'rejected', 'no_match')),
  confidence numeric, method text,            -- how it was suggested: 'text', 'owner', 'manual'
  linked_by uuid references auth.users(id), linked_at timestamptz,
  space text not null default public.current_space() check (space in ('demo', 'live')),
  unique (space, tracker_unit, tracker_ref));
create index if not exists ttl_unit_idx on public.tracker_task_links (unit_id);
create index if not exists ttl_act_idx on public.tracker_task_links (activity_line_id);

alter table public.tracker_task_links enable row level security;
grant select, insert, update, delete on public.tracker_task_links to authenticated;
revoke all on public.tracker_task_links from anon;
drop policy if exists space_match on public.tracker_task_links;
create policy space_match on public.tracker_task_links as restrictive for all to authenticated using (space = public.current_space()) with check (space = public.current_space());
drop policy if exists ttl_r on public.tracker_task_links;
create policy ttl_r on public.tracker_task_links for select to authenticated using (public.can_see_unit(unit_id));
drop policy if exists ttl_w on public.tracker_task_links;
create policy ttl_w on public.tracker_task_links for all to authenticated using (public.can_plan_unit(unit_id)) with check (public.can_plan_unit(unit_id));
