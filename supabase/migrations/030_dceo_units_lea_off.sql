-- 030: LEA set aside for now (to come back later as CEO Office); the two Deputy CEO offices added as units.
update public.org_units set active = false, pilot = false where name = 'Lead Executive Assistance (LEA)' and kind = 'unit';
delete from public.unit_goals where unit_id = (select id from public.org_units where name = 'Lead Executive Assistance (LEA)' and kind = 'unit') and space = 'live';
delete from public.unit_pillars where unit_id = (select id from public.org_units where name = 'Lead Executive Assistance (LEA)' and kind = 'unit') and space = 'live';
insert into public.org_units (id, code, name, kind, unit_type, parent_id, unit_id, revenue_model, sort, pilot, active)
select v.id::uuid, v.code, v.name, 'unit', 'function', g.id, v.id::uuid, 'none', v.sort, true, true
from (values ('0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b01', 'dceo-bu-operations', 'DCEO – Business Unit Operations', 90),
             ('0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b02', 'dceo-strategy-transformation', 'DCEO – Strategy and Transformation', 91)) v(id, code, name, sort)
cross join (select id from public.org_units where kind = 'group' limit 1) g
on conflict (id) do nothing;
update public.positions set org_unit_id = '0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b02', unit_id = '0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b02',
  title = 'Deputy CEO – Strategy and Transformation', role = 'executive', level = 'unit', holder_name = 'Assefa Yohannes', status = 'Filled'
 where email = 'assefa.y@wagwagoelectric.com';
insert into public.positions (id, org_unit_id, unit_id, title, level, role, holder_name, email, status, sort)
select '0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b11', '0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b01', '0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b01', 'Deputy CEO – Business Unit Operations', 'unit', 'executive', 'Asefa Kassa', 'assefa.k@wagwagoelectric.com', 'Filled', 0
where not exists (select 1 from public.positions where lower(email) = 'assefa.k@wagwagoelectric.com');
update public.app_settings set value = jsonb_set(value, '{exclude}', coalesce(value->'exclude', '[]'::jsonb) || '["0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b01","0d6a2f1e-1c11-4d3a-9e01-5b1a7c2e0b02"]'::jsonb)
 where key = 'pillar_contribution';
