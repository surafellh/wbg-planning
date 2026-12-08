-- 039: Behavioural (360-degree) evaluation, twice a year.
-- Final employee score = OKR result (out of 70, Studio → Configuration → "Results sent to HR out of")
--                      + behavioural result (out of 30, from the 360-degree form).
-- Additive only: new tables, one new nullable column on positions. No existing row is changed or deleted.
--
-- Privacy: individual ratings (who gave which score) are readable only by the rater and by Group admins
-- (super_admin, group_strategy). Everyone else reads only the combined result, and only after the round is closed.

-- 1. Which form a position is rated on. Empty = automatic (team member → employee form, any head → manager form).
alter table public.positions add column if not exists behavior_form text;
alter table public.positions drop constraint if exists positions_behavior_form_chk;
alter table public.positions add constraint positions_behavior_form_chk check (behavior_form is null or behavior_form in ('employee', 'manager', 'ceo'));

-- 2. Evaluation rounds: one per half year (H1 = Q1–Q2, H2 = Q3–Q4)
create table if not exists public.behavior_rounds (
  id uuid primary key default gen_random_uuid(),
  fiscal_year text not null default '2026/27',
  half int not null check (half in (1, 2)),
  title text,
  status text not null default 'Draft' check (status in ('Draft', 'Open', 'Closed')),
  opened_at timestamptz, closed_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(), created_at timestamptz default now(),
  space text not null default public.current_space() check (space in ('demo', 'live')),
  unique (fiscal_year, half, space));

-- 3. Who rates whom. Scores are kept on the rater's row: {"1.1": 4, "1.2": 5, ...} (1–5 per criterion).
create table if not exists public.behavior_raters (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.behavior_rounds(id) on delete cascade,
  position_id uuid not null references public.positions(id) on delete cascade,        -- the person rated
  rater_position_id uuid not null references public.positions(id) on delete cascade,  -- the person rating
  relation text not null check (relation in ('supervisor', 'peer', 'subordinate', 'self')),
  scores jsonb not null default '{}'::jsonb,
  comment text,
  status text not null default 'Pending' check (status in ('Pending', 'Submitted')),
  submitted_at timestamptz, created_at timestamptz default now(),
  space text not null default public.current_space() check (space in ('demo', 'live')),
  unique (round_id, position_id, rater_position_id));
create index if not exists behavior_raters_round_idx on public.behavior_raters (round_id);
create index if not exists behavior_raters_rater_idx on public.behavior_raters (rater_position_id);
create index if not exists behavior_raters_pos_idx on public.behavior_raters (position_id);

-- 4. Combined result per person and round (calculated by Group Strategy from the submitted ratings).
create table if not exists public.behavior_results (
  round_id uuid not null references public.behavior_rounds(id) on delete cascade,
  position_id uuid not null references public.positions(id) on delete cascade,
  form text not null,
  total numeric,            -- out of max
  max numeric not null,     -- the form's total weight (30)
  categories jsonb not null default '{}'::jsonb,   -- {"1": 8.4, "2": 4.1, ...}
  raters jsonb not null default '{}'::jsonb,       -- number of submitted ratings per relation, e.g. {"peer": 3}
  calculated_at timestamptz default now(), calculated_by uuid references auth.users(id) default auth.uid(),
  space text not null default public.current_space() check (space in ('demo', 'live')),
  primary key (round_id, position_id));
create index if not exists behavior_results_pos_idx on public.behavior_results (position_id);

alter table public.behavior_rounds enable row level security;
alter table public.behavior_raters enable row level security;
alter table public.behavior_results enable row level security;
grant select, insert, update, delete on public.behavior_rounds, public.behavior_raters, public.behavior_results to authenticated;
revoke all on public.behavior_rounds, public.behavior_raters, public.behavior_results from anon;

-- Demo / Live separation (same rule as every other working table, see 020)
do $$ declare t text; begin
  foreach t in array array['behavior_rounds', 'behavior_raters', 'behavior_results'] loop
    execute format('drop policy if exists space_match on public.%I', t);
    execute format('create policy space_match on public.%I as restrictive for all to authenticated using (space = public.current_space()) with check (space = public.current_space())', t);
  end loop; end $$;

-- Rounds: every linked person can see them; Group admins manage them
drop policy if exists behavior_rounds_r on public.behavior_rounds;
create policy behavior_rounds_r on public.behavior_rounds for select to authenticated using (public.has_position());
drop policy if exists behavior_rounds_w on public.behavior_rounds;
create policy behavior_rounds_w on public.behavior_rounds for all to authenticated using (public.is_group_admin()) with check (public.is_group_admin());

-- Raters: a rater sees only their own assignments; Group admins see and manage all.
-- Raters never write the table directly: they save through submit_behavior() below.
drop policy if exists behavior_raters_r on public.behavior_raters;
create policy behavior_raters_r on public.behavior_raters for select to authenticated using (public.is_group_admin() or public.is_my_position(rater_position_id));
drop policy if exists behavior_raters_w on public.behavior_raters;
create policy behavior_raters_w on public.behavior_raters for all to authenticated using (public.is_group_admin()) with check (public.is_group_admin());

-- Results: Group admins always; once the round is closed, also the person, top management and the planners of the person's unit
create or replace function public.behavior_round_closed(r uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from behavior_rounds where id = r and status = 'Closed') $$;
create or replace function public.unit_of_position(p uuid) returns uuid language sql stable security definer set search_path = public as
$$ select unit_id from positions where id = p $$;
drop policy if exists behavior_results_r on public.behavior_results;
create policy behavior_results_r on public.behavior_results for select to authenticated using (
  public.is_group_admin()
  or (public.behavior_round_closed(round_id) and (public.is_my_position(position_id) or public.sees_all() or public.can_plan_unit(public.unit_of_position(position_id)))));
drop policy if exists behavior_results_w on public.behavior_results;
create policy behavior_results_w on public.behavior_results for all to authenticated using (public.is_group_admin()) with check (public.is_group_admin());

-- A rater saves (draft) or submits their own rating while the round is open. Submitted ratings are locked.
create or replace function public.submit_behavior(rid uuid, scores jsonb, comment text default null, final boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare r behavior_raters; st text; bad int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into r from behavior_raters where id = rid and space = public.current_space() for update;
  if r.id is null or not public.is_my_position(r.rater_position_id) then raise exception 'This rating is not assigned to you'; end if;
  if r.status = 'Submitted' then raise exception 'This rating is already submitted'; end if;
  select status into st from behavior_rounds where id = r.round_id;
  if st is distinct from 'Open' then raise exception 'This evaluation round is not open'; end if;
  if jsonb_typeof(coalesce(scores, '{}'::jsonb)) <> 'object' then raise exception 'Scores must be a list of criteria'; end if;
  select count(*) into bad from jsonb_each(coalesce(scores, '{}'::jsonb)) e
    where jsonb_typeof(e.value) <> 'number' or (e.value::text)::numeric not in (1, 2, 3, 4, 5);
  if bad > 0 then raise exception 'Each score must be 1, 2, 3, 4 or 5'; end if;
  if final and coalesce(scores, '{}'::jsonb) = '{}'::jsonb then raise exception 'Rate at least one criterion before submitting'; end if;
  update behavior_raters set scores = coalesce(submit_behavior.scores, '{}'::jsonb), comment = submit_behavior.comment,
    status = case when final then 'Submitted' else 'Pending' end, submitted_at = case when final then now() end
  where id = rid;
  return case when final then 'Submitted' else 'Saved' end;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.submit_behavior(uuid,jsonb,text,boolean)', 'public.behavior_round_closed(uuid)', 'public.unit_of_position(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop; end $$;

-- Audit trail (same as the other planning tables)
do $$ declare t text; begin
  foreach t in array array['behavior_rounds', 'behavior_raters', 'behavior_results'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit()', t || '_audit', t);
  end loop; end $$;

-- Behavioural part of the final score (the OKR part stays in hr_scale, default 70)
insert into public.app_settings (key, value) values ('behavior_scale', '{"max": 30}') on conflict (key) do nothing;
