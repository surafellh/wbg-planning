-- 061: tracker link suggestions no longer time out on big units (Wagwago Electric, Niyat, HRM ...).
-- Same scoring as 048 (65% task words vs activity name, 35% vs key result title, +0.1 owner-name match, link when score >= 0.2),
-- but pairs are found by joining on shared words instead of scoring every task against every activity.
-- Checked on csco (Demo): 111 of 111 suggested links identical to the old function.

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
  p1 as (select t.id tid, a.id aid, count(*) c from t cross join lateral unnest(t.tw) w join a on w = any (a.aw) group by 1, 2),
  p2 as (select t.id tid, a.id aid, count(*) c from t cross join lateral unnest(t.tw) w join a on w = any (a.kw) group by 1, 2),
  pairs as (select tid, aid from p1 union select tid, aid from p2),
  sc as (
    select pr.tid, pr.aid,
      coalesce(p1.c, 0)::numeric / nullif(sqrt(cardinality(t.tw)::numeric * cardinality(a.aw)::numeric), 0) * 0.65
      + coalesce(p2.c, 0)::numeric / nullif(sqrt(cardinality(t.tw)::numeric * cardinality(a.kw)::numeric), 0) * 0.35
      + case when exists (select 1 from unnest(t.fn) f where length(f) > 2 and a.own like '%' || f || '%') then 0.1 else 0 end score
    from pairs pr join t on t.id = pr.tid join a on a.id = pr.aid
      left join p1 on p1.tid = pr.tid and p1.aid = pr.aid left join p2 on p2.tid = pr.tid and p2.aid = pr.aid),
  best as (select distinct on (tid) tid, aid, score from sc order by tid, score desc, aid)
  update tracker_task_links x set
    activity_line_id = case when b.score >= 0.2 then b.aid end,
    state = case when b.score >= 0.2 then 'suggested' else 'unlinked' end,
    confidence = case when b.score >= 0.2 then round(b.score, 3) end,
    method = case when b.score >= 0.2 then 'text' end
  from t left join best b on b.tid = t.id
  where x.id = t.id and exists (select 1 from a);
  get diagnostics n = row_count;
  return n;
end $f$;
revoke execute on function public._suggest_tracker_links(uuid, text) from anon, authenticated, public;
