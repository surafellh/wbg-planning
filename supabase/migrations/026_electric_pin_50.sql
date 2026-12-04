-- 026: Wagwago Electric's fixed share of Capital Growth (I) lowered from 70% to 50%.
update public.pillar_focus f set pinned = 50 from public.org_units o, public.group_pillars g
where f.unit_id = o.id and o.name = 'Wagwago Electric' and o.kind = 'unit' and f.pillar_id = g.id and g.code = 'I';
