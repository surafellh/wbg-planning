-- Move goals whose Group goal code sits under another pillar to the unit pillar that matches it (demo).
update public.unit_goals ug set pillar_id = p.id from public.unit_pillars p
where ug.space='demo' and p.space='demo' and p.unit_id=ug.unit_id and p.code='III'
  and ug.name in ('Standardize and scale operational processes',
                  'TL-P3-G1. Build highly reliable, standardized, and scalable operational systems that support sustainable growth');
update public.unit_goals ug set pillar_id = p.id from public.unit_pillars p
where ug.space='demo' and p.space='demo' and p.unit_id=ug.unit_id and p.code='VII'
  and ug.name like 'TL-P4-G1.%';
