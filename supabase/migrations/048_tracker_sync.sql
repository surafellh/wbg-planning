-- 048: tracker tasks load into Demo only; Live gets a unit's tasks when the unit is loaded; scheduled automatic copy.
-- Additive. A shared secret (kept in the repo's Actions secrets, only its hash here) lets the scheduled job write tasks and suggestions; nothing else.

create table if not exists public.sync_tokens (name text primary key, hash text not null);
alter table public.sync_tokens enable row level security;           -- no policy: nobody reads it through the API
revoke all on public.sync_tokens from anon, authenticated;

create or replace function public._sync_token_ok(t text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from sync_tokens where name = 'tracker' and hash = encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex')) $$;
revoke execute on function public._sync_token_ok(text) from anon, authenticated, public;

-- core matching (no permission check; the callers check)
create or replace function public._suggest_tracker_links(unit uuid, sp text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $f$
declare n integer;
begin
  with a as (
    select l.id, public.tracker_words(l.name) aw, public.tracker_words(k.title) kw, lower(coalesce(p.holder_name, '')) own
    from activity_plan_lines l left join key_results k on k.id = l.key_result_id left join positions p on p.id = l.owner_position_id
    where l.space = sp and l.unit_id = unit and (l.erp_activity_id is not null or l.source = 'app') and coalesce(p.okr_excluded, false) = false),
  t as (
    select x.id, public.tracker_words(coalesce(x.title, '') || ' ' || coalesce(x.dept, '') || ' ' || coalesce(x.goal, '')) tw,
      regexp_split_to_array(lower(coalesce(x.owner_name, '')), '[\s&/,]+') fn
    from tracker_task_links x
    where x.space = sp and x.unit_id = unit and (x.state = 'unlinked' or (x.state = 'suggested' and coalesce(x.method, '') <> 'manual'))),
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
revoke execute on function public._suggest_tracker_links(uuid, text) from anon, authenticated, public;

create or replace function public.suggest_tracker_links(unit uuid, sp text default null) returns integer
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if not (public.is_group_admin() or public.can_plan_unit(unit)) then raise exception 'Not allowed for this unit'; end if;
  return public._suggest_tracker_links(unit, coalesce(sp, public.current_space()));
end $f$;

-- core import: every task into Demo; into Live only for units that already have tasks in Live (a loaded unit stays fresh)
create or replace function public._import_tracker_rows(rows jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $f$
declare nd integer; nl integer; skipped jsonb;
begin
  insert into tracker_task_links (unit_id, tracker_unit, tracker_ref, title, owner_name, dept, pct, status, last_week, state, space)
  select o.id, x.u, x.r, x.t, nullif(x.o, ''), nullif(x.d, ''), nullif(x.p, '')::numeric, nullif(x.s, ''), nullif(x.w, '')::date, 'unlinked', 'demo'
  from jsonb_to_recordset(rows) as x(u text, r text, t text, o text, d text, s text, p text, w text)
  join org_units o on o.code = x.u and o.kind = 'unit'
  on conflict (space, tracker_unit, tracker_ref) do update set title = excluded.title, owner_name = excluded.owner_name, dept = excluded.dept,
    pct = excluded.pct, status = excluded.status, last_week = excluded.last_week;
  get diagnostics nd = row_count;
  insert into tracker_task_links (unit_id, tracker_unit, tracker_ref, title, owner_name, dept, pct, status, last_week, state, space)
  select o.id, x.u, x.r, x.t, nullif(x.o, ''), nullif(x.d, ''), nullif(x.p, '')::numeric, nullif(x.s, ''), nullif(x.w, '')::date, 'unlinked', 'live'
  from jsonb_to_recordset(rows) as x(u text, r text, t text, o text, d text, s text, p text, w text)
  join org_units o on o.code = x.u and o.kind = 'unit'
  where exists (select 1 from tracker_task_links l where l.space = 'live' and l.unit_id = o.id)
  on conflict (space, tracker_unit, tracker_ref) do update set title = excluded.title, owner_name = excluded.owner_name, dept = excluded.dept,
    pct = excluded.pct, status = excluded.status, last_week = excluded.last_week;
  get diagnostics nl = row_count;
  select coalesce(jsonb_agg(distinct x.u), '[]'::jsonb) into skipped
    from jsonb_to_recordset(rows) as x(u text) where not exists (select 1 from org_units o where o.code = x.u and o.kind = 'unit');
  return jsonb_build_object('demo', nd, 'live', nl, 'skipped_units', skipped);
end $f$;
revoke execute on function public._import_tracker_rows(jsonb) from anon, authenticated, public;

-- Group Strategy, from the page: send in batches of about 150 rows
create or replace function public.import_tracker_tasks(rows jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if not public.is_group_admin() then raise exception 'Only Group Strategy can load tracker tasks'; end if;
  return public._import_tracker_rows(rows);
end $f$;

-- the scheduled job
create or replace function public.import_tracker_tasks_scheduled(token text, rows jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if not public._sync_token_ok(token) then raise exception 'Not allowed'; end if;
  return public._import_tracker_rows(rows);
end $f$;
revoke execute on function public.import_tracker_tasks_scheduled(text, jsonb) from public;
grant execute on function public.import_tracker_tasks_scheduled(text, jsonb) to anon, authenticated;

create or replace function public.sync_suggest(token text, unit_code text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $f$
declare u uuid; n integer := 0;
begin
  if not public._sync_token_ok(token) then raise exception 'Not allowed'; end if;
  select id into u from org_units where code = unit_code and kind = 'unit';
  if u is null then return 0; end if;
  n := public._suggest_tracker_links(u, 'demo');
  if exists (select 1 from tracker_task_links where space = 'live' and unit_id = u) then n := n + public._suggest_tracker_links(u, 'live'); end if;
  return n;
end $f$;
revoke execute on function public.sync_suggest(text, text) from public;
grant execute on function public.sync_suggest(text, text) to anon, authenticated;

-- "Load my unit": the unit's weekly tasks come along into Live (links are suggested right after)
create or replace function public.copy_tracker_tasks_to_live(unit uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp as $f$
declare n integer;
begin
  if not (public.is_group_admin() or public.can_plan_unit(unit)) then raise exception 'Not allowed for this unit'; end if;
  insert into tracker_task_links (unit_id, tracker_unit, tracker_ref, title, owner_name, dept, goal, pct, status, last_week, state, space)
  select d.unit_id, d.tracker_unit, d.tracker_ref, d.title, d.owner_name, d.dept, d.goal, d.pct, d.status, d.last_week, 'unlinked', 'live'
  from tracker_task_links d where d.space = 'demo' and d.unit_id = unit
  on conflict (space, tracker_unit, tracker_ref) do update set title = excluded.title, owner_name = excluded.owner_name, dept = excluded.dept,
    pct = excluded.pct, status = excluded.status, last_week = excluded.last_week;
  get diagnostics n = row_count;
  return n;
end $f$;
revoke execute on function public.copy_tracker_tasks_to_live(uuid) from anon, public;
grant execute on function public.copy_tracker_tasks_to_live(uuid) to authenticated;
