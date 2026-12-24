import { Fragment, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData, useSave, useWindows, byId, visiblePositionIds, type Row } from '../../lib/data';
import { sb } from '../../lib/supabase';
import { MONTHS, CAL, curMonth, fmt, pct, activityIn, activityDue, activityProgress, dueMonths, isPlanActivity, monthState, ownerAt, ownersOf, avg, type Period } from '../../lib/calc';
import { Page, Seg, Pill, Bar, Tile, Empty, UnitPicker } from '../../lib/ui';
import { ActivityEvidence, ActivityNote } from '../../lib/files';
import { PlanExcel } from '../studio/PlanExcel';
import { ChangeHistory, MyRequests, ResultPill, flowOn, resultState, useApprover } from './Approvals';
import { ActivityModal } from '../studio/ActivityPlan';

const tone = (p: number | null) => p == null ? 'none' : p >= 0.9 ? 'good' : p >= 0.6 ? 'warn' : 'bad';
const range = (m: number) => Array.from({ length: m }, (_, i) => i + 1);

/** Annual activities (operating plans from the ERP or entered in Studio) with their monthly plan and achievement. Each person sees
 *  the activities they own: named on the activity, otherwise the owner of the key result it serves. Leaders can switch to their team.
 *  The owner (or a planner of the unit) records what was achieved each month. */
export function ActivityProgress() {
  const { db, me, role, can, unit } = useData(); const save = useSave(); const W = useWindows(); const [sp, setSp] = useSearchParams();
  const vis = useMemo(() => db && me ? visiblePositionIds(db, me, role, unit) : new Set<string>(), [db, me, role, unit]);
  const lead = !!me && vis.size > 1;
  const [scope, setScope] = useState<'me' | 'team'>(sp.get('scope') === 'team' ? 'team' : 'me');
  const [view, setView] = useState<'month' | 'ytd'>('month');
  const [m, setM] = useState<number>(() => Number(sp.get('m')) || curMonth());
  const [open, setOpen] = useState<string | null>(null);
  const who = useApprover(); const [q, setQ] = useState(''); const [edit, setEdit] = useState<Row | null>(null); const [xl, setXl] = useState(false); const adding = sp.get('add') === '1';
  const people = useMemo(() => !db || !me ? [] : scope === 'me' || !lead ? [me] : db.positions.filter(p => vis.has(p.id) && p.holder_name), [db, me, scope, lead, vis]);
  if (!db) return null;
  if (!me) return <Page title="Activities"><Empty>Your sign-in is not linked to a position yet.</Empty></Page>;
  const ids = new Set(people.map(p => p.id));
  const months = view === 'month' ? [m] : range(m);
  // left out: activities of people excluded from OKR measurement, and of key results whose objective is archived
  const hidden = (a: Row) => { const o = byId(db.objectives, byId(db.key_results, a.key_result_id)?.objective_id); return !!byId(db.positions, a.owner_position_id)?.okr_excluded || o?.status === 'Archived'; };
  const mine = db.activity_plan_lines.filter(a => isPlanActivity(a) && ownersOf(a).some(x => ids.has(x)) && !hidden(a) && (!q || String(a.name).toLowerCase().includes(q.toLowerCase())));
  // a month shows only what was planned or recorded that month; year to date shows everything planned up to it
  const acts = view === 'month' ? mine.filter(a => Number((a.monthly || [])[m - 1]) > 0 || Number((a.actual_monthly || [])[m - 1]) > 0) : mine.filter(a => activityProgress(a, m).pct != null || (a.actual_monthly || []).slice(0, m).some((v: any) => Number(v) > 0));
  const res = (a: Row) => activityIn(a, months);
  // the headline follows the same rule as every score: only months that count
  const per: Period = view === 'month' ? { t: 'M', n: m } : { t: 'Y', n: 1, ms: months }; const st = monthState(m);
  const blank = { unit_id: me.unit_id, target_logic: 'average', monthly: Array(12).fill(null), owner_position_id: me.id };
  const canRecord = (a: Row, month = m) => ownerAt(a, month) === me.id || can('editPlan');
  // a result waiting for approval shows what was typed, also when it only counts once approved
  const chain = flowOn(db, 'results'); const shown = (a: Row, month: number) => { const c = chain ? resultState(db, a.id, month) : undefined; return c?.status === 'Pending' && c.after?.held ? c.after.v : (a.actual_monthly || [])[month - 1]; };
  const record = (a: Row, month: number, v: number | null) => save(() => sb.rpc('record_activity_actual', { aid: a.id, m: month, v }), ['activity_plan_lines', 'plan_changes'], chain && ownerAt(a, month) === me!.id ? `${MONTHS[month - 1]} sent to ${who} for approval` : `Achievement for ${MONTHS[month - 1]} saved`);
  // group: key result → activities
  const groups = new Map<string, { k: Row | undefined; o: Row | undefined; rows: Row[] }>();
  acts.forEach(a => { const k = byId(db.key_results, a.key_result_id); const o = k && byId(db.objectives, k.objective_id); const g = k?.id || 'none';
    (groups.get(g) || groups.set(g, { k, o, rows: [] }).get(g)!).rows.push(a); });
  const list = [...groups.values()].sort((a, b) => String(a.o?.text || '~').localeCompare(String(b.o?.text || '~')) || (a.k?.sort || 0) - (b.k?.sort || 0));
  const scoreOf = (rows: Row[]) => { const v = rows.map(a => res(a).pct).filter(x => x != null) as number[]; return v.length ? v.reduce((s, x) => s + Math.min(x, 1), 0) / v.length : null; };
  const due = acts.filter(a => dueMonths(a, per).length > 0 && activityDue(a, per).pct != null);
  const reported = acts.filter(a => res(a).reported);
  const score = avg(due.map(a => Math.min(1, activityDue(a, per).pct!)));
  const weekly = new Map<string, Row[]>(); (W.on('fn.weekly') ? db.tracker_task_links || [] : []).forEach((t: Row) => { if (t.activity_line_id && (t.state === 'confirmed' || t.state === 'suggested')) (weekly.get(t.activity_line_id) || weekly.set(t.activity_line_id, []).get(t.activity_line_id)!).push(t); });
  const owner = (id: string) => byId(db.positions, id)?.holder_name || '—';
  const cols = scope === 'team' && lead ? 7 : 6;
  const future = m > curMonth();
  const when = view === 'month' ? MONTHS[m - 1] : `Jul–${MONTHS[m - 1]}`;
  return <Page title="Activities" desc="What you planned for each month and what you achieved. This is what your result, and your department's, are made from."
    actions={W.on('fn.add_activity') ? <><button className="btn" onClick={() => setXl(true)}>Excel template</button><button className="btn pri" onClick={() => setEdit(blank)}>+ Activity</button></> : undefined}
    help={<><p><b>This month</b> lists only the activities planned (or recorded) in the month you pick, with that month's plan and achievement. <b>Year to date</b> adds up everything planned from July to that month, so an activity planned only in July still appears in September with its July result.</p>
      <p><b>Recording achievement:</b> open an activity (click its row) and type what was achieved in the month, or use the box in the <i>Achieved</i> column in the month view. The owner of the activity and the unit's planners can record it. A month that has not started cannot be recorded.</p>
      <p><b>Who can see what:</b> team members see only their own activities. Department and division heads see their own organisation and everything below it. Unit heads and planning heads see their whole unit. Group Strategy, system admin and top management can pick any unit. Nobody sees another unit.</p>
      <p><b>Whose activities?</b> An activity belongs to the person named on it in the operating plan; when no one is named, to the owner of the key result it serves.</p>
      <p><b>Achievement</b> follows the activity's method: <i>sum</i> = total achieved ÷ total planned; <i>average</i> = average achieved ÷ average planned over the planned months; <i>last</i> = latest achieved ÷ latest planned. A month counts once it ends and its result is recorded; if nothing is recorded it counts as zero {CAL.monthClose} days after the month ends. The month still running does not count yet. The key result the activity serves takes the average achievement of its activities.</p>
      {chain && <p><b>Approval:</b> what you record goes to {who}. It shows as <i>Waiting</i> until they approve it. If they return it you see why, and you record it again. To change a planned activity, open it and choose <b>Change this plan</b>: give the reason and the quarter it starts from. Past months stay as they were.</p>}<p><b>+ Activity</b> adds something to your own plan: what you will do and how much each month. Link it to a key result so it also counts for your department.</p><p>Activities come from the ERP export and from + Activity. A new ERP export keeps the achievement recorded here for months the ERP has nothing for.</p></>}>
    <div className="cmdbar">
      {can('seeGroup') && scope === 'team' && <UnitPicker />}
      {lead && <Seg value={scope} options={[['me', 'Mine'], ['team', 'My team']]} onChange={setScope} />}
      <Seg value={view} options={[['month', 'This month'], ['ytd', 'Year to date']]} onChange={setView} />
      <label className="mini">{view === 'month' ? 'Month' : 'Up to'} <select value={m} onChange={e => setM(Number(e.target.value))}>{MONTHS.map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select></label>
      <input placeholder="Search activities" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 220 }} />
    </div>
    {view === 'month' && st !== 'closed' && acts.length > 0 && <div className="banner" style={{ marginTop: 10 }}>{st === 'running' ? `${MONTHS[m - 1]} is still running: record what you have so far. It counts in your quarter once the month ends.` : st === 'closing' ? `${MONTHS[m - 1]} has ended: record its results now. Anything still empty counts as zero ${CAL.monthClose} days after the month ended.` : `${MONTHS[m - 1]} has not started.`}</div>}
    <div className="g4" style={{ margin: '12px 0' }}>
      <Tile v={pct(score)} label="Achievement" tone={tone(score)} sub={`${due.length} activities due · ${when}`} />
      <Tile v={acts.length} label="Activities" sub={scope === 'team' ? `${new Set(acts.map(a => a.owner_position_id)).size} people` : undefined} />
      <Tile v={reported.length} label="With achievement recorded" sub={acts.length ? pct(reported.length / acts.length) : undefined} />
      <Tile v={due.filter(a => (activityDue(a, per).pct ?? 0) < 0.6).length} label="Behind (below 60%)" tone="bad" />
    </div>
    {(chain || flowOn(db, 'plan')) && scope === 'me' && <MyRequests onAgain={c => setEdit({ ...(byId(db.activity_plan_lines, c.target_id) || {}), ...c.after, id: c.kind === 'activity_edit' ? c.target_id : undefined, unit_id: c.unit_id, owner_position_id: c.position_id, _again: c })} />}
    {!acts.length ? <Empty>{mine.length ? <>{`Nothing planned ${view === 'month' ? 'in ' + MONTHS[m - 1] : 'up to ' + MONTHS[m - 1]}. ${scope === 'me' ? 'You have' : 'There are'} ${mine.length} ${mine.length === 1 ? 'activity' : 'activities'} in other months:`}<div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>{MONTHS.map((x, i) => { const n = mine.filter(a => Number((a.monthly || [])[i]) > 0).length; return n ? <button key={x} className="btn sm" onClick={() => setM(i + 1)}>{x} · {n}</button> : null; })}</div></> : `No activities ${scope === 'me' ? 'are assigned to you' : 'for your team'} yet. ${W.on('fn.add_activity') && scope === 'me' ? 'Use + Activity to add what you will do, or fill in the Excel template: your key results are already in it.' : ''}`}</Empty> :
    <div className="tw"><table className="t"><thead><tr><th>Activity</th>{scope === 'team' && <th>Owner</th>}<th>Unit of measure</th><th>Method</th><th className="n">Planned</th><th className="n">Achieved</th><th style={{ width: 160 }}>Achievement</th></tr></thead>
      <tbody>{list.map(g => <Fragment key={g.k?.id || 'none'}>
        <tr className="g"><td colSpan={cols}><b>{g.k ? g.k.title : 'Not linked to a key result'}</b>{g.o && <div className="mini">{g.o.text}</div>}
          {g.rows.length > 1 && <span className="mini"> · {pct(scoreOf(g.rows))} across {g.rows.length} activities</span>}</td></tr>
        {g.rows.sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(a => { const p = res(a); const isOpen = open === a.id; const rec = canRecord(a) && !future;
          return <Fragment key={a.id}><tr onClick={() => setOpen(isOpen ? null : a.id)} style={{ cursor: 'pointer' }}>
            <td className="ind">{a.name}<div className="mini">{a.plan_name}{a.annual_target != null && ` · annual target ${fmt(Number(a.annual_target), 2)}`}{a.source === 'app' && ' · entered in Studio'}{(weekly.get(a.id) || []).length > 0 && ` · ${(weekly.get(a.id) || []).length} weekly tasks`}</div></td>
            {scope === 'team' && <td>{owner(a.owner_position_id)}</td>}
            <td>{a.uom || '—'}</td><td>{a.target_logic}</td>
            <td className="n">{fmt(p.plan, 2)}</td>
            <td className="n" onClick={e => view === 'month' && rec && e.stopPropagation()}>{view === 'month' && rec
              ? <><ActualIn value={shown(a, m)} onSave={v => record(a, m, v)} /> {chain && <ResultPill c={resultState(db, a.id, m)} />} {W.on('fn.evidence') && <ActivityEvidence activity={a} month={m} planned={Number((a.monthly || [])[m - 1]) > 0} canEdit={rec} />} {W.on('fn.notes') && <ActivityNote activity={a} month={m} canEdit={rec} />}</>
              : <>{fmt(p.actual, 2)}{view === 'month' && chain && <> <ResultPill c={resultState(db, a.id, m)} /></>}</>}</td>
            <td>{p.pct == null ? <Pill>Not due</Pill> : <><Bar p={Math.min(p.pct, 1)} tone={tone(p.pct)} /> <span className="mini">{pct(p.pct)}</span></>}{!p.reported && p.pct != null && <span className="mini"> · nothing recorded</span>}</td></tr>
            {isOpen && <tr><td colSpan={cols}><div className="tw"><table className="t"><thead><tr><th></th>{MONTHS.map((x, i) => <th key={x} className="n" style={i + 1 === m ? { textDecoration: 'underline' } : undefined}>{x}</th>)}</tr></thead>
              <tbody><tr><td>Planned</td>{MONTHS.map((x, i) => <td key={x} className="n">{fmt(Number((a.monthly || [])[i]) || 0, 2)}</td>)}</tr>
                <tr><td>Achieved</td>{MONTHS.map((x, i) => { const v = (a.actual_monthly || [])[i];
                  return <td key={x} className="n">{canRecord(a, i + 1) && i + 1 <= curMonth() ? <><ActualIn value={shown(a, i + 1)} onSave={nv => record(a, i + 1, nv)} />{chain && <ResultPill c={resultState(db, a.id, i + 1)} />}</> : v == null ? '—' : fmt(Number(v), 2)}</td>; })}</tr>
                {W.on('fn.notes') && <tr><td>What was done</td>{MONTHS.map((x, i) => <td key={x} className="n"><ActivityNote activity={a} month={i + 1} canEdit={canRecord(a, i + 1) && i + 1 <= curMonth()} /></td>)}</tr>}
                {W.on('fn.evidence') && <tr><td>Evidence</td>{MONTHS.map((x, i) => <td key={x} className="n"><ActivityEvidence activity={a} month={i + 1} planned={Number((a.monthly || [])[i]) > 0} canEdit={canRecord(a, i + 1) && i + 1 <= curMonth()} /></td>)}</tr>}</tbody></table></div>
              {W.on('fn.add_activity') && (a.owner_position_id === me.id || can('editPlan')) && <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setEdit(a)}>{chain && a.owner_position_id === me.id ? 'Change this plan' : 'Edit the plan'}</button>}
              <ChangeHistory id={a.id} />
              {(weekly.get(a.id) || []).length > 0 && <div style={{ marginTop: 10 }}><b>Weekly work behind this activity</b> <span className="mini">from the weekly tracker · evidence only, it does not change the score</span>
                <div className="tw"><table className="t"><thead><tr><th>Task</th><th>Owner</th><th>Status</th><th className="n">Done</th><th>Last week</th><th /></tr></thead>
                  <tbody>{(weekly.get(a.id) || []).sort((x, y) => String(y.last_week || '').localeCompare(String(x.last_week || ''))).map(t => <tr key={t.id}><td>{t.title}<div className="mini">{t.tracker_ref}</div></td><td className="mini">{t.owner_name || '—'}</td><td className="mini">{t.status || '—'}</td><td className="n mini">{t.pct != null ? `${Math.round(Number(t.pct))}%` : '—'}</td><td className="mini">{t.last_week || '—'}</td><td>{t.state === 'confirmed' ? <Pill tone="good">linked</Pill> : <Pill>suggested</Pill>}</td></tr>)}</tbody></table></div></div>}
              {canRecord(a) && <div className="mini">Type the achievement for a month and press Enter or leave the box. Months that have not started yet cannot be recorded. <b>Evidence:</b> add one file (max 5 MB) for each planned month; to replace it, remove it and add another.</div>}</td></tr>}
          </Fragment>; })}
      </Fragment>)}</tbody></table></div>}
    {xl && <PlanExcel onClose={() => setXl(false)} />}
    {(edit || (adding && W.on('fn.add_activity'))) && <ActivityModal init={edit || blank} onClose={() => { setEdit(null); if (adding) setSp({}, { replace: true }); }} />}
  </Page>;
}

/** A small box for one month's achievement: saves when changed (Enter or leaving the box); empty clears it. */
function ActualIn({ value, onSave }: { value: any; onSave: (v: number | null) => void }) {
  const init = value == null ? '' : String(Number(value));
  const [v, setV] = useState(init); const [was, setWas] = useState(init);
  if (init !== was) { setWas(init); setV(init); }
  const commit = () => { const t = v.trim(); if (t === init) return; if (t !== '' && isNaN(Number(t))) { setV(init); return; } onSave(t === '' ? null : Number(t)); };
  return <input type="text" inputMode="decimal" value={v} onChange={e => setV(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    onClick={e => e.stopPropagation()} style={{ width: 64, textAlign: 'right' }} aria-label="Achieved" />;
}
