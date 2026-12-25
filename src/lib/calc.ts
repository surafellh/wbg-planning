/* Calculation rules (requirements doc §6), version 2.
   Everything is measured for a PERIOD — a month, quarter, half or the year — against that
   period's target. Status is judged on pace: what share of the period has passed. */
import type { DB, Row } from './data';

export const FY = '2026/27';
// ---------------- fiscal calendar ----------------
// FY starts 8 July (Hamle 1). Months carry Gregorian names but start on the Ethiopian month.
export const MONTHS = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
export function fyStartYear(fy: string) { return parseInt(fy.slice(0, 4), 10); }
/** Start date of fiscal month m (1..13; 13 = start of the next year). */
export function monthStart(fy: string, m: number): Date {
  const y = fyStartYear(fy);
  if (m >= 13) return monthStart(`${y + 1}/${String(y + 2).slice(2)}`, 1);
  if (m === 1) return new Date(Date.UTC(y, 6, 8));
  if (m === 2) return new Date(Date.UTC(y, 7, 7));
  const mesk = new Date(Date.UTC(y, 8, (y + 1) % 4 === 0 ? 12 : 11)); // Meskerem 1
  return new Date(mesk.getTime() + (m - 3) * 30 * 864e5);
}
export function monthOf(fy: string, d: Date): number { for (let m = 12; m >= 1; m--) if (d >= monthStart(fy, m)) return m; return 1; }
export const qOfMonth = (m: number) => Math.ceil(m / 3);
export const qMonths = (q: number) => [q * 3 - 2, q * 3 - 1, q * 3];
export function ymd(d: Date) { return d.toISOString().slice(0, 10); }
/** Saturday that starts the week containing d. */
export function weekStart(d: Date) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const back = (x.getUTCDay() + 1) % 7; return new Date(x.getTime() - back * 864e5); }
/** Week number inside its fiscal month (restarts at 1 each month). */
export function weekNo(fy: string, ws: Date) { const m = monthOf(fy, new Date(ws.getTime() + 3 * 864e5)); const s = weekStart(monthStart(fy, m)); return Math.floor((ws.getTime() - s.getTime()) / (7 * 864e5)) + 1; }
export function weekLabel(ws: Date) { const m = monthOf(FY, new Date(ws.getTime() + 3 * 864e5)); return `${MONTHS[m - 1]} W${weekNo(FY, ws)}`; }
/** Weekly cut-off: Saturday 2:00 PM (East Africa time) after the week ends. */
/** Calendar rules (Studio → Configuration → Cycle). Cut-off: day after the week starts (Saturday = 7, i.e. the next Saturday) at an hour in Addis Ababa time (UTC+3). */
export const CAL = { cutoffDay: 7, cutoffHour: 14, monthClose: 9 };
export function setCalendar(c: Partial<typeof CAL> | undefined) { if (c) Object.assign(CAL, Object.fromEntries(Object.entries(c).filter(([, v]) => v != null && String(v) !== '').map(([k, v]) => [k, Number(v)]))); }
const DAYN = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export function cutoffLabel() { const h = CAL.cutoffHour; return `${DAYN[CAL.cutoffDay % 7]} ${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`; }
export function cutoffOf(ws: Date) { return new Date(ws.getTime() + CAL.cutoffDay * 864e5 + (CAL.cutoffHour - 3) * 3600e3); }
export const today = () => new Date();
export const curMonth = () => { const n = today(); if (n < monthStart(FY, 1)) return 1; if (n >= monthStart(FY, 13)) return 12; return monthOf(FY, n); };

// ---------------- periods ----------------
export type PT = 'M' | 'Q' | 'H' | 'Y';
/** full: judge against the whole period (all its deliverables and the full-period plan), not only what is due so far. */
export type Period = { t: PT; n: number; full?: boolean; /** only these months of the period (a person's time in one department) */ ms?: number[]; /** score the work of this position only (months it owned the activity) */ who?: string };
export function periodMonths(p: Period): number[] { if (p.ms) return p.ms; if (p.t === 'M') return [p.n]; if (p.t === 'Q') return qMonths(p.n); if (p.t === 'H') return p.n === 1 ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12]; return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]; }
export function periodLabel(p: Period) { return (p.t === 'M' ? MONTHS[p.n - 1] : p.t === 'Q' ? `Q${p.n}` : p.t === 'H' ? (p.n === 1 ? 'First half' : 'Second half') : 'Year') + (p.full && p.t !== 'M' ? ' (whole)' : ''); }
export function currentPeriod(t: PT): Period { const m = curMonth(); return { t, n: t === 'M' ? m : t === 'Q' ? qOfMonth(m) : t === 'H' ? (m <= 6 ? 1 : 2) : 1 }; }
export function periodOptions(t: PT): Period[] { const k = t === 'M' ? 12 : t === 'Q' ? 4 : t === 'H' ? 2 : 1; return Array.from({ length: k }, (_, i) => ({ t, n: i + 1 })); }
export const pkey = (p: Period) => p.t + p.n + (p.full ? 'f' : '') + (p.ms ? 'm' + p.ms.join('.') : '') + (p.who ? 'w' + p.who : '');
/** Share of the period that has passed (0 before it starts, 1 after it ends). */
export function elapsed(p: Period) { const ms = periodMonths(p); if (!ms.length) return 0; const s = monthStart(FY, ms[0]).getTime(), e = monthStart(FY, ms[ms.length - 1] + 1).getTime(); return Math.max(0, Math.min(1, (today().getTime() - s) / (e - s))); }

// ---------------- which months count ----------------
/** future: not started · running: under way · closing: ended, results still being recorded · closed: ended and the recording window is over.
 *  The window is Studio → Configuration → Cycle → "Month closes on day" (days after the month ends). */
export type MonthState = 'future' | 'running' | 'closing' | 'closed';
export function monthState(m: number): MonthState {
  const now = today(); if (now < monthStart(FY, m)) return 'future'; const end = monthStart(FY, m + 1); if (now < end) return 'running';
  return now.getTime() < end.getTime() + Number(CAL.monthClose || 0) * 864e5 ? 'closing' : 'closed';
}
/** One rule for every score: a month counts once it has closed, or as soon as its result is recorded after it ends. The month still
 *  running never pulls a quarter, half or year down; opened on its own it shows what is recorded so far. "Whole period" counts every month. */
export function monthCounts(m: number, p: Period, recorded: boolean) {
  if (p.full) return true; const st = monthState(m);
  return st === 'closed' || (st === 'closing' && recorded) || (st === 'running' && p.t === 'M' && recorded);
}
export const STATE_WORD: Record<MonthState, string> = { future: 'not started', running: 'still running', closing: 'closing', closed: 'closed' };

// ---------------- formatting ----------------
export function fmt(v: number | null | undefined, d = 0) { if (v == null || isNaN(v)) return '—'; return v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }); }
export function money(v: number | null | undefined) { if (v == null || isNaN(v)) return '—'; const a = Math.abs(v); if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B'; if (a >= 1e6) return (v / 1e6).toFixed(1) + 'M'; if (a >= 1e3) return (v / 1e3).toFixed(0) + 'K'; return v.toFixed(0); }
export function pct(v: number | null | undefined, d = 0) { return v == null || isNaN(v) ? '—' : (v * 100).toFixed(d) + '%'; }
export const sum = (a: (number | null | undefined)[]) => a.reduce<number>((s, x) => s + (x || 0), 0);
export const avg = (a: (number | null | undefined)[]) => { const v = a.filter(x => x != null) as number[]; return v.length ? sum(v) / v.length : null; };
function agg(vals: (number | null)[], how: string): number | null {
  const v = vals.filter(x => x != null) as number[]; if (!v.length) return null;
  if (how === 'sum') return sum(v); if (how === 'average') return sum(v) / v.length; if (how === 'max') return Math.max(...v); if (how === 'min') return Math.min(...v); return v[v.length - 1];
}
export const AGG_NAME: Record<string, string> = { sum: 'Adds up (total of the period)', average: 'Average of the months', latest: 'Latest value (level reached)', max: 'Highest value', min: 'Lowest value' };
export const DIR_NAME: Record<string, string> = { increase: 'Progressive — higher is better', decrease: 'Regressive — lower is better', maintain: 'Maintain — stay on target' };

// ---------------- plan maths ----------------
export function lineVals(l: any, base = false): number[] { const v = (base ? l.val0 : l.val) || l.val0 || []; return Array.from({ length: 12 }, (_, i) => Number(v[i] || 0)); }
export function lineQty(l: any, base = false): number[] { const v = (base ? l.qty0 : l.qty) || l.qty0 || []; return Array.from({ length: 12 }, (_, i) => Number(v[i] || 0)); }
export function linesOf(db: DB, unit: string, sec?: string) { return db.plan_lines.filter(l => l.unit_id === unit && (!sec || l.section === sec)); }
export function planBy(db: DB, unit: string, sec: string, months: number[], groups?: string[] | null, base = false, metric: 'value' | 'quantity' = 'value') {
  return sum(linesOf(db, unit, sec).filter(l => !groups || !groups.length || groups.includes(l.line_group)).map(l => sum(months.map(m => (metric === 'quantity' ? lineQty(l, base) : lineVals(l, base))[m - 1]))));
}
/** Actual rows: recorded per line where Finance has line figures, otherwise one figure for the whole group.
    For a group and month with line figures, any group-level figure is ignored so nothing is counted twice. */
export function actualRows(db: DB, unit: string, sec: string, months: number[], groups?: string[] | null) {
  const rows = db.actuals.filter(a => a.unit_id === unit && a.section === sec && months.includes(a.month) && (!groups || !groups.length || groups.includes(a.line_group)));
  const hasLines = new Set(rows.filter(r => r.line_id).map(r => (r.line_group || '') + '|' + r.month));
  return rows.filter(r => r.line_id || !hasLines.has((r.line_group || '') + '|' + r.month));
}
export function actualBy(db: DB, unit: string, sec: string, months: number[], groups?: string[] | null, metric: 'value' | 'quantity' = 'value') {
  const f = metric === 'quantity' ? 'qty' : 'value';
  const rows = actualRows(db, unit, sec, months, groups).filter(r => r[f] != null);
  return rows.length ? sum(rows.map(r => Number(r[f]))) : null;
}
/** Actual of one plan line (null when Finance recorded only a group figure, or nothing). */
export function lineActual(db: DB, lineId: string, months: number[], metric: 'value' | 'quantity' = 'value') {
  const f = metric === 'quantity' ? 'qty' : 'value';
  const rows = db.actuals.filter(a => a.line_id === lineId && months.includes(a.month) && a[f] != null);
  return rows.length ? sum(rows.map(r => Number(r[f]))) : null;
}
/** Whether a group's actuals for these months were recorded per line. */
export function groupHasLineActuals(db: DB, unit: string, sec: string, grp: string, months: number[]) { return db.actuals.some(a => a.unit_id === unit && a.section === sec && a.line_group === grp && a.line_id && months.includes(a.month)); }
export function lastActualMonth(db: DB, unit?: string) { let m = 0; db.actuals.forEach(a => { if ((!unit || a.unit_id === unit) && a.value != null && a.month > m) m = a.month; }); return m; }

// ---------------- key results ----------------
export function currentQ(_db?: DB) { return qOfMonth(curMonth()); }
export function lastCheckIn(db: DB, krId: string) { let best: any = null; for (const c of db.check_ins) if (c.kr_id === krId && (!best || c.created_at > best.created_at)) best = c; return best; }
export function unitOfObjective(db: DB, oid: string) { return db.objectives.find(o => o.id === oid)?.unit_id; }
/** Active key results of an objective (paused and dropped ones are kept but not scored). */
export function krsOf(db: DB, oid: string, all = false) { return (indexes(db).krsByObj.get(oid) || []).filter(k => !k.retired_at && (all || (k.state || 'active') === 'active')).sort((a, b) => (a.sort || 0) - (b.sort || 0)); }
/** A deliverable counts once the manager accepts it — or once delivered, when acceptance is switched off in Studio → Configuration → Approvals. */
export const isAccepted = (db: DB, d: Row) => d.status === 'accepted' || (d.status === 'done' && db.settings.approvals?.accept_deliverables === false);
/** The same key result can exist twice: once on an organisational objective and once on a person's own objective. Where a list mixes both, keep the organisational one. */
export function uniqueKrs(db: DB, krs: any[]) { const lvl = new Map(db.objectives.map((o: any) => [o.id, o.level])); const n = (s: any) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); const orgT = new Set(krs.filter(k => lvl.get(k.objective_id) !== 'individual').map(k => n(k.title))); return krs.filter(k => lvl.get(k.objective_id) !== 'individual' || !orgT.has(n(k.title))); }
/** In a person's own view: their personal objectives, or, if they have none yet, the organisational ones they own. Never both. */
export const personalOnly = (objs: any[]) => objs.some(o => o.level === 'individual') ? objs.filter(o => o.level === 'individual') : objs;
export const liveObj = (o: Row) => o.status !== 'Archived' && (o.state || 'active') === 'active';
/** A key result that still counts: not retired and active. */
export const liveKr = (k: Row) => !k.retired_at && (k.state || 'active') === 'active';
/** ONE rule for "a person's OKRs", used by every menu (How we cascade, OKRs by person, Insights, My performance):
 *  the live objectives the person owns, plus the live objectives holding live key results the person owns;
 *  personal objectives win when the person has any; under each objective, the key results the person owns
 *  (or, on their own objective, the ones with no owner). */
export function personOkrs(db: DB, posId: string) {
  const owned = db.objectives.filter(o => liveObj(o) && o.owner_position_id === posId);
  const krOwned = db.key_results.filter(k => liveKr(k) && k.owner_position_id === posId);
  const ids = new Set<string>([...owned.map(o => o.id), ...krOwned.map(k => k.objective_id)]);
  const objs = personalOnly([...ids].map(id => db.objectives.find(o => o.id === id)).filter((o): o is Row => !!o && liveObj(o)))
    .sort((a, b) => ['unit', 'department', 'division', 'individual'].indexOf(a.level) - ['unit', 'department', 'division', 'individual'].indexOf(b.level) || String(a.text).localeCompare(b.text));
  const krsFor = (o: Row) => krsOf(db, o.id).filter(k => k.owner_position_id === posId || (o.owner_position_id === posId && !k.owner_position_id));
  const krs = objs.flatMap(krsFor);
  return { objs, krs, krsFor };
}
/** Whether a person has any OKR work: live objectives or key results, or operating-plan activities. */
export const hasOkrWork = (db: DB, posId: string) => personOkrs(db, posId).objs.length > 0 || db.activity_plan_lines.some(a => a.owner_position_id === posId && !a._hidden);
export function childObjectives(db: DB, oid: string) { return db.objectives.filter(o => o.parent_objective_id === oid && liveObj(o) && !o._hidden); }
/** Organisation key results of a unit (unit, department and division objectives — not archived personal ones). */
export function orgKrs(db: DB, unit: string) { return db.objectives.filter(o => o.unit_id === unit && o.level !== 'individual' && liveObj(o)).flatMap(o => krsOf(db, o.id)); }
/** The chain from an objective up to the pillar: [objective, parent…, goal, pillar]. */
export function chainUp(db: DB, o: Row): { kind: string; label: string; id: string; score?: number | null }[] {
  const out: { kind: string; label: string; id: string }[] = []; let cur: Row | undefined = o; let n = 0;
  while (cur && n < 10) { out.push({ kind: 'objective', label: cur.text, id: cur.id }); const kr: Row | null | undefined = cur.parent_kr_id ? db.key_results.find(k => k.id === cur!.parent_kr_id) : null;
    const par: Row | undefined = db.objectives.find(x => x.id === cur!.parent_objective_id) || (kr ? db.objectives.find(x => x.id === kr.objective_id) : undefined);
    if (!par) { const g = db.unit_goals.find(x => x.id === cur!.unit_goal_id); if (g) { out.push({ kind: 'goal', label: g.name, id: g.id }); const pil = db.unit_pillars.find(x => x.id === g.pillar_id); if (pil) out.push({ kind: 'pillar', label: pil.name, id: pil.id }); const gg = db.group_goals.find(x => x.id === g.group_goal_id); if (gg) out.push({ kind: 'group', label: gg.name, id: gg.id }); } }
    cur = par; n++; }
  return out;
}
const aggOf = (k: Row) => k.aggregation || (k.kr_type === 'cumulative' ? 'sum' : 'latest');
const dirOf = (k: Row) => k.direction || (k.lower_is_better ? 'decrease' : 'increase');

/** Monthly check-in values (latest check-in per month). */
export function monthlyValues(db: DB, k: Row): (number | null)[] {
  const out: (number | null)[] = Array(12).fill(null); const at: string[] = Array(12).fill('');
  for (const c of db.check_ins) { if (c.kr_id !== k.id || c.value == null) continue; const m = c.month || (c.quarter ? c.quarter * 3 : null); if (!m) continue; if (c.created_at >= at[m - 1]) { out[m - 1] = Number(c.value); at[m - 1] = c.created_at; } }
  return out;
}
/** Target for a period, from monthly, quarterly or annual targets (whichever the key result uses). */
export function krTarget(db: DB, k: Row, p: Period): number | null {
  const ms = periodMonths(p), a = aggOf(k);
  if (k.measure === 'ontime') return ontimeTarget(db, k);
  if (k.measure === 'activities') return krActivityFigures(db, k, p).plan;
  if (k.measure === 'rollup') { const v = krSources(db, k).map(x => krTarget(db, x, p)).filter(x => x != null) as number[]; return v.length ? rollSum(k) ? sum(v) : sum(v) / v.length : null; }
  if (k.measure === 'plan') { const l = db.kr_plan_links.find(x => x.kr_id === k.id); const u = unitOfObjective(db, k.objective_id); return l && u ? planBy(db, u, l.section, ms, l.line_groups, false, l.metric) : null; }
  const mt = db.kr_month_targets.filter(t => t.kr_id === k.id);
  if (k.target_mode === 'monthly' && mt.length) { const v = ms.map(m => { const t = mt.find(x => x.month === m); return t ? Number(t.target) : null; }); return agg(v, a); }
  const qt = db.kr_targets.filter(t => t.kr_id === k.id);
  if (qt.length && k.target_mode !== 'annual') {
    const tq = (q: number) => { const t = qt.find(x => x.quarter === q); return t ? Number(t.target) : null; };
    if (p.t === 'M') { const v = tq(qOfMonth(p.n)); return v == null ? null : a === 'sum' ? v / 3 : v; }
    return agg(Array.from(new Set(ms.map(qOfMonth))).map(tq), a);
  }
  if (k.year_target == null) return null;
  const yt = Number(k.year_target), b = Number(k.baseline ?? 0);
  if (a === 'sum') return yt * ms.length / 12;
  if (a === 'latest' && dirOf(k) !== 'maintain' && k.baseline != null) return b + (yt - b) * (ms[ms.length - 1] / 12);
  return yt;
}
/** Actual for a period (null when nothing has been recorded yet). */
export function krActual(db: DB, k: Row, p: Period): number | null {
  const ms = periodMonths(p), a = aggOf(k);
  if (k.measure === 'ontime') { const c = ontimeCount(db, db.ontime_tasks.filter(t => t.key_result_id === k.id && t.active !== false), p); return c.pct == null ? null : c.pct * 100; }
  if (k.measure === 'rollup') { const v = krSources(db, k).map(x => krActual(db, x, p)).filter(x => x != null) as number[]; return v.length ? rollSum(k) ? sum(v) : sum(v) / v.length : null; }
  if (k.measure === 'activities') return krActivityFigures(db, k, p).actual;
  if (k.measure === 'plan') { const l = db.kr_plan_links.find(x => x.kr_id === k.id); const u = unitOfObjective(db, k.objective_id); return l && u ? actualBy(db, u, l.section, ms, l.line_groups, l.metric) : null; }
  const mv = monthlyValues(db, k);
  if (a === 'latest') { for (let m = ms[ms.length - 1]; m >= 1; m--) if (mv[m - 1] != null) return mv[m - 1]; return null; }
  return agg(ms.map(m => mv[m - 1]), a);
}
function ratioFor(k: Row, act: number | null, tgt: number | null): number | null {
  if (act == null || tgt == null) return null;
  const d = dirOf(k), a = aggOf(k), b = k.baseline != null ? Number(k.baseline) : null;
  if (d === 'maintain') { const tol = k.tolerance != null ? Number(k.tolerance) : Math.abs(tgt) * 0.05; const dev = Math.abs(act - tgt); return dev <= tol ? 1 : Math.max(0, 1 - (dev - tol) / Math.max(Math.abs(tgt), 1e-9)); }
  if (d === 'decrease') {
    if (a !== 'sum' && b != null && b !== tgt) return Math.max(0, (b - act) / (b - tgt));
    return act <= tgt ? 1 : Math.max(0, tgt / act);
  }
  if (a !== 'sum' && b != null && b !== tgt) return Math.max(0, (act - b) / (tgt - b));
  return tgt > 0 ? Math.max(0, act / tgt) : act > 0 ? 1 : 0;
}
const normT = (x: any) => String(x || '').trim().toLowerCase().replace(/^su-/, '').replace(/[.\s]+$/, '').replace(/\s+/g, ' ');
/** People's key results a combined (organisation) key result is measured from. The stored list is used when it is there; when it is empty,
 *  the key results with the same wording on the personal objectives that sit under the same objective are used, so employees' results always
 *  reach the organisation. Paused, dropped and archived ones, and people left out of OKR measurement, are skipped. */
export function krSources(db: DB, k: Row): Row[] {
  const ck = `ks${k.id}`; if (db.cache.has(ck)) return db.cache.get(ck);
  const ix = indexes(db); const out: Row[] = [];
  const good = (s: Row | undefined): s is Row => !!s && liveKr(s) && !ix.pos.get(s.owner_position_id)?.okr_excluded && ix.obj.get(s.objective_id)?.status !== 'Archived';
  for (const id of (k.rollup_of || []) as string[]) { const s = ix.kr.get(id); if (good(s)) out.push(s); }
  if (!out.length) { const t = normT(k.title);
    (ix.kids.get(k.objective_id) || []).filter(o => o.level === 'individual' && liveObj(o)).forEach(o => (ix.krsByObj.get(o.id) || []).forEach(s => { if (s.id !== k.id && good(s) && normT(s.title) === t) out.push(s); })); }
  db.cache.set(ck, out); return out;
}
/** An operating-plan activity: loaded from the ERP or entered in the app (not the older annual-plan workbook lines). */
export const isPlanActivity = (a: Row) => a.erp_activity_id != null || a.source === 'app';
/** id lookups built once per data load */
export function indexes(db: DB): { kr: Map<string, Row>; obj: Map<string, Row>; pos: Map<string, Row>; actsByKr: Map<string, Row[]>; krsByObj: Map<string, Row[]>; kids: Map<string, Row[]>; actsByOwner: Map<string, Row[]> } {
  if (db.cache.has('ix')) return db.cache.get('ix');
  const actsByKr = new Map<string, Row[]>(); db.activity_plan_lines.forEach(a => { if (a.key_result_id && isPlanActivity(a)) (actsByKr.get(a.key_result_id) || actsByKr.set(a.key_result_id, []).get(a.key_result_id)!).push(a); });
  const group = (rows: Row[], key: (r: Row) => string | null | undefined) => { const m = new Map<string, Row[]>(); rows.forEach(r => { const k = key(r); if (k) (m.get(k) || m.set(k, []).get(k)!).push(r); }); return m; };
  const krsByObj = group(db.key_results, x => x.objective_id), kids = group(db.objectives, x => x.parent_objective_id);
  const actsByOwner = new Map<string, Row[]>(); db.activity_plan_lines.filter(isPlanActivity).forEach(a => ownersOf(a).forEach(id => (actsByOwner.get(id) || actsByOwner.set(id, []).get(id)!).push(a)));
  const r = { kr: new Map(db.key_results.map(x => [x.id, x])), obj: new Map(db.objectives.map(x => [x.id, x])), pos: new Map((db.positions_all || db.positions).map(x => [x.id, x])), actsByKr, krsByObj, kids, actsByOwner };
  db.cache.set('ix', r); return r;
}
const rollSum = (k: Row) => (k.rollup_method || 'average') === 'sum';
export type KrState = { target: number | null; actual: number | null; progress: number | null; ratio: number | null; expected: number; label: string; tone: 'good' | 'warn' | 'bad' | 'none'; toDate: boolean; /** left out of the score for this period */ unplanned: boolean; /** why it is left out */ why?: 'nothing planned' | 'not due yet' | 'no target' | 'no source' | 'above me' };
/** Levels above a person are shown as text; their results are not. */
export const ABOVE = 'Results not shown';
export const WHY_LABEL: Record<string, string> = { 'nothing planned': 'Nothing planned', 'not due yet': 'Not due yet', 'no target': 'No target', 'no source': 'Not connected', 'above me': 'Results not shown' };
/** A key result measured by its activities: the average achievement of the activities, over the months that count. */
function activityState(db: DB, k: Row, p: Period): KrState {
  const f = krActivityFigures(db, k, p); const un = f.pct == null;
  return { target: f.plan, actual: f.actual, progress: f.pct, expected: elapsed(p), toDate: true, unplanned: un, why: un ? f.why : undefined, label: '', tone: 'none', ratio: null };
}
/** Progress, pace and status of a key result for a period. */
export function krState(db: DB, k: Row, p: Period = currentPeriod('Q'), depth = 0): KrState {
  const ck = `k${k.id}${pkey(p)}`; if (db.cache.has(ck)) return db.cache.get(ck);
  if (k._above) { const r0: KrState = { target: null, actual: null, progress: null, ratio: null, expected: 0, label: ABOVE, tone: 'none', toDate: false, unplanned: true, why: 'above me' }; db.cache.set(ck, r0); return r0; }
  const e = elapsed(p); const ms = periodMonths(p); let target: number | null = null, actual: number | null = null, progress: number | null = null, toDate = false, unplanned = false, silent = false, why: KrState['why'];
  if (e <= 0) { const r0: KrState = { target: k.measure === 'manual' ? krTarget(db, k, p) : null, actual: null, progress: null, ratio: null, expected: 0, label: 'Not started', tone: 'none', toDate: false, unplanned: true, why: 'not due yet' }; db.cache.set(ck, r0); return r0; }
  if (k.measure === 'children') {
    const kids = db.objectives.filter(o => o.parent_kr_id === k.id);
    const planned = depth < 8 ? kids.filter(o => !objUnplanned(db, o, p, depth + 1)) : []; unplanned = kids.length > 0 && depth < 8 && !planned.length;
    progress = planned.length ? dueWeighted(db, planned.map(o => [Number(o.weight_to_parent) || 1, objScore(db, o, p, depth + 1)]), p) : null; toDate = true;
  } else if (k.measure === 'deliverables') {
    const cm = curMonth();
    const ds = db.deliverables.filter(d => d.key_result_id === k.id && ms.includes(d.month) && !['removed', 'transferred'].includes(d.status));
    const due = p.full ? ds : ds.filter(d => d.month <= cm);
    target = sum(ds.map(d => Number(d.weight) || 1)); actual = sum(ds.filter(d => isAccepted(db, d)).map(d => Number(d.weight) || 1));
    progress = due.length ? weighted(due.map(d => [Number(d.weight) || 1, isAccepted(db, d) ? 1 : 0])) : null; toDate = true;
  } else if (k.measure === 'rollup') {
    // sum: the shares people took of one target are added up (actual total ÷ target total); average: the average progress
    // an activity linked straight to the organisation's key result is one more source
    const src = depth < 8 ? krSources(db, k) : []; const all = src.map(x => krState(db, x, p, depth + 1)); toDate = all.every(x => x.toDate);
    const direct = krActivities(db, k).length ? activityState(db, k, p) : null; if (direct) all.push(direct);
    // sources with nothing due in the period are left out; when every source is, or nobody's work is connected, so is the roll-up
    const ss = all.filter(x => !x.unplanned); unplanned = !ss.length; if (unplanned) why = !all.length ? 'no source' : all.some(x => x.why === 'not due yet') ? 'not due yet' : all[0].why;
    if (rollSum(k) && ss.length && ss.every(x => x.target != null)) {
      target = sum(ss.map(x => x.target!)); actual = ss.some(x => x.actual != null) ? sum(ss.map(x => x.actual ?? 0)) : null; progress = ratioFor(k, actual, target);
    } else { progress = dueWeighted(db, ss.map(x => [1, x.progress] as [number, number | null]), p); const ts = ss.filter(x => x.target != null), as = ss.filter(x => x.actual != null);
      if (!rollSum(k)) { target = ts.length ? sum(ts.map(x => x.target!)) / ts.length : null; actual = as.length ? sum(as.map(x => x.actual!)) / as.length : null; } }
  } else if (k.measure === 'activities') {
    const x = activityState(db, k, p); target = x.target; actual = x.actual; progress = x.progress; toDate = true; unplanned = x.unplanned; why = x.why;
    silent = !unplanned && krActivities(db, k).every(a => dueMonths(a, p).every(m => !recordedIn(a, m)));
  } else if (k.measure === 'ontime') {
    // % of the linked on-time tasks done by their deadline, over the periods already due; compared with the key result's target %
    const c = ontimeCount(db, db.ontime_tasks.filter(t => t.key_result_id === k.id && t.active !== false), p);
    target = ontimeTarget(db, k); actual = c.pct == null ? null : c.pct * 100; progress = actual == null || !target ? null : Math.min(actual / target, 1.2); toDate = true;
  } else if (k.measure === 'plan') {
    const l = db.kr_plan_links.find(x => x.kr_id === k.id); const u = unitOfObjective(db, k.objective_id);
    if (l && u) { const last = lastActualMonth(db, u); const done = ms.filter(m => m <= last); target = planBy(db, u, l.section, ms, l.line_groups, false, l.metric); actual = done.length ? actualBy(db, u, l.section, done, l.line_groups, l.metric) : null; const t2 = done.length ? (p.full ? target : planBy(db, u, l.section, done, l.line_groups, false, l.metric)) : null; progress = ratioFor(k, actual, t2); toDate = true; }
  } else { target = krTarget(db, k, p); actual = krActual(db, k, p); progress = ratioFor(k, actual, target);
    // no target for the period: there is nothing to measure against, so it is left out (and shown as "No target") rather than scored 0
    if (target == null) { unplanned = true; why = 'no target'; } }
  // Pace: a running-level ("latest") key result builds up over the whole year, so the share expected by now is the fiscal months
  // passed over the months its target covers (period end; the whole year when only a year target without baseline is set).
  let pace = e;
  if (!toDate && aggOf(k) === 'latest' && dirOf(k) !== 'maintain' && e > 0 && e < 1) {
    const now = ms[0] - 1 + e * ms.length; const end = (k.baseline != null || k.target_mode === 'monthly' || db.kr_targets.some(t => t.kr_id === k.id)) ? ms[ms.length - 1] : 12;
    pace = Math.min(1, now / end);
  }
  const st = statusFor(db, progress, k.confidence, pace, toDate);
  const r: KrState = { target, actual, progress, expected: e, toDate, unplanned, why, ...st, ...(silent && !unplanned ? { label: 'Nothing recorded', tone: 'bad' as const } : {}), ...(unplanned ? { label: WHY_LABEL[why || 'nothing planned'], tone: 'none' as const, ratio: null } : {}) };
  db.cache.set(ck, r); return r;
}
/** Pace rule: expected progress = share of the period passed (measures that are already "to date" are compared directly). */
export function statusFor(db: DB, progress: number | null, conf: string | null | undefined, e: number, toDate = false): { label: string; tone: 'good' | 'warn' | 'bad' | 'none'; ratio: number | null } {
  const sm = db.settings.status_method || { method: 'pace', grace_pct: 15 }; const t = db.settings.status_thresholds || { on_track: 95, off_track: 70 };
  if (e <= 0) return { label: 'Not started', tone: 'none', ratio: null };
  if (progress == null) return e * 100 < Number(sm.grace_pct ?? 15) ? { label: 'Too early', tone: 'none', ratio: null } : { label: 'No update', tone: 'warn', ratio: null };
  const ratio = sm.method === 'absolute' || toDate || e >= 1 ? progress : progress / Math.max(e, 0.1);
  if (ratio * 100 < t.off_track) return { label: 'Off track', tone: 'bad', ratio };
  if (ratio * 100 < t.on_track || (conf === 'Low' && sm.low_confidence !== 'ignore')) return { label: 'Behind', tone: 'warn', ratio };
  return { label: 'On track', tone: 'good', ratio };
}
/** Backwards-compatible helpers */
export function krProgress(db: DB, k: Row, p?: Period) { return krState(db, k, p).progress; }
export function statusOf(p: number | null, conf: string | null | undefined, db: DB): [string, 'good' | 'warn' | 'bad' | 'none'] { const s = statusFor(db, p, conf, 1, true); return [s.label, s.tone]; }
export function bandOf(p: number | null, db: DB) { if (p == null) return '—'; const bands = (db.settings.bands || []) as { name: string; min: number }[]; for (const b of bands) if (p * 100 >= b.min) return b.name; return bands.length ? bands[bands.length - 1].name : '—'; }
/** Roll-up rule: once the period is under way (past the grace share), an item with no update counts as 0 — it is due but not
    reported, so it must pull the score down rather than be left out. Before that, items without data are left out.
    All items without data → null ("No update"). */
export function graceOver(db: DB, p: Period) { const g = Number((db.settings.status_method || {}).grace_pct ?? 15); return elapsed(p) * 100 >= g; }
export function dueWeighted(db: DB, items: [number, number | null][], p: Period) { if (!items.some(x => x[1] != null)) return null; return weighted(graceOver(db, p) ? items.map(([w, v]) => [w, v ?? 0] as [number, number]) : items); }
export function dueAvg(db: DB, vals: (number | null)[], p: Period) { return dueWeighted(db, vals.map(v => [1, v] as [number, number | null]), p); }
export function weighted(items: [number, number | null][]) { const ok = items.filter(x => x[1] != null) as [number, number][]; if (!ok.length) return null; const w = sum(ok.map(x => x[0])); return w ? sum(ok.map(x => x[0] * Math.min(1, x[1]))) / w : null; }

// ---------------- objectives, organisation, people ----------------
/** What an objective is scored from in a period: its key results and the organisation objectives below it that have something due.
 *  Personal objectives below it are used only when the objective has nothing of its own that is connected, so work is never counted twice and never lost. */
export function scoredParts(db: DB, o: Row, p: Period, depth = 0): { ks: Row[]; kids: Row[] } {
  const ix = indexes(db); const all = depth < 8 ? (ix.kids.get(o.id) || []).filter(liveObj) : []; const ks = krsOf(db, o.id); const org = all.filter(c => c.level !== 'individual');
  const connected = ks.some(k => krState(db, k, p, depth).why !== 'no source' && krState(db, k, p, depth).why !== 'no target');
  const kids = connected || org.length || o.level === 'individual' ? org : all;
  return { ks: ks.filter(k => !krState(db, k, p, depth).unplanned), kids: kids.filter(c => !objUnplanned(db, c, p, depth + 1)) };
}
/** Objective score = Σ w·min(progress,1) / Σ w for the period; an objective with no key results takes its children's weighted score. */
export function objScore(db: DB, o: Row, p: Period = currentPeriod('Q'), depth = 0): number | null {
  const ck = `o${o.id}${pkey(p)}`; if (db.cache.has(ck)) return db.cache.get(ck);
  if (o._above) { db.cache.set(ck, null); return null; }
  let v: number | null; const { ks: ksP, kids: kidsP } = scoredParts(db, o, p, depth);
  const own = ksP.length ? dueWeighted(db, ksP.map(k => [Number(k.weight) || 1, krState(db, k, p, depth).progress]), p) : null;
  const below = kidsP.length ? dueWeighted(db, kidsP.map(c => [Number(c.weight_to_parent) || 1, objScore(db, c, p, depth + 1)]), p) : null;
  // An objective with both its own key results and objectives below blends them by its "own share" (default 50%).
  if (own != null && below != null) { const w = ownShare(db, o) / 100; v = w * own + (1 - w) * below; } else v = own ?? below;
  db.cache.set(ck, v); return v;
}
/** True when everything the objective is measured by (its key results and the objectives below) has nothing planned in the period. */
export function objUnplanned(db: DB, o: Row, p: Period = currentPeriod('Q'), depth = 0): boolean {
  const ck = `u${o.id}${pkey(p)}`; if (db.cache.has(ck)) return db.cache.get(ck);
  if (o._above) { db.cache.set(ck, true); return true; }
  const x = scoredParts(db, o, p, depth); const v = !x.ks.length && !x.kids.length;
  db.cache.set(ck, v); return v;
}
/** Share (%) of an objective's score taken from its own key results when it also has objectives below it.
    Set per objective by its owner; until set, the default for its level from Studio → Configuration → Scoring. */
export function ownShare(db: DB, o: Row) { if (o.own_weight != null && o.own_weight !== '') return Number(o.own_weight); const d = db.settings.own_share || {}; return Number(d[o.level] ?? d.default ?? 50); }
export function objState(db: DB, o: Row, p: Period = currentPeriod('Q')): ReturnType<typeof statusFor> { if (o._above) return { label: ABOVE, tone: 'none', ratio: null }; if (elapsed(p) > 0 && (krsOf(db, o.id).length || childObjectives(db, o.id).length) && objUnplanned(db, o, p)) return { label: 'Nothing due', tone: 'none', ratio: null }; const ks = krsOf(db, o.id); const toDate = ks.length > 0 && ks.every(k => k.measure !== 'manual'); return statusFor(db, objScore(db, o, p), null, elapsed(p), toDate); }
/** Organisation score = average of its own objectives. An organisation with nothing measured of its own is scored from what is below it:
 *  the average of its departments or divisions, otherwise of the people in it. It never borrows the score of the level above. */
export function orgScore(db: DB, orgId: string | null | undefined, p: Period = currentPeriod('Q')): number | null { return orgResult(db, orgId, p).score; }
export type OrgBasis = 'own' | 'below' | 'people' | 'none' | 'above';
export const ORG_BASIS: Record<OrgBasis, string> = { own: 'from its own objectives', below: 'average of the organisations below it', people: 'average of the people in it', none: 'nothing measured yet', above: 'results shown to its head' };
export function orgResult(db: DB, orgId: string | null | undefined, p: Period = currentPeriod('Q'), depth = 0): { score: number | null; basis: OrgBasis } {
  if (!orgId || depth > 6) return { score: null, basis: 'none' }; if (db.seen && !db.seen.orgs.has(orgId)) return { score: null, basis: 'above' };
  const ck = `g${orgId}${pkey(p)}`; if (db.cache.has(ck)) return db.cache.get(ck);
  let score = orgScoreOwn(db, orgId, p), basis: OrgBasis = 'own';
  if (score == null) { score = avg(db.org_units.filter(u => u.parent_id === orgId && u.active !== false && u.kind !== 'unit').map(u => orgResult(db, u.id, p, depth + 1).score)); basis = 'below'; }
  if (score == null) { score = avg(db.positions.filter(x => x.org_unit_id === orgId && x.holder_name && !x.okr_excluded).map(x => personPart(db, x, { ...p, who: x.id }).score)); basis = 'people'; }
  const r = { score, basis: score == null ? 'none' as const : basis }; db.cache.set(ck, r); return r;
}
/** Score from the org unit's own objectives only (null when it has none with data). */
export const isOrgObj = (o: Row) => o.level !== 'individual' && o.status !== 'Archived';
export function orgScoreOwn(db: DB, orgId: string, p: Period = currentPeriod('Q')) { if (db.seen && !db.seen.orgs.has(orgId)) return null; return dueAvg(db, db.objectives.filter(o => o.org_unit_id === orgId && isOrgObj(o) && liveObj(o) && !objUnplanned(db, o, p)).map(o => objScore(db, o, p)), p); }
/** Whole-subtree score (unit with all its departments and divisions) — used for rankings. */
/** Line scope for department heads, division heads and team members: the organisation they sit in and everything below it,
    plus the objectives above that their line delivers (not the sibling departments' objectives). null = no restriction. */
export const LINE_ROLES = ['dept_head', 'div_head', 'employee'];
export type LineScope = { orgs: Set<string>; objs: Set<string>; people: Set<string> };
export function lineScope(db: DB, me: Row | null, role: string): LineScope | null {
  if (!me || !LINE_ROLES.includes(role)) return null;
  // what the database sent is already the line: every objective in it is mine, under me, or above me as text
  if (db.seen) return { orgs: db.seen.orgs, people: db.seen.people, objs: new Set(db.objectives.filter(o => !o._hidden).map(o => o.id)) };
  const orgs = subtreeIds(db, me.org_unit_id);
  const objs = new Set<string>(db.objectives.filter(o => orgs.has(o.org_unit_id)).map(o => o.id));
  // walk up from every objective of the line to the objectives it delivers
  const krObj = new Map<string, string>(db.key_results.map(k => [k.id, k.objective_id]));
  const byIdO = new Map<string, Row>(db.objectives.map(o => [o.id, o]));
  let frontier = Array.from(objs);
  while (frontier.length) { const next: string[] = []; frontier.forEach(id => { const o = byIdO.get(id); if (!o) return; const up = o.parent_objective_id || (o.parent_kr_id && krObj.get(o.parent_kr_id)); if (up && !objs.has(up)) { objs.add(up); next.push(up); } }); frontier = next; }
  const people = new Set<string>(role === 'employee' ? [me.id] : db.positions.filter(x => orgs.has(x.org_unit_id)).map(x => x.id));
  return { orgs, objs, people };
}
export function subtreeIds(db: DB, id: string) { const ids = new Set<string>([id]); let grew = true; while (grew) { grew = false; db.org_units.forEach(u => { if (u.parent_id && ids.has(u.parent_id) && !ids.has(u.id)) { ids.add(u.id); grew = true; } }); } return ids; }
export function orgShare(db: DB, level: string) { const w = db.settings.org_weights || { unit: 70, department: 60, division: 50, employee: 30 }; return Number(w[level === 'group' ? 'unit' : level] ?? 30) / 100; }
export function delivScore(db: DB, posIds: Set<string>, p: Period) {
  const ms = periodMonths(p), cm = curMonth();
  const ds = db.deliverables.filter(d => posIds.has(d.owner_position_id) && ms.includes(d.month) && !['removed', 'transferred'].includes(d.status));
  const due = p.full ? ds : ds.filter(d => d.month <= cm);
  return { total: ds.length, due: due.length, accepted: ds.filter(d => isAccepted(db, d)).length, done: ds.filter(d => d.status === 'done' && !isAccepted(db, d)).length, score: due.length ? weighted(due.map(d => [Number(d.weight) || 1, isAccepted(db, d) ? (d.rating ? Math.min(1, 0.6 + d.rating * 0.1) : 1) : 0])) : null };
}
/** The agreed scorecard for the quarter a period falls in (if any). */
export function scorecardFor(db: DB, posId: string, p: Period) {
  const q = p.t === 'Q' ? p.n : p.t === 'M' ? qOfMonth(p.n) : null; if (!q) return null;
  return db.scorecards.find(s => s.position_id === posId && s.quarter === q && s.status === 'Agreed') || null;
}
/** How a person's result is built, per level (Studio → Configuration → Scoring).
    source: 'led' = the organisation the position heads (unit head → unit, department head → department, division head → division);
    'own' = the department or division the person sits in; 'unit' = the whole business unit; 'none' = personal work only. */
export function resultRule(db: DB, level: string): { share: number; source: 'led' | 'own' | 'unit' | 'none' } {
  const rr = db.settings.result_rules || {}; const lv = level === 'group' ? 'unit' : level;
  const def = { unit: { share: 70, source: 'led' }, department: { share: 60, source: 'led' }, division: { share: 50, source: 'led' }, employee: { share: 0, source: 'none' } } as any;
  const legacy = lv !== 'employee' ? db.settings.org_weights?.[lv] : null; const r = { ...(def[lv] || def.employee), ...(legacy != null ? { share: Number(legacy) } : {}), ...(rr[lv] || {}) };
  return { share: Number(r.share), source: r.source };
}
/** Whether organisation performance is part of a person's result: the person's own setting, then their unit's, then the general switch (on by default). */
export function orgPartOn(db: DB, posId: string, unitId: string | null | undefined): { on: boolean; by: 'person' | 'unit' | 'general' } {
  const rr = db.settings.result_rules || {}; const a = rr.people?.[posId]; if (a != null) return { on: !!a, by: 'person' };
  const b = unitId ? rr.units?.[unitId] : null; if (b != null) return { on: !!b, by: 'unit' };
  return { on: rr.include_org !== false, by: 'general' };
}
const LEVEL_WORD: Record<string, string> = { unit: 'Unit', department: 'Department', division: 'Division' };
const byIdC = (rows: Row[], id: any) => rows.find(r => r.id === id);
const HEADS = ['unit_head', 'dept_head', 'div_head', 'planning_head', 'finance'];
/** The level a person is measured at. It follows what they LEAD, not what they may see: a system admin or Group Strategy member who sits in a
 *  department is a team member there; the one who holds the unit itself is its head. A department head placed directly under a unit that has its own head leads no organisation yet. */
export function measureLevel(db: DB, x: Row): string {
  const org = byIdC(db.org_units, x.org_unit_id); if (!org) return 'employee';
  if (x.role === 'employee') return x.level === 'employee' ? 'employee' : x.level;
  const top = ['unit_head', 'executive', 'super_admin', 'group_strategy']; const other = db.positions.some(o => o.id !== x.id && o.org_unit_id === org.id && top.includes(o.role) && o.holder_name);
  // a division head placed straight in a department that has its own head leads people there, not the department
  if (x.role === 'div_head' && org.kind === 'department' && db.positions.some(o => o.id !== x.id && o.org_unit_id === org.id && o.role === 'dept_head' && o.holder_name)) return 'employee';
  if (HEADS.includes(x.role)) return x.role === 'unit_head' || org.kind !== 'unit' ? (x.level === 'group' ? 'unit' : x.level) : other ? 'employee' : 'unit';
  if (org.kind !== 'unit' && org.kind !== 'group') return 'employee';
  return db.positions.some(o => o.id !== x.id && o.org_unit_id === org.id && o.role === 'unit_head' && o.holder_name) ? 'employee' : 'unit';
}

/** A person's time in each department during the year. Without a transfer there is one part: the current department, all year
 *  (or from the month they joined). Each transfer adds a part, so work done in two departments is scored where it was done. */
export type PersonSeg = { org: string; unit: string; level: string; role: string; title: string; months: number[]; from: number; to: number; current: boolean };
export function personSegments(db: DB, pos: Row, p: Period): PersonSeg[] {
  const ms = periodMonths(p); const hist = (db.position_history || []).filter(h => h.position_id === pos.id && (h.fiscal_year || FY) === FY).sort((a, b) => a.from_month - b.from_month);
  const start = pos.from_month && (pos.from_fy || FY) === FY ? Number(pos.from_month) : hist.length ? Math.max(...hist.map(h => Number(h.to_month))) + 1 : 1;
  const out: PersonSeg[] = hist.map(h => ({ org: h.org_unit_id, unit: h.unit_id, level: h.level, role: h.role, title: h.title || '', from: Number(h.from_month), to: Number(h.to_month), months: ms.filter(m => m >= h.from_month && m <= h.to_month), current: false }));
  if (pos.status !== 'Archived') out.push({ org: pos.org_unit_id, unit: pos.unit_id, level: pos.level, role: pos.role, title: pos.title, from: start, to: 12, months: ms.filter(m => m >= start), current: true });
  return out.filter(s => s.months.length);
}
/** People who worked in these organisations during the period but are no longer there (transferred or left). */
export function formerMembers(db: DB, orgs: Set<string>, p: Period): { pos: Row; seg: PersonSeg }[] {
  const seen = new Set<string>(); const out: { pos: Row; seg: PersonSeg }[] = [];
  (db.position_history || []).forEach(h => { if (!orgs.has(h.org_unit_id) || seen.has(h.position_id)) return; const pos = byIdC(db.positions_all || db.positions, h.position_id); if (!pos || (pos.status !== 'Archived' && orgs.has(pos.org_unit_id))) return;
    const seg = personSegments(db, pos, p).filter(s => !s.current && orgs.has(s.org)).pop(); if (seg) { seen.add(pos.id); out.push({ pos, seg }); } });
  return out;
}

export type PersonAct = { a: Row; months: number[]; plan: number | null; actual: number | null; pct: number | null; counted: boolean; why?: string };
export type PersonKr = { k: Row | null; title: string; weight: number; score: number | null; counted: boolean; why?: string; acts: PersonAct[] };
export type PersonItem = { o: Row | null; title: string; share: number; score: number | null; counted: boolean; krs: PersonKr[] };
export type PersonPart = { score: number | null; items: PersonItem[]; measured: number; total: number };
/** The personal part: everything the person was planned to do in the period, objective → key result → activity, with what counted and what was left out and why.
 *  p.who names the person, so an activity counts for whoever owned it in each month. */
export function personPart(db: DB, pos: Row, p: Period, seg?: PersonSeg, multi = false): PersonPart {
  const ck = `pp${pos.id}${pkey(p)}${seg?.org || ''}`; if (db.cache.has(ck)) return db.cache.get(ck);
  const ix = indexes(db); const mine = (ix.actsByOwner.get(pos.id) || []).filter(a => plannedIn(a, p) || dueMonths(a, p).length > 0 && activityDue(a, p).pct != null);
  const okKr = (k: Row | undefined): k is Row => !!k && liveKr(k) && ix.obj.has(k.objective_id) && liveObj(ix.obj.get(k.objective_id)!);
  const act = (a: Row, q: Period): PersonAct => { const months = dueMonths(a, q); const r = activityIn(a, months); return { a, months, plan: r.plan, actual: r.actual, pct: r.pct == null ? null : Math.min(1, r.pct), counted: r.pct != null, why: r.pct != null ? undefined : plannedIn(a, q) ? 'not due yet' : 'nothing planned' }; };
  const ks = new Map<string, Row>(); mine.forEach(a => { const k = ix.kr.get(a.key_result_id); if (okKr(k)) ks.set(k.id, k); });
  // key results the person owns; after a transfer, those of the department the part is about
  db.key_results.forEach(k => { if (k.owner_position_id !== pos.id || k.measure === 'rollup' || !okKr(k)) return; if (multi && seg && ix.obj.get(k.objective_id)!.org_unit_id !== seg.org && !(ix.actsByKr.get(k.id) || []).length) return; ks.set(k.id, k); });
  const krs: { o: Row; r: PersonKr }[] = [];
  ks.forEach(k => { const o = ix.obj.get(k.objective_id)!; const w = Number(k.weight) || 1; const all = krActivities(db, k); const own = all.filter(a => ownersOf(a).includes(pos.id));
    if (k.measure === 'activities' || k.measure === 'rollup') {
      if (!own.length && all.some(a => (a.past_owners || []).length)) return;           // handed over: scored for the person who has it now
      const acts = (own.length ? own.map(a => act(a, p)) : all.map(a => act(a, { ...p, who: undefined }))); if (multi && !acts.some(x => x.why !== 'nothing planned')) return;
      const score = avg(acts.map(x => x.pct)); krs.push({ o, r: { k, title: k.title, weight: w, score, counted: score != null, why: score != null ? undefined : acts.some(x => x.why === 'not due yet') ? 'not due yet' : 'nothing planned', acts } });
    } else { const st = krState(db, k, { ...p, who: undefined }); const zero = !st.unplanned && st.progress == null && graceOver(db, p); const score = st.unplanned ? null : zero ? 0 : st.progress == null ? null : Math.min(1, st.progress);
      krs.push({ o, r: { k, title: k.title, weight: w, score, counted: score != null, why: st.unplanned ? st.why : st.progress == null ? 'no update recorded' : undefined, acts: [] } }); } });
  // an objective weighs what its key results weigh on the person's ERP scorecard; without ERP weights it weighs as much as the average one
  const groups = new Map<string, { o: Row; krs: PersonKr[]; erp: number }>(); krs.forEach(({ o, r }) => { const g = groups.get(o.id) || { o, krs: [], erp: 0 }; g.krs.push(r); g.erp += Number(r.k!.erp_weight) || 0; groups.set(o.id, g); });
  const list = [...groups.values()]; const known = list.filter(g => g.erp > 0); const mean = known.length ? sum(known.map(g => g.erp)) / known.length : 1;
  const items: PersonItem[] = list.map(g => { const sc = weighted(g.krs.map(r => [r.weight, r.score] as [number, number | null])); return { o: g.o, title: g.o.text, share: g.erp || mean, score: sc, counted: sc != null, krs: g.krs.sort((a, b) => Number(b.counted) - Number(a.counted) || (a.k?.sort || 0) - (b.k?.sort || 0)) }; });
  const loose = mine.filter(a => !a.key_result_id).map(a => act(a, p));
  if (loose.length) { const sc = avg(loose.map(x => x.pct)); items.push({ o: null, title: 'Activities not linked to a key result', share: mean, score: sc, counted: sc != null, krs: loose.map(x => ({ k: null, title: x.a.name, weight: 1, score: x.pct, counted: x.counted, why: x.why, acts: [x] })) }); }
  const tot = sum(items.filter(i => i.counted).map(i => i.share)); const score = weighted(items.map(i => [i.share, i.score] as [number, number | null]));
  items.forEach(i => { const w = sum(i.krs.filter(k => k.counted).map(k => k.weight)); i.krs.forEach(k => { k.weight = k.counted && w ? k.weight / w * 100 : 0; }); i.share = i.counted && tot ? i.share / tot * 100 : 0; });
  items.sort((a, b) => Number(b.counted) - Number(a.counted) || b.share - a.share);
  const flat = items.flatMap(i => i.krs); const r = { score, items, measured: flat.filter(k => k.counted).length, total: flat.length };
  db.cache.set(ck, r); return r;
}

/** A score resting on few of the person's key results is shown with a warning: the rest have no target, no activities or nothing due. */
export const thinCover = (r: { measured: number; total: number; R?: number | null }) => r.total >= 4 && r.measured / r.total < 0.25;
export type SegResult = { seg: PersonSeg; s: number; org: number | null; orgId: string | null; orgLabel: string; orgBasis: OrgBasis; personal: number | null; part: PersonPart; R: number | null; weight: number };
export type PersonResult = { s: number; org: number | null; personal: number | null; R: number | null; basis: string; hr: number | null; orgLabel: string; segs: SegResult[]; measured: number; total: number; orgOff: boolean };
/** Person result R = share × organisation part + (1 − share) × personal part, for the period.
    Organisation part: the organisation the person leads, per the level's rule; it can be switched off for everyone, a unit or one person.
    Personal part: their own objectives, key results and activities (see personPart). After a transfer each department's part is scored on its own
    months and the two are added up by the number of months that count, so nothing done before the move is lost or charged to the new department. */
export function personResult(db: DB, pos: Row, p: Period = currentPeriod('Q'), only?: Set<string>): PersonResult {
  const ck = `pr${pos.id}${pkey(p)}${only ? [...only].join() : ''}`; if (db.cache.has(ck)) return db.cache.get(ck);
  const empty = (basis: string): PersonResult => ({ s: 0, org: null, personal: null, R: null, basis, hr: null, orgLabel: 'Personal work only', segs: [], measured: 0, total: 0, orgOff: false });
  if (db.seen && !only && !db.seen.people.has(pos.id)) return empty('Not shown'); if (pos.status === 'Vacant') return empty('Vacant position');
  const all = personSegments(db, pos, p); const segs = only ? all.filter(x => only.has(x.org)) : all; const multi = all.length > 1 || (db.position_history || []).some(h => h.position_id === pos.id);
  if (!segs.length) return empty('Not here in this period');
  const src = db.settings.result_rules?.personal_source || 'okr';
  const rs: SegResult[] = segs.map(seg => {
    const whole = seg.months.length === periodMonths(p).length; const q: Period = whole ? p : { ...p, ms: seg.months };
    const lv = measureLevel(db, { id: pos.id, role: seg.role, level: seg.level, org_unit_id: seg.org }); const rule = resultRule(db, lv); const sw = orgPartOn(db, pos.id, seg.unit); const org = byIdC(db.org_units, seg.org);
    let orgId: string | null = null, score: number | null = null, orgLabel = 'Personal work only', orgBasis: OrgBasis = 'none';
    if (rule.source !== 'none' && rule.share > 0 && org) {
      if (!sw.on) orgLabel = 'Personal work only (organisation part switched off)';
      else { orgId = rule.source === 'unit' ? seg.unit || org.id : org.id; const x = orgResult(db, orgId, q); score = x.score; orgBasis = x.basis; const o2 = byIdC(db.org_units, orgId) || org; orgLabel = `${LEVEL_WORD[o2.kind] || 'Organisation'} performance · ${o2.name}`; }
    }
    let part = personPart(db, pos, { ...q, who: pos.id }, seg, multi); let personal = part.score;
    const sc = scorecardFor(db, pos.id, p);
    if (sc) personal = scorecardScore(db, sc, p) ?? personal;
    else if (src === 'deliverables') personal = delivScore(db, new Set([pos.id]), q).score;
    const s = orgId ? rule.share / 100 : 0; const R = score == null && personal == null ? null : score == null ? personal : personal == null ? score : s * score + (1 - s) * personal;
    return { seg, s, org: score, orgId, orgLabel, orgBasis, personal, part, R, weight: seg.months.filter(m => p.full || monthState(m) === 'closed' || monthState(m) === 'closing').length || (R != null ? 0.5 : 0) };
  });
  const cur = rs[rs.length - 1]; const mix = (f: (r: SegResult) => number | null) => { const ok = rs.filter(r => f(r) != null && r.weight > 0); const w = sum(ok.map(r => r.weight)); return w ? sum(ok.map(r => r.weight * f(r)!)) / w : null; };
  const R = rs.length === 1 ? cur.R : mix(r => r.R); const measured = sum(rs.map(r => r.part.measured)), total = sum(rs.map(r => r.part.total));
  const sc = scorecardFor(db, pos.id, p); const d = src === 'deliverables' && !sc ? delivScore(db, new Set([pos.id]), p) : null;
  const basis = sc ? 'Agreed scorecard' : d ? `${d.accepted}/${d.due} due deliverables accepted` : !total ? 'No objectives, key results or activities yet' : `${measured} of ${total} key results counted${rs.length > 1 ? ` · ${rs.length} departments` : ''}`;
  const out: PersonResult = { s: rs.length === 1 ? cur.s : mix(r => r.R == null ? null : r.s) ?? 0, org: rs.length === 1 ? cur.org : mix(r => r.org), personal: rs.length === 1 ? cur.personal : mix(r => r.personal), R, basis, hr: R == null ? null : R * Number(db.settings.hr_scale?.max ?? 70), orgLabel: cur.orgLabel, segs: rs, measured, total, orgOff: !orgPartOn(db, pos.id, pos.unit_id).on };
  db.cache.set(ck, out); return out;
}
function scorecardScore(db: DB, sc: Row, p: Period): number | null {
  return weighted(db.scorecard_items.filter(i => i.scorecard_id === sc.id).map(i => { const w = Number(i.weight) || 1; if (i.item_type === 'kr') { const k = db.key_results.find(x => x.id === i.item_id); return [w, k ? krState(db, k, p).progress : null]; }
    const d = db.deliverables.find(x => x.id === i.item_id); if (!d || (p.t === 'M' && d.month !== p.n) || d.month > curMonth()) return [w, null]; return [w, isAccepted(db, d) ? (d.rating ? Math.min(1, 0.6 + d.rating * 0.1) : 1) : 0]; }));
}

/** What drives a key result: its deliverables and the weekly activities linked to them (latest week of each task). */
export function krDrivers(db: DB, krId: string) {
  const dels = db.deliverables.filter(d => d.key_result_id === krId && d.status !== 'removed');
  const delIds = new Set(dels.map(d => d.id));
  const rows = db.activities.filter(a => (a.deliverable_id && delIds.has(a.deliverable_id)) || (!a.deliverable_id && a.key_result_id === krId));
  const latest = new Map<string, Row>(); rows.forEach(a => { const key = a.code || a.id; const cur = latest.get(key); if (!cur || a.week_start > cur.week_start) latest.set(key, a); });
  const acts = Array.from(latest.values());
  const done = acts.filter(a => a.status === 'Done').length, stuck = acts.filter(a => a.status === 'Stuck' || a.status === 'Delayed').length;
  const completion = acts.length ? sum(acts.map(a => a.status === 'Done' ? 100 : Number(a.pct) || 0)) / (acts.length * 100) : null;
  const lastUpdate = rows.reduce((m, a) => (a.updated_at || a.created_at || '') > m ? (a.updated_at || a.created_at) : m, '');
  return { dels, acts, done, stuck, completion, lastUpdate, weeks: new Set(rows.map(a => a.week_start)).size };
}

// ---------------- work ----------------
export function workStats(db: DB, posIds: Set<string>, wk: string) {
  const a = db.activities.filter(x => posIds.has(x.owner_position_id) && x.week_start === wk);
  const cut = cutoffOf(new Date(wk + 'T00:00:00Z')).toISOString();
  const updated = new Set(a.filter(x => (x.updated_at || x.created_at) <= cut).map(x => x.owner_position_id));
  return { total: a.length, done: a.filter(x => x.status === 'Done').length, stuck: a.filter(x => x.status === 'Stuck').length, people: new Set(a.map(x => x.owner_position_id)).size, onTime: updated.size,
    completion: a.length ? sum(a.map(x => x.status === 'Done' ? 100 : Number(x.pct) || 0)) / (a.length * 100) : null };
}

// ---------------- statements ----------------
export type Stmt = { sec?: string; grp?: string; key?: string; label: string; plan: number; act: number | null; base: number; bold?: boolean; indent?: boolean; cost?: boolean };
const isDA = (g: string) => /depreciation|amorti/i.test(g); const isFin = (g: string) => /financ|interest|bank charge/i.test(g);
/** Income statement from the annual plan, down to net income. Tax is applied at the configured rate on positive profit before tax. */
export function incomeStatement(db: DB, units: string[], months: number[], detail = true): Stmt[] {
  const P = (sec: string, g?: string[]) => sum(units.map(u => planBy(db, u, sec, months, g)));
  const B = (sec: string, g?: string[]) => sum(units.map(u => planBy(db, u, sec, months, g, true)));
  const A = (sec: string, g?: string[]) => { const v = units.map(u => actualBy(db, u, sec, months, g)); return v.every(x => x == null) ? null : sum(v); };
  const groups = (sec: string) => Array.from(new Set(units.flatMap(u => linesOf(db, u, sec).map(l => l.line_group || 'Other'))));
  const add = (a: number | null, b: number | null, sign = 1) => a == null && b == null ? null : (a || 0) + sign * (b || 0);
  const row = (label: string, sec: string, g?: string[], extra: Partial<Stmt> = {}): Stmt => ({ label, plan: P(sec, g), act: A(sec, g), base: B(sec, g), ...extra });
  const rows: Stmt[] = [];
  if (detail) groups('rev').forEach(g => rows.push(row(g, 'rev', [g], { ...{ indent: true }, sec: 'rev', grp: g })));
  const rev = row('Revenue', 'rev', undefined, { bold: true, key: 'rev' }); rows.push(rev);
  if (detail) groups('cos').forEach(g => rows.push(row(g, 'cos', [g], { ...{ indent: true, cost: true }, sec: 'cos', grp: g })));
  const cos = row('Cost of sales', 'cos', undefined, { key: 'cos', cost: true }); rows.push(cos);
  const gp: Stmt = { key: 'gp', label: 'Gross profit', plan: rev.plan - cos.plan, act: add(rev.act, cos.act, -1), base: rev.base - cos.base, bold: true }; rows.push(gp);
  const og = groups('opex'); const opG = og.filter(g => !isDA(g) && !isFin(g)); const daG = og.filter(isDA); const finG = og.filter(isFin);
  if (detail) opG.forEach(g => rows.push(row(g, 'opex', [g], { indent: true, cost: true, sec: 'opex', grp: g })));
  const opex = opG.length ? row('Operating expenses', 'opex', opG, { key: 'opex', cost: true }) : { key: 'opex', label: 'Operating expenses', plan: 0, act: null, base: 0, cost: true }; rows.push(opex);
  const ebitda: Stmt = { key: 'ebitda', label: 'EBITDA', plan: gp.plan - opex.plan, act: add(gp.act, opex.act, -1), base: gp.base - opex.base, bold: true }; rows.push(ebitda);
  const da = daG.length ? row('Depreciation & amortisation', 'opex', daG, { key: 'da', cost: true }) : { key: 'da', label: 'Depreciation & amortisation', plan: 0, act: null, base: 0, cost: true }; rows.push(da);
  const ebit: Stmt = { key: 'ebit', label: 'Operating profit (EBIT)', plan: ebitda.plan - da.plan, act: add(ebitda.act, da.act, -1), base: ebitda.base - da.base, bold: true }; rows.push(ebit);
  const fin = finG.length ? row('Interest & financial charges', 'opex', finG, { key: 'fin', cost: true }) : { key: 'fin', label: 'Interest & financial charges', plan: 0, act: null, base: 0, cost: true }; rows.push(fin);
  const pbt: Stmt = { key: 'pbt', label: 'Profit before tax', plan: ebit.plan - fin.plan, act: add(ebit.act, fin.act, -1), base: ebit.base - fin.base, bold: true }; rows.push(pbt);
  const rate = Number(db.settings.tax_rate?.rate ?? 30) / 100; const tx = (v: number | null) => v == null ? null : Math.max(0, v) * rate;
  const tax: Stmt = { key: 'tax', label: `Profit tax (${Math.round(rate * 100)}%)`, plan: tx(pbt.plan)!, act: tx(pbt.act), base: tx(pbt.base)!, cost: true }; rows.push(tax);
  rows.push({ key: 'ni', label: 'Net income', plan: pbt.plan - tax.plan, act: pbt.act == null ? null : pbt.act - (tax.act || 0), base: pbt.base - tax.base, bold: true });
  return rows;
}
export const IS_KEY = (rows: Stmt[], k: string) => rows.find(r => r.key === k)!;
export function cashFlow(db: DB, units: string[]) {
  const items = db.cash_items.filter(c => units.includes(c.unit_id));
  const val = (id: string, m: number, k: 'plan' | 'actual') => { const v = db.cash_values.find(x => x.item_id === id && x.month === m); return v && v[k] != null ? Number(v[k]) : null; };
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const opening = { plan: sum(items.filter(i => i.direction === 'opening').map(i => val(i.id, 1, 'plan'))), actual: sum(items.filter(i => i.direction === 'opening').map(i => val(i.id, 1, 'actual'))) };
  const flows = (dir: string, k: 'plan' | 'actual') => months.map(m => { const v = items.filter(i => i.direction === dir).map(i => val(i.id, m, k)); return v.every(x => x == null) ? null : sum(v); });
  const res: any = { items: items.filter(i => i.direction !== 'opening'), val, opening };
  (['plan', 'actual'] as const).forEach(k => {
    const inn = flows('in', k), out = flows('out', k); let bal = opening[k]; const close: (number | null)[] = [];
    months.forEach(m => { if (k === 'actual' && inn[m - 1] == null && out[m - 1] == null) { close.push(null); return; } bal += (inn[m - 1] || 0) - (out[m - 1] || 0); close.push(bal); });
    res[k] = { inn, out, close };
  });
  // actual cash from bank positions (weekly tracker) when the unit has them
  const ca = db.cash_actual.filter(c => units.includes(c.unit_id));
  if (ca.length) {
    const byM = (m: number, f: string) => { const v = ca.filter(c => c.month === m).map(c => Number(c[f])); return v.length ? sum(v) : null; };
    res.actual = { inn: months.map(m => byM(m, 'inflow')), out: months.map(m => byM(m, 'outflow')), close: months.map(m => byM(m, 'closing')) };
    res.opening.actual = byM(1, 'opening') ?? res.opening.actual; res.actualSource = 'Bank positions from the weekly tracker';
  }
  return res;
}

// ---------------- resources waterline ----------------
/** Spending needs by line for a set of months, grouped by budget group, in payment order:
    committed lines first (the lines marked "must pay"), then groups in the unit's priority order and, inside a group, lines in their own order.
    Amounts are the plan in force — after approved rescopes — not the original baseline. */
export type NeedLine = { key: string; gkey: string; line: Row; sec: string; grp: string; amount: number; base: number; must: boolean; rank: number; grank: number; cum: number; tier: string; plan: Row | null; byMonth: number[] };
export type NeedGroup = { key: string; sec: string; grp: string; rank: number; amount: number; lines: NeedLine[]; committed: NeedLine[] };
export const NEED_SECS = ['cos', 'opex', 'capex', 'proj'];
export const PAY_PATTERN: Record<string, string> = { planned: 'As in the plan', monthly: 'Monthly (recurring)', once: 'One payment', twice: 'Two payments' };
/** Payment plan of a line for a quarter (when and how it is paid), if one was set. */
export function payPlan(db: DB, unit: string, key: string, q: number) { return db.need_plan.find(p => p.unit_id === unit && p.quarter === q && p.need_key === key) || null; }
/** What a line pays in month m: from its payment plan for that quarter, otherwise the plan in force for that month. */
export function payIn(db: DB, unit: string, l: Row, key: string, m: number) {
  const p = payPlan(db, unit, key, qOfMonth(m)); if (!p || p.pattern === 'planned') return lineVals(l)[m - 1];
  const i = (p.months || []).indexOf(m); return i < 0 ? 0 : Number(p.amounts?.[i] || 0);
}
/** Ordering mode for a unit: by budget group (groups, then lines inside each) or one list of lines across groups. */
export function needMode(db: DB, unit: string): 'group' | 'line' { return db.need_priority.find(n => n.unit_id === unit && n.need_key === '#mode')?.rank === 1 ? 'line' : 'group'; }
/** Spending needs by line for a set of months, in payment order. Committed lines ("must pay") come first.
    By group: groups in the unit's priority order and, inside a group, lines in their own order.
    By line: one priority list across all groups (e.g. two transformer lines, then three hardware lines, then …).
    Amounts follow each line's payment plan where set, otherwise the plan in force (after approved rescopes) — not the original baseline. */
export function needLines(db: DB, unit: string, months: number[], funds: { confirmed: number; expected: number }, modeArg?: 'group' | 'line') {
  const mode = modeArg || needMode(db, unit);
  const rank = (k: string, d = 999) => db.need_priority.find(n => n.unit_id === unit && n.need_key === k)?.rank ?? d;
  const groups = new Map<string, NeedGroup>();
  linesOf(db, unit).filter(l => NEED_SECS.includes(l.section)).sort((a, b) => (a.sort || 0) - (b.sort || 0)).forEach((l, i) => {
    const grp = l.line_group || 'Other', gkey = `${l.section}|${grp}`, key = `${gkey}|${l.id}`; const byMonth = months.map(m => payIn(db, unit, l, key, m)); const amount = sum(byMonth);
    const base = sum(months.map(m => lineVals(l, true)[m - 1])); if (amount <= 0 && base <= 0) return;
    const g = groups.get(gkey) || { key: gkey, sec: l.section, grp, rank: rank(gkey), amount: 0, lines: [], committed: [] };
    const n: NeedLine = { key, gkey, line: l, sec: l.section, grp, amount, base, must: !!l.must_pay, rank: rank(key, 1000 + i), grank: 0, cum: 0, tier: '', plan: payPlan(db, unit, key, qOfMonth(months[0])), byMonth };
    g.amount += amount; (n.must ? g.committed : g.lines).push(n); groups.set(gkey, g);
  });
  const list = Array.from(groups.values()).sort((a, b) => a.rank - b.rank || NEED_SECS.indexOf(a.sec) - NEED_SECS.indexOf(b.sec));
  list.forEach(g => g.lines.sort((a, b) => a.rank - b.rank));
  // the group order gives every line a default place in the across-groups list
  const byGroup = list.flatMap(g => g.lines); byGroup.forEach((n, i) => { n.grank = rank('L|' + n.key, 100000 + i); });
  const rest = mode === 'line' ? byGroup.slice().sort((a, b) => a.grank - b.grank) : byGroup;
  const order = [...list.flatMap(g => g.committed), ...rest]; let run = 0;
  order.forEach(n => { run += n.amount; n.cum = run; n.tier = n.amount <= 0 ? 'Not this period' : run <= Number(funds.confirmed) ? 'Funded' : run <= Number(funds.confirmed) + Number(funds.expected) ? 'Conditional' : 'Backlog'; });
  return { groups: list, order, rest, total: run, mode };
}
export function needsFor(db: DB, unit: string, q: number) {
  const ms = qMonths(q); const keys = new Map<string, { key: string; sec: string; grp: string; amount: number; must: boolean }>();
  for (const l of linesOf(db, unit)) {
    if (!['cos', 'opex', 'capex', 'proj'].includes(l.section)) continue;
    const key = `${l.section}|${l.line_group || 'Other'}`; const a = sum(ms.map(m => lineVals(l)[m - 1]));
    const cur = keys.get(key) || { key, sec: l.section, grp: l.line_group || 'Other', amount: 0, must: false };
    cur.amount += a; cur.must = cur.must || !!l.must_pay || l.section === 'opex'; keys.set(key, cur);
  }
  const rank = (k: string) => db.need_priority.find(n => n.unit_id === unit && n.need_key === k)?.rank ?? 999;
  const list = Array.from(keys.values()).filter(n => n.amount > 0).sort((a, b) => (Number(b.must) - Number(a.must)) || rank(a.key) - rank(b.key));
  const f = db.funds.find(x => x.unit_id === unit && x.quarter === q) || { confirmed: 0, expected: 0 };
  let run = 0;
  return { funds: f, list: list.map(n => { run += n.amount; const tier = run <= Number(f.confirmed) ? 'Funded' : run <= Number(f.confirmed) + Number(f.expected) ? 'Conditional' : 'Backlog'; return { ...n, cum: run, tier, rank: rank(n.key) }; }) };
}

/** Progress of an ERP annual activity up to month m (1 = Jul … 12 = Jun), by its calculation method:
 *  sum = total actual ÷ total plan; average = average actual ÷ average plan over the months planned so far;
 *  last = latest actual ÷ latest planned value (last_regressive: plan ÷ actual, lower is better).
 *  A planned month with no actual counts as 0. A month with no target is left out entirely (its actual is ignored too).
 *  Returns null when nothing is planned up to m, so the activity does not count toward its key result or objective. */
export function activityProgress(a: Row, m: number) { return activityIn(a, Array.from({ length: m }, (_, i) => i + 1)); }
/** The same, over any set of months (a month, a quarter, the year to date). */
export function activityIn(a: Row, months: number[]): { plan: number | null; actual: number | null; pct: number | null; reported: boolean } {
  const P = Array.from({ length: 12 }, (_, i) => Number((a.monthly || [])[i]) || 0);
  const A: (number | null)[] = Array.from({ length: 12 }, (_, i) => { const v = (a.actual_monthly || [])[i]; return v == null ? null : Number(v); });
  const ms = [...months].sort((x, y) => x - y).map(m => m - 1);
  const idx = ms.filter(i => P[i] > 0);
  const reported = ms.some(i => A[i] != null && A[i] !== 0);
  if (!idx.length) return { plan: null, actual: null, pct: null, reported };
  const logic = String(a.target_logic || 'average');
  let plan: number, actual: number;
  if (logic === 'sum') { plan = sum(idx.map(i => P[i])); actual = sum(idx.map(i => A[i] || 0)); }   // a month with no target is left out, plan and actual alike
  else if (logic.startsWith('last')) { const i = idx[idx.length - 1]; plan = P[i]; const j = [...ms].reverse().find(x => A[x] != null && A[x] !== 0); actual = j != null ? A[j]! : 0; }
  else { plan = sum(idx.map(i => P[i])) / idx.length; actual = sum(idx.map(i => A[i] || 0)) / idx.length; }
  const pct = logic === 'last_regressive' ? (actual > 0 ? Math.min(plan / actual, 1.2) : 0) : plan > 0 ? Math.min(actual / plan, 1.2) : null;
  return { plan, actual, pct, reported };
}
/** Everyone who has owned an activity this year: the current owner and earlier ones (past_owners: who, and the last month it was theirs). */
export const ownersOf = (a: Row): string[] => [...((a.past_owners || []) as Row[]).map(x => x.pos), a.owner_position_id].filter(Boolean);
/** Who the activity belonged to in month m. When someone transfers or leaves, the activity is handed over from a month on; results before that stay with them. */
export function ownerAt(a: Row, m: number): string | null { const h = ((a.past_owners || []) as Row[]).slice().sort((x, y) => x.until - y.until).find(x => m <= Number(x.until)); return h ? h.pos : a.owner_position_id ?? null; }
const recordedIn = (a: Row, m: number) => { const v = (a.actual_monthly || [])[m - 1]; return v != null && Number(v) !== 0; };
/** The months of a period that count for an activity (see monthCounts), for one owner when the period names one. */
export function dueMonths(a: Row, p: Period): number[] { return periodMonths(p).filter(m => monthCounts(m, p, recordedIn(a, m)) && (!p.who || ownerAt(a, m) === p.who)); }
/** Plan, actual and achievement of an activity over the months of the period that count. */
export function activityDue(a: Row, p: Period) { return activityIn(a, dueMonths(a, p)); }
/** Whether anything is planned for the activity in the period (also in months that do not count yet). */
export function plannedIn(a: Row, p: Period) { return periodMonths(p).some(m => Number((a.monthly || [])[m - 1]) > 0 && (!p.who || ownerAt(a, m) === p.who)); }
/** Operating-plan activities that measure a key result (people left out of OKR measurement are skipped). */
export function krActivities(db: DB, k: Row): Row[] {
  const ck = `ka${k.id}`; if (db.cache.has(ck)) return db.cache.get(ck);
  const ix = indexes(db); const r = (ix.actsByKr.get(k.id) || []).filter(a => !ix.pos.get(a.owner_position_id)?.okr_excluded);
  db.cache.set(ck, r); return r;
}
/** Plan and actual of a key result measured by activities, over the months of a period that count: the activity's own figures when there is one,
 *  the total when all are added-up activities in the same unit of measure, otherwise none (the score is still the average achievement). */
export function krActivityFigures(db: DB, k: Row, p: Period): { plan: number | null; actual: number | null; pct: number | null; why: 'nothing planned' | 'not due yet' } {
  const acts = krActivities(db, k); const rs = acts.map(a => activityDue(a, p)); const why = acts.some(a => plannedIn(a, p)) ? 'not due yet' as const : 'nothing planned' as const;
  const pct = avg(rs.map(r => r.pct == null ? null : Math.min(r.pct, 1)));
  const addable = acts.length === 1 || (acts.every(a => a.target_logic === 'sum') && new Set(acts.map(a => a.uom || '')).size === 1);
  if (!addable) return { plan: null, actual: null, pct, why };
  const ok = rs.filter(r => r.plan != null);
  return { plan: ok.length ? sum(ok.map(r => r.plan!)) : null, actual: ok.length ? sum(ok.map(r => r.actual || 0)) : null, pct, why };
}
/** Average activity achievement (each activity capped at 100%) of the activities due up to month m. */
export function activitiesScore(acts: Row[], m: number): number | null { return avg(acts.map(a => activityProgress(a, m).pct).map(p => p == null ? null : Math.min(p, 1))); }

// ---------------- on-time tasks ----------------
/** Planning work (reports, plans, closes, reviews) follows the planning calendar by default. */
export const PLANNING_WORDS = /report|budget|variance|plan\b|plans\b|planning|close|closing|review|forecast|reconcil|kpi|performance/i;
/** Deadline rule suggested for a key result: weekly wording → weekly cut-off, quarter plans → quarter plan, planning work → month close,
 *  "within N days" → N days. */
export function suggestDeadline(title: string | null | undefined): { frequency: 'weekly' | 'monthly' | 'quarterly'; deadline_rule: string; days_after: number } {
  const t = String(title || ''); const d = titleDays(t);
  if (/weekly|each week|every week/i.test(t)) return { frequency: 'weekly', deadline_rule: 'weekly_cutoff', days_after: d ?? 0 };
  if (/quarter(ly)? plan/i.test(t)) return { frequency: 'quarterly', deadline_rule: 'quarter_plan', days_after: 0 };
  const frequency = /quarter/i.test(t) ? 'quarterly' : 'monthly';
  if (d != null) return { frequency, deadline_rule: 'days', days_after: d };
  return { frequency, deadline_rule: PLANNING_WORDS.test(t) ? 'month_close' : 'days', days_after: 5 };
}
/** A target written into a key result's own wording: "≥95%", "at least 90%", "100% … on time" → 95 / 90 / 100. */
export function titlePct(title: string | null | undefined): number | null {
  const m = String(title || '').match(/(\d{1,3}(?:\.\d+)?)\s*%/); if (!m) return null; const v = Number(m[1]); return v > 0 && v <= 100 ? v : null;
}
const WORDN: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fourteen: 14, fifteen: 15, thirty: 30 };
/** Days written into the wording: "within 5 business days", "within one day", "by the 5th" → 5 / 1 / 5. */
export function titleDays(title: string | null | undefined): number | null {
  const t = String(title || '').toLowerCase();
  const m = t.match(/within\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fourteen|fifteen|thirty)\s+(?:working\s+|business\s+|calendar\s+)?days?/) || t.match(/\bin\s+(\d+|one|two|three|five|seven|ten)\s+(?:working\s+|business\s+)?days?/);
  if (m) return WORDN[m[1]] ?? Number(m[1]);
  const b = t.match(/by the (\d{1,2})(?:st|nd|rd|th)/); return b ? Number(b[1]) : null;
}
/** The on-time target of a key result: its own target if set (year, then quarter targets), otherwise the % in its wording, otherwise 100%. */
export function ontimeTarget(db: DB, k: Row): number {
  if (k.year_target != null && Number(k.year_target) > 0) return Number(k.year_target);
  const qt = db.kr_targets.filter(t => t.kr_id === k.id && t.target != null).map(t => Number(t.target)); if (qt.length) return sum(qt) / qt.length;
  return titlePct(k.title) ?? 100;
}
export type OntimeStatus = 'ontime' | 'late' | 'missing' | 'due' | 'future' | 'excused' | 'na';
export type OntimePeriod = { key: string; label: string; month: number; start: Date; deadline: Date; status: OntimeStatus; doneAt: string | null; sub: Row | null };
const endOfDayEAT = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 20, 59, 59));
/** Every period of a task in its fiscal year, with its deadline and whether it was done on time. */
export function ontimePeriods(db: DB, t: Row): OntimePeriod[] {
  const fy = t.fiscal_year || FY; const now = today(); const days = Number(t.days_after ?? 5);
  const subs = db.ontime_submissions.filter(x => x.task_id === t.id);
  const raw: { key: string; label: string; month: number; start: Date; deadline: Date }[] = [];
  const rule = t.deadline_rule || 'days';
  // deadline after the period ends (next period starts at `next`): planning-calendar month close, or N days
  const after = (next: Date) => endOfDayEAT(new Date(next.getTime() + ((rule === 'month_close' ? CAL.monthClose : days) - 1) * 864e5));
  if (t.frequency === 'weekly') {
    for (let ws = weekStart(monthStart(fy, 1)); ws < monthStart(fy, 13); ws = new Date(ws.getTime() + 7 * 864e5)) {
      const m = monthOf(fy, new Date(ws.getTime() + 3 * 864e5));
      raw.push({ key: ymd(ws), label: weekLabel(ws), month: m, start: ws, deadline: t.source === 'week_review' || rule === 'weekly_cutoff' ? cutoffOf(ws) : endOfDayEAT(new Date(ws.getTime() + (6 + days) * 864e5)) });
    }
  } else if (t.frequency === 'quarterly') {
    for (let q = 1; q <= 4; q++) {
      // quarter plan: made in the last weeks of the quarter before, so due the day before the quarter starts (counts in the quarter it plans)
      if (rule === 'quarter_plan') { const s0 = monthStart(fy, q * 3 - 2); raw.push({ key: `${fy}-Q${q}`, label: `Q${q} plan`, month: q * 3 - 2, start: new Date(s0.getTime() - 14 * 864e5), deadline: endOfDayEAT(new Date(s0.getTime() - 864e5)) }); }
      else raw.push({ key: `${fy}-Q${q}`, label: `Q${q}`, month: q * 3, start: monthStart(fy, q * 3 - 2), deadline: after(monthStart(fy, q * 3 + 1)) });
    }
  } else {
    for (let m = 1; m <= 12; m++) raw.push({ key: `${fy}-M${m}`, label: MONTHS[m - 1], month: m, start: monthStart(fy, m), deadline: after(monthStart(fy, m + 1)) });
  }
  const owner = t.owner_position_id;
  return raw.map(r => {
    const sub = subs.find(x => x.period_key === r.key) || null;
    let doneAt: string | null = null, status: OntimeStatus;
    if (sub?.status === 'Excused') return { ...r, status: 'excused' as OntimeStatus, doneAt: null, sub };
    if (t.source === 'week_review') doneAt = db.week_reviews.find(w => w.position_id === owner && w.week_start === r.key && w.submitted_at)?.submitted_at || null;
    else if (t.source === 'checkins') {
      const ks = db.key_results.filter(k => k.owner_position_id === owner && k.measure === 'manual' && (k.state || 'active') === 'active');
      if (!ks.length) return { ...r, status: 'na' as OntimeStatus, doneAt: null, sub };
      const firsts = ks.map(k => db.check_ins.filter(c => c.kr_id === k.id && (c.month === r.month || (c.month == null && c.quarter === qOfMonth(r.month)))).map(c => c.created_at as string).sort()[0] || null);
      doneAt = firsts.every(x => x) ? (firsts as string[]).sort().slice(-1)[0] : null;
    } else doneAt = sub?.submitted_at || null;
    if (doneAt) status = new Date(doneAt) <= r.deadline ? 'ontime' : 'late';
    else status = now > r.deadline ? 'missing' : now >= r.start ? 'due' : 'future';
    return { ...r, status, doneAt, sub };
  });
}
/** On time / late / missing over the periods of a reporting period that are already due (or done). */
export function ontimeCount(db: DB, tasks: Row[], p: Period) {
  const ms = periodMonths(p); let ontime = 0, late = 0, missing = 0;
  tasks.forEach(t => ontimePeriods(db, t).filter(x => ms.includes(x.month)).forEach(x => { if (x.status === 'ontime') ontime++; else if (x.status === 'late') late++; else if (x.status === 'missing') missing++; }));
  const n = ontime + late + missing; return { ontime, late, missing, n, pct: n ? ontime / n : null };
}
