-- 060: weekly tracker tasks load straight into Live (supersedes 048's "Demo first; Live when the unit is loaded").
-- Every tracker task now goes into Live for every unit, and links are suggested in Live. Demo still gets a copy so it stays comparable.
-- "Load my unit" keeps working (it only adds what is missing). Additive: nothing is deleted and confirmed links are never overwritten.

create or replace function public._import_tracker_rows(rows jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $f$
declare nd integer; nl integer; skipped jsonb;
begin
  insert into tracker_task_links (unit_id, tracker_unit, tracker_ref, title, owner_name, dept, pct, status, last_week, state, space)
  select o.id, x.u, x.r, x.t, nullif(x.o, ''), nullif(x.d, ''), nullif(x.p, '')::numeric, nullif(x.s, ''), nullif(x.w, '')::date, 'unlinked', 'live'
  from jsonb_to_recordset(rows) as x(u text, r text, t text, o text, d text, s text, p text, w text)
  join org_units o on o.code = x.u and o.kind = 'unit'
  on conflict (space, tracker_unit, tracker_ref) do update set title = excluded.title, owner_name = excluded.owner_name, dept = excluded.dept,
    pct = excluded.pct, status = excluded.status, last_week = excluded.last_week;
  get diagnostics nl = row_count;
  insert into tracker_task_links (unit_id, tracker_unit, tracker_ref, title, owner_name, dept, pct, status, last_week, state, space)
  select o.id, x.u, x.r, x.t, nullif(x.o, ''), nullif(x.d, ''), nullif(x.p, '')::numeric, nullif(x.s, ''), nullif(x.w, '')::date, 'unlinked', 'demo'
  from jsonb_to_recordset(rows) as x(u text, r text, t text, o text, d text, s text, p text, w text)
  join org_units o on o.code = x.u and o.kind = 'unit'
  on conflict (space, tracker_unit, tracker_ref) do update set title = excluded.title, owner_name = excluded.owner_name, dept = excluded.dept,
    pct = excluded.pct, status = excluded.status, last_week = excluded.last_week;
  get diagnostics nd = row_count;
  select coalesce(jsonb_agg(distinct x.u), '[]'::jsonb) into skipped
    from jsonb_to_recordset(rows) as x(u text) where not exists (select 1 from org_units o where o.code = x.u and o.kind = 'unit');
  return jsonb_build_object('demo', nd, 'live', nl, 'skipped_units', skipped);
end $f$;
revoke execute on function public._import_tracker_rows(jsonb) from anon, authenticated, public;

create or replace function public.sync_suggest(token text, unit_code text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $f$
declare u uuid; n integer := 0;
begin
  if not public._sync_token_ok(token) then raise exception 'Not allowed'; end if;
  select id into u from org_units where code = unit_code and kind = 'unit';
  if u is null then return 0; end if;
  n := public._suggest_tracker_links(u, 'live') + public._suggest_tracker_links(u, 'demo');
  return n;
end $f$;
revoke execute on function public.sync_suggest(text, text) from public;
grant execute on function public.sync_suggest(text, text) to anon, authenticated;
