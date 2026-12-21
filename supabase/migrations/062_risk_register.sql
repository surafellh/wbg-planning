-- 062: Risk register (identification, assessment on a 3x3 matrix, mitigation, monitoring, review history).
-- Same model as the ERP Risk Register (Likelihood 1-3 x Impact 1-3), plus residual rating, due date, link to a strategic goal and a review log.
create table if not exists public.risks(
  id uuid primary key default gen_random_uuid(),
  code text,
  title text not null,
  description text,
  category text,
  department text,
  unit_id uuid references public.org_units(id) on delete set null,
  unit_goal_id uuid references public.unit_goals(id) on delete set null,
  likelihood int check (likelihood between 1 and 3),
  impact int check (impact between 1 and 3),
  score int generated always as (likelihood * impact) stored,
  mitigation text,
  owner_name text,
  monitoring text,
  priority text check (priority in ('Low','Medium','High','Immediate')),
  status text not null default 'Draft' check (status in ('Draft','Active','Mitigated','Closed')),
  due_date date,
  residual_likelihood int check (residual_likelihood between 1 and 3),
  residual_impact int check (residual_impact between 1 and 3),
  next_review date,
  source_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  space text not null default public.current_space() check (space in ('demo','live'))
);
create table if not exists public.risk_reviews(
  id uuid primary key default gen_random_uuid(),
  risk_id uuid not null references public.risks(id) on delete cascade,
  review_date date not null default current_date,
  likelihood int check (likelihood between 1 and 3),
  impact int check (impact between 1 and 3),
  status text,
  note text,
  reviewed_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  space text not null default public.current_space() check (space in ('demo','live'))
);
create index if not exists risks_space_idx on public.risks(space);
create index if not exists risk_reviews_space_idx on public.risk_reviews(space);
create index if not exists risk_reviews_risk_idx on public.risk_reviews(risk_id);

do $$ declare t text; begin foreach t in array array['risks','risk_reviews'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists space_match on public.%I', t);
  execute format('create policy space_match on public.%I as restrictive for all using (space = public.current_space()) with check (space = public.current_space())', t);
end loop; end $$;

-- read: Group-wide viewers see every risk; a unit sees its own; group-level risks (no unit) are visible to anyone with a position
drop policy if exists risks_r on public.risks;
create policy risks_r on public.risks for select to authenticated using (
  (select public.sees_all()) or (unit_id is not null and public.can_see_unit(unit_id)) or (unit_id is null and public.has_position()));
-- write: the unit's planners; group-level risks by Group Strategy / admin only
drop policy if exists risks_w on public.risks;
create policy risks_w on public.risks for all to authenticated
  using (public.is_group_admin() or (unit_id is not null and public.can_plan_unit(unit_id)))
  with check (public.is_group_admin() or (unit_id is not null and public.can_plan_unit(unit_id)));

drop policy if exists risk_reviews_r on public.risk_reviews;
create policy risk_reviews_r on public.risk_reviews for select to authenticated using (
  exists(select 1 from public.risks k where k.id = risk_id));
drop policy if exists risk_reviews_w on public.risk_reviews;
create policy risk_reviews_w on public.risk_reviews for all to authenticated
  using (exists(select 1 from public.risks k where k.id = risk_id and (public.is_group_admin() or (k.unit_id is not null and public.can_plan_unit(k.unit_id)))))
  with check (exists(select 1 from public.risks k where k.id = risk_id and (public.is_group_admin() or (k.unit_id is not null and public.can_plan_unit(k.unit_id)))));

do $$ declare t text; begin foreach t in array array['risks','risk_reviews'] loop
  execute format('drop trigger if exists %I on public.%I', t||'_audit', t);
  execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit()', t||'_audit', t); end loop; end $$;
