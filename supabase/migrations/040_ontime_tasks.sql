-- 040: On-time tasks — recurring, countable work that must be done by a deadline
-- (e.g. "Monthly performance report by the 5th"). The system records when each one was done and counts
-- on time / late / missing; a key result can take its actual from them (measure 'ontime' = % on time).
-- Deadlines: N days after the period ends, or the planning calendar (month close, weekly cut-off, quarter plan).
-- Sources: 'submit' (the owner submits in the app; the time is stamped by the server and cannot be back-dated),
--          'week_review' (the owner's weekly summary submitted by the weekly cut-off — already in the app),
--          'checkins' (the owner's key results checked in for the month by the deadline — already in the app).
-- Additive only: two new tables and one more allowed value for key_results.measure. No existing row is changed.

create table if not exists public.ontime_tasks (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.org_units(id) on delete cascade,
  owner_position_id uuid references public.positions(id) on delete set null,
  key_result_id uuid references public.key_results(id) on delete set null,
  title text not null,
  frequency text not null default 'monthly' check (frequency in ('weekly', 'monthly', 'quarterly')),
  days_after int not null default 5 check (days_after between 0 and 90),   -- due this many days after the period ends
  -- or follow the planning calendar (Studio → Configuration → Cycle): month close day, weekly cut-off, quarter plan before the quarter starts
  deadline_rule text not null default 'days' check (deadline_rule in ('days', 'month_close', 'weekly_cutoff', 'quarter_plan')),
  source text not null default 'submit' check (source in ('submit', 'week_review', 'checkins')),
  evidence_required boolean not null default false,
  active boolean not null default true,
  fiscal_year text not null default '2026/27',
  created_by uuid references auth.users(id) default auth.uid(), created_at timestamptz default now(),
  space text not null default public.current_space() check (space in ('demo', 'live')));
create index if not exists ontime_tasks_unit_idx on public.ontime_tasks (unit_id);
create index if not exists ontime_tasks_owner_idx on public.ontime_tasks (owner_position_id);
create index if not exists ontime_tasks_kr_idx on public.ontime_tasks (key_result_id);

create table if not exists public.ontime_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.ontime_tasks(id) on delete cascade,
  period_key text not null,              -- '2026/27-M5', '2026/27-Q2' or the week's Saturday '2026-11-29'
  due_date date not null,
  submitted_at timestamptz not null default now(),
  submitted_by uuid references auth.users(id) default auth.uid(),
  evidence_url text, note text,
  status text not null default 'Submitted' check (status in ('Submitted', 'Excused')),
  space text not null default public.current_space() check (space in ('demo', 'live')),
  unique (task_id, period_key));
create index if not exists ontime_submissions_task_idx on public.ontime_submissions (task_id);

alter table public.ontime_tasks enable row level security;
alter table public.ontime_submissions enable row level security;
grant select, insert, update, delete on public.ontime_tasks, public.ontime_submissions to authenticated;
revoke all on public.ontime_tasks, public.ontime_submissions from anon;

do $$ declare t text; begin
  foreach t in array array['ontime_tasks', 'ontime_submissions'] loop
    execute format('drop policy if exists space_match on public.%I', t);
    execute format('create policy space_match on public.%I as restrictive for all to authenticated using (space = public.current_space()) with check (space = public.current_space())', t);
  end loop; end $$;

create or replace function public.unit_of_ontime_task(t uuid) returns uuid language sql stable security definer set search_path = public as
$$ select unit_id from ontime_tasks where id = t $$;

-- Tasks: everyone who can see the unit reads them; the unit's planners set them up
drop policy if exists ontime_tasks_r on public.ontime_tasks;
create policy ontime_tasks_r on public.ontime_tasks for select to authenticated using (public.can_see_unit(unit_id) or public.is_my_position(owner_position_id));
drop policy if exists ontime_tasks_w on public.ontime_tasks;
create policy ontime_tasks_w on public.ontime_tasks for all to authenticated using (public.can_plan_unit(unit_id)) with check (public.can_plan_unit(unit_id));

-- Submissions: readable like the task. Owners submit only through submit_ontime() (server time, no back-dating).
-- Planners may excuse a period or correct a record.
drop policy if exists ontime_submissions_r on public.ontime_submissions;
create policy ontime_submissions_r on public.ontime_submissions for select to authenticated using (
  public.can_see_unit(public.unit_of_ontime_task(task_id))
  or exists (select 1 from public.ontime_tasks t where t.id = task_id and public.is_my_position(t.owner_position_id)));
drop policy if exists ontime_submissions_w on public.ontime_submissions;
create policy ontime_submissions_w on public.ontime_submissions for all to authenticated
  using (public.can_plan_unit(public.unit_of_ontime_task(task_id))) with check (public.can_plan_unit(public.unit_of_ontime_task(task_id)));

-- The owner (or a planner of the unit) marks a period done. The submission time is the server's clock.
create or replace function public.submit_ontime(tid uuid, period text, due date, evidence text default null, note text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare t ontime_tasks; ts timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from ontime_tasks where id = tid and space = public.current_space();
  if t.id is null then raise exception 'Task not found'; end if;
  if not (public.is_my_position(t.owner_position_id) or public.can_plan_unit(t.unit_id)) then raise exception 'This task is not assigned to you'; end if;
  if t.source <> 'submit' then raise exception 'This task is counted automatically from the app'; end if;
  if not t.active then raise exception 'This task is no longer active'; end if;
  if t.evidence_required and coalesce(trim(evidence), '') = '' then raise exception 'Add the evidence (a link or file) first'; end if;
  if period is null or period = '' or due is null then raise exception 'Period missing'; end if;
  insert into ontime_submissions (task_id, period_key, due_date, evidence_url, note, space)
    values (tid, period, due, nullif(trim(evidence), ''), nullif(trim(submit_ontime.note), ''), t.space)
    on conflict (task_id, period_key) do update set evidence_url = coalesce(excluded.evidence_url, ontime_submissions.evidence_url), note = coalesce(excluded.note, ontime_submissions.note)
    returning submitted_at into ts;   -- a second submit adds evidence or a note but keeps the first time
  return ts;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.submit_ontime(uuid,text,date,text,text)', 'public.unit_of_ontime_task(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop; end $$;

do $$ declare t text; begin
  foreach t in array array['ontime_tasks', 'ontime_submissions'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit()', t || '_audit', t);
  end loop; end $$;

-- A key result can take its actual from its on-time tasks (% done on time)
alter table public.key_results drop constraint if exists key_results_measure_check;
alter table public.key_results add constraint key_results_measure_check check (measure = any (array['plan', 'deliverables', 'children', 'manual', 'activities', 'rollup', 'ontime']));
