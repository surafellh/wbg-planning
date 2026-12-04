-- 027: Wagwago Corporate is the sum of the corporate functions, not an entity of its own: excluded from the pillar matrix.
-- Wagwago Electric's fixed share of Capital Growth set to 60%.
update public.app_settings set value = value || jsonb_build_object('exclude', jsonb_build_array((select id from public.org_units where name = 'Wagwago Corporate' and kind = 'unit')))
where key = 'pillar_contribution';
update public.pillar_focus f set pinned = 60 from public.org_units o, public.group_pillars g
where f.unit_id = o.id and o.name = 'Wagwago Electric' and o.kind = 'unit' and f.pillar_id = g.id and g.code = 'I';
