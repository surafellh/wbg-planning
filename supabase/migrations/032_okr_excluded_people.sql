-- 032: people whose OKRs are hidden and left out of measurement (Daniel Azenaw, Gebrewahd).
alter table public.positions add column if not exists okr_excluded boolean not null default false;
update public.positions set okr_excluded = true where id in ('8fca2962-9e2a-4810-a0b4-4adb8c0e7456', 'eed2dbb0-1683-5ccf-9465-c831f070eaa0');
update public.objectives set status = 'Archived', state = 'dropped', state_reason = 'Owner excluded from OKR measurement'
 where owner_position_id in (select id from public.positions where okr_excluded);
