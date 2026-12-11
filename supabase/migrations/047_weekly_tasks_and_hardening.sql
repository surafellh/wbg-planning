-- 047: weekly tracker tasks into the app (all units, Demo and Live), suggested links to monthly activities, and security hardening.
-- Additive. Tracker tasks are a read-only snapshot; a link is evidence only and never changes a score.

-- ---------- Security hardening ----------
revoke execute on function public.audit() from anon, public;
revoke execute on function public.check_deliverable_files() from anon, public;
revoke execute on function public.record_activity_actual(uuid, integer, numeric) from anon, public;
grant execute on function public.record_activity_actual(uuid, integer, numeric) to authenticated;
do $$ declare r record; begin
  for r in select p.oid::regprocedure f from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('current_space', 'adopt_okr', 'objective_key', 'link_unit_goal', '_uo_dump', '_uo_objs', '_uo_krs', '_uo_apply', '_uo_apply_text', '_uo_root_goal', '_uo_major_goal', '_uo_cascade', 'live_id')
  loop execute 'alter function ' || r.f || ' set search_path = public, pg_temp'; end loop;
end $$;

-- ---------- Word matching (same rule as the Tracker links page) ----------
create or replace function public.tracker_words(s text) returns text[] language sql immutable set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct w), '{}') from (
    select regexp_replace(x, '(ing|ed|es|s)$', '') w
    from regexp_split_to_table(regexp_replace(lower(coalesce(s, '')), '[^a-z0-9 ]+', ' ', 'g'), '\s+') x
    where length(x) > 2 and x <> all (array['the','and','for','with','of','to','in','on','a','an','all','from','by','at','is','are','that','this','weekly','monthly'])) q $$;
create or replace function public.tracker_overlap(a text[], b text[]) returns numeric language sql immutable set search_path = public, pg_temp as $$
  select case when cardinality(a) = 0 or cardinality(b) = 0 then 0
    else (select count(*) from unnest(a) x where x = any (b))::numeric / sqrt(cardinality(a)::numeric * cardinality(b)::numeric) end $$;

-- ---------- Suggest the activity each unlinked task most likely delivers ----------
create or replace function public.suggest_tracker_links(unit uuid, sp text default null) returns integer
language plpgsql security definer set search_path = public, pg_temp as $f$
declare s text := coalesce(sp, public.current_space()); n integer;
begin
  if not (public.is_group_admin() or public.can_plan_unit(unit)) then raise exception 'Not allowed for this unit'; end if;
  with a as (
    select l.id, public.tracker_words(l.name) aw, public.tracker_words(k.title) kw, lower(coalesce(p.holder_name, '')) own
    from activity_plan_lines l left join key_results k on k.id = l.key_result_id left join positions p on p.id = l.owner_position_id
    where l.space = s and l.unit_id = unit and (l.erp_activity_id is not null or l.source = 'app') and coalesce(p.okr_excluded, false) = false),
  t as (
    select x.id, public.tracker_words(coalesce(x.title, '') || ' ' || coalesce(x.dept, '') || ' ' || coalesce(x.goal, '')) tw,
      regexp_split_to_array(lower(coalesce(x.owner_name, '')), '[\s&/,]+') fn
    from tracker_task_links x
    where x.space = s and x.unit_id = unit and (x.state = 'unlinked' or (x.state = 'suggested' and coalesce(x.method, '') <> 'manual'))),
  sc as (
    select t.id tid, a.id aid,
      public.tracker_overlap(t.tw, a.aw) * 0.65 + public.tracker_overlap(t.tw, a.kw) * 0.35
      + case when exists (select 1 from unnest(t.fn) f where length(f) > 2 and a.own like '%' || f || '%') then 0.1 else 0 end score
    from t cross join a),
  best as (select distinct on (tid) tid, aid, score from sc order by tid, score desc)
  update tracker_task_links x set
    activity_line_id = case when b.score >= 0.2 then b.aid end,
    state = case when b.score >= 0.2 then 'suggested' else 'unlinked' end,
    confidence = case when b.score >= 0.2 then round(b.score, 3) end,
    method = case when b.score >= 0.2 then 'text' end
  from best b where x.id = b.tid;
  get diagnostics n = row_count;
  return n;
end $f$;
revoke execute on function public.suggest_tracker_links(uuid, text) from anon, public;
grant execute on function public.suggest_tracker_links(uuid, text) to authenticated;

-- ---------- Confirm every suggestion at or above a match score (the unit's planners) ----------
create or replace function public.confirm_suggested_links(unit uuid, min_score numeric default 0.5) returns integer
language plpgsql security definer set search_path = public, pg_temp as $f$
declare n integer;
begin
  if not (public.is_group_admin() or public.can_plan_unit(unit)) then raise exception 'Not allowed for this unit'; end if;
  update tracker_task_links set state = 'confirmed', linked_by = auth.uid(), linked_at = now()
    where space = public.current_space() and unit_id = unit and state = 'suggested' and activity_line_id is not null and coalesce(confidence, 0) >= min_score;
  get diagnostics n = row_count;
  return n;
end $f$;
revoke execute on function public.confirm_suggested_links(uuid, numeric) from anon, public;
grant execute on function public.confirm_suggested_links(uuid, numeric) to authenticated;

-- ---------- Load tracker tasks (Group Strategy): into Demo and Live, links kept, suggestions made ----------
-- rows: [{u: tracker unit id, r: task code, t: title, o: owner, d: department, s: status, p: percent, w: last week (date)}]
create or replace function public.import_tracker_tasks(rows jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $f$
declare sp text; n integer; res jsonb := '{}'::jsonb; skipped jsonb; u record; sug integer := 0;
begin
  if not public.is_group_admin() then raise exception 'Only Group Strategy can load tracker tasks'; end if;
  foreach sp in array array['demo', 'live'] loop
    insert into tracker_task_links (unit_id, tracker_unit, tracker_ref, title, owner_name, dept, pct, status, last_week, state, space)
    select o.id, x.u, x.r, x.t, nullif(x.o, ''), nullif(x.d, ''), nullif(x.p, '')::numeric, nullif(x.s, ''), nullif(x.w, '')::date, 'unlinked', sp
    from jsonb_to_recordset(rows) as x(u text, r text, t text, o text, d text, s text, p text, w text)
    join org_units o on o.code = x.u and o.kind = 'unit'
    on conflict (space, tracker_unit, tracker_ref) do update set title = excluded.title, owner_name = excluded.owner_name, dept = excluded.dept,
      pct = excluded.pct, status = excluded.status, last_week = excluded.last_week;
    get diagnostics n = row_count;
    res := res || jsonb_build_object(sp, n);
  end loop;
  select coalesce(jsonb_agg(distinct x.u), '[]'::jsonb) into skipped
    from jsonb_to_recordset(rows) as x(u text) where not exists (select 1 from org_units o where o.code = x.u and o.kind = 'unit');
  for u in select distinct o.id from jsonb_to_recordset(rows) as x(u text) join org_units o on o.code = x.u and o.kind = 'unit' loop
    foreach sp in array array['demo', 'live'] loop sug := sug + public.suggest_tracker_links(u.id, sp); end loop;
  end loop;
  insert into import_log(source, rows_read, rows_created, note) values ('tracker-tasks', jsonb_array_length(rows), coalesce((res->>'demo')::int, 0), 'weekly tasks snapshot');
  return res || jsonb_build_object('suggested', sug, 'skipped_units', skipped);
end $f$;
revoke execute on function public.import_tracker_tasks(jsonb) from anon, public;
grant execute on function public.import_tracker_tasks(jsonb) to authenticated;
