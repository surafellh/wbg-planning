import { Fragment, useMemo, useState } from 'react';
import { useData, byId, type Row } from '../../lib/data';
import { MONTHS, curMonth, fmt, pct, activityProgress, activitiesScore } from '../../lib/calc';
import { Page, Seg, Pill, Bar, Tile, Empty } from '../../lib/ui';
import { teamOf } from '../Work';

const tone = (p: number | null) => p == null ? 'none' : p >= 0.9 ? 'good' : p >= 0.6 ? 'warn' : 'bad';

/** Annual activities (from the ERP operating plans) with their monthly plan and actual. Each person sees the activities they own:
 *  named in the operating plan, otherwise the owner of the key result the activity serves. Leaders can switch to their team. */
export function ActivityProgress() {
  const { db, me, role } = useData();
  const lead = !!me && role !== 'employee';
  const [scope, setScope] = useState<'me' | 'team'>('me');
  const [m, setM] = useState<number>(() => curMonth());
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const people = useMemo(() => !db || !me ? [] : scope === 'me' ? [me] : teamOf(db, me, ['unit_head', 'planning_head', 'super_admin', 'group_strategy', 'executive'].includes(role)), [db, me, scope, role]);
  if (!db) return null;
  if (!me) return <Page title="Activity progress"><Empty>Your sign-in is not linked to a position yet.</Empty></Page>;
  const ids = new Set(people.map(p => p.id));
  // left out: activities of people excluded from OKR measurement, and of key results whose objective is archived
  const hidden = (a: Row) => { const o = byId(db.objectives, byId(db.key_results, a.key_result_id)?.objective_id); return !!byId(db.positions, a.owner_position_id)?.okr_excluded || o?.status === 'Archived'; };
  const acts = db.activity_plan_lines.filter(a => a.erp_activity_id != null && ids.has(a.owner_position_id) && !hidden(a) && (!q || String(a.name).toLowerCase().includes(q.toLowerCase())));
  // group: objective → key result → activities
  const groups = new Map<string, { k: Row | undefined; o: Row | undefined; rows: Row[] }>();
  acts.forEach(a => { const k = byId(db.key_results, a.key_result_id); const o = k && byId(db.objectives, k.objective_id); const g = k?.id || 'none';
    (groups.get(g) || groups.set(g, { k, o, rows: [] }).get(g)!).rows.push(a); });
  const list = [...groups.values()].sort((a, b) => String(a.o?.text || '~').localeCompare(String(b.o?.text || '~')) || (a.k?.sort || 0) - (b.k?.sort || 0));
  const due = acts.filter(a => activityProgress(a, m).pct != null);
  const reported = acts.filter(a => activityProgress(a, m).reported);
  const score = activitiesScore(acts, m);
  const owner = (id: string) => byId(db.positions, id)?.holder_name || '—';
  const cols = scope === 'team' ? 7 : 6;
  return <Page title="Activity progress" desc="Your annual activities from the operating plan: what was planned up to the month you pick, and what was achieved."
    help={<><p><b>Whose activities?</b> An activity belongs to the person named on it in the operating plan. When no one is named, it belongs to the owner of the key result it serves.</p>
      <p><b>Achievement</b> follows the activity's method in the plan: <i>sum</i> = total achieved ÷ total planned so far; <i>average</i> = average achieved ÷ average planned over the planned months; <i>last</i> = latest achieved ÷ latest planned. A planned month with nothing recorded counts as zero.</p>
      <p><b>Overall</b> = the average of the activities that were due, each capped at 100%.</p>
      <p>Figures come from the ERP export loaded by Group Strategy; they refresh each time a new export is loaded.</p></>}>
    <div className="cmdbar">
      {lead && <Seg value={scope} options={[['me', 'Mine'], ['team', 'My team']]} onChange={setScope} />}
      <label className="mini">Up to <select value={m} onChange={e => setM(Number(e.target.value))}>{MONTHS.map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select></label>
      <input placeholder="Search activities" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 220 }} />
    </div>
    <div className="g4" style={{ margin: '12px 0' }}>
      <Tile v={pct(score)} label="Overall achievement" tone={tone(score)} sub={`${due.length} activities due up to ${MONTHS[m - 1]}`} />
      <Tile v={acts.length} label="Activities" sub={scope === 'team' ? `${new Set(acts.map(a => a.owner_position_id)).size} people` : undefined} />
      <Tile v={reported.length} label="With progress recorded" sub={acts.length ? pct(reported.length / acts.length) : undefined} />
      <Tile v={due.filter(a => (activityProgress(a, m).pct ?? 0) < 0.6).length} label="Behind (below 60%)" tone="bad" />
    </div>
    {!acts.length ? <Empty>No activities {scope === 'me' ? 'are assigned to you' : 'for your team'} in the operating plans yet. If this looks wrong, ask Group Strategy to check the name on your activities in the ERP.</Empty> :
    <div className="tw"><table className="t"><thead><tr><th>Activity</th>{scope === 'team' && <th>Owner</th>}<th>Unit of measure</th><th>Method</th><th className="n">Planned</th><th className="n">Achieved</th><th style={{ width: 160 }}>Achievement</th></tr></thead>
      <tbody>{list.map(g => <Fragment key={g.k?.id || 'none'}>
        <tr className="g"><td colSpan={cols}><b>{g.k ? g.k.title : 'Not linked to a key result'}</b>{g.o && <div className="mini">{g.o.text}</div>}
          {g.rows.length > 1 && <span className="mini"> · {pct(activitiesScore(g.rows, m))} across {g.rows.length} activities</span>}</td></tr>
        {g.rows.sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(a => { const p = activityProgress(a, m); const isOpen = open === a.id;
          return <Fragment key={a.id}><tr onClick={() => setOpen(isOpen ? null : a.id)} style={{ cursor: 'pointer' }}>
            <td className="ind">{a.name}<div className="mini">{a.plan_name}{a.annual_target != null && ` · annual target ${fmt(Number(a.annual_target), 2)}`}</div></td>
            {scope === 'team' && <td>{owner(a.owner_position_id)}</td>}
            <td>{a.uom || '—'}</td><td>{a.target_logic}</td>
            <td className="n">{fmt(p.plan, 2)}</td><td className="n">{fmt(p.actual, 2)}</td>
            <td>{p.pct == null ? <Pill>Not due yet</Pill> : <><Bar p={Math.min(p.pct, 1)} tone={tone(p.pct)} /> <span className="mini">{pct(p.pct)}</span></>}{!p.reported && p.pct != null && <span className="mini"> · nothing recorded</span>}</td></tr>
            {isOpen && <tr><td colSpan={cols}><div className="tw"><table className="t"><thead><tr><th></th>{MONTHS.map((x, i) => <th key={x} className="n" style={i + 1 === m ? { textDecoration: 'underline' } : undefined}>{x}</th>)}</tr></thead>
              <tbody><tr><td>Planned</td>{MONTHS.map((x, i) => <td key={x} className="n">{fmt(Number((a.monthly || [])[i]) || 0, 2)}</td>)}</tr>
                <tr><td>Achieved</td>{MONTHS.map((x, i) => { const v = (a.actual_monthly || [])[i]; return <td key={x} className="n">{v == null ? '—' : fmt(Number(v), 2)}</td>; })}</tr></tbody></table></div></td></tr>}
          </Fragment>; })}
      </Fragment>)}</tbody></table></div>}
  </Page>;
}
