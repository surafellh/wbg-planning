import { useMemo, useState } from 'react';
import { HR_VIEW } from '../../lib/supabase';
import { useData, useSave, notifyPositions, managerOf, byId, isVacant, visiblePositionIds, roleName, type Row } from '../../lib/data';
import { personOkrs, hasOkrWork, krState, objScore, activityDue, plannedIn, fmt, pct } from '../../lib/calc';
import { Page, Cmd, Ring, Bar, Empty, PeriodPicker, usePeriod } from '../../lib/ui';
import { KrDrawer } from '../Goals';
import { Link } from 'react-router-dom';
import { sb } from '../../lib/supabase';
import { Pill } from '../../lib/ui';
import { MyRequests, OkrChange, flowOn, useApprover } from './Approvals';

const LV: Record<string, string> = { unit: 'Unit', department: 'Department', division: 'Division', individual: 'Personal' };

/** OKRs by person, uncluttered: objective → key result → activity, for one person or for everyone in the leader's scope. */
export default function MyOkrs() {
  const { db, me, role, unit, view } = useData(); const [p, setP] = usePeriod(); const [who, setWho] = useState<string>(HR_VIEW ? 'all' : 'me'); const [kr, setKr] = useState<string | null>(null); const [chg, setChg] = useState<Row | null>(null); const save = useSave(); const boss = useApprover();
  const lead = !!me && role !== 'employee' && role !== 'none'; const group = ['super_admin', 'group_strategy', 'executive'].includes(role);
  const vis = useMemo(() => db && me ? visiblePositionIds(db, me, role, unit) : new Set<string>(), [db, me, role, unit]);
  if (!db || !me) return null;
  const people = db.positions.filter(x => vis.has(x.id) && !isVacant(x) && (view === 'hr' ? x.unit_id === unit || !group : group ? x.unit_id === unit || x.id === me.id : true))
    .filter(x => hasOkrWork(db, x.id))
    .sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0) || String(a.holder_name || a.title).localeCompare(String(b.holder_name || b.title)));
  const sel = who === 'all' ? people : people.filter(x => x.id === (who === 'me' ? me.id : who));
  const send = async (o: Row) => { if (await save(() => sb.from('objectives').update({ status: 'Submitted', submitted_at: new Date().toISOString() }).eq('id', o.id), ['objectives'], `Sent to ${boss} for approval`)) await notifyPositions(db, [managerOf(db, me)?.id], 'okr', `${me.holder_name} submitted an objective for approval: ${o.text}`, '/inbox'); };
  const Person = ({ pos }: { pos: Row }) => {
    const { objs, krsFor } = personOkrs(db, pos.id);
    return <section className="pil"><div className="pilh">{pos.holder_name || pos.title}<span className="sp" /><small>{pos.title} · {byId(db.org_units, pos.org_unit_id)?.name} · {roleName(pos)}</small></div>
      {!objs.length && <p className="note" style={{ padding: 10 }}>No objectives or key results are linked to this person yet.</p>}
      {objs.map(o => { const ks = krsFor(o);
        return <div className="obj" key={o.id}><div className="objh"><Ring p={objScore(db, o, p)} size={38} />
          <div className="ot">{o.text}<div className="om"><span className="lvl">{LV[o.level] || o.level}</span> · {byId(db.org_units, o.org_unit_id)?.name}{o.owner_position_id !== pos.id && <> · owned by {byId(db.positions, o.owner_position_id)?.holder_name || '—'}</>} · {o.status}</div></div>
            {view !== 'hr' && pos.id === me.id && o.owner_position_id === me.id && flowOn(db, 'okr') && (db.plan_changes.some(c => c.target_id === o.id && c.kind === 'okr_edit' && c.status === 'Pending') ? <Pill tone="info">change waiting</Pill> : <button className="btn sm" onClick={() => setChg(o)}>Change…</button>)}
            {view !== 'hr' && pos.id === me.id && o.owner_position_id === me.id && flowOn(db, 'okr') && ['Draft', 'Returned'].includes(o.status) && <button className="btn sm pri" onClick={() => send(o)}>Send for approval</button>}</div>{o.status === 'Returned' && o.review_note && <p className="mini" style={{ color: 'var(--bad)' }}>Returned: {o.review_note}</p>}
          {ks.map(k => { const s = krState(db, k, p); const acts = db.activity_plan_lines.filter(a => a.key_result_id === k.id && a.owner_position_id === pos.id && !a._hidden && vis.has(a.owner_position_id));
            return <div key={k.id} style={{ marginLeft: 18, marginTop: 6 }}>
              <div className="kr" role="button" tabIndex={0} onClick={() => setKr(k.id)} onKeyDown={e => { if (e.key === 'Enter') setKr(k.id); }}><span>◎</span><span>{k.title}{k.weight != null && <span className="note"> · {fmt(Number(k.weight))}% of the objective</span>}</span><span className="hide-s"><Bar p={s.progress} /></span><span className="w">{pct(s.progress)}</span></div>
              {acts.sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(a => { const r = activityDue(a, { ...p, who: pos.id });
                return <div key={a.id} className="krline" style={{ marginLeft: 22, display: 'flex', gap: 10, alignItems: 'center', padding: '3px 0' }}><span style={{ flex: 1 }}>✓ {a.name}<span className="note"> · {a.uom || ''}{a.uom ? ' · ' : ''}{a.target_logic}</span></span>
                  <span className="note hide-s">{r.plan != null ? `${fmt(r.actual ?? 0, 1)} / ${fmt(r.plan, 1)}` : plannedIn(a, p) ? 'not due yet' : 'nothing planned'}</span><span className="hide-s" style={{ width: 90 }}><Bar p={r.pct == null ? null : Math.min(r.pct, 1)} /></span><span className="w">{r.pct == null ? '—' : pct(Math.min(r.pct, 1))}</span></div>; })}
              {!acts.length && <div className="note" style={{ marginLeft: 22 }}>{k.measure === 'rollup' ? 'Combined from the key results below it.' : 'No activities yet.'}</div>}
            </div>; })}
          {!ks.length && <p className="note" style={{ marginLeft: 18 }}>No key results for this person under this objective.</p>}
        </div>; })}
    </section>;
  };
  return <Page title={lead ? 'OKRs by person' : 'My OKRs'} desc="Each objective with its key results, and each key result with its activities, in one view."
    help={<>{flowOn(db, 'okr') && <p><b>To change an objective</b> during the year press Change: new targets by quarter, wording, weights, stopping or adding a key result, with the reason. {boss} approves it; past quarters stay as they were.</p>}<p>Objective → key results → activities. Click a key result to open its detail. The bars show progress for the period you pick.</p>{lead && <p>Pick a person to see only theirs, or "Everyone" to list them all. {group ? 'Choose the unit at the top first.' : 'You see the people in your department or unit.'}</p>}</>}>
    <Cmd right={<>{lead && <select value={who} onChange={e => setWho(e.target.value)}>{view !== 'hr' && <option value="me">Me</option>}<option value="all">Everyone ({people.length})</option>{people.filter(x => x.id !== me.id).map(x => <option key={x.id} value={x.id}>{x.holder_name || x.title}</option>)}</select>}<PeriodPicker value={p} onChange={setP} />{view !== 'hr' && flowOn(db, 'okr') && <Link className="btn pri" to="/goals/new">+ Objective</Link>}</>} />
    {who === 'me' && flowOn(db, 'okr') && <MyRequests />}
    {!sel.length ? <Empty>{who === 'me' ? 'No objectives, key results or activities are linked to you yet.' : 'Nobody to show.'}</Empty> : sel.map(x => <Person key={x.id} pos={x} />)}
    {chg && <OkrChange o={chg} onClose={() => setChg(null)} />}
    {kr && <KrDrawer id={kr} p={p} onClose={() => setKr(null)} />}
  </Page>;
}
