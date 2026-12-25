/* Who sees whose work. One rule, the same as in the database (migration 071), used by every page:
   people see themselves and the people under them, never sideways. What is above them is shown as text, without results.
   HR sees everyone, only while the HR view is open. The database already sends only what a person may see; this file is what the pages use to know
   what is missing on purpose, and it gives "See it as" the same picture the person gets. */
import type { DB, Row } from './data';

export type Seen = { orgs: Set<string>; people: Set<string> };
const isHr = (db: DB, id: string | null | undefined) => /(^|[^a-z])(hr|human)([^a-z]|$)/i.test(db.org_units.find(o => o.id === id)?.name || '');
const here = (p: Row) => p.status !== 'Archived'; const named = (p: Row) => here(p) && p.status !== 'Vacant' && !!p.holder_name;
const ALL = ['super_admin', 'group_strategy', 'executive'];
export const seesAll = (seats: Row[]) => seats.some(p => here(p) && (ALL.includes(p.role) || p.group_access));
/** HR heads (of the Group, or of a unit's own HR department) and anyone Group Strategy gives the HR view to. */
export function hrScope(db: DB, seats: Row[]): 'group' | 'unit' | 'none' {
  const of = (p: Row) => { if (p.hr_view === false) return 'none'; if (p.hr_view) return 'group'; if (p.role === 'employee' || p.acting || !here(p)) return 'none'; if (p.role === 'unit_head') return isHr(db, p.unit_id) ? 'group' : 'none'; if (!isHr(db, p.org_unit_id)) return 'none';
    if (p.structure_scope) return p.structure_scope; return ['dept_head', 'planning_head'].includes(p.role) && isHr(db, p.unit_id) ? 'group' : ['dept_head', 'div_head', 'planning_head'].includes(p.role) ? 'unit' : 'none'; };
  const s = seats.map(of); return s.includes('group') ? 'group' : s.includes('unit') ? 'unit' : 'none';
}
/** Heads of the Group's finance function, and anyone Group Strategy gives the finance view to: money figures of every unit, not people's results. */
export const financeScope = (db: DB, seats: Row[]) => seats.some(p => { if (!here(p) || p.finance_view === false) return false; const u = db.org_units.find(o => o.id === p.unit_id); return p.finance_view || (p.role !== 'employee' && !p.acting && u?.unit_type !== 'business' && /\bfinance\b/i.test(u?.name || '')); });
function below(db: DB, roots: string[]) { const ids = new Set(roots); let grew = true; while (grew) { grew = false; db.org_units.forEach(o => { if (o.parent_id && ids.has(o.parent_id) && !ids.has(o.id)) { ids.add(o.id); grew = true; } }); } return ids; }

/** The organisations and people whose results these seats may see. */
export function seenBy(db: DB, seats0: Row[], wholeUnit = false): Seen {
  const seats = seats0.filter(here); const all: Row[] = db.positions_all || db.positions; const mine = new Set(seats.map(p => p.id));
  const planned = new Set(seats.filter(p => wholeUnit || p.role === 'planning_head' || p.plans_for_unit).map(p => p.unit_id).filter(Boolean)); const headed = seats.filter(p => p.role === 'unit_head');
  const lead = seats.filter(p => { if (!['dept_head', 'div_head', 'finance'].includes(p.role)) return false; const o = db.org_units.find(x => x.id === p.org_unit_id); return !(o?.kind === 'unit' && (p.role === 'finance' || all.some(h => h.org_unit_id === o.id && h.role === 'unit_head' && named(h))))
    && !(o?.kind === 'department' && p.role === 'div_head' && all.some(h => h.org_unit_id === o.id && h.role === 'dept_head' && named(h))); });
  const led = below(db, lead.map(p => p.org_unit_id)); const orgs = new Set(led); const units = new Set([...planned, ...headed.map(p => p.unit_id)]); db.org_units.forEach(o => { if (units.has(o.unit_id || o.id) || units.has(o.id)) orgs.add(o.id); });
  const people = new Set<string>(mine); const boss = new Map(all.map(p => [p.id, p])); let grew = true;
  while (grew) { grew = false; all.forEach(p => { if (!people.has(p.id) && p.reports_to_position_id && people.has(p.reports_to_position_id)) { people.add(p.id); grew = true; } }); }
  // nobody sees the people above them, also when they lead the department those sit in
  const over = new Set<string>(); seats.forEach(m => { let b = m.reports_to_position_id, n = 0; while (b && n++ < 12 && !over.has(b)) { over.add(b); b = boss.get(b)?.reports_to_position_id; } });
  all.forEach(p => { if (planned.has(p.unit_id) || headed.some(h => h.unit_id === p.unit_id && !(p.role === 'unit_head' && p.org_unit_id === h.org_unit_id && here(p)))
    || (led.has(p.org_unit_id) && !over.has(p.id) && !seats.some(m => m.org_unit_id === p.org_unit_id && m.role === p.role && here(p) && p.holder_name))) people.add(p.id); });
  return { orgs, people };
}
export const seesPerson = (db: DB, id: string | null | undefined) => !db.seen || (!!id && db.seen.people.has(id));
export const seesOrg = (db: DB, id: string | null | undefined) => !db.seen || (!!id && db.seen.orgs.has(id));

/** The data as the database would send it to someone else ("See it as"). */
export function asSeenBy(db: DB, seats: Row[]): DB {
  const seen = seenBy(db, seats); const P = seen.people, O = seen.orgs; const mine = new Set(seats.map(p => p.id)); const own = (id: any) => !!id && P.has(id);
  const obj = new Set(db.objectives.filter(o => own(o.owner_position_id) || (O.has(o.org_unit_id) && (o.level !== 'individual' || !o.owner_position_id))).map(o => o.id));
  const kr = new Set(db.key_results.filter(k => own(k.owner_position_id) || obj.has(k.objective_id) || mine.has(k.updater_position_id)).map(k => k.id));
  const ob = new Map(db.objectives.map(o => [o.id, o])), kb = new Map(db.key_results.map(k => [k.id, k]));
  const up = new Set<string>(); seats.forEach(s => { let o: Row | undefined = db.org_units.find(x => x.id === s.org_unit_id); while (o) { up.add(o.id); const q: string | null = o.parent_id; o = db.org_units.find(x => x.id === q); } });
  const chain = new Set<string>(); const go = (id: any) => { let c = ob.get(id), n = 0; while (c && n++ < 9 && !chain.has(c.id)) { chain.add(c.id); c = ob.get(c.parent_objective_id || kb.get(c.parent_kr_id)?.objective_id); } }; obj.forEach(go); kr.forEach(id => go(kb.get(id)!.objective_id));
  const above = new Set(db.objectives.filter(o => !obj.has(o.id) && o.status !== 'Archived' && o.level !== 'individual' && (up.has(o.org_unit_id) || chain.has(o.id))).map(o => o.id));
  const rest = new Set(db.objectives.filter(o => !obj.has(o.id) && o.level === 'individual' && o.status !== 'Archived' && O.has(o.org_unit_id)).map(o => o.id));
  const kAbove = (k: Row) => !kr.has(k.id) && above.has(k.objective_id), kRest = new Set(db.key_results.filter(k => !kr.has(k.id) && rest.has(k.objective_id)).map(k => k.id)); const K = (x: Row) => kr.has(x.kr_id) || kRest.has(x.kr_id);
  const A = db.activity_plan_lines.filter(a => own(a.owner_position_id) || (!a.owner_position_id && O.has(a.org_unit_id)) || (a.past_owners || []).some((x: Row) => own(x.pos))); const aid = new Set(A.map(a => a.id));
  const D = db.deliverables.filter(d => own(d.owner_position_id) || kr.has(d.key_result_id)); const did = new Set(D.map(d => d.id)); const units = new Set(seats.map(s => s.unit_id)); const money = seats.some(s => ['unit_head', 'planning_head', 'finance'].includes(s.role) || s.plans_for_unit); const lead = seats.some(s => s.role !== 'employee');
  const m = (t: Row[]) => money ? t.filter(x => units.has(x.unit_id)) : []; const l = (t: Row[]) => lead ? t.filter(x => units.has(x.unit_id)) : []; const S = db.scorecards.filter(s => own(s.position_id)); const items = m(db.cash_items); const uid = new Set(seats.map(s => s.user_id).filter(Boolean)); const T = db.ontime_tasks.filter(t => own(t.owner_position_id) || kr.has(t.key_result_id));
  return { ...db, seen, cache: new Map(),
    objectives: db.objectives.filter(o => obj.has(o.id) || above.has(o.id) || rest.has(o.id)).map(o => above.has(o.id) ? { ...o, _above: true } : rest.has(o.id) ? { ...o, _hidden: true, owner_position_id: null, text: 'Work of another head (details not shared)' } : o),
    key_results: db.key_results.filter(k => kr.has(k.id) || kAbove(k) || kRest.has(k.id)).map(k => kr.has(k.id) ? k : kRest.has(k.id) ? { ...k, _hidden: true, owner_position_id: null } : { ...k, _above: true, owner_position_id: null }),
    kr_targets: db.kr_targets.filter(K), kr_month_targets: db.kr_month_targets.filter(K), kr_plan_links: db.kr_plan_links.filter(K), check_ins: db.check_ins.filter(K),
    activity_plan_lines: [...A, ...db.activity_plan_lines.filter(a => !aid.has(a.id) && (O.has(a.org_unit_id) || kr.has(a.key_result_id))).map(a => ({ ...a, name: 'Activity (details not shared)', owner_position_id: null, past_owners: [], _hidden: true }))],
    deliverables: D, deliverable_files: db.deliverable_files.filter(f => did.has(f.deliverable_id)), activity_evidence: db.activity_evidence.filter(e => aid.has(e.activity_id)), activity_notes: db.activity_notes.filter(e => aid.has(e.activity_id)),
    activities: db.activities.filter(a => own(a.owner_position_id)), week_reviews: db.week_reviews.filter(r => own(r.position_id)), scorecards: S, scorecard_items: db.scorecard_items.filter(i => S.some(s => s.id === i.scorecard_id)),
    ontime_tasks: T, ontime_submissions: db.ontime_submissions.filter(s => T.some(t => t.id === s.task_id)), plan_changes: db.plan_changes.filter(c => own(c.position_id) || mine.has(c.approver_id)),
    comments: db.comments.filter(c => uid.has(c.created_by) || kr.has(c.entity_id) || obj.has(c.entity_id) || did.has(c.entity_id) || aid.has(c.entity_id)), messages: db.messages.filter(x => uid.has(x.to_user) || uid.has(x.from_user)), notifications: [],
    actuals: m(db.actuals), funds: m(db.funds), fund_months: m(db.fund_months), rescopes: m(db.rescopes), need_plan: m(db.need_plan), need_priority: m(db.need_priority), need_schedule: m(db.need_schedule), cash_actual: m(db.cash_actual), cash_weekly: m(db.cash_weekly), cash_items: items, cash_values: db.cash_values.filter(v => items.some(i => i.id === v.item_id)),
    plan_lines: l(db.plan_lines), projects: l(db.projects), pmo_projects: l(db.pmo_projects), pmo_progress: db.pmo_progress.filter(x => l(db.pmo_projects).some(y => y.id === x.project_id)), project_phases: db.project_phases.filter(x => own(x.owner_position_id) || (lead && units.has(x.unit_id))) } as DB;
}
