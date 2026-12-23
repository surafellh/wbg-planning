/* Scoring rules, on small made-up data. Run: npm test. The clock is fixed at 23 Dec 2026 (Dec running, Nov closed). */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/lib/calc';

mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T07:00:00Z') });
const near = (a: number | null, b: number) => { assert.ok(a != null, 'expected a number, got null'); assert.ok(Math.abs(a! - b) < 0.0005, `${a} is not ${b}`); };
const M = (o: Record<number, number>) => Array.from({ length: 12 }, (_, i) => o[i + 1] ?? 0);
const every = (v: number) => Array(12).fill(v);
const act = (id: string, kr: string | null, owner: string | null, monthly: number[], actual: number[], x: any = {}) => ({ id, key_result_id: kr, owner_position_id: owner, monthly, actual_monthly: actual, target_logic: 'average', uom: '%', source: 'app', unit_id: 'U', name: id, ...x });
const pos = (id: string, org: string, role: string, level: string, x: any = {}) => ({ id, org_unit_id: org, unit_id: 'U', role, level, holder_name: id, title: id, status: 'Filled', okr_excluded: false, ...x });
const obj = (id: string, org: string, level: string, owner: string, x: any = {}) => ({ id, org_unit_id: org, unit_id: 'U', level, owner_position_id: owner, text: id, status: 'Approved', state: 'active', ...x });
const kr = (id: string, o: string, measure: string, owner: string, x: any = {}) => ({ id, objective_id: o, title: id, measure, owner_position_id: owner, weight: 100, state: 'active', retired_at: null, rollup_of: null, ...x });
function db(over: any = {}) {
  const T = ['org_units', 'positions', 'objectives', 'key_results', 'kr_targets', 'kr_plan_links', 'check_ins', 'plan_lines', 'actuals', 'activity_plan_lines', 'deliverables', 'activities', 'scorecards', 'scorecard_items', 'kr_month_targets', 'ontime_tasks', 'ontime_submissions', 'position_history'];
  const d: any = Object.fromEntries(T.map(t => [t, []]));
  d.org_units = [{ id: 'U', kind: 'unit', name: 'Unit' }, { id: 'A', kind: 'department', parent_id: 'U', unit_id: 'U', name: 'Dept A' }, { id: 'B', kind: 'department', parent_id: 'U', unit_id: 'U', name: 'Dept B' }];
  d.positions = [pos('chief', 'U', 'unit_head', 'unit'), pos('headA', 'A', 'dept_head', 'department'), pos('emp', 'A', 'employee', 'employee')];
  d.objectives = [obj('OA', 'A', 'department', 'headA'), obj('OI', 'A', 'individual', 'emp', { parent_objective_id: 'OA' })];
  d.key_results = [kr('Report on time', 'OA', 'rollup', 'headA'), kr('report on time.', 'OI', 'activities', 'emp')];
  d.activity_plan_lines = [act('a1', 'report on time.', 'emp', every(100), M({ 1: 100, 2: 95, 3: 100, 4: 100, 5: 96 }))];
  d.settings = {}; Object.assign(d, over); d.positions_all = d.positions; d.positions = d.positions.filter((p: any) => p.status !== 'Archived'); d.cache = new Map(); return d;
}
const Q = (n: number) => ({ t: 'Q' as const, n }); const Mo = (n: number) => ({ t: 'M' as const, n });
const who = (d: any, id: string) => d.positions_all.find((p: any) => p.id === id);

test('the month still running does not pull the quarter down', () => { const d = db(); near(C.personResult(d, who(d, 'emp'), Q(2)).R, 0.98); assert.equal(C.personResult(d, who(d, 'emp'), Mo(6)).R, null); });
test('a closed month with nothing recorded counts as zero', () => { const d = db(); d.activity_plan_lines[0].actual_monthly = M({ 4: 100 }); near(C.personResult(d, who(d, 'emp'), Q(2)).R, 0.5); });
test('whole quarter counts every month', () => { const d = db(); near(C.personResult(d, who(d, 'emp'), { ...Q(2), full: true }).R, 196 / 300); });
test('old deliverables never replace the results of the activity plan', () => { const d = db({ deliverables: [{ id: 'x', owner_position_id: 'emp', month: 4, status: 'planned' }, { id: 'y', owner_position_id: 'emp', month: 4, status: 'accepted' }] }); near(C.personResult(d, who(d, 'emp'), Q(2)).R, 0.98); });
test('employees’ results reach the department even when the stored links are empty, and with them', () => {
  const d = db(); near(C.orgScore(d, 'A', Q(2)), 0.98); const e = db(); e.key_results[0].rollup_of = ['report on time.']; near(C.orgScore(e, 'A', Q(2)), 0.98); });
test('a unit with no objectives is scored from its departments, never the other way round', () => { const d = db(); near(C.orgScore(d, 'U', Q(2)), 0.98); assert.equal(C.orgScore(d, 'B', Q(2)), null); assert.equal(C.orgResult(d, 'U', Q(2)).basis, 'below'); });
test('an organisation objective with its own wording still gets the personal objectives below it', () => { const d = db(); d.key_results[0].title = 'Something else'; near(C.orgScore(d, 'A', Q(2)), 0.98); });
test('leaders carry the organisation they lead; an admin sitting in a department does not', () => {
  const d = db(); const h = C.personResult(d, who(d, 'headA'), Q(2)); near(h.org, 0.98); d.positions.push(pos('admin', 'A', 'super_admin', 'group')); assert.equal(C.measureLevel(d, d.positions.at(-1)), 'employee'); assert.equal(C.measureLevel(d, who(d, 'chief')), 'unit'); });
test('organisation part can be switched off for everyone, a unit or a person', () => {
  const mk = (rr: any) => { const d = db({ settings: { result_rules: rr } }); d.objectives.push(obj('OH', 'A', 'individual', 'headA')); d.key_results.push(kr('KH', 'OH', 'activities', 'headA')); d.activity_plan_lines.push(act('h1', 'KH', 'headA', every(100), M({ 4: 50, 5: 50 }))); return C.personResult(d, who(d, 'headA'), Q(2)); };
  const on = mk({}); near(on.R, 0.6 * on.org! + 0.4 * 0.5); near(mk({ include_org: false }).R, 0.5); near(mk({ units: { U: false } }).R, 0.5); near(mk({ people: { headA: false } }).R, 0.5); near(mk({ include_org: false, people: { headA: true } }).R, on.R!); });
test('a key result with no target is left out, one with a target and no update counts zero', () => {
  const d = db(); d.key_results.push(kr('m1', 'OI', 'manual', 'emp')); near(C.personResult(d, who(d, 'emp'), Q(2)).R, 0.98);
  const e = db(); e.key_results.push(kr('m1', 'OI', 'manual', 'emp', { year_target: 10 })); near(C.personResult(e, who(e, 'emp'), Q(2)).R, 0.49); });
test('activities without a key result still count for the person', () => { const d = db(); d.activity_plan_lines.push(act('free', null, 'emp', every(100), M({ 4: 0, 5: 0 }))); near(C.personResult(d, who(d, 'emp'), Q(2)).R, 0.49); });
test('transfer inside a quarter: each department on its own months, added up by months', () => {
  // emp worked in A until Oct, in B from Nov; the A activity was handed to the head from Nov
  const d = db({ position_history: [{ position_id: 'emp', org_unit_id: 'A', unit_id: 'U', role: 'employee', level: 'employee', from_month: 1, to_month: 4, fiscal_year: C.FY }] });
  Object.assign(who(d, 'emp'), { org_unit_id: 'B', from_month: 5, from_fy: C.FY });
  Object.assign(d.activity_plan_lines[0], { owner_position_id: 'headA', past_owners: [{ pos: 'emp', until: 4 }], actual_monthly: M({ 1: 100, 2: 95, 3: 100, 4: 100, 5: 20 }) });
  d.objectives.push(obj('OB', 'B', 'individual', 'emp')); d.key_results.push(kr('KB', 'OB', 'activities', 'emp')); d.activity_plan_lines.push(act('b1', 'KB', 'emp', M({ 5: 100, 6: 100 }), M({ 5: 60 })));
  const r = C.personResult(d, who(d, 'emp'), Q(2)); assert.equal(r.segs.length, 2); near(r.segs[0].R, 1); near(r.segs[1].R, 0.6); near(r.R, 0.8);
  near(C.orgScore(d, 'A', Q(2)), 0.6);                                   // the old department keeps the whole activity: Oct 100 (emp) and Nov 20 (head)
  near(C.personResult(d, who(d, 'emp'), Q(1)).R, 295 / 300);               // the first quarter is untouched by the move
  const f = C.formerMembers(d, new Set(['A']), Q(2)); assert.equal(f.length, 1); near(C.personResult(d, f[0].pos, Q(2), new Set(['A'])).R, 1); });
test('someone who joins later is not charged with the months before', () => {
  const d = db({ position_history: [{ position_id: 'emp', org_unit_id: 'A', unit_id: 'U', role: 'employee', level: 'employee', from_month: 1, to_month: 4, fiscal_year: C.FY }] });
  Object.assign(who(d, 'emp'), { status: 'Archived' }); d.positions = d.positions.filter((p: any) => p.id !== 'emp'); const n = pos('new', 'A', 'employee', 'employee', { from_month: 5, from_fy: C.FY }); d.positions.push(n); d.positions_all.push(n);
  Object.assign(d.activity_plan_lines[0], { owner_position_id: 'new', past_owners: [{ pos: 'emp', until: 4 }], actual_monthly: M({ 1: 0, 4: 0, 5: 90 }) }); d.objectives[1].owner_position_id = 'new'; d.key_results[1].owner_position_id = 'new';
  near(C.personResult(d, n, Q(2)).R, 0.9); near(C.personResult(d, who(d, 'emp'), Q(2)).R, 0); assert.equal(C.personResult(d, n, Q(1)).R, null); near(C.orgScore(d, 'A', Q(2)), 0.45); });
