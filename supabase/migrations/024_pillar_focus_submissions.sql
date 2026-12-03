-- 024: focus values from the units' own strategy-alignment submissions (Dec 2026). Electric-specific pillars 8–13 in the
-- Marketing submission are folded into the matching Group pillar; HR's nine HR programmes are mapped to Group pillars.
with w(u,a) as (values
('Group Finance Function','{20,10,25,5,10,10,20}'),('Corporate Supply Chain','{10,10,45,10,5,10,10}'),('PMO','{30,10,10,5,10,15,20}'),
('Group Marketing Function','{8,18,10,30,7,10,17}'),('HR and General Service','{0,11,22,0,56,0,11}'),('Group Technology Office','{10,30,20,15,10,8,7}'),('Group IA & BA','{20,15,25,10,15,5,10}'))
update public.pillar_focus f set focus = (w.a::int[])[g.sort+1], source = 'unit submission'
from w join public.org_units o on o.name = w.u and o.kind = 'unit' cross join public.group_pillars g
where f.unit_id = o.id and f.pillar_id = g.id;
