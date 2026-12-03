-- 023: a unit's share of a pillar can be fixed (e.g. Wagwago Electric = 70% of Capital Growth and Sustainable Growth, as in the
-- manager's alignment matrix). The rest of the column is split among the other units by the size × focus rule.
alter table public.pillar_focus add column if not exists pinned numeric check (pinned is null or (pinned >= 0 and pinned <= 100));
update public.pillar_focus f set pinned = 70 from org_units o, group_pillars g where f.unit_id = o.id and o.name = 'Wagwago Electric' and o.kind = 'unit' and f.pillar_id = g.id and g.code in ('I','VII');
