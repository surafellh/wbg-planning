-- 025: expert rating of focus (I..VII) and size (index, Wagwago Electric = 100) for all 16 units, based on the units'
-- alignment submissions and their FY2026/27 OKRs. Electric keeps a fixed 70% of Capital Growth (I); the VII pin is removed.
with w(u,a,s) as (values
('Wagwago Electric','{20,10,35,15,10,5,5}',100),('Niyat Consultancy','{10,25,20,25,10,5,5}',6),('Wanza Logistics PLC','{10,15,25,25,10,10,5}',6),
('Trucksload Logistics Solutions PLC','{10,25,20,20,10,10,5}',2),('Geez ED Tech','{10,20,15,25,15,5,10}',3),('Wagwago Corporate','{15,5,25,35,5,10,5}',10),
('Corporate Supply Chain','{10,10,45,10,5,10,10}',10),('Group Finance Function','{30,10,25,5,5,10,15}',6),('HR and General Service','{5,10,20,5,45,5,10}',5),
('PMO','{25,10,25,5,10,10,15}',4),('Group Technology Office','{10,30,20,15,10,8,7}',4),('Group Research & Development','{10,40,20,5,10,5,10}',3),
('Group Strategy Office','{20,5,30,10,10,10,15}',3),('Group Marketing Function','{5,15,10,35,10,15,10}',2.5),('Group IA & BA','{20,15,25,10,15,5,10}',2),
('Lead Executive Assistance (LEA)','{10,10,30,5,15,20,10}',1))
, f as (update public.pillar_focus f set focus=(w.a::int[])[g.sort+1], source='expert rating',
   pinned = case when o.name='Wagwago Electric' and g.code='I' then 70 else null end
   from w join public.org_units o on o.name=w.u and o.kind='unit' cross join public.group_pillars g where f.unit_id=o.id and f.pillar_id=g.id returning 1)
, s as (insert into public.unit_size(unit_id,size,basis) select o.id, w.s, 'Expert size index (Wagwago Electric = 100)' from w join public.org_units o on o.name=w.u and o.kind='unit'
   on conflict (unit_id) do update set size=excluded.size, basis=excluded.basis returning 1)
update public.app_settings set value = value || '{"floor_pct":1,"alpha":0.5}' where key='pillar_contribution';
