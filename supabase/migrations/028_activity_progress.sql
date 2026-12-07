-- 028: ERP activity progress. Each annual activity line keeps its owner (the person named in the operating plan,
-- otherwise the owner of its linked key result), its monthly plan and its monthly actual (from the ERP's Plan vs Actual).
alter table public.activity_plan_lines
  add column if not exists erp_activity_id integer,
  add column if not exists org_unit_id uuid references public.org_units(id) on delete set null,
  add column if not exists owner_position_id uuid references public.positions(id) on delete set null,
  add column if not exists responsible text,
  add column if not exists plan_name text,
  add column if not exists actual_monthly numeric[],
  add column if not exists synced_at timestamptz;
create index if not exists activity_plan_lines_owner_idx on public.activity_plan_lines(owner_position_id);
create index if not exists activity_plan_lines_kr_idx on public.activity_plan_lines(key_result_id);
alter table public.key_results add column if not exists erp_line_id integer, add column if not exists erp_score numeric, add column if not exists erp_actual numeric;
-- known_people also holds the weekly tracker's sign-in emails (loaded 7 Dec 2026) so ERP employees can be matched to an email.
