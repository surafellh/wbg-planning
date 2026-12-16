import { useMemo, useState } from 'react';
import { useData, byId, isVacant, visiblePositionIds, ROLE_NAME, type Row } from '../../lib/data';
import { personalOnly, krsOf, krState, objScore, activityIn, periodMonths, liveObj, fmt, pct } from '../../lib/calc';
import { Page, Cmd, Ring, Bar, Empty, PeriodPicker, usePeriod, UnitPicker } from '../../lib/ui';
import { KrDrawer } from '../Goals';

const LV: Record<string, string> = { unit: 'Unit', department: 'Department', division: 'Division', individual: 'Personal' };

/** OKRs by person, uncluttered: objective → key result → activity, for one person or for everyone in the leader's scope. */
export default function MyOkrs() {
  const { db, me, role, unit } = useData(); const [p, setP] = usePeriod(); const [who, setWho] = useState<string>('me'); const [kr, setKr] = useState<string | null>(null);
  const lead = !!me && role !== 'employee' && role !== 'none'; const group = ['super_admin', 'group_strategy', 'executive'].includes(role);
  const vis = useMemo(() => db && me ? visiblePositionIds(db, me, role, unit) : new Set<string>(), [db, me, role, unit]);
  if (!db || !me) return null;
  const months = periodMonths(p);
  const people = db.positions.filter(x => vis.has(x.id) && !isVacant(x) && (group ? x.unit_id === unit || x.id === me.id : true))
    .filter(x => db.objectives.some(o => liveObj(o) && o.owner_position_id === x.id) || db.key_results.some(k => !k.retired_at && k.owner_position_id === x.id) || db.activity_plan_lines.some(a => a.owner_position_id === x.id && !a._hidden))
    .sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0) || String(a.holder_name || a.title).localeCompare(String(b.holder_name || b.title)));
  const sel = who === 'all' ? people : people.filter(x => x.id === (who === 'me' ? me.id : who));
  const Person = ({ pos }: { pos: Row }) => {
    const mineObjs = db.objectives.filter(o => liveObj(o) && o.owner_position_id === pos.id);
    const krOwned = db.key_results.filter(k => !k.retired_at && (k.state || 'active') === 'active' && k.owner_position_id === pos.id);
    const objIds = new Set<string>([...mineObjs.map(o => o.id), ...krOwned.map(k => k.objective_id)]);
    const objs = personalOnly([...objIds].map(id => byId(db.objectives, id)).filter((o): o is Row => !!o && liveObj(o))).sort((a, b) => ['unit', 'department', 'division', 'individual'].indexOf(a.level) - ['unit', 'department', 'division', 'individual'].indexOf(b.level) || String(a.text).localeCompare(b.text));
    return <section className="pil"><div className="pilh">{pos.holder_name || pos.title}<span className="sp" /><small>{pos.title} · {byId(db.org_units, pos.org_unit_id)?.name} · {ROLE_NAME[pos.role as keyof typeof ROLE_NAME]}</small></div>
      {!objs.length && <p className="note" style={{ padding: 10 }}>No objectives or key results are linked to this person yet.</p>}
      {objs.map(o => { const ks = krsOf(db, o.id).filter(k => k.owner_position_id === pos.id || (o.owner_position_id === pos.id && !k.owner_position_id));
        return <div className="obj" key={o.id}><div className="objh"><Ring p={objScore(db, o, p)} size={38} />
          <div className="ot">{o.text}<div className="om"><span className="lvl">{LV[o.level] || o.level}</span> · {byId(db.org_units, o.org_unit_id)?.name}{o.owner_position_id !== pos.id && <> · owned by {byId(db.positions, o.owner_position_id)?.holder_name || '—'}</>} · {o.status}</div></div></div>
          {ks.map(k => { const s = krState(db, k, p); const acts = db.activity_plan_lines.filter(a => a.key_result_id === k.id && a.owner_position_id === pos.id && !a._hidden && vis.has(a.owner_position_id));
            return <div key={k.id} style={{ marginLeft: 18, marginTop: 6 }}>
              <div className="kr" role="button" tabIndex={0} onClick={() => setKr(k.id)} onKeyDown={e => { if (e.key === 'Enter') setKr(k.id); }}><span>◎</span><span>{k.title}{k.weight != null && <span className="note"> · {fmt(Number(k.weight))}% of the objective</span>}</span><span className="hide-s"><Bar p={s.progress} /></span><span className="w">{pct(s.progress)}</span></div>
              {acts.sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(a => { const r = activityIn(a, months);
                return <div key={a.id} className="krline" style={{ marginLeft: 22, display: 'flex', gap: 10, alignItems: 'center', padding: '3px 0' }}><span style={{ flex: 1 }}>✓ {a.name}<span className="note"> · {a.uom || ''}{a.uom ? ' · ' : ''}{a.target_logic}</span></span>
                  <span className="note hide-s">{r.plan != null ? `${fmt(r.actual ?? 0, 1)} / ${fmt(r.plan, 1)}` : 'nothing planned'}</span><span className="hide-s" style={{ width: 90 }}><Bar p={r.pct == null ? null : Math.min(r.pct, 1)} /></span><span className="w">{r.pct == null ? '—' : pct(Math.min(r.pct, 1))}</span></div>; })}
              {!acts.length && <div className="note" style={{ marginLeft: 22 }}>{k.measure === 'rollup' ? 'Combined from the key results below it.' : 'No activities yet.'}</div>}
            </div>; })}
          {!ks.length && <p className="note" style={{ marginLeft: 18 }}>No key results for this person under this objective.</p>}
        </div>; })}
    </section>;
  };
  return <Page title={lead ? 'OKRs by person' : 'My OKRs'} desc="Each objective with its key results, and each key result with its activities, in one view."
    help={<><p>Objective → key results → activities. Click a key result to open its detail. The bars show progress for the period you pick.</p>{lead && <p>Pick a person to see only theirs, or "Everyone" to list them all. {group ? 'Choose the unit at the top first.' : 'You see the people in your department or unit.'}</p>}</>}>
    <Cmd right={<>{group && <UnitPicker />}{lead && <select value={who} onChange={e => setWho(e.target.value)}><option value="me">Me</option><option value="all">Everyone ({people.length})</option>{people.filter(x => x.id !== me.id).map(x => <option key={x.id} value={x.id}>{x.holder_name || x.title}</option>)}</select>}<PeriodPicker value={p} onChange={setP} /></>} />
    {!sel.length ? <Empty>{who === 'me' ? 'No objectives, key results or activities are linked to you yet.' : 'Nobody to show.'}</Empty> : sel.map(x => <Person key={x.id} pos={x} />)}
    {kr && <KrDrawer id={kr} p={p} onClose={() => setKr(null)} />}
  </Page>;
}
