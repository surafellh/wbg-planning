-- 025: functions weight only the seven Group pillars. Marketing: its Group-pillar values only (Electric pillars 8–13 dropped);
-- PMO: v1.1 Standard. HR gave 0% to I, IV and VI; those three are suggested values (source 'suggested').
with w(u,a,src) as (values
('Group Marketing Function','{5,10,5,15,5,10,10}','{s,s,s,s,s,s,s}'),
('HR and General Service','{5,11,22,5,56,5,11}','{g,s,s,g,s,g,s}'),
('PMO','{30,10,10,5,10,15,20}','{s,s,s,s,s,s,s}'))
update public.pillar_focus f set focus = (w.a::int[])[g.sort+1], source = case (w.src::text[])[g.sort+1] when 'g' then 'suggested' else 'unit submission' end
from w join public.org_units o on o.name = w.u and o.kind = 'unit' cross join public.group_pillars g
where f.unit_id = o.id and f.pillar_id = g.id;
