alter table public.positions add column if not exists reports_to_position_id uuid references public.positions(id) on delete set null;
-- set_reports_to(pid, boss): see applied migration 056 (unit head / planning head / group admin only, same unit, loop check)
