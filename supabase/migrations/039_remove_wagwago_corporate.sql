-- "Wagwago Corporate" is only a name for all group functions together, not a unit: remove it and anything pointing at it.
do $$
declare r record; cid uuid := (select id from public.org_units where name = 'Wagwago Corporate');
begin
  if cid is null then return; end if;
  for r in select c.conrelid::regclass t, a.attname col from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
           where c.contype = 'f' and c.confrelid = 'public.org_units'::regclass and c.conrelid <> 'public.org_units'::regclass loop
    execute format('delete from %s where %I = $1', r.t, r.col) using cid;
  end loop;
  update public.app_settings set value = jsonb_set(value, '{exclude}', coalesce((select jsonb_agg(e) from jsonb_array_elements(value->'exclude') e where e #>> '{}' <> cid::text), '[]'::jsonb))
  where key = 'pillar_contribution';
  delete from public.org_units where id = cid;
end $$;
