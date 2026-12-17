import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useData, byId, type DB, type Row } from '../lib/data';
import { orgScore, orgScoreOwn, personResult, krState, pct, money, planBy, actualBy, lastActualMonth, krsOf, weekStart, ymd, MONTHS, bandOf, currentPeriod, periodLabel, workStats, delivScore, subtreeIds, curMonth, incomeStatement, cashFlow, sum, IS_KEY, linesOf, isAccepted, isPlanActivity, ontimePeriods, activityIn, type Period } from '../lib/calc';
import { Page, UnitPicker, Pill, Bar, Ring, BarChart, LineChart, StatusStack, usePeriod, PeriodPicker, StatePill, Seg } from '../lib/ui';
import { planStatus } from './OkrPlan';
import { openRescope } from './AnnualPlan';
import { statusCounts, unitKrs } from './Goals';
import { OrgRows, ExpandAll, useOpen, rowScore, subtreeKrs, orgKids } from '../lib/orgtree';

function todosFor(db: DB, me: Row, unit: string, can: (c: string) => boolean): [string, string, string][] {
  const todos: [string, string, string][] = [];
  const wk = ymd(weekStart(new Date()));
  const myActs = db.activities.filter(a => a.owner_position_id === me.id && a.week_start === wk);
  if (!myActs.length) todos.push(["Plan this week's activities", 'Update before Saturday 2:00 PM.', '/week']);
  else if (myActs.some(a => a.status !== 'Done')) todos.push([`${myActs.filter(a => a.status !== 'Done').length} activities to update this week`, 'Status and % done before the cut-off.', '/week']);
  const m = curMonth();
  const toDeliver = db.deliverables.filter(d => d.owner_position_id === me.id && d.month <= m && ['planned', 'returned'].includes(d.status));
  if (toDeliver.length) todos.push([`${toDeliver.length} deliverable${toDeliver.length > 1 ? 's' : ''} to deliver`, 'Mark done with evidence in Work → Month.', '/deliverables']);
  if (can('managePeople')) { const acc = db.deliverables.filter(d => d.unit_id === unit && d.status === 'done' && d.owner_position_id !== me.id).length; if (acc) todos.push([`${acc} deliverable${acc > 1 ? 's' : ''} to accept`, 'Accept or return in Work → Team.', '/week']); }
  const stale = db.key_results.filter(k => k.owner_position_id === me.id && k.measure === 'manual' && !db.check_ins.some(c => c.kr_id === k.id && c.created_at > new Date(Date.now() - 30 * 864e5).toISOString()));
  if (stale.length) todos.push([`${stale.length} key result${stale.length > 1 ? 's' : ''} to check in`, 'No check-in in the last 30 days.', '/goals']);
  if (can('approve')) {
    const cl = db.position_claims.filter(c => c.status === 'Pending').length;
    if (cl) todos.push([`${cl} sign-in${cl > 1 ? 's' : ''} waiting to be linked to a position`, 'Confirm or reject in Settings → People & access.', '/studio/people']);
    db.plan_status.filter(s => s.status === 'Submitted' || (s.status === 'Endorsed' && can('finalApprove'))).forEach(s => todos.push([`${byId(db.org_units, s.unit_id)?.name}: ${s.plan_kind === 'okr' ? 'OKR plan' : 'annual plan'} to approve`, 'Approve or return with a note.', s.plan_kind === 'okr' ? '/studio/okr' : '/studio/revenue']));
    db.rescopes.filter(r => r.status === 'Submitted').forEach(r => todos.push([`${byId(db.org_units, r.unit_id)?.name}: rescope to decide`, r.trigger, '/studio/rescope']));
  }
  if (can('editOKR')) { const st = planStatus(db, unit, 'okr')?.status; if (!st || st === 'Draft' || st === 'Returned') todos.push(['OKR plan 2026/27 not submitted', st === 'Returned' ? 'Returned by Group Strategy — see the note.' : 'Review, weight and submit.', '/studio/okr']); }
  if (can('editPlan') && openRescope(db, unit)) todos.push(['A rescope is open', 'Finish the changes and submit it.', '/studio/rescope']);
  return todos;
}

const METRICS: [string, string][] = [['rev', 'Revenue'], ['gp', 'Gross profit'], ['gpm', 'Gross margin %'], ['opex', 'Operating expenses'], ['ebitda', 'EBITDA'], ['ebit', 'Operating profit'], ['ni', 'Net income'], ['cash', 'Closing cash']];
/** One financial block: pick a business unit or all combined, months or quarters, and the metric. */
export function Financial({ db, units, label }: { db: DB; units: string[]; label: string }) {
  const [scope, setScope] = useState<string>(units.length > 1 ? 'all' : units[0]); const [per, setPer] = useState<'M' | 'Q'>('M'); const [metric, setMetric] = useState('rev'); const [cum, setCum] = useState(false);
  const us = scope === 'all' || scope === 'compare' ? units : [scope];
  const last = Math.max(0, ...us.map(u => lastActualMonth(db, u))); const ms = Array.from({ length: Math.max(last, 1) }, (_, i) => i + 1);
  const is = incomeStatement(db, us, ms, false); const K = (k: string) => IS_KEY(is, k);
  const rev = K('rev'), gp = K('gp'), ni = K('ni'), opex = K('opex');
  const cols = per === 'M' ? MONTHS.map((_, i) => [i + 1]) : [1, 2, 3, 4].map(q => [q * 3 - 2, q * 3 - 1, q * 3]); const labels = per === 'M' ? MONTHS : ['Q1', 'Q2', 'Q3', 'Q4'];
  const val = (uu: string[], m: number[], kind: 'plan' | 'act') => { if (metric === 'cash') { const cf = cashFlow(db, uu); const v = cf[kind === 'plan' ? 'plan' : 'actual'].close[m[m.length - 1] - 1]; return v ?? null; }
    const r = incomeStatement(db, uu, m, false); if (metric === 'gpm') { const a = IS_KEY(r, 'gp'), b = IS_KEY(r, 'rev'); return kind === 'plan' ? (b.plan ? a.plan / b.plan * 100 : null) : (b.act ? (a.act || 0) / b.act * 100 : null); } const x = IS_KEY(r, metric); return kind === 'plan' ? x.plan : x.act; };
  const cf = cashFlow(db, us); const minCash = cf.items.length ? Math.min(...(cf.plan.close.filter((v: number | null) => v != null) as number[])) : null;
  const fmtY = metric === 'gpm' ? (v: number) => Math.round(v) + '%' : (v: number) => money(v);
  const name = (u: string) => byId(db.org_units, u)?.name || '';
  return <div className="card"><div className="row" style={{ gap: 8 }}><h2 style={{ flex: 1 }}>Financial performance</h2>
    {units.length > 1 && <select value={scope} onChange={e => setScope(e.target.value)} aria-label="Business unit"><option value="all">All units combined</option><option value="compare">Compare units</option>{units.map(u => <option key={u} value={u}>{name(u)}</option>)}</select>}
    <select value={metric} onChange={e => setMetric(e.target.value)} aria-label="Metric">{METRICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><Seg value={per} options={[['M', 'Months'], ['Q', 'Quarters']]} onChange={setPer} /><Link to="/insights/reports?tab=fin">Reports →</Link></div>
    <p className="mini" style={{ margin: '4px 0 10px' }}>{scope === 'all' ? label : scope === 'compare' ? 'Each unit side by side' : name(scope)} · figures to the end of {last ? MONTHS[last - 1] : '—'} (latest Finance actuals)</p>
    <div className="kpis">
      <div className="tile" data-tip="Actual revenue ÷ planned revenue for the months with actuals."><div className="tv">{rev.plan ? pct((rev.act || 0) / rev.plan) : '—'}</div><div className="tl">Revenue achieved</div><div className="ts">{money(rev.act)} of {money(rev.plan)}</div></div>
      <div className="tile" data-tip="Gross profit ÷ revenue."><div className="tv">{rev.act ? pct((gp.act || 0) / rev.act) : '—'}</div><div className="tl">Gross margin</div><div className="ts">plan {rev.plan ? pct(gp.plan / rev.plan) : '—'}</div></div>
      <div className="tile" data-tip="Operating expenses (excluding depreciation and financial charges) actual ÷ budget."><div className="tv">{opex.plan ? pct((opex.act || 0) / opex.plan) : '—'}</div><div className="tl">Opex used</div><div className="ts">{money(opex.act)} of {money(opex.plan)}</div></div>
      <div className={'tile ' + (ni.act != null && ni.act < 0 ? 'bad' : '')} data-tip="Revenue − cost of sales − opex − depreciation − financial charges − profit tax."><div className="tv">{money(ni.act)}</div><div className="tl">Net income</div><div className="ts">plan {money(ni.plan)}</div></div>
      {minCash != null && <div className={'tile ' + (minCash < 0 ? 'bad' : 'good')} data-tip="Lowest month-end cash in the cash flow plan."><div className="tv">{money(minCash)}</div><div className="tl">Lowest planned cash</div></div>}
    </div>
    {scope === 'compare' ? (() => { const withData = units.filter(u => linesOf(db, u).length || db.actuals.some(a => a.unit_id === u)); const rows = withData.map(u => ({ u, pl: val([u], ms, 'plan'), ac: val([u], ms, 'act') })).filter(r => r.pl || r.ac).sort((a, b) => (b.ac ?? b.pl ?? 0) - (a.ac ?? a.pl ?? 0)); const max = Math.max(1, ...rows.flatMap(r => [Math.abs(r.pl || 0), Math.abs(r.ac || 0)]));
        return rows.length ? <div className="hbars">{rows.map(r => <div key={r.u} className="hb"><div className="hbn" title={name(r.u)}>{name(r.u)}</div>
          <div className="hbb"><div className="hbp" style={{ width: (Math.abs(r.pl || 0) / max * 100) + '%' }} data-tip={`Plan ${fmtY(r.pl || 0)}`} /><div className={'hba' + ((r.ac || 0) < 0 ? ' neg' : '')} style={{ width: (Math.abs(r.ac || 0) / max * 100) + '%' }} data-tip={`Actual ${r.ac == null ? '—' : fmtY(r.ac)}`} /></div>
          <div className="hbv"><b>{r.ac == null ? '—' : fmtY(r.ac)}</b><span className="mini"> of {fmtY(r.pl || 0)}{metric !== 'gpm' && r.pl && r.ac != null ? ` · ${pct(r.ac / r.pl)}` : ''}</span></div></div>)}
          <div className="legend"><span><i className="none" />Plan</span><span><i style={{ background: 'var(--accent)' }} />Actual</span><span className="mini">Units with no plan or actual for this measure are left out.</span></div></div> : <p className="note">No unit has plan or actual figures yet.</p>; })()
      : (() => { const pl = cols.map(m => val(us, m, 'plan')); const ac = cols.map(m => m[0] <= Math.max(last, metric === 'cash' ? 12 : 0) ? val(us, m, 'act') : null);
        const run = (a: (number | null)[]) => { let t = 0; return a.map(v => { if (v == null) return null; t += v; return t; }); };
        const additive = !['gpm', 'cash'].includes(metric); const P = cum && additive ? run(pl) : pl, A = cum && additive ? run(ac) : ac;
        return <><BarChart labels={labels} series={[{ name: cum && additive ? 'Plan (cumulative)' : 'Plan', values: P, color: 'var(--line2)' }, { name: cum && additive ? 'Actual (cumulative)' : 'Actual', values: A, color: 'var(--accent)' }]} fmtY={fmtY} />
          {additive && <div className="row" style={{ marginTop: 4 }}><Seg value={cum ? 'c' : 'p'} options={[['p', 'Each period'], ['c', 'Cumulative (year to date)']]} onChange={v => setCum(v === 'c')} /><span className="mini">{(() => { const i = A.map((v, j) => v != null ? j : -1).filter(j => j >= 0).pop(); return i != null && i >= 0 && P[i] ? `${labels[i]}: actual ${fmtY(A[i] as number)} vs plan ${fmtY(P[i] as number)} — ${pct((A[i] as number) / (P[i] as number))}` : ''; })()}</span></div>}</>; })()}
  </div>;
}

export function Operational({ db, unit: unit0, p }: { db: DB; unit: string; p: Period }) {
  // department/division heads and team members see their own organisation and below, not the whole unit
  const { line, me } = useData(); const unit = line && me ? me.org_unit_id : unit0;
  const krs = line ? subtreeKrs(db, unit) : unitKrs(db, unit); const ids = subtreeIds(db, unit); const pos = new Set(db.positions.filter(x => ids.has(x.org_unit_id)).map(x => x.id));
  const wk = ymd(weekStart(new Date())); const ws = workStats(db, pos, wk); const dm = delivScore(db, pos, p);
  const sco = (pp: Period) => line ? orgScoreOwn(db, unit, pp) : orgScore(db, unit, pp); const trend = Array.from({ length: curMonth() }, (_, i) => sco({ t: 'M', n: i + 1 }));
  const behind = krs.map(k => ({ k, s: krState(db, k, p) })).filter(x => x.s.tone === 'bad').sort((a, b) => (a.s.ratio ?? 0) - (b.s.ratio ?? 0)).slice(0, 6);
  const nav = useNavigate();
  return <div className="card"><div className="row"><h2 style={{ flex: 1 }}>Operational performance{line ? ` · ${byId(db.org_units, unit)?.name}` : ''}</h2><Link to={line ? '/insights/reports?tab=monthly' : '/insights/reports?tab=okr'}>Reports →</Link></div>
    <div className="kpis" style={{ marginTop: 10 }}>
      <div className="tile click" onClick={() => nav('/insights/performance')}><div className="row"><Ring p={sco(p)} size={50} /><div><div className="tl">OKR score · {periodLabel(p)}</div><div className="ts">{db.objectives.filter(o => (line ? ids.has(o.org_unit_id) : o.unit_id === unit) && o.status !== 'Archived').length} objectives</div></div></div></div>
      <div className="tile" style={{ gridColumn: 'span 2' }}><div className="tl" style={{ marginBottom: 6 }}>Key results · {periodLabel(p)} (pace-adjusted)</div><StatusStack counts={statusCounts(db, krs, p)} /></div>
      <div className="tile click" onClick={() => nav('/week')}><div className="tv">{pct(ws.completion)}</div><div className="tl">This week's work done</div><div className="ts">{ws.done}/{ws.total} activities · {ws.stuck} stuck</div></div>
      <div className="tile click" onClick={() => nav('/deliverables')}><div className="tv">{dm.due ? `${dm.accepted}/${dm.due}` : '—'}</div><div className="tl">Deliverables accepted · {periodLabel(p)}</div><div className="ts">{dm.done} waiting for acceptance</div></div>
    </div>
    <div className="drill"><div><h4>OKR score by month</h4><LineChart labels={MONTHS.slice(0, curMonth())} series={[{ name: 'Score', values: trend.map(v => v == null ? null : v * 100), color: 'var(--accent)' }]} fmtY={v => Math.round(v) + '%'} height={150} /></div>
      <div><h4>Off track — {periodLabel(p)}</h4>{behind.length ? behind.map(({ k, s }) => <div key={k.id} className="lg row"><span style={{ flex: 1 }}>{k.title}<div className="mini">{byId(db.objectives, k.objective_id)?.text}</div></span><Bar p={s.progress} /><StatePill s={s} /></div>) : <p className="note">Nothing off track.</p>}</div></div>
    <ByDepartment db={db} unit={unit} p={p} />
    <Overdue db={db} pos={pos} nav={nav} />
  </div>;
}


/** Everything that is past its time and not yet done: deliverables of earlier months not accepted, activities behind plan in earlier months, missed on-time tasks. */
function Overdue({ db, pos, nav }: { db: DB; pos: Set<string>; nav: (to: string) => void }) {
  const [tab, setTab] = useState<'d' | 'a' | 't'>('d'); const cm = curMonth(); const nameOf = (id: string) => db.positions.find(x => x.id === id)?.holder_name || 'Vacant';
  const dels = db.deliverables.filter(d => pos.has(d.owner_position_id) && d.month < cm && !['removed', 'transferred'].includes(d.status) && !isAccepted(db, d)).sort((a, b) => a.month - b.month);
  const acts = db.activity_plan_lines.filter(a => pos.has(a.owner_position_id) && a.key_result_id && isPlanActivity(a) && cm > 1).map(a => ({ a, r: activityIn(a, Array.from({ length: cm - 1 }, (_, i) => i + 1)) })).filter(x => x.r.pct != null && x.r.pct < 0.8).sort((x, y) => (x.r.pct as number) - (y.r.pct as number));
  const tasks = (db.ontime_tasks || []).filter(t => t.active !== false && pos.has(t.owner_position_id)).flatMap(t => ontimePeriods(db, t).filter(x => x.status === 'missing').map(x => ({ t, x }))).sort((a, b) => a.x.deadline.getTime() - b.x.deadline.getTime());
  const n = dels.length + acts.length + tasks.length;
  return <div className="card" style={{ marginTop: 12 }}><div className="row"><h2 style={{ flex: 1 }}>Overdue{n ? ` · ${n}` : ''}</h2><Seg value={tab} options={[['d', `Deliverables ${dels.length}`], ['a', `Activities behind ${acts.length}`], ['t', `On-time tasks missed ${tasks.length}`]]} onChange={v => setTab(v as 'd' | 'a' | 't')} /></div>
    <p className="mini">Hint: only earlier months count. A deliverable is overdue until it is accepted; an activity is behind when it reached less than 80% of its plan for the months already past; a task is missed when its deadline passed with no submission.</p>
    {tab === 'd' && (dels.length ? dels.slice(0, 30).map(d => <div key={d.id} className="lg row click" onClick={() => nav('/plan?tab=deliverables')}><span style={{ flex: 1 }}>{d.title}<div className="mini">{nameOf(d.owner_position_id)} · {MONTHS[d.month - 1]} · {d.status}</div></span><Pill tone="bad">{cm - d.month} mo late</Pill></div>) : <p className="note">No overdue deliverables.</p>)}
    {tab === 'a' && (acts.length ? acts.slice(0, 30).map(({ a, r }) => <div key={a.id} className="lg row click" onClick={() => nav('/activities')}><span style={{ flex: 1 }}>{a.name}<div className="mini">{nameOf(a.owner_position_id)}</div></span><Bar p={r.pct} /><Pill tone={(r.pct as number) < 0.5 ? 'bad' : 'warn'}>{pct(r.pct)}</Pill></div>) : <p className="note">No activity is behind plan.</p>)}
    {tab === 't' && (tasks.length ? tasks.slice(0, 30).map(({ t, x }) => <div key={t.id + x.key} className="lg row click" onClick={() => nav('/ontime')}><span style={{ flex: 1 }}>{t.title || t.name}<div className="mini">{nameOf(t.owner_position_id)} · {x.label}</div></span><Pill tone="bad">due {ymd(x.deadline).slice(5)}</Pill></div>) : <p className="note">No missed on-time tasks.</p>)}
    {n > 30 && <p className="mini">Showing the first 30 of each list.</p>}
  </div>;
}

/** The unit's departments and divisions, collapsed until asked for. */
function ByDepartment({ db, unit, p }: { db: DB; unit: string; p: Period }) {
  const [show, setShow] = useState(false); const { open, tg } = useOpen(); const kids = orgKids(db, unit); if (!kids.length) return null; const wk = ymd(weekStart(new Date()));
  return <div style={{ marginTop: 10 }}><button className="btn sm" onClick={() => setShow(!show)}>{show ? '▾ Hide departments' : `▸ By department (${kids.length})`}</button>
    {show && <div className="tw" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Department · division</th><th>OKR score</th><th>Key results</th><th>Deliverables · {MONTHS[curMonth() - 1]}</th><th>This week's work</th></tr></thead><tbody>
      <OrgRows db={db} ids={kids.map(k => k.id)} open={open} tg={tg} depth={0} sub={o => o.kind} cells={o => { const ids = subtreeIds(db, o.id); const pos = new Set(db.positions.filter(x => ids.has(x.org_unit_id)).map(x => x.id)); const sc = rowScore(db, o.id, p); const krs = subtreeKrs(db, o.id); const dm = delivScore(db, pos, p); const ws = workStats(db, pos, wk);
        return <><td>{sc == null ? <span className="mini">no objectives of its own</span> : <><Bar p={sc} /> {pct(sc)}</>}</td><td style={{ minWidth: 200 }}>{krs.length ? <StatusStack counts={statusCounts(db, krs, p)} compact /> : <span className="mini">—</span>}</td><td>{dm.due ? `${dm.accepted}/${dm.due}` : '—'}</td><td>{ws.total ? `${pct(ws.completion)} · ${ws.people} people` : <span className="note">none logged</span>}</td></>; }} />
    </tbody></table></div>}</div>;
}

export function GroupBoard({ db, p }: { db: DB; p: Period }) {
  const { scopeUnits: units, setUnit } = useData(); const nav = useNavigate(); const wk = ymd(weekStart(new Date())); const { open, setOpen, tg } = useOpen();
  const rowOf = (id: string) => { const o = byId(db.org_units, id)!; const isU = o.kind === 'unit'; const ids = subtreeIds(db, id); const pos = new Set(db.positions.filter(x => ids.has(x.org_unit_id)).map(x => x.id)); const last = lastActualMonth(db, id); const ms = Array.from({ length: Math.max(last, 1) }, (_, i) => i + 1);
    const rp = isU ? planBy(db, id, 'rev', ms) : 0, ra = isU ? actualBy(db, id, 'rev', ms) : null; const ws = workStats(db, pos, wk); const krs = isU ? unitKrs(db, id) : subtreeKrs(db, id);
    const man = krs.filter(k => k.measure === 'manual'); const fresh = man.length ? man.filter(k => db.check_ins.some(c => c.kr_id === k.id && c.created_at > new Date(Date.now() - 30 * 864e5).toISOString())).length / man.length : null;
    return { isU, score: rowScore(db, id, p), rev: rp ? (ra || 0) / rp : null, ws, counts: statusCounts(db, krs, p), fresh }; };
  const ids = units.slice().sort((a, b) => Number(b.unit_type === 'business') - Number(a.unit_type === 'business')).map(u => u.id);
  return <div className="card"><div className="row"><h2 style={{ flex: 1 }}>Units at a glance · {periodLabel(p)}</h2><ExpandAll db={db} ids={ids} open={open} setOpen={setOpen} /></div><div className="tw" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Unit · department · division</th><th data-tip="Unit: average score of its own (unit-level) objectives, which take in the cascade below them. Department or division: the score of its own objectives.">OKR score</th><th data-tip="Status of the organisation key results (for a unit: unit, department and division), judged on pace through the period. Personal ERP objectives are not counted.">Key results</th><th data-tip="Share of check-in key results updated in the last 30 days.">Updated</th><th>Revenue to date</th><th>This week's work</th></tr></thead><tbody>
    <OrgRows db={db} ids={ids} open={open} tg={tg} sub={o => o.kind === 'unit' ? (o.unit_type === 'business' ? 'Business unit' : 'Corporate function') : o.kind} onRow={o => { if (o.kind === 'unit') { setUnit(o.id); nav('/insights/map'); } else tg(o.id); }} cells={o => { const r = rowOf(o.id);
      return <><td>{r.score == null ? <span className="mini">{r.isU ? '—' : 'no objectives of its own'}</span> : <><Bar p={r.score} /> {pct(r.score)}</>}</td><td style={{ minWidth: 220 }}>{r.counts.some(c => c.n) ? <StatusStack counts={r.counts} compact /> : <span className="mini">—</span>}</td><td>{pct(r.fresh)}</td>
        <td>{!r.isU ? <span className="mini">unit level</span> : r.rev == null ? <span className="note">no revenue plan</span> : <><Bar p={r.rev} /> {pct(r.rev)}</>}</td><td>{r.ws.total ? `${pct(r.ws.completion)} · ${r.ws.people} people` : <span className="note">none logged</span>}</td></>; }} />
  </tbody></table></div><p className="mini" style={{ marginTop: 6 }}>Open a unit (▸) for its departments and divisions; click a unit's name to go to its strategy map.</p></div>;
}

export default function Home() {
  const { db, me, role, unit, can, scopeUnits, scopeLabel, allUnits } = useData(); const [p, setP] = usePeriod(); if (!db || !me || !unit) return null;
  const u = byId(db.org_units, unit)!; const todos = todosFor(db, me, unit, can); const r = personResult(db, me, p); const group = can('seeGroup'); const all = group && allUnits;
  return <Page title={`Hello, ${(me.holder_name || '').split(' ')[0] || 'there'}`} desc={all ? `${scopeLabel}: group operational and financial performance, and what needs you.` : `${u.name}: how we are doing, and what needs you.`} help={<><h3>What this page is for</h3><p><b>What needs you</b> lists the decisions and updates waiting for you. <b>My result</b> is your score for the period. Below are the operational picture (OKR score, key results on pace, this week's work, this month's deliverables — open a unit to see its departments) and the financial picture (revenue, margins, profit and cash against plan).</p><p>Pick the period at the top right. Every card links to the page where you act on it.</p></>}>
    <div className="cmdbar"><UnitPicker allowAll /><span className="sp" /><PeriodPicker value={p} onChange={setP} types={['M', 'Q', 'H', 'Y']} /></div>
    <div className="g2">
      <div className="card"><h2>What needs you</h2>{todos.length ? todos.slice(0, 8).map((t, i) => <Link key={i} to={t[2]} className="lg" style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}><b>{t[0]}</b><div className="note">{t[1]}</div></Link>) : <p className="note">Nothing waiting. Well done.</p>}</div>
      <div className="card"><h2>My result · {periodLabel(p)}</h2><div className="row"><Ring p={r.R} size={64} /><div><div><b>{pct(r.R)}</b> · {bandOf(r.R, db)}</div><div className="note">{byId(db.org_units, me.org_unit_id)?.name} {pct(r.org)} × {Math.round(r.s * 100)}% + my part {pct(r.personal)} × {Math.round((1 - r.s) * 100)}%</div><div className="mini">{r.basis}</div><Link to="/me">Details →</Link></div></div></div>
    </div>
    {all && <div style={{ marginTop: 12 }}><GroupBoard db={db} p={p} /></div>}
    {all && <div style={{ marginTop: 12 }}><Financial db={db} units={scopeUnits.map(x => x.id)} label={scopeLabel + ' combined'} /></div>}
    {!all && <div style={{ marginTop: 12 }}><Operational db={db} unit={unit} p={p} /></div>}
    {!all && role !== 'employee' && <div style={{ marginTop: 12 }}><Financial db={db} units={[unit]} label={u.name} /></div>}
  </Page>;
}


