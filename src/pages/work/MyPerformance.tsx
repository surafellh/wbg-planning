/* My performance: the result for any month, quarter, half or year, and every step of how it is made. The same breakdown opens for a person in Insights. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useData, useSave, useWindows, byId, type DB, type Row } from '../../lib/data';
import { sb } from '../../lib/supabase';
import { personResult, thinCover, orgPartOn, ORG_BASIS, bandOf, pct, fmt, periodLabel, periodMonths, monthState, monthStart, CAL, FY, MONTHS, curMonth, objScore, isOrgObj, liveObj, objUnplanned, type Period, type PersonAct, type PersonResult, type SegResult } from '../../lib/calc';
import { performanceBook, saveFile } from '../../lib/perfSheet';
import { HowItWorks, PrintHead, printNow, Pill, Ring, Bar, Seg, Empty, PeriodPicker, usePeriod } from '../../lib/ui';
import { MyScorecard } from './Inbox';
import { useBehaviour, behFor, finalScore } from '../../lib/behaviour';

const monthsWord = (ms: number[]) => ms.length === 1 ? MONTHS[ms[0] - 1] : `${MONTHS[ms[0] - 1]}–${MONTHS[ms[ms.length - 1] - 1]}`;
const closeDate = (m: number) => new Date(monthStart(FY, m + 1).getTime() + CAL.monthClose * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const WHY: Record<string, string> = { 'not due yet': 'its month has not finished', 'nothing planned': 'nothing planned in this period', 'no target': 'no target and no activities, so there is nothing to measure', 'no update recorded': 'no update recorded yet', 'no source': 'not connected to anyone’s work' };

/** Which months of the period count, in words. */
export function MonthsNote({ p }: { p: Period }) {
  const ms = periodMonths(p); const by = (s: string) => ms.filter(m => monthState(m) === s); const run = by('running'), closing = by('closing'), closed = by('closed'), fut = by('future');
  if (p.full) return <div className="mini">Whole period: every month counts, also those that have not finished.</div>;
  const parts = [closed.length ? `${closed.map(m => MONTHS[m - 1]).join(', ')} count${closed.length === 1 ? 's' : ''}` : '', closing.length ? `${closing.map(m => `${MONTHS[m - 1]} counts as soon as its result is recorded (closes ${closeDate(m)})`).join(', ')}` : '',
    run.length ? p.t === 'M' ? `${MONTHS[run[0] - 1]} is still running: only what is recorded so far shows` : `${MONTHS[run[0] - 1]} is still running and is not counted yet` : '', fut.length ? `${fut.map(m => MONTHS[m - 1]).join(', ')} not started` : ''].filter(Boolean);
  return <div className="mini">{parts.join(' · ')}.</div>;
}

function ActLine({ x }: { x: PersonAct }) {
  const a = x.a; const P = a.monthly || [], A = a.actual_monthly || [];
  return <div className="krline" style={{ marginLeft: 18 }}><span style={{ flex: 1 }}>{a.name}
    <div className="mini">{x.months.filter(m => Number(P[m - 1]) > 0).map(m => { const v = A[m - 1]; const none = v == null || Number(v) === 0; return <span key={m} style={{ marginRight: 10, color: none ? 'var(--bad)' : undefined }}>{MONTHS[m - 1]} {none ? 'nothing recorded' : fmt(Number(v), 1)} of {fmt(Number(P[m - 1]), 1)}</span>; })}{!x.counted && WHY[x.why || '']}</div></span>
    <Bar p={x.pct} /><span className="mini" style={{ width: 42, textAlign: 'right' }}>{pct(x.pct)}</span></div>;
}

/** One department's part: the sum behind it, then every objective, key result and activity with what it adds. */
function SegCard({ r, many, ownOnly, p, full }: { r: SegResult; many: boolean; ownOnly: boolean; p: Period; full?: boolean }) {
  const { db } = useData(); const [open, setOpen] = useState<Set<string>>(new Set()); const [org, setOrg] = useState(false); if (!db) return null;
  const tg = (k: string) => setOpen(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const counted = r.part.items.filter(i => i.counted); const out = r.part.items.flatMap(i => i.krs.filter(k => !k.counted).map(k => ({ i, k })));
  const o = byId(db.org_units, r.seg.org); const useOrg = !!r.orgId && r.org != null && !ownOnly; const q = { ...p, ms: r.seg.months };
  const orgObjs = r.orgId ? db.objectives.filter(x => x.org_unit_id === r.orgId && isOrgObj(x) && liveObj(x)) : [];
  return <div className="lcard stack" style={{ marginBottom: 12 }}>
    <div className="row"><b style={{ flex: 1 }}>{o?.name || 'Department'}{many && <span className="note"> · {monthsWord(r.seg.months)}{r.seg.current ? ' (now)' : ''}</span>}</b><b>{pct(ownOnly ? r.personal : r.R)}</b></div>
    {useOrg && <div className="banner" style={{ display: 'block' }}>{r.personal == null ? <>Only the organisation part counts: no personal work is due yet.</> : <><b>{Math.round(r.s * 100)}%</b> × organisation {pct(r.org)} + <b>{Math.round((1 - r.s) * 100)}%</b> × own work {pct(r.personal)} = <b>{pct(r.R)}</b></>}
      <div className="mini">Organisation: {r.orgLabel}, {ORG_BASIS[r.orgBasis]}. {orgObjs.length > 0 && <button className="linkbtn" onClick={() => setOrg(!org)}>{org ? 'Hide' : 'See its objectives'}</button>}</div>
      {org && orgObjs.map(x => <div key={x.id} className="krline"><span style={{ flex: 1 }}>{x.text}</span>{objUnplanned(db, x, q) ? <Pill>Not counted yet</Pill> : <><Bar p={objScore(db, x, q)} /><span className="mini">{pct(objScore(db, x, q))}</span></>}</div>)}</div>}
    {!r.part.total && <p className="note">No objectives, key results or activities here yet. <Link to="/activities?add=1">Add an activity</Link> to be measured on it.</p>}
    {counted.map((i, n) => <div key={i.o?.id || 'loose' + n} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
      <div className="row"><Ring p={i.score} size={34} /><span style={{ flex: 1 }}><b>{i.title}</b><div className="mini">weighs {fmt(i.share)}% of own work · adds {fmt(i.share * Math.min(1, i.score || 0), 1)} points</div></span></div>
      {i.krs.filter(k => k.counted).map((k, j) => { const id = `${n}.${j}`; return <div key={id}><div className="krline click" role="button" tabIndex={0} onClick={() => k.acts.length && tg(id)} onKeyDown={e => { if (e.key === 'Enter') tg(id); }}><span style={{ flex: 1, marginLeft: 8 }}>{i.o ? <>{k.acts.length ? open.has(id) ? '▾ ' : '▸ ' : ''}{k.title}</> : k.title}<div className="mini">{i.o ? `${fmt(k.weight)}% of the objective` : ''}{k.why ? ` · ${WHY[k.why] || k.why}: counts as 0` : ''}</div></span><Bar p={k.score} /><span className="mini" style={{ width: 42, textAlign: 'right' }}>{pct(k.score)}</span></div>
        {(full || open.has(id) || !i.o) && k.acts.map(x => <ActLine key={x.a.id} x={x} />)}</div>; })}</div>)}
    {out.length > 0 && <details open={full || undefined}><summary className="linkbtn">{out.length} key result{out.length === 1 ? '' : 's'} not counted in this period, and why</summary>{out.map(({ k }, j) => <div key={j} className="krline"><span style={{ flex: 1 }}>{k.title}</span><span className="mini">{WHY[k.why || ''] || k.why}</span></div>)}
      {out.some(x => x.k.why === 'no target') && <p className="note">A key result with no target can be measured by adding activities to it: <Link to="/activities?add=1">add an activity</Link>.</p>}</details>}
  </div>;
}

export function Breakdown({ r, ownOnly, p, full }: { r: PersonResult; ownOnly: boolean; p: Period; full?: boolean }) {
  return <>{r.segs.length > 1 && <p className="note">Worked in {r.segs.length} departments in this period. Each part is scored on its own months, then added up by the number of months that count: {r.segs.filter(x => x.weight >= 1 && (ownOnly ? x.personal : x.R) != null).map(x => `${pct(ownOnly ? x.personal : x.R)} × ${x.weight} month${x.weight === 1 ? '' : 's'}`).join(' + ')}.</p>}
    {r.segs.map((s, i) => <SegCard key={i} r={s} many={r.segs.length > 1} ownOnly={ownOnly} p={p} full={full} />)}</>;
}
export const CoverPill = ({ r }: { r: { measured: number; total: number } }) => !r.total ? null : <span data-tip="Key results that count in this period, out of all this person has. The rest have no target or activities, or nothing is due yet.">{thinCover(r) ? <Pill tone="warn">only {r.measured} of {r.total} key results counted</Pill> : <span className="mini">{r.measured} of {r.total} key results counted</span>}</span>;

/** Month by month: click a month to open it. */
export function MonthBars({ db, pos, own, p, pick }: { db: DB; pos: Row; own: boolean; p: Period; pick?: (m: number) => void }) {
  const v = Array.from({ length: curMonth() }, (_, i) => { const r = personResult(db, pos, { t: 'M', n: i + 1 }); return own ? r.personal : r.R; }); const on = new Set(periodMonths(p));
  return <div className="lcard row" style={{ alignItems: 'flex-end', gap: 14 }}>{v.map((x, i) => <button key={i} disabled={!pick} onClick={() => pick?.(i + 1)} title={`Open ${MONTHS[i]}`} style={{ textAlign: 'center', flex: 1, background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', cursor: pick ? 'pointer' : 'default' }}>
    <div style={{ height: 80, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}><div style={{ width: 24, height: Math.max(2, Math.min(1, x || 0) * 80), background: 'var(--accent)', opacity: on.has(i + 1) ? 1 : .35, borderRadius: 4 }} /></div><small>{MONTHS[i]}</small><div className="mini">{x == null ? monthState(i + 1) === 'running' ? 'running' : '—' : pct(x)}</div></button>)}</div>;
}

export function MyPerformance() {
  const { db, me } = useData(); const W = useWindows(); const [p, setP] = usePeriod(); const [view, setView] = useState<'all' | 'own'>('all'); const B = useBehaviour(); const { toast } = useData(); const [full, setFull] = useState(false); const [busy, setBusy] = useState(false);
  const r = useMemo(() => db && me ? personResult(db, me, p) : null, [db, me, p]); if (!db || !me || !r) return null;
  const hasOrg = W.on('fn.org_part') && r.segs.some(s => s.orgId && s.org != null); const own = view === 'own'; const v = own ? r.personal : r.R; const half = p.t === 'H' || p.t === 'Y';
  // on paper every key result is open, so the reader sees the whole sum
  const pdf = () => { setFull(true); const back = () => { setFull(false); window.removeEventListener('afterprint', back); }; window.addEventListener('afterprint', back); setTimeout(() => printNow(), 150); };
  const xls = async () => { setBusy(true); try { saveFile(await performanceBook(db, me, p, r, WHY), `My performance - ${me.holder_name} - ${periodLabel(p)}.xlsx`); } catch (e: any) { toast('The file could not be made: ' + (e?.message || e)); } setBusy(false); };
  return <div className="light narrow"><PrintHead title={`My performance · ${me.holder_name} · ${periodLabel(p)}`} />
    <div className="lhead"><div><h1>My performance</h1><p>Your result for {periodLabel(p)}, and how it is made.<HowItWorks><h3>In one line</h3><p>Your result is the average of your objectives; an objective is the average of its key results; a key result is the average of its activities: <b>achieved ÷ planned</b> for each month. Weights decide how much each one adds.</p>
      <h3>Which months count</h3><p>A month counts once it has ended and its result is recorded, or {CAL.monthClose} days after it ends. After that, a planned month with nothing recorded counts as zero. The month still running never lowers your quarter.</p>
      <h3>What is left out</h3><p>Key results with nothing planned, nothing due yet, or no target and no activities are left out, not scored zero. They are listed under each part with the reason.</p>
      <h3>Leaders</h3><p>People who lead a unit, department or division also carry its score. Corporate Planning decides how much, and can switch it off for everyone, a unit or a person. Use <b>My own work</b> to see your part alone.</p>
      <h3>If you changed department</h3><p>What you did before the move stays yours and stays with the old department. Your result adds the parts up by months.</p></HowItWorks></p></div><div className="row noprint"><PeriodPicker value={p} onChange={setP} /><button className="btn" disabled={busy} onClick={xls}>{busy ? 'Preparing…' : 'Download Excel'}</button><button className="btn" title="In the print window choose “Save as PDF”" onClick={pdf}>Download PDF</button></div></div>
    <div className="lcard row" style={{ gap: 20, flexWrap: 'wrap' }}><Ring p={v} size={92} /><div className="stack" style={{ gap: 4, flex: 1, minWidth: 220 }}><b style={{ fontSize: 20 }}>{v == null ? 'No result yet' : `${pct(v)} · ${bandOf(v, db)}`}</b>
      {v == null && <div className="note">{r.total ? 'Nothing is due in this period yet.' : 'You have no objectives, key results or activities yet.'} <Link to="/activities?add=1">Add an activity</Link></div>}
      <MonthsNote p={p} /><CoverPill r={r} />{!own && v != null && <div className="mini">Sent to HR as {fmt(r.hr, 1)} out of {db.settings.hr_scale?.max ?? 70}</div>}{own && r.R != null && <div className="mini">Your own work only. Your official result is {pct(r.R)}.</div>}</div>
      {hasOrg && <Seg value={view} options={[['all', 'Official result'], ['own', 'My own work']]} onChange={setView} />}</div>
    {half && (() => { const fs = finalScore(db, r.R, behFor(B.rounds, B.results, me.id, p, null)); return <div className="kpis" style={{ marginTop: 12 }}><div className="tile"><div className="tv">{fs.okr == null ? '—' : fmt(fs.okr, 1)}</div><div className="tl">Work result /{fs.okrMax}</div></div><div className="tile"><div className="tv">{fs.beh == null ? '—' : fmt(fs.beh, 1)}</div><div className="tl">Behaviour /{fs.behMax}</div><div className="ts">{fs.beh == null ? 'shown when the evaluation round closes' : ''}</div></div><div className="tile good"><div className="tv">{fs.total == null ? '—' : fmt(fs.total, 1)}</div><div className="tl">Final score /{fs.outOf}</div><div className="ts">{fs.total == null ? '' : fs.band}</div></div></div>; })()}
    <MyScorecard />
    <section className="lsec"><h3>By month</h3><MonthBars db={db} pos={me} own={own} p={p} pick={m => setP({ t: 'M', n: m })} /></section>
    <section className="lsec"><h3>How {v == null ? 'it' : pct(v)} is made</h3>{r.segs.length ? <Breakdown r={r} ownOnly={own} p={p} full={full} /> : <Empty>{r.basis}.</Empty>}</section>
  </div>;
}

/** Admins: whether the organisation part counts for this one person. */
export function OrgPartSwitch({ pos }: { pos: Row }) {
  const { db, can } = useData(); const save = useSave(); if (!db || !can('settings')) return null;
  const rr = db.settings.result_rules || {}; const cur = rr.people?.[pos.id]; const now = orgPartOn(db, pos.id, pos.unit_id);
  const put = (v: string) => { const people = { ...(rr.people || {}) }; if (v === 'rule') delete people[pos.id]; else people[pos.id] = v === 'on'; save(() => sb.from('app_settings').upsert({ key: 'result_rules', value: { ...rr, people } }), ['app_settings'], 'Saved'); };
  return <label className="f" style={{ maxWidth: 360 }}>Organisation part for this person<select value={cur == null ? 'rule' : cur ? 'on' : 'off'} onChange={e => put(e.target.value)}><option value="rule">Follow the general rule{cur == null ? ` (${now.on ? 'included' : 'left out'})` : ''}</option><option value="on">Always include it</option><option value="off">Leave it out: own work only</option></select></label>;
}
