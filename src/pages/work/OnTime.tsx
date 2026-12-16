/* Work → On-time tasks: recurring work that must be done by a deadline (monthly report by the 5th, weekly summary by Saturday…).
   The system records when each one was done and counts on time / late / missing; linked key results take their actual from it. */
import { useMemo, useState } from 'react';
import { useData, useSave, byId, type Row } from '../../lib/data';
import { sb } from '../../lib/supabase';
import { FY, fmt, ymd, ontimePeriods, ontimeCount, ontimeTarget, titlePct, titleDays, suggestDeadline, currentPeriod, cutoffLabel, CAL, type OntimeStatus, type OntimePeriod } from '../../lib/calc';
import { Page, Cmd, Seg, Pill, Empty, Modal, NumIn } from '../../lib/ui';
import { etDateTime } from '../../lib/ethiopian';

const TONE: Record<OntimeStatus, string> = { ontime: 'good', late: 'warn', missing: 'bad', due: 'info', future: 'none', excused: 'none', na: 'none' };
const WORD: Record<OntimeStatus, string> = { ontime: 'On time', late: 'Late', missing: 'Missing', due: 'Due', future: 'Not yet', excused: 'Excused', na: 'No key results' };
const FREQ: Record<string, string> = { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly' };
const SOURCE: Record<string, string> = { submit: 'Submitted in the app', week_review: 'Weekly summary (Record → This week)', checkins: 'Key result check-ins for the month' };
const RULES: [string, string][] = [['days', 'Days after the period ends'], ['month_close', 'Planning calendar: month close'], ['weekly_cutoff', 'Planning calendar: weekly cut-off'], ['quarter_plan', 'Planning calendar: quarter plan (before the quarter starts)']];
const ruleText = (t: Row) => t.source === 'week_review' || t.deadline_rule === 'weekly_cutoff' ? `Weekly cut-off (${cutoffLabel()}) · planning calendar`
  : t.deadline_rule === 'month_close' ? `Month close — day ${CAL.monthClose} of the next ${t.frequency === 'quarterly' ? 'quarter' : 'month'} · planning calendar`
  : t.deadline_rule === 'quarter_plan' ? 'Before the quarter starts · planning calendar'
  : `${t.days_after} day${t.days_after === 1 ? '' : 's'} after the ${t.frequency === 'weekly' ? 'week' : t.frequency === 'quarterly' ? 'quarter' : 'month'} ends`;
const dt = (d: Date | string) => etDateTime(d instanceof Date ? d : new Date(d), { year: false });
const pct = (v: number | null) => v == null ? '—' : Math.round(v * 100) + '%';
/** Words in a key result that mark it as recurring, deadline-bound work. */
const ONTIME_WORDS = /on time|on-time|timely|timeliness|submitted|submission|within (the )?(agreed|approved|statutory)? ?(deadline|timeline|schedule|reporting|sla|turnaround)|within \d+ (working |business )?days?|within (one|two|three|five) (working |business )?days?|by the \d|deadline|on schedule|report(s|ing)? (issued|submitted)|monthly report|filed/i;

const HELP = <>
  <h3>What this is</h3><p>Recurring work that has a deadline — a monthly performance report by the 5th, the weekly summary by {cutoffLabel()}, VAT returns, the treasury report. Each period the owner marks it done (with evidence if required); the time is stamped by the server and cannot be back-dated.</p>
  <h3>Counted automatically</h3><p>Every period is <b>on time</b>, <b>late</b> or <b>missing</b>. Two kinds need no clicks at all: the weekly summary (Record → This week) and key result check-ins — the app already knows when they were done.</p>
  <h3>Planning calendar</h3><p>Planning work follows the planning calendar instead of a fixed number of days: monthly reports and actuals by the <b>month close</b> (day 9 of the next month), weekly updates by the <b>weekly cut-off</b> ({cutoffLabel()}), quarter plans <b>before the quarter starts</b>. Change the calendar in Studio → Configuration → Cycle and every deadline follows.</p>
  <h3>Key results</h3><p>Link a task to a key result such as “100% performance report on time”: its actual becomes the % of periods done on time, compared with the key result’s target. If the key result has no target set, the % in its wording is used (“≥95%” → 95%), otherwise 100%. “Within 5 days” in the wording sets the deadline to 5 days.</p></>;

export function OnTimePage() {
  const { db, unit, myPositions, can } = useData(); const [view, setView] = useState<'mine' | 'unit'>('mine'); const [sub, setSub] = useState<{ t: Row; per: OntimePeriod } | null>(null); const [edit, setEdit] = useState<Row | null>(null);
  const planner = can('editOKR');
  const mine = useMemo(() => new Set(myPositions.map(p => p.id)), [myPositions]);
  if (!db) return null;
  if (db.missing?.includes('ontime_tasks')) return <Page title="On-time tasks" help={HELP}><Empty>On-time tasks are not switched on yet (the database part is being installed).</Empty></Page>;
  const q = currentPeriod('Q');
  const tasks = db.ontime_tasks.filter(t => t.active !== false && (view === 'mine' ? mine.has(t.owner_position_id) : t.unit_id === unit));
  const all = ontimeCount(db, tasks, { t: 'Y', n: 1 }); const qc = ontimeCount(db, tasks, q);
  const now = tasks.flatMap(t => ontimePeriods(db, t).filter(x => x.status === 'due' || x.status === 'missing').map(x => ({ t, x })));
  return <Page title="On-time tasks" desc="Recurring work with a deadline — done on time is counted automatically." help={HELP}
    actions={planner && view === 'unit' ? <button className="btn pri" onClick={() => setEdit({})}>+ Add task</button> : undefined}>
    <Cmd right={planner ? <Seg value={view} options={[['mine', 'Mine'], ['unit', 'Whole unit']]} onChange={setView} /> : undefined} />
    <div className="kpis">
      <div className="tile"><div className="tv">{tasks.length}</div><div className="tl">Tasks</div></div>
      <div className={'tile ' + (now.some(n => n.x.status === 'missing') ? 'bad' : now.length ? 'warn' : 'good')}><div className="tv">{now.length}</div><div className="tl">Due or missing now</div></div>
      <div className="tile"><div className="tv">{pct(qc.pct)}</div><div className="tl">On time this quarter</div><div className="ts">{qc.ontime} on time · {qc.late} late · {qc.missing} missing</div></div>
      <div className="tile"><div className="tv">{pct(all.pct)}</div><div className="tl">On time this year</div><div className="ts">{all.n} periods due so far</div></div>
    </div>
    {!tasks.length ? <Empty>{view === 'mine' ? 'You have no on-time tasks.' : 'No on-time tasks in this unit yet.'} {planner && view === 'unit' && 'Add one, or create them from the key results suggested below.'}</Empty>
      : <div className="tw"><table className="t"><thead><tr><th>Task</th>{view === 'unit' && <th>Owner</th>}<th>Deadline</th><th>Key result</th><th>Recent periods</th><th className="n">On time (year)</th><th /></tr></thead><tbody>
        {tasks.map(t => { const ps = ontimePeriods(db, t); const shown = ps.filter(x => x.status !== 'future').slice(-6); const c = ontimeCount(db, [t], { t: 'Y', n: 1 }); const cur = ps.find(x => x.status === 'due') || ps.filter(x => x.status === 'missing').slice(-1)[0];
          const k = byId(db.key_results, t.key_result_id); const canSubmit = t.source === 'submit' && (mine.has(t.owner_position_id) || planner);
          return <tr key={t.id}><td><b>{t.title}</b><div className="mini">{FREQ[t.frequency]} · {SOURCE[t.source]}{t.evidence_required ? ' · evidence required' : ''}</div></td>
            {view === 'unit' && <td>{byId(db.positions, t.owner_position_id)?.holder_name || <span className="note">no owner</span>}</td>}
            <td className="mini">{ruleText(t)}</td>
            <td className="mini">{k ? <>{k.title}<div>target {fmt(ontimeTarget(db, k), 0)}%{k.measure !== 'ontime' && <span className="note"> · not measured from this task</span>}</div></> : <span className="note">—</span>}</td>
            <td><div className="row" style={{ gap: 3, flexWrap: 'wrap' }}>{shown.map(x => <span key={x.key} title={`${x.label}: ${WORD[x.status]} · due ${dt(x.deadline)}${x.doneAt ? ' · done ' + dt(x.doneAt) : ''}`}><Pill tone={TONE[x.status]}>{x.label}</Pill></span>)}</div></td>
            <td className="n"><b>{pct(c.pct)}</b><div className="mini">{c.ontime}/{c.n}</div></td>
            <td><div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
              {cur && canSubmit && <button className="btn sm pri" onClick={() => setSub({ t, per: cur })}>Done: {cur.label}</button>}
              {planner && view === 'unit' && <button className="btn sm" onClick={() => setEdit(t)}>Edit</button>}</div></td></tr>; })}
      </tbody></table></div>}
    {planner && view === 'unit' && <Suggestions onPick={k => setEdit({ title: k.title, owner_position_id: k.owner_position_id, key_result_id: k.id, ...suggestDeadline(k.title), measure: true })} />}
    {sub && <SubmitForm t={sub.t} per={sub.per} onClose={() => setSub(null)} />}
    {edit && <TaskForm init={edit} onClose={() => setEdit(null)} />}
  </Page>;
}

/** Key results of the unit whose wording says “on time”, “submitted”, “within the deadline”… and that have no task yet. */
function Suggestions({ onPick }: { onPick: (k: Row) => void }) {
  const { db, unit } = useData(); if (!db || !unit) return null;
  const objs = new Set(db.objectives.filter(o => o.unit_id === unit && o.status !== 'Archived' && o.level !== 'individual').map(o => o.id));
  const ks = db.key_results.filter(k => objs.has(k.objective_id) && (k.state || 'active') === 'active' && ONTIME_WORDS.test(k.title) && !db.ontime_tasks.some(t => t.key_result_id === k.id));
  if (!ks.length) return null;
  return <div className="card" style={{ marginTop: 14 }}><h4>Key results that look like on-time work ({ks.length})</h4>
    <p className="note">Their wording mentions on time, submitted, deadlines or schedules. Create a task to measure them automatically — the target comes from the key result (or the % in its wording).</p>
    <div className="tw"><table className="t"><thead><tr><th>Key result</th><th>Organisation</th><th className="n">Target</th><th>Suggested deadline</th><th /></tr></thead><tbody>
      {ks.slice(0, 60).map(k => { const o = byId(db.objectives, k.objective_id); return <tr key={k.id}><td>{k.title}</td><td className="mini">{byId(db.org_units, o?.org_unit_id)?.name}</td>
        <td className="n">{fmt(ontimeTarget(db, k), 0)}%{k.year_target == null && <div className="mini">{titlePct(k.title) != null ? 'from wording' : 'default'}</div>}</td>
        <td className="mini">{ruleText({ ...suggestDeadline(k.title), source: 'submit' })}{titleDays(k.title) != null && <div>from its wording</div>}</td>
        <td><button className="btn sm" onClick={() => onPick(k)}>Create task</button></td></tr>; })}
    </tbody></table></div>{ks.length > 60 && <p className="mini">Showing 60 of {ks.length}.</p>}</div>;
}

function SubmitForm({ t, per, onClose }: { t: Row; per: OntimePeriod; onClose: () => void }) {
  const { reload, toast } = useData(); const [ev, setEv] = useState(''); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true); const { data, error } = await sb.rpc('submit_ontime', { tid: t.id, period: per.key, due: ymd(per.deadline), evidence: ev || null, note: note || null }); setBusy(false);
    if (error) { toast('Not saved: ' + error.message); return; }
    const on = new Date(String(data)) <= per.deadline; toast(on ? 'Done — on time' : 'Done — recorded as late'); await reload(['ontime_submissions']); onClose();
  }
  return <Modal title={`${t.title} · ${per.label}`} onClose={onClose}>
    <p className="note">Deadline: <b>{dt(per.deadline)}</b>. {new Date() > per.deadline ? <span className="bad">The deadline has passed — this will count as late.</span> : 'Marking it now counts as on time.'} The time is recorded by the system.</p>
    <label className="f">Evidence (link to the report or file){t.evidence_required && ' — required'}<input value={ev} onChange={e => setEv(e.target.value)} placeholder="https://…" /></label>
    <label className="f">Note (optional)<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} /></label>
    <div className="row end" style={{ marginTop: 10 }}><span className="sp" /><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || (t.evidence_required && !ev.trim())} onClick={send}>Mark done</button></div>
  </Modal>;
}

function TaskForm({ init, onClose }: { init: Row; onClose: () => void }) {
  const { db, unit, toast } = useData(); const save = useSave();
  const [f, setF] = useState<Row>({ frequency: 'monthly', days_after: 5, deadline_rule: 'days', source: 'submit', evidence_required: false, ...init, measure: init.measure ?? (init.id ? false : true) });
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  if (!db || !unit) return null;
  const people = db.positions.filter(p => p.unit_id === unit && p.holder_name && p.status !== 'Vacant').sort((a, b) => String(a.holder_name).localeCompare(String(b.holder_name)));
  const objs = db.objectives.filter(o => o.unit_id === unit && o.status !== 'Archived' && o.level !== 'individual');
  const k = byId(db.key_results, f.key_result_id);
  async function store() {
    if (!f.title?.trim()) { toast('Give the task a name'); return; }
    const row = { unit_id: unit, title: f.title.trim(), owner_position_id: f.owner_position_id || null, key_result_id: f.key_result_id || null, frequency: f.source === 'week_review' ? 'weekly' : f.source === 'checkins' ? 'monthly' : f.frequency, days_after: Number(f.days_after ?? 5), deadline_rule: f.source === 'week_review' ? 'weekly_cutoff' : f.deadline_rule || 'days', source: f.source, evidence_required: !!f.evidence_required, fiscal_year: FY };
    const ok = await save(async () => {
      const r = f.id ? await sb.from('ontime_tasks').update(row).eq('id', f.id) : await sb.from('ontime_tasks').insert(row);
      if (r.error || !f.measure || !f.key_result_id) return r;
      return await sb.from('key_results').update({ measure: 'ontime' }).eq('id', f.key_result_id);
    }, ['ontime_tasks', 'key_results'], f.id ? 'Task saved' : 'Task added');
    if (ok !== false) onClose();
  }
  async function stop() { if (!confirm('Stop this task? Its history is kept; no new periods are counted.')) return; await save(() => sb.from('ontime_tasks').update({ active: false }).eq('id', f.id), ['ontime_tasks'], 'Task stopped'); onClose(); }
  return <Modal wide title={f.id ? 'Edit on-time task' : 'New on-time task'} onClose={onClose}>
    <div className="g2">
      <label className="f">Task<input value={f.title || ''} onChange={e => set('title', e.target.value)} placeholder="e.g. Monthly performance report" /></label>
      <label className="f">Owner<select value={f.owner_position_id || ''} onChange={e => set('owner_position_id', e.target.value)}><option value="">Choose…</option>{people.map(p => <option key={p.id} value={p.id}>{p.holder_name} — {p.title}</option>)}</select></label>
      <label className="f">How it is counted<select value={f.source} onChange={e => set('source', e.target.value)}>{Object.entries(SOURCE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {f.source === 'submit' && <label className="f">Every<select value={f.frequency} onChange={e => { const v = e.target.value; const r = f.deadline_rule || 'days'; setF({ ...f, frequency: v, deadline_rule: (r === 'weekly_cutoff' && v !== 'weekly') || (r === 'quarter_plan' && v !== 'quarterly') ? 'month_close' : r }); }}><option value="weekly">Week</option><option value="monthly">Month</option><option value="quarterly">Quarter</option></select></label>}
      {f.source !== 'week_review' && <label className="f">Deadline<select value={f.deadline_rule || 'days'} onChange={e => set('deadline_rule', e.target.value)}>{RULES.filter(([v]) => (v !== 'weekly_cutoff' || f.frequency === 'weekly') && (v !== 'quarter_plan' || f.frequency === 'quarterly')).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
      {f.source !== 'week_review' && (f.deadline_rule || 'days') === 'days' && <label className="f">Days after the period ends<NumIn value={f.days_after} onChange={v => set('days_after', v ?? 0)} w={80} /></label>}
      {f.source === 'submit' && <label className="f inline"><input type="checkbox" checked={!!f.evidence_required} onChange={e => set('evidence_required', e.target.checked)} /> Evidence required</label>}
      <label className="f">Key result it measures (optional)<select value={f.key_result_id || ''} onChange={e => set('key_result_id', e.target.value)}><option value="">None</option>{objs.map(o => <optgroup key={o.id} label={o.title}>{db.key_results.filter(x => x.objective_id === o.id && (x.state || 'active') === 'active').map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</optgroup>)}</select></label>
      {k && <label className="f inline"><input type="checkbox" checked={!!f.measure || k.measure === 'ontime'} disabled={k.measure === 'ontime'} onChange={e => set('measure', e.target.checked)} /> Take this key result’s actual from the task (% on time)</label>}
    </div>
    {k && <p className="note">Target: <b>{fmt(ontimeTarget(db, k), 0)}% on time</b> — {k.year_target != null ? 'set on the key result' : titlePct(k.title) != null ? 'taken from its wording' : 'default (no target set on the key result)'}.{titleDays(k.title) != null && ` Its wording gives a deadline of ${titleDays(k.title)} days.`}</p>}
    {f.source !== 'week_review' && f.deadline_rule && f.deadline_rule !== 'days' && <p className="note">Follows the planning calendar ({ruleText({ ...f, source: 'submit' })}). If the calendar changes in Studio → Configuration → Cycle, the deadlines move with it.</p>}
    {f.source === 'week_review' && <p className="note">Counted from the owner’s weekly summary (Record → This week): submitted by the weekly cut-off = on time. Nothing extra to click.</p>}
    {f.source === 'checkins' && <p className="note">Counted from the owner’s key result check-ins: all their checked-in key results updated for the month within {f.days_after ?? 5} days after the month ends = on time.</p>}
    <div className="row end" style={{ marginTop: 10 }}>{f.id && <button className="btn danger" onClick={stop}>Stop task</button>}<span className="sp" /><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" onClick={store}>Save</button></div>
  </Modal>;
}
