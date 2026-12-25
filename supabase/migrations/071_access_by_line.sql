-- 071: who sees whose work. People see themselves and the people under them, never sideways. What is above them is shown as text, without results.
-- HR sees everyone, only while the HR view is open. A department without a head gets an acting head until a proper one comes.

alter table positions add column if not exists acting boolean not null default false;
alter table positions add column if not exists hr_view boolean;
alter table positions add column if not exists finance_view boolean;
alter table org_units add column if not exists acting_off boolean not null default false;

-- ---------- who I am ----------
create or replace function public.sees_all() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from positions where user_id = auth.uid() and status <> 'Archived' and (role in ('super_admin', 'group_strategy', 'executive') or group_access)) $$;

/* HR: the heads of HR (of the Group, or of a unit's own HR department) and anyone Group Strategy gives the HR view to. */
create or replace function public.hr_scope() returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce((select s from (select case when p.hr_view is false then 'none' when p.hr_view then 'group' when p.role <> 'employee' and not p.acting and (is_hr_org(p.org_unit_id) or (p.role = 'unit_head' and is_hr_org(p.unit_id))) then _scope_of(p) else 'none' end s
    from positions p where p.user_id = auth.uid() and p.status <> 'Archived') x order by array_position(array['group', 'unit', 'none'], s) limit 1), 'none') $$;
create or replace function public.hr_on() returns text language sql stable security definer set search_path to 'public' as $$
  select case when coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-view', '') = 'hr' then public.hr_scope() else 'none' end $$;
create or replace function public.reads_all() returns boolean language sql stable security definer set search_path to 'public' as $$ select public.sees_all() or public.hr_on() = 'group' $$;
create or replace function public.can_see_unit(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.reads_all() or exists(select 1 from positions where user_id = auth.uid() and unit_id = u and status <> 'Archived') $$;

/* Finance: the heads of the Group's finance function and anyone Group Strategy gives the finance view to. It opens money figures of every unit, not people's results. */
create or replace function public.finance_scope() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from positions p join org_units u on u.id = p.unit_id where p.user_id = auth.uid() and p.status <> 'Archived' and p.finance_view is distinct from false
    and (p.finance_view or (p.role <> 'employee' and not p.acting and coalesce(u.unit_type, '') <> 'business' and u.name ~* '\mfinance\M'))) $$;
create or replace function public.finance_on() returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-view', '') = 'finance' and public.finance_scope() $$;

/* The departments I lead, with everything below. A department head placed straight under a unit that has its own head, or a
   division head placed straight in a department that has its own head, leads the people who report to them, not the whole of it. */
create or replace function public.my_lead_org_ids() returns uuid[] language sql stable security definer set search_path to 'public' as $$
  with recursive t as (
    select o.id from org_units o join positions p on p.org_unit_id = o.id where p.user_id = auth.uid() and p.status <> 'Archived' and p.role in ('dept_head', 'div_head', 'finance')
      and not (o.kind = 'unit' and (p.role = 'finance' or exists(select 1 from positions h where h.org_unit_id = o.id and h.role = 'unit_head' and h.holder_name is not null and h.status not in ('Archived', 'Vacant'))))
      and not (o.kind = 'department' and p.role = 'div_head' and exists(select 1 from positions h where h.org_unit_id = o.id and h.role = 'dept_head' and h.holder_name is not null and h.status not in ('Archived', 'Vacant')))
    union select c.id from org_units c join t on c.parent_id = t.id)
  select coalesce(array_agg(id), '{}') from t $$;

/* Units whose whole plan I look after: unit heads, planning heads and people who plan for their unit. */
create or replace function public.my_whole_units() returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select unit_id from positions where user_id = auth.uid() and status <> 'Archived' and unit_id is not null and (role in ('unit_head', 'planning_head') or plans_for_unit)
  union select unit_id from positions where user_id = auth.uid() and status <> 'Archived' and unit_id is not null and (select public.hr_on()) = 'unit' $$;
create or replace function public.my_result_orgs() returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select unnest(public.my_lead_org_ids()) union select id from org_units where coalesce(unit_id, id) in (select public.my_whole_units()) $$;

/* The people whose work I see: me, those in the departments I lead, and those who report to me (directly or through someone).
   The ERP reporting line counts whatever role the manager was given in the app. Nobody sees the people above them, also when they lead the department those sit in.
   Two heads in the same place are colleagues: neither sees the other, unless one plans for the unit. */
create or replace function public.above_me() returns setof uuid language sql stable security definer set search_path to 'public' as $$
  with recursive a as (select reports_to_position_id id, 1 n from positions where user_id = auth.uid() and status <> 'Archived' and reports_to_position_id is not null
    union select p.reports_to_position_id, n + 1 from positions p join a on a.id = p.id where p.reports_to_position_id is not null and n < 12) select id from a $$;
create or replace function public.my_people() returns setof uuid language sql stable security definer set search_path to 'public' as $$
  with recursive me as (select * from positions where user_id = auth.uid() and status <> 'Archived'),
  under as (select id from me union select p.id from positions p join under u on p.reports_to_position_id = u.id),
  lead as (select unnest(public.my_lead_org_ids()) org)
  select id from under
  union select p.id from positions p where p.unit_id in (select unit_id from me where role = 'planning_head' or plans_for_unit) or ((select public.hr_on()) = 'unit' and p.unit_id in (select unit_id from me))
  union select p.id from positions p join me on me.role = 'unit_head' and me.unit_id = p.unit_id where not (p.role = 'unit_head' and p.org_unit_id = me.org_unit_id and p.status <> 'Archived')
  union select p.id from positions p join lead on lead.org = p.org_unit_id where p.id not in (select public.above_me()) and not exists(select 1 from me where me.org_unit_id = p.org_unit_id and me.role = p.role and p.status <> 'Archived' and p.holder_name is not null) $$;

create or replace function public.my_objectives() returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select id from objectives where owner_position_id in (select public.my_people()) or (org_unit_id in (select public.my_result_orgs()) and (level <> 'individual' or owner_position_id is null)) $$;
create or replace function public.my_krs() returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select id from key_results where owner_position_id in (select public.my_people()) or objective_id in (select public.my_objectives()) or updater_position_id in (select id from positions where user_id = auth.uid()) $$;

-- ---------- what I may change ----------
/* Unit-wide planning and money: no longer every department head of the unit. */
create or replace function public.can_plan_unit(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.is_group_admin() or exists(select 1 from positions where user_id = auth.uid() and unit_id = u and status <> 'Archived' and (role in ('unit_head', 'planning_head', 'finance') or plans_for_unit)) $$;
/* The same rule as my_people(), asked about one person: quick enough to check on every row that is written. */
create or replace function public.is_under_me(w uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  with recursive p as (select * from positions where id = w),
  boss as (select b.id, b.user_id, b.status, b.role, b.reports_to_position_id, 1 n from positions b join p on b.id = p.reports_to_position_id
    union select b.id, b.user_id, b.status, b.role, b.reports_to_position_id, n + 1 from positions b join boss on b.id = boss.reports_to_position_id where n < 12)
  select exists(select 1 from boss where user_id = auth.uid() and status <> 'Archived')
    or exists(select 1 from p where org_unit_id = any(public.my_lead_org_ids()) and p.id not in (select public.above_me()) and not exists(select 1 from positions me where me.user_id = auth.uid() and me.status <> 'Archived' and me.org_unit_id = p.org_unit_id and me.role = p.role and p.status <> 'Archived' and p.holder_name is not null)) $$;
/* OKRs, activities and deliverables: planners of the unit, or the person's own manager line. */
create or replace function public.can_edit_line(u uuid, o uuid, w uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.is_group_admin() or exists(select 1 from positions where user_id = auth.uid() and unit_id = u and status <> 'Archived' and (role in ('unit_head', 'planning_head') or plans_for_unit))
    or o = any(public.my_lead_org_ids()) or (w is not null and not public.is_my_position(w) and public.is_under_me(w)) $$;
create or replace function public.can_edit_obj(o uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from objectives x where x.id = o and (public.can_edit_line(x.unit_id, x.org_unit_id, x.owner_position_id) or (public.is_my_position(x.owner_position_id) and x.status <> 'Approved'))) $$;
/* Financial results: the unit's head, planners and finance. */
create or replace function public.can_see_money(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$ select public.sees_all() or public.finance_on() or public.can_enter_actuals(u) $$;
create or replace function public.leads_in_unit(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.sees_all() or exists(select 1 from positions where user_id = auth.uid() and unit_id = u and status <> 'Archived' and role <> 'employee') $$;
create or replace function public.in_pmo() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from positions p join org_units o on o.id = p.org_unit_id where p.user_id = auth.uid() and p.status <> 'Archived' and o.code = 'pmo') $$;

-- ---------- reading rules ----------
drop policy if exists objectives_r on objectives; create policy objectives_r on objectives for select using ((select reads_all()) or id in (select my_objectives()));
drop policy if exists key_results_r on key_results; create policy key_results_r on key_results for select using ((select reads_all()) or id in (select my_krs()));
drop policy if exists kr_targets_r on kr_targets; create policy kr_targets_r on kr_targets for select using ((select reads_all()) or kr_id in (select my_krs()));
drop policy if exists kr_month_targets_r on kr_month_targets; create policy kr_month_targets_r on kr_month_targets for select using ((select reads_all()) or kr_id in (select my_krs()));
drop policy if exists kr_plan_links_r on kr_plan_links; create policy kr_plan_links_r on kr_plan_links for select using ((select reads_all()) or kr_id in (select my_krs()));
drop policy if exists check_ins_r on check_ins; create policy check_ins_r on check_ins for select using ((select reads_all()) or created_by = auth.uid() or kr_id in (select my_krs()));
drop policy if exists activity_plan_lines_r on activity_plan_lines; create policy activity_plan_lines_r on activity_plan_lines for select using ((select reads_all()) or owner_position_id in (select my_people()) or (owner_position_id is null and org_unit_id in (select my_result_orgs())));
drop policy if exists deliverables_r on deliverables; create policy deliverables_r on deliverables for select using ((select reads_all()) or created_by = auth.uid() or owner_position_id in (select my_people()) or key_result_id in (select my_krs()));
drop policy if exists activities_r on activities; create policy activities_r on activities for select using ((select reads_all()) or created_by = auth.uid() or owner_position_id in (select my_people()));
drop policy if exists week_reviews_r on week_reviews; create policy week_reviews_r on week_reviews for select using ((select reads_all()) or position_id in (select my_people()));
drop policy if exists scorecards_r on scorecards; create policy scorecards_r on scorecards for select using ((select reads_all()) or position_id in (select my_people()));
drop policy if exists behavior_results_r on behavior_results; create policy behavior_results_r on behavior_results for select using (is_group_admin() or (behavior_round_closed(round_id) and ((select reads_all()) or position_id in (select my_people()))));
drop policy if exists okr_library_r on okr_library; create policy okr_library_r on okr_library for select using ((select reads_all()) or owner_position_id in (select my_people()) or org_unit_id in (select my_result_orgs()));
drop policy if exists ttl_r on tracker_task_links; create policy ttl_r on tracker_task_links for select using ((select reads_all()) or unit_id in (select my_whole_units()) or lower(dept) in (select lower(o.name) from org_units o where o.id = any(my_lead_org_ids())) or activity_line_id in (select a.id from activity_plan_lines a where a.owner_position_id in (select my_people())));
drop policy if exists position_history_r on position_history; create policy position_history_r on position_history for select using ((select reads_all()) or position_id in (select my_people()) or org_unit_id in (select my_result_orgs()));
drop policy if exists comments_r on comments; create policy comments_r on comments for select using ((select sees_all()) or created_by = auth.uid() or (entity_type = 'kr' and entity_id in (select my_krs())) or (entity_type = 'objective' and entity_id in (select my_objectives()))
  or (entity_type = 'deliverable' and exists(select 1 from deliverables d where d.id = entity_id)) or (entity_type like 'activity%' and (exists(select 1 from activity_plan_lines a where a.id = entity_id) or exists(select 1 from activities w where w.id = entity_id))));
drop policy if exists deliverable_files_r on deliverable_files; create policy deliverable_files_r on deliverable_files for select using (by_user = auth.uid() or exists(select 1 from deliverables d where d.id = deliverable_id));
drop policy if exists evidence_r on storage.objects; create policy evidence_r on storage.objects for select using (bucket_id = 'evidence' and (owner = auth.uid() or exists(select 1 from public.deliverable_files f where f.path = objects.name) or exists(select 1 from public.activity_evidence e where e.path = objects.name)));

do $$ declare t text; begin
  foreach t in array array['actuals', 'cash_actual', 'cash_items', 'cash_weekly', 'fund_months', 'funds', 'need_plan', 'need_priority', 'need_schedule', 'rescopes'] loop
    execute format('drop policy if exists %I on %I', t || '_r', t); execute format('create policy %I on %I for select using (can_see_money(unit_id))', t || '_r', t); end loop;
  foreach t in array array['plan_lines', 'projects'] loop
    execute format('drop policy if exists %I on %I', t || '_r', t); execute format('create policy %I on %I for select using (leads_in_unit(unit_id) or (select finance_on()))', t || '_r', t); end loop; end $$;
drop policy if exists plan_status_r on plan_status; create policy plan_status_r on plan_status for select using (can_see_unit(unit_id) or (select finance_on()));
drop policy if exists cash_values_r on cash_values; create policy cash_values_r on cash_values for select using (exists(select 1 from cash_items c where c.id = item_id));
drop policy if exists kpi_values_r on kpi_values; create policy kpi_values_r on kpi_values for select using (exists(select 1 from kpis k where k.id = kpi_id and can_see_money(k.unit_id)));
drop policy if exists pmo_r on pmo_projects; create policy pmo_r on pmo_projects for select using ((select in_pmo()) or leads_in_unit(unit_id));
drop policy if exists pmo_progress_r on pmo_progress; create policy pmo_progress_r on pmo_progress for select using (exists(select 1 from pmo_projects x where x.id = project_id));
drop policy if exists project_phases_r on project_phases; create policy project_phases_r on project_phases for select using ((select in_pmo()) or leads_in_unit(unit_id) or owner_position_id in (select my_people()));

drop policy if exists positions_line_r on positions; create policy positions_line_r on positions for select using (id in (select my_people()));

-- ---------- writing rules: one per action, so that being allowed to write never opens reading ----------
create or replace function public._write_rules(t text, old text[], cond text) returns void language plpgsql set search_path to 'public' as $$
declare x text; begin foreach x in array old loop execute format('drop policy if exists %I on %I', x, t); end loop;
  foreach x in array array[t || '_wi', t || '_wu', t || '_wd'] loop execute format('drop policy if exists %I on %I', x, t); end loop;
  execute format('create policy %I on %I for insert with check (%s)', t || '_wi', t, cond); execute format('create policy %I on %I for update using (%s) with check (%s)', t || '_wu', t, cond, cond); execute format('create policy %I on %I for delete using (%s)', t || '_wd', t, cond); end $$;
select _write_rules('objectives', '{objectives_w}', 'can_edit_line(unit_id, org_unit_id, owner_position_id)');
select _write_rules('key_results', '{key_results_w}', 'can_edit_obj(objective_id)');
select _write_rules('kr_targets', '{kr_targets_w}', 'can_edit_obj(obj_of_kr(kr_id))');
select _write_rules('kr_month_targets', '{kr_month_targets_w}', 'can_edit_obj(obj_of_kr(kr_id))');
select _write_rules('kr_plan_links', '{kr_plan_links_w}', 'can_edit_obj(obj_of_kr(kr_id))');
select _write_rules('activities', '{activities_w}', 'can_edit_line(unit_id, null, owner_position_id) or is_my_position(owner_position_id)');
select _write_rules('deliverables', '{deliverables_w}', 'can_edit_line(unit_id, null, owner_position_id) or is_my_position(owner_position_id) or (owner_position_id is null and key_result_id is not null and can_edit_obj(obj_of_kr(key_result_id)))');
select _write_rules('week_reviews', '{week_reviews_w}', 'is_my_position(position_id) or can_edit_line(unit_id, null, position_id)');
select _write_rules('scorecards', '{scorecards_w}', 'is_my_position(position_id) or can_edit_line(unit_of_position(position_id), null, position_id)');
select _write_rules('scorecard_items', '{scorecard_items_w}', 'exists(select 1 from scorecards s where s.id = scorecard_id and can_edit_line(unit_of_position(s.position_id), null, s.position_id))');
select _write_rules('tracker_task_links', '{ttl_w}', 'can_plan_unit(unit_id) or lower(dept) in (select lower(o.name) from org_units o where o.id = any(my_lead_org_ids()))');
select _write_rules('project_phases', '{project_phases_w}', 'is_group_admin() or can_plan_unit(unit_id) or in_pmo() or (owner_position_id is not null and can_edit_line(unit_id, null, owner_position_id))');
do $$ begin if to_regclass('public.ontime_tasks') is not null then   -- on-time tasks are not switched on everywhere
  drop policy if exists ontime_tasks_r on ontime_tasks; create policy ontime_tasks_r on ontime_tasks for select using ((select reads_all()) or owner_position_id in (select my_people()) or key_result_id in (select my_krs()));
  drop policy if exists ontime_submissions_r on ontime_submissions; create policy ontime_submissions_r on ontime_submissions for select using (exists(select 1 from ontime_tasks t where t.id = task_id));
  perform _write_rules('ontime_tasks', '{ontime_tasks_w}', 'can_edit_line(unit_id, null, owner_position_id)');
  perform _write_rules('ontime_submissions', '{ontime_submissions_w}', 'exists(select 1 from ontime_tasks t where t.id = task_id and can_edit_line(t.unit_id, null, t.owner_position_id))'); end if; end $$;
drop function public._write_rules(text, text[], text);
drop policy if exists check_ins_i on check_ins; create policy check_ins_i on check_ins for insert with check (exists(select 1 from objectives o join key_results k on k.objective_id = o.id where k.id = kr_id and can_edit_line(o.unit_id, o.org_unit_id, o.owner_position_id)) or exists(select 1 from key_results k where k.id = kr_id and (is_my_position(k.owner_position_id) or is_my_position(k.updater_position_id))));
drop policy if exists activity_plan_lines_d on activity_plan_lines; create policy activity_plan_lines_d on activity_plan_lines for delete using ((can_edit_line(unit_id, org_unit_id, owner_position_id) or is_my_position(owner_position_id)) and (is_group_admin() or not is_my_position(owner_position_id) or not flow_on('plan')));
drop policy if exists activity_plan_lines_i on activity_plan_lines; create policy activity_plan_lines_i on activity_plan_lines for insert with check ((can_edit_line(unit_id, org_unit_id, owner_position_id) or (is_my_position(owner_position_id) and can_see_unit(unit_id))) and (is_group_admin() or owner_position_id is null or not is_my_position(owner_position_id) or not flow_on('plan')));
drop policy if exists activity_plan_lines_u on activity_plan_lines; create policy activity_plan_lines_u on activity_plan_lines for update using ((can_edit_line(unit_id, org_unit_id, owner_position_id) or is_my_position(owner_position_id)) and (is_group_admin() or not is_my_position(owner_position_id) or not flow_on('plan')))
  with check ((can_edit_line(unit_id, org_unit_id, owner_position_id) or (is_my_position(owner_position_id) and can_see_unit(unit_id))) and (is_group_admin() or not is_my_position(owner_position_id) or not flow_on('plan')));
do $$ declare f text; begin
  select pg_get_functiondef('public.record_activity_actual(uuid,integer,numeric)'::regprocedure) into f;
  if position('public.can_plan_unit(a.unit_id)' in f) = 0 then raise exception 'record_activity_actual changed'; end if;
  execute replace(f, 'public.can_plan_unit(a.unit_id)', 'public.can_edit_line(a.unit_id, a.org_unit_id, own)');
  if to_regprocedure('public.submit_ontime(uuid,text,date,text,text)') is null then return; end if;
  select pg_get_functiondef('public.submit_ontime(uuid,text,date,text,text)'::regprocedure) into f;
  if position('public.can_plan_unit(t.unit_id)' in f) = 0 then raise exception 'submit_ontime changed'; end if;
  execute replace(f, 'public.can_plan_unit(t.unit_id)', 'public.can_edit_line(t.unit_id, null, t.owner_position_id)'); end $$;

-- ---------- scores stay whole: what a colleague head did in a department I lead, or on a key result of mine, counts without saying whose it is ----------
create or replace function public.activity_lines_scoring() returns setof activity_plan_lines language sql stable security definer set search_path to 'public' as $$
  with ppl as materialized (select public.my_people() id), orgs as materialized (select public.my_result_orgs() id), krs as materialized (select public.my_krs() id)
  select a.id, a.unit_id, a.fiscal_year, null::text, 'Activity (details not shared)'::text, null::text, a.uom, a.target_logic, a.monthly, a.monthly_text, a.annual_target, null::numeric,
         a.key_result_id, a.source, a.sort, a.space, a.erp_activity_id, a.org_unit_id, null::uuid, null::text, null::text, a.actual_monthly, a.synced_at, '[]'::jsonb
  from activity_plan_lines a
  where not public.reads_all() and a.space = public.current_space() and a.owner_position_id is not null and a.owner_position_id not in (select id from ppl)
    and (a.org_unit_id in (select id from orgs) or a.key_result_id in (select id from krs))
    and not exists (select 1 from positions o where o.id = a.owner_position_id and o.okr_excluded and o.status <> 'Archived') $$;
create or replace function public.line_rest() returns jsonb language sql stable security definer set search_path to 'public' as $$
  with ppl as materialized (select public.my_people() id), orgs as materialized (select public.my_result_orgs() id), mk as materialized (select public.my_krs() id),
  o as materialized (select x.* from objectives x where not public.reads_all() and x.space = public.current_space() and x.level = 'individual' and x.owner_position_id is not null and x.owner_position_id not in (select id from ppl) and x.org_unit_id in (select id from orgs) and x.status <> 'Archived'
    and not exists(select 1 from positions p where p.id = x.owner_position_id and p.okr_excluded)),
  k as materialized (select y.* from key_results y where y.objective_id in (select id from o) and y.id not in (select id from mk))
  select jsonb_build_object(
    'objectives', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'unit_id', unit_id, 'org_unit_id', org_unit_id, 'level', level, 'parent_objective_id', parent_objective_id, 'parent_kr_id', parent_kr_id, 'text', 'Work of another head (details not shared)', 'weight_to_parent', weight_to_parent, 'status', status, 'state', state, 'own_weight', own_weight, 'sort', sort, 'space', space)) from o), '[]'),
    'key_results', coalesce((select jsonb_agg((to_jsonb(k) - array['confidence', 'erp_kr_text', 'erp_score', 'erp_actual', 'state_reason', 'state_evidence', 'updater_position_id']) || jsonb_build_object('owner_position_id', null)) from k), '[]'),
    'kr_targets', coalesce((select jsonb_agg(to_jsonb(t)) from kr_targets t where t.kr_id in (select id from k)), '[]'),
    'kr_month_targets', coalesce((select jsonb_agg(to_jsonb(t)) from kr_month_targets t where t.kr_id in (select id from k)), '[]'),
    'check_ins', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kr_id', c.kr_id, 'value', c.value, 'month', c.month, 'quarter', c.quarter, 'created_at', c.created_at)) from check_ins c where c.kr_id in (select id from k)), '[]')) $$;

/* What is above me: the objectives of my department and the levels over it, and of whoever my work contributes to. Words and weights only: no actuals, no scores, no names on key results. */
create or replace function public.cascade_above() returns jsonb language sql stable security definer set search_path to 'public' as $$
  with recursive mo as materialized (select public.my_objectives() id), mk as materialized (select public.my_krs() id),
  up as (select org_unit_id id from positions where user_id = auth.uid() and status <> 'Archived' union select o.parent_id from org_units o join up on up.id = o.id where o.parent_id is not null),
  chain as (select id from objectives where id in (select id from mo) union select objective_id from key_results where id in (select id from mk)
    union select coalesce(x.parent_objective_id, (select objective_id from key_results where id = x.parent_kr_id)) from objectives x join chain c on c.id = x.id where x.parent_objective_id is not null or x.parent_kr_id is not null),
  o as materialized (select x.* from objectives x where not public.reads_all() and x.space = public.current_space() and x.status <> 'Archived' and x.level <> 'individual' and x.id not in (select id from mo) and (x.org_unit_id in (select id from up) or x.id in (select id from chain where id is not null)))
  select jsonb_build_object(
    'objectives', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'unit_id', unit_id, 'org_unit_id', org_unit_id, 'fiscal_year', fiscal_year, 'level', level, 'unit_goal_id', unit_goal_id, 'parent_objective_id', parent_objective_id, 'parent_kr_id', parent_kr_id, 'text', text, 'weight_to_parent', weight_to_parent, 'owner_position_id', owner_position_id, 'status', status, 'state', state, 'sort', sort, 'space', space)) from o), '[]'),
    'key_results', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'objective_id', objective_id, 'title', title, 'uom', uom, 'weight', weight, 'year_target', year_target, 'measure', measure, 'state', state, 'retired_at', retired_at, 'sort', sort, 'space', space)) from key_results where objective_id in (select id from o) and retired_at is null and id not in (select id from mk)), '[]')) $$;

-- ---------- acting heads ----------
create or replace function public.approver_of(pid uuid) returns uuid language plpgsql stable security definer set search_path to 'public' as $$
declare p positions; b positions; c positions; o org_units; r uuid; n int := 0;
begin
  select * into p from positions where id = pid; if p.id is null then return null; end if; b := p;
  while b.reports_to_position_id is not null and n < 8 loop n := n + 1; select * into c from positions where id = b.reports_to_position_id; exit when c.id is null or c.id = pid;
    if c.status <> 'Archived' and c.user_id is not null and c.user_id is distinct from p.user_id then return c.id; end if; b := c; end loop;
  select * into o from org_units where id = b.org_unit_id; n := 0;
  while o.id is not null and n < 10 loop n := n + 1; r := null;
    select h.id into r from positions h where h.org_unit_id = o.id and (h.level <> 'employee' or h.acting) and h.id <> pid and h.id <> b.id and h.status <> 'Archived' and h.user_id is not null and h.user_id is distinct from p.user_id
      and (o.id <> b.org_unit_id or (b.level = 'employee' and not b.acting) or _head_rank(h.role) < _head_rank(b.role)) and (o.kind in ('unit', 'group') or h.role not in ('super_admin', 'group_strategy', 'executive'))
      order by _head_rank(h.role), h.sort, h.id limit 1;
    -- the unit head cannot sign in yet: the unit's planning head stands in
    if r is null and o.kind = 'unit' and p.role <> 'unit_head' then select h.id into r from positions h where h.unit_id = o.id and h.role = 'planning_head' and h.id <> pid and h.status <> 'Archived' and h.user_id is not null and h.user_id is distinct from p.user_id order by h.sort, h.id limit 1; end if;
    if r is not null then return r; end if; select * into o from org_units where id = o.parent_id; end loop;
  return null; end $$;

create or replace function public._acting_role(o uuid) returns text language sql stable set search_path to 'public' as $$ select case kind when 'division' then 'div_head' else 'dept_head' end from org_units where id = o $$;
create or replace function public._settle_acting(o uuid) returns void language plpgsql security definer set search_path to 'public' as $$
declare u org_units; one uuid; begin
  select * into u from org_units where id = o; if u.id is null or u.kind not in ('department', 'division') then return; end if;
  -- a proper head has come: the acting one is a team member again
  if u.active is false or exists(select 1 from positions where org_unit_id = o and not acting and holder_name is not null and status not in ('Archived', 'Vacant') and role <> 'employee' and not (u.kind = 'department' and role = 'div_head')) then
    update positions set acting = false, role = 'employee' where org_unit_id = o and acting; update org_units set acting_off = false where id = o and acting_off; return; end if;
  if u.acting_off or exists(select 1 from positions where org_unit_id = o and acting) then return; end if;
  -- the only person leads until a head comes; a division head sitting in the department does not count as its head; with several and no lead, someone chooses (Structure & people)
  select min(id::text)::uuid into one from positions where org_unit_id = o and holder_name is not null and status not in ('Archived', 'Vacant') and role = 'employee'
    and not exists(select 1 from positions d where d.org_unit_id = o and d.role = 'div_head' and d.holder_name is not null and d.status not in ('Archived', 'Vacant') and u.kind = 'department') having count(*) = 1;
  -- several: the one the others already report to, if there is exactly one
  if one is null then select min(id::text)::uuid into one from (select b.id, count(*) n, rank() over (order by count(*) desc) k from positions a join positions b on b.id = a.reports_to_position_id and b.org_unit_id = o and b.role = 'employee' and b.holder_name is not null and b.status not in ('Archived', 'Vacant')
    where a.org_unit_id = o and a.role in ('employee', 'div_head') and a.holder_name is not null and a.status not in ('Archived', 'Vacant') group by b.id) x where k = 1 having count(*) = 1; end if;
  if one is not null then update positions set acting = true, role = public._acting_role(o) where id = one; end if; end $$;
create or replace function public._acting_guard() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then if new.role in ('dept_head', 'div_head') and new.level = 'employee' and not new.acting then new.role := 'employee'; end if; return new; end if;
  if old.acting and new.acting then
    if new.org_unit_id is distinct from old.org_unit_id or new.status = 'Archived' then new.acting := false; if new.role = old.role and new.level = 'employee' then new.role := 'employee'; end if;
    elsif new.level <> 'employee' then new.acting := false;
    elsif new.role is distinct from old.role then new.acting := false; if new.role = 'employee' then update org_units set acting_off = true where id = new.org_unit_id; end if; end if; end if;
  return new; end $$;
create or replace function public._acting_after() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin if pg_trigger_depth() > 1 then return null; end if;
  if tg_op <> 'DELETE' then perform public._settle_acting(new.org_unit_id); end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.org_unit_id is distinct from new.org_unit_id) then perform public._settle_acting(old.org_unit_id); end if; return null; end $$;
drop trigger if exists positions_acting_guard on positions; create trigger positions_acting_guard before insert or update on positions for each row execute function _acting_guard();
drop trigger if exists positions_acting on positions; create trigger positions_acting after insert or delete or update of role, status, holder_name, org_unit_id, reports_to_position_id on positions for each row execute function _acting_after();

/* Choose who leads a department for now (null: nobody), or keep the acting head as the head. */
create or replace function public.set_acting_head(p_org uuid, p_pid uuid, p_keep boolean default false) returns void language plpgsql security definer set search_path to 'public' as $$
declare u org_units; p positions; begin
  select * into u from org_units where id = p_org; if u.id is null or u.kind not in ('department', 'division') then raise exception 'Choose a department or division'; end if;
  if not (public.can_edit_structure(coalesce(u.unit_id, u.id)) or u.parent_id = any(public.my_lead_org_ids())) then raise exception 'Only the head above, the planning head, HR or Group Strategy can choose an acting head'; end if;
  if p_pid is not null then select * into p from positions where id = p_pid; if p.id is null or p.org_unit_id <> p_org or p.holder_name is null or p.status = 'Archived' then raise exception 'Choose someone who works in %', u.name; end if;
    if p.user_id = auth.uid() and not public.is_group_admin() then raise exception 'Someone else has to do this for you'; end if; end if;
  if p_keep then if p.id is null or not p.acting then raise exception 'That person is not the acting head'; end if; if not public._may_role(p.role, p.unit_id) then raise exception 'You cannot give that role'; end if;
    update positions set acting = false, level = public._level_of(role) where id = p.id; return; end if;
  if p_pid is not null and exists(select 1 from positions where org_unit_id = p_org and not acting and holder_name is not null and status not in ('Archived', 'Vacant') and role <> 'employee' and not (u.kind = 'department' and role = 'div_head')) then raise exception '% already has a head', u.name; end if;
  update org_units set acting_off = (p_pid is null) where id = p_org;
  update positions set acting = false, role = 'employee' where org_unit_id = p_org and acting and id is distinct from p_pid;
  if p_pid is not null and not p.acting then update positions set acting = true, role = public._acting_role(p_org) where id = p_pid; end if; end $$;
create or replace function public.set_hr_view(pid uuid, v boolean) returns void language plpgsql security definer set search_path to 'public' as $$
begin if not public.is_group_admin() then raise exception 'Only Group Strategy can give the HR view'; end if; update positions set hr_view = v where id = pid; end $$;
create or replace function public.set_finance_view(pid uuid, v boolean) returns void language plpgsql security definer set search_path to 'public' as $$
begin if not public.is_group_admin() then raise exception 'Only Group Strategy can give the finance view'; end if; update positions set finance_view = v where id = pid; end $$;

revoke all on function public._settle_acting(uuid), public._acting_guard(), public._acting_after(), public._acting_role(uuid) from public, anon, authenticated;
do $$ declare f text; begin foreach f in array array['hr_scope()', 'hr_on()', 'reads_all()', 'my_whole_units()', 'my_result_orgs()', 'my_people()', 'my_objectives()', 'my_krs()', 'is_under_me(uuid)', 'can_edit_line(uuid,uuid,uuid)', 'can_see_money(uuid)', 'leads_in_unit(uuid)', 'in_pmo()', 'line_rest()', 'cascade_above()', 'set_acting_head(uuid,uuid,boolean)', 'set_hr_view(uuid,boolean)', 'set_finance_view(uuid,boolean)', 'finance_scope()', 'finance_on()', 'above_me()'] loop
  execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop; end $$;
select public._settle_acting(id) from org_units where kind in ('department', 'division');
