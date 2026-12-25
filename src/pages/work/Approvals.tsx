/* The approval chain: results, activity plans and key results a person sends to their manager, the manager's decision, and the talk between them.
   The rules (who may decide, what is written when) are kept by the database, migration 068. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useData, useSave, byId, type DB, type Row } from '../../lib/data';
import { sb } from '../../lib/supabase';
import { MONTHS, curMonth, qOfMonth, fmt, krTarget, krsOf, qMonths } from '../../lib/calc';
import { Modal, NumIn, Pill } from '../../lib/ui';
import { ActivityEvidence, ActivityNote } from '../../lib/files';

export const REASONS: [string, string][] = [['quarter', 'Quarterly review of the plan'], ['focus', 'Change of focus or priority'], ['resources', 'Not enough people, budget or materials'], ['outside', 'Delay or change outside our control'], ['workload', 'New or extra work given'], ['correction', 'The plan was entered wrongly'], ['other', 'Other']];
export const reasonName = (r: string | null | undefined) => REASONS.find(x => x[0] === r)?.[1] || r || '';
export type FlowKind = 'results' | 'plan' | 'okr';
/** Whether this kind of change goes through approval (Studio → Configuration → Approvals). */
export const flowOn = (db: DB | null, k: FlowKind) => { const f = db?.settings.approval_flow || {}; return f.on === true && f[k] !== false && !db!.missing.includes('plan_changes'); };
const T = ['plan_changes', 'activity_plan_lines', 'key_results', 'objectives', 'kr_targets'];
/** The latest word on one month's result: waiting, approved or returned. */
export function resultState(db: DB, aid: string, m: number): Row | undefined {
  const key = 'pc'; let map: Map<string, Row> = db.cache.get(key);
  if (!map) { map = new Map(); [...db.plan_changes].filter(c => c.kind === 'result' && c.status !== 'Withdrawn').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).forEach(c => map.set(c.target_id + '|' + c.month, c)); db.cache.set(key, map); }
  return map.get(aid + '|' + m);
}
export function ResultPill({ c }: { c?: Row }) {
  if (!c) return null; const why = c.trail?.[c.trail.length - 1]?.note || c.decision;
  if (c.status === 'Pending') return <span data-tip={c.after?.held ? 'Waiting for approval. It counts once approved.' : 'Waiting for approval. It counts already and is taken back if returned.'}><Pill tone="info">Waiting</Pill></span>;
  return c.status === 'Returned' ? <span data-tip={why || ''}><Pill tone="bad">Returned</Pill><div className="mini" style={{ whiteSpace: 'normal' }}>{why}</div></span> : <span data-tip={`Approved by ${c.trail?.[c.trail.length - 1]?.by || 'a planner'}`}><Pill tone="good">✓</Pill></span>;
}
let approver: string | null = null;
/** The name of the person who approves my changes. */
export function useApprover() { const [n, setN] = useState(approver); const { db } = useData(); const on = db?.settings.approval_flow?.on === true && !db.missing.includes('plan_changes'); useEffect(() => { if (on && !approver) sb.rpc('my_approver').then(({ data }) => { if (data) { approver = data as string; setN(approver); } }); }, [on]); return n || 'your manager'; }

/* ------------------------------------------------ asking ------------------------------------------------ */
/** Months a change can start from: now, or the start of a later quarter. A correction covers the whole year. */
export const startOptions = (): [number, string][] => { const m = curMonth(); return [[m, `Now (from ${MONTHS[m - 1]})`], ...[1, 2, 3, 4].filter(q => qMonths(q)[0] > m).map(q => [qMonths(q)[0], `Quarter ${q} (from ${MONTHS[qMonths(q)[0] - 1]})`] as [number, string])]; };
export function WhyFields({ v, set }: { v: { reason: string; note: string; from: number }; set: (x: Partial<{ reason: string; note: string; from: number }>) => void }) {
  return <div className="card stack"><h4 style={{ margin: 0 }}>Why it changes</h4><div className="g2">
    <label className="f">Reason<select value={v.reason} onChange={e => set({ reason: e.target.value, from: e.target.value === 'correction' ? 1 : v.from === 1 ? startOptions()[0][0] : v.from })}><option value="">Choose…</option>{REASONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
    <label className="f">Starts<select value={v.from} disabled={v.reason === 'correction'} onChange={e => set({ from: Number(e.target.value) })}>{v.reason === 'correction' ? <option value={1}>The whole year is corrected</option> : startOptions().map(([m, l]) => <option key={m} value={m}>{l}</option>)}</select></label></div>
    <label className="f">What happened, and what you agreed with your manager<textarea rows={2} value={v.note} onChange={e => set({ note: e.target.value })} placeholder="They read this before deciding" /></label>
    {v.reason !== 'correction' && <p className="mini">Months before the start stay as they were, so past results do not change.</p>}</div>;
}
export function useAsk() {
  const { reload, toast } = useData();
  return async (items: Row[], why?: { reason: string; note: string; from: number }, replaces?: string) => {
    const { data, error } = await sb.rpc('request_change', { items, p_reason: why?.reason || null, p_note: why?.note || null, p_from: why?.from || null, p_replaces: replaces || null });
    if (error) { toast('Not sent: ' + error.message); return false; }
    await reload(['plan_changes']); toast(`Sent to ${(data as Row).approver || 'Group Strategy'} for approval`); return true; };
}

/** Change an objective and its key results: the owner proposes, the manager approves. */
export function OkrChange({ o, onClose }: { o: Row; onClose: () => void }) {
  const { db } = useData(); const ask = useAsk(); const who = useApprover(); const [why, setWhy] = useState({ reason: '', note: '', from: startOptions()[0][0] }); const [text, setText] = useState<string>(o.text); const [busy, setBusy] = useState(false);
  const [ks, setKs] = useState<Row[]>(() => db ? krsOf(db, o.id).map(k => ({ id: k.id, title: k.title, uom: k.uom, weight: k.weight, state: k.state || 'active', measure: k.measure, monthly: k.target_mode === 'monthly', agg: k.aggregation, q: [1, 2, 3, 4].map(q => krTarget(db, k, { t: 'Q', n: q })) })) : []);
  if (!db) return null; const q0 = qOfMonth(why.from); const set = (i: number, p: Row) => setKs(ks.map((k, j) => j === i ? { ...k, ...p } : k)); const live = ks.filter(k => k.state !== 'dropped'); const tot = live.reduce((s, k) => s + (Number(k.weight) || 0), 0);
  const was = krsOf(db, o.id); const edit = (k: Row) => k.measure === 'manual' && !k.monthly;
  const changed = (k: Row) => { const w = was.find(x => x.id === k.id); if (!w) return true; return w.title !== k.title || Number(w.weight) !== Number(k.weight) || (w.state || 'active') !== k.state || (edit(k) && [1, 2, 3, 4].some(q => (krTarget(db, w, { t: 'Q', n: q }) ?? null) !== (k.q[q - 1] ?? null))); };
  const out = ks.filter(changed); const ok = !!why.reason && why.note.trim().length > 2 && text.trim().length > 2 && (out.length > 0 || text.trim() !== o.text) && ks.every(k => String(k.title).trim()) && ks.every(k => k.id || k.q.some((x: any) => x != null));
  async function send() { setBusy(true); const krs = out.map(k => { const r: Row = { title: String(k.title).trim(), weight: k.weight, state: k.state, uom: k.uom || null }; if (k.id) r.id = k.id; else r.aggregation = k.agg; const w = was.find(x => x.id === k.id);
      if (edit(k) && (!w || [1, 2, 3, 4].some(q => (krTarget(db!, w, { t: 'Q', n: q }) ?? null) !== (k.q[q - 1] ?? null)))) { const v = (k.q as (number | null)[]).filter(x => x != null) as number[]; r.quarters = k.q; r.year_target = !v.length ? null : k.agg === 'sum' ? v.reduce((a, b) => a + b, 0) : v[v.length - 1]; } return r; });
    const good = await ask([{ kind: 'okr_edit', target: o.id, after: { text: text.trim(), krs } }], why); setBusy(false); if (good) onClose(); }
  return <Modal title="Change this objective" onClose={onClose} wide><div className="stack">
    <label className="f">Objective<textarea rows={2} value={text} onChange={e => setText(e.target.value)} /></label>
    <WhyFields v={why} set={p => setWhy({ ...why, ...p })} />
    <div><b>Key results</b><div className="tw"><table className="t"><thead><tr><th style={{ minWidth: 260 }}>Key result</th><th className="n">Weight %</th>{[1, 2, 3, 4].map(q => <th key={q} className="n">Q{q}</th>)}<th /></tr></thead><tbody>
      {ks.map((k, i) => <tr key={k.id || 'n' + i} style={k.state === 'dropped' ? { opacity: .55 } : undefined}><td><textarea rows={2} style={{ width: '100%' }} value={k.title} aria-label="Key result" onChange={e => set(i, { title: e.target.value })} />{!k.id && <div className="row"><input type="text" value={k.uom || ''} placeholder="Unit, e.g. %" style={{ maxWidth: 110 }} onChange={e => set(i, { uom: e.target.value })} /><select value={k.agg} onChange={e => set(i, { agg: e.target.value })}><option value="latest">A level to reach</option><option value="sum">Quarters add up</option></select></div>}</td>
        <td className="n"><NumIn w={60} value={k.weight} onChange={v => set(i, { weight: v })} /></td>
        {edit(k) || !k.id ? [1, 2, 3, 4].map(q => <td key={q} className="n"><NumIn w={70} value={k.q[q - 1]} disabled={k.state === 'dropped' || q < q0} onChange={v => set(i, { q: k.q.map((x: any, j: number) => j === q - 1 ? v : x) })} /></td>)
          : <td colSpan={4} className="mini">{k.measure === 'activities' ? 'Measured by its activities: change their plan in Activities' : k.measure === 'rollup' ? 'Combined from the key results below it' : 'Its targets are set in Studio'}</td>}
        <td>{k.id ? <button className="btn sm" onClick={() => set(i, { state: k.state === 'dropped' ? 'active' : 'dropped' })}>{k.state === 'dropped' ? 'Keep' : 'Stop'}</button> : <button className="btn sm" onClick={() => setKs(ks.filter((_, j) => j !== i))}>×</button>}</td></tr>)}</tbody></table></div>
      <div className="row"><button className="btn sm" onClick={() => setKs([...ks, { title: '', uom: '', weight: null, state: 'active', measure: 'manual', agg: 'latest', q: [null, null, null, null] }])}>+ Key result</button><span className="sp" />{Math.round(tot) !== 100 && <span className="mini">Weights add up to {fmt(tot, 1)}%, not 100%. They are scaled when scored.</span>}</div>
      <p className="mini"><b>Stop</b> leaves a key result out of the score and keeps its history.</p></div>
    <div className="row end"><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!ok || busy} onClick={send}>Send to {who}</button></div></div></Modal>;
}

/* ------------------------------------------------ showing a change ------------------------------------------------ */
const KIND: Record<string, string> = { activity_add: 'New activity', activity_edit: 'Changed activity', activity_drop: 'Stop an activity', okr_edit: 'Changed objective', result: 'Result' };
const krName = (db: DB, id: any) => id ? byId(db.key_results, id)?.title || 'A key result' : 'Not linked to a key result';
function Diff({ l, a, b }: { l: string; a?: any; b: any }) { return String(a ?? '') === String(b ?? '') ? null : <div className="krline"><span className="note" style={{ width: 130 }}>{l}</span><span style={{ flex: 1 }}>{a != null && a !== '' && <><s className="note">{String(a)}</s> → </>}<b>{b == null || b === '' ? '—' : String(b)}</b></span></div>; }
export function ChangeBody({ c }: { c: Row }) {
  const { db } = useData(); if (!db) return null; const b = c.before || {}, a = c.after || {}; const m0 = c.reason === 'correction' ? 1 : c.from_month || 1;
  if (c.kind === 'okr_edit') return <div><Diff l="Objective" a={b.text} b={a.text} />{(a.krs || []).map((k: Row, i: number) => { const w = (b.krs || []).find((x: Row) => x.id === k.id); const cur = w && byId(db.key_results, w.id); const pend = c.status === 'Pending';
    return <div key={i} style={{ borderTop: '1px solid var(--line)', paddingTop: 4 }}><div className="krline"><b style={{ flex: 1 }}>{k.title}</b>{!w ? <Pill tone="info">new</Pill> : k.state === 'dropped' && w.state !== 'dropped' ? <Pill tone="warn">stop</Pill> : null}</div>{w && <Diff l="Wording" a={w.title} b={k.title} />}<Diff l="Weight" a={w?.weight == null ? null : fmt(Number(w.weight), 1) + '%'} b={k.weight == null ? null : fmt(Number(k.weight), 1) + '%'} />
      {k.quarters && k.quarters.map((v: any, j: number) => <Diff key={j} l={`Target Q${j + 1}`} a={pend && cur ? (t => t == null ? null : fmt(t, 2))(krTarget(db, cur, { t: 'Q', n: j + 1 })) : null} b={v == null ? null : fmt(Number(v), 2)} />)}</div>; })}</div>;
  const P = b.monthly || [], N = (c.kind === 'activity_drop' ? Array.from({ length: 12 }, (_, i) => i + 1 < (c.from_month || 1) ? P[i] : 0) : (a.monthly || []).map((v: any, i: number) => c.kind === 'activity_edit' && i + 1 < m0 ? P[i] : v)) as any[];
  return <div>{c.kind === 'activity_edit' && <Diff l="Activity" a={b.name} b={a.name} />}{c.kind !== 'activity_drop' && <><Diff l="Key result" a={c.kind === 'activity_add' ? null : krName(db, b.key_result_id)} b={krName(db, a.key_result_id)} /><Diff l="Unit of measure" a={b.uom} b={a.uom} /><Diff l="Year adds up as" a={b.target_logic} b={a.target_logic} /><Diff l="Year target" a={b.annual_target == null ? null : fmt(Number(b.annual_target), 2)} b={a.annual_target == null ? null : fmt(Number(a.annual_target), 2)} /></>}
    <div className="tw"><table className="t"><thead><tr><th />{MONTHS.map(m => <th key={m} className="n">{m}</th>)}</tr></thead><tbody>{c.kind !== 'activity_add' && <tr className="mini"><td>Now</td>{MONTHS.map((m, i) => <td key={m} className="n">{Number(P[i]) ? fmt(Number(P[i]), 1) : ''}</td>)}</tr>}
      <tr><td>{c.kind === 'activity_add' ? 'Plan' : 'Asked'}</td>{MONTHS.map((m, i) => { const x = Number(N[i]) || 0, y = Number(P[i]) || 0; return <td key={m} className="n" style={c.kind !== 'activity_add' && x !== y ? { fontWeight: 700, background: 'var(--sunk)' } : undefined}>{x ? fmt(x, 1) : c.kind !== 'activity_add' && x !== y ? '0' : ''}</td>; })}</tr></tbody></table></div></div>;
}
export function Talk({ c }: { c: Row }) {
  const save = useSave(); const [t, setT] = useState(''); const [w, setW] = useState(false); const send = async () => { if (t.trim() && await save(() => sb.rpc('say_change', { cid: c.id, p_text: t }), ['plan_changes'])) setT(''); }; const open = ['Pending', 'Returned'].includes(c.status);
  const all = [...(c.talk || []).map((x: Row) => ({ ...x, k: 'talk' })), ...(c.trail || []).map((x: Row) => ({ ...x, k: x.ok ? 'ok' : 'no', text: x.note }))].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return <div className="stack" style={{ gap: 4 }}>{all.map((x, i) => <div key={i} className="mini"><b>{x.by}</b>{x.for ? ` for ${x.for}` : ''} {x.k === 'ok' ? 'approved' : x.k === 'no' ? 'returned it' : ''} <span className="note">{new Date(x.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>{x.text ? <> · {x.text}</> : ''}</div>)}
    {open && !w && <div><button className="linkbtn" onClick={() => setW(true)}>Write a message</button></div>}
    {open && w && <div className="row"><input type="text" autoFocus style={{ flex: 1 }} value={t} placeholder="Write a message about this" aria-label="Message" onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send(); }} /><button className="btn sm" disabled={!t.trim()} onClick={send}>Send</button></div>}</div>;
}
const Why = ({ c }: { c: Row }) => c.reason ? <p style={{ margin: 0 }}><b>{reasonName(c.reason)}</b>{c.from_month && c.reason !== 'correction' ? `, from ${MONTHS[c.from_month - 1]}` : ''}{c.note ? `: ${c.note}` : ''}</p> : null;

/* ------------------------------------------------ deciding ------------------------------------------------ */
/** What I can decide: `mine` is addressed to me, `rest` I can decide in someone's place. */
export function toDecide(db: DB, me: Row | null, role: string): { mine: Row[]; rest: Row[] } {
  if (!me) return { mine: [], rest: [] }; const grp = ['super_admin', 'group_strategy'].includes(role);
  const l = db.plan_changes.filter(c => c.status === 'Pending' && c.position_id !== me.id && c.created_by !== me.user_id); const isMine = (c: Row) => c.approver_id === me.id || (!c.approver_id && grp);
  return { mine: l.filter(isMine), rest: l.filter(c => !isMine(c) && ((grp && (!db.focus || c.unit_id === me.unit_id)) || (['unit_head', 'planning_head'].includes(me.role) && c.unit_id === me.unit_id && byId(db.positions, c.position_id)?.role !== 'unit_head'))) };
}
function Group({ rows }: { rows: Row[] }) {
  const { db } = useData(); const save = useSave(); const [off, setOff] = useState<Set<string>>(new Set()); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); if (!db) return null;
  const c0 = rows[0]; const res = c0.kind === 'result'; const pick = rows.filter(r => !off.has(r.id)); const p = byId(db.positions, c0.position_id); const ap = byId(db.positions, c0.approver_id);
  const go = async (ok: boolean) => { setBusy(true); if (await save(() => sb.rpc('decide_change', { ids: pick.map(r => r.id), ok, p_note: note.trim() || null }), T, ok ? 'Approved' : 'Returned')) setNote(''); setBusy(false); };
  const tick = (r: Row) => rows.length > 1 && <input type="checkbox" aria-label={`Include ${r.title}`} checked={!off.has(r.id)} onChange={() => setOff(s => { const n = new Set(s); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n; })} />;
  return <div className="lcard stack"><div className="row"><b style={{ flex: 1 }}>{c0.person || p?.holder_name} · {res ? `${MONTHS[c0.month - 1]} results` : rows.length > 1 ? `${rows.length} new activities` : KIND[c0.kind]}</b>{c0.step === 2 && <Pill tone="info">second approval</Pill>}<span className="mini">{byId(db.org_units, c0.org_unit_id)?.name}{ap ? ` · sent to ${ap.holder_name}` : ''}</span></div>
    {res ? <div className="tw"><table className="t"><thead><tr><th /><th>Activity</th><th className="n">Planned</th><th className="n">Achieved</th><th className="n">Before</th><th>Evidence</th></tr></thead><tbody>{rows.map(r => { const a = byId(db.activity_plan_lines, r.target_id); return <tr key={r.id}><td>{tick(r)}</td><td>{r.title}{r.after?.uom && <div className="mini">{r.after.uom}</div>}</td><td className="n">{fmt(Number(r.after?.plan) || 0, 2)}</td><td className="n"><b>{r.after?.v == null ? 'cleared' : fmt(Number(r.after.v), 2)}</b></td><td className="n mini">{r.before?.v == null ? '—' : fmt(Number(r.before.v), 2)}</td><td>{a && !a._hidden && <><ActivityEvidence activity={a} month={r.month} planned canEdit={false} /> <ActivityNote activity={a} month={r.month} canEdit={false} /></>}</td></tr>; })}</tbody></table></div>
      : rows.map(r => <div key={r.id} className="stack" style={{ gap: 6, borderTop: rows.length > 1 ? '1px solid var(--line)' : undefined, paddingTop: rows.length > 1 ? 6 : 0 }}><label className="row" style={{ gap: 8 }}>{tick(r)}<b>{r.title}</b></label><Why c={r} /><ChangeBody c={r} /><Talk c={r} /></div>)}
    <div className="row"><input type="text" style={{ flex: 1 }} aria-label="Note" placeholder="Note (needed when returning)" value={note} onChange={e => setNote(e.target.value)} /><button className="btn" disabled={busy || !pick.length || !note.trim()} onClick={() => go(false)}>Return{rows.length > 1 ? ` ${pick.length}` : ''}</button><button className="btn pri" disabled={busy || !pick.length} onClick={() => go(true)}>Approve{rows.length > 1 ? ` ${pick.length}` : ''}</button></div></div>;
}
const grouped = (l: Row[]) => { const g = new Map<string, Row[]>(); [...l].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).forEach(c => { const k = c.kind === 'result' ? `r${c.position_id}|${c.month}|${c.approver_id}` : c.batch + '|' + c.step; (g.get(k) || g.set(k, []).get(k)!).push(c); }); return [...g.values()]; };
export function ToDecide() {
  const { db, me, role } = useData(); const [rest, setRest] = useState(false); const [n, setN] = useState(30); if (!db) return null; const d = toDecide(db, me, role); const L = ({ l }: { l: Row[] }) => { const g = grouped(l); return <>{g.slice(0, n).map(r => <Group key={r[0].id} rows={r} />)}{g.length > n && <button className="btn" onClick={() => setN(n + 30)}>Show more ({g.length - n})</button>}</>; };
  const r = d.mine.filter(c => c.kind === 'result'), p = d.mine.filter(c => c.kind !== 'result');
  return <>{p.length > 0 && <section className="lsec"><h3>Plan changes to approve · {grouped(p).length}</h3><L l={p} /></section>}{r.length > 0 && <section className="lsec"><h3>Results to approve · {r.length}</h3><L l={r} /></section>}
    {d.rest.length > 0 && <section className="lsec"><button className="linkbtn" onClick={() => setRest(!rest)}>{rest ? 'Hide' : 'Show'} {d.rest.length} waiting for someone else</button>{rest && <><p className="note">You can decide these in their place, for example when they are away. Your name is recorded, and for whom you decided.</p><L l={d.rest} /></>}</section>}</>;
}

/* ------------------------------------------------ my own requests ------------------------------------------------ */
export function MyRequests({ always, onAgain }: { always?: boolean; onAgain?: (c: Row) => void }) {
  const [wait, setWait] = useState(!!always);
  const { db, me } = useData(); const save = useSave(); const [old, setOld] = useState(false); if (!db || !me) return null;
  const all = db.plan_changes.filter(c => c.position_id === me.id && c.status !== 'Withdrawn').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))); const open = all.filter(c => c.status === 'Pending' || (c.status === 'Returned' && (c.kind !== 'result' || resultState(db, c.target_id, c.month)?.id === c.id)));
  const plan = open.filter(c => c.kind !== 'result'), res = open.filter(c => c.kind === 'result'); const past = all.filter(c => !open.includes(c) && c.kind !== 'result').slice(0, 30); if (!open.length && !(always && past.length)) return null;
  return <section className="lsec"><h3>My plan changes and results{open.length ? ` · ${open.length} open` : ''}</h3>
    {res.length > 0 && <div className="lcard">{[...new Set(res.map(c => c.month))].map(m => { const w = res.filter(c => c.month === m && c.status === 'Pending').length, b = res.filter(c => c.month === m && c.status === 'Returned').length; return <div key={m} className="krline"><span style={{ flex: 1 }}>{MONTHS[m - 1]} results</span>{w > 0 && <Pill tone="info">{w} waiting</Pill>}{b > 0 && <Pill tone="bad">{b} returned</Pill>}<Link className="mini" to={`/activities?m=${m}`}>Open →</Link></div>; })}</div>}
    {!wait && plan.some(c => c.status === 'Pending') && <div className="lcard"><div className="krline"><span style={{ flex: 1 }}>Plan changes you sent</span><Pill tone="info">{plan.filter(c => c.status === 'Pending').length} waiting</Pill><button className="linkbtn mini" onClick={() => setWait(true)}>Show</button></div></div>}
    {plan.filter(c => wait || c.status === 'Returned').map(c => <div key={c.id} className="lcard stack"><div className="row"><b style={{ flex: 1 }}>{KIND[c.kind]}: {c.title}</b><Pill tone={c.status === 'Returned' ? 'bad' : 'info'}>{c.status === 'Returned' ? 'Returned to you' : `Waiting${byId(db.positions, c.approver_id) ? ` for ${byId(db.positions, c.approver_id)!.holder_name}` : ''}`}</Pill></div><Why c={c} /><details><summary className="linkbtn">What was asked</summary><ChangeBody c={c} /></details><Talk c={c} />
      <div className="row end"><button className="btn sm" onClick={() => { if (confirm('Take this request back?')) save(() => sb.rpc('withdraw_change', { cid: c.id }), T, 'Taken back'); }}>Take back</button>{onAgain && ['activity_add', 'activity_edit'].includes(c.kind) && <button className="btn sm pri" onClick={() => onAgain(c)}>Change and send again</button>}</div></div>)}
    {past.length > 0 && <><button className="linkbtn" onClick={() => setOld(!old)}>{old ? 'Hide' : 'Show'} decided changes ({past.length})</button>{old && past.map(c => <div key={c.id} className="lcard stack"><div className="row"><b style={{ flex: 1 }}>{KIND[c.kind]}: {c.title}</b><Pill tone={c.status === 'Approved' ? 'good' : 'bad'}>{c.status}</Pill></div><Why c={c} /><ChangeBody c={c} /><Talk c={c} /></div>)}</>}
  </section>;
}
/** How often and why an approved plan was changed, shown under an activity. */
export function ChangeHistory({ id }: { id: string }) {
  const { db } = useData(); const l = (db?.plan_changes || []).filter(c => c.target_id === id && c.kind !== 'result' && c.status === 'Approved'); if (!l.length) return null;
  return <details style={{ marginTop: 8 }}><summary className="linkbtn">Plan history · {l.length}</summary>{l.map(c => <div key={c.id} className="stack" style={{ padding: '6px 0' }}><div className="mini"><b>{KIND[c.kind]}</b> · {String(c.decided_at).slice(0, 10)}</div><Why c={c} /><ChangeBody c={c} /><Talk c={c} /></div>)}</details>;
}
