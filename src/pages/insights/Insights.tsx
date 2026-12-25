/* INSIGHTS WINDOW — the full picture for leaders: overview, alignment / cascade, who is doing what. */
import { useState } from 'react';
import { useData, useTerms, byId, posName, visiblePositionIds, type DB, type Row } from '../../lib/data';
import { personOkrs, liveObj, objScore, objState, krsOf, krState, orgScore, subtreeIds, periodLabel, periodMonths, pct, curMonth, MONTHS, weekStart, ymd, delivScore, avg, personResult, type Period } from '../../lib/calc';
import { Page, Cmd, UnitPicker, Ring, Bar, Pill, PeriodPicker, usePeriod, Drawer, StatePill, Seg, StatusStack, Empty , ViewTabs } from '../../lib/ui';
import { unitGoalsTree, goalScore, pillarScore, statusCounts, unitKrs, KrDrawer } from '../Goals';
import { GroupBoard, Operational, Financial } from '../Home';
import { PersonDrawer } from '../Performance';
import { Thread } from '../../lib/social';

export function Overview() {
  const { db, unit, can, units, scopeUnits, scopeLabel, allUnits, line } = useData(); const [p, setP] = usePeriod(); if (!db || !unit) return null; const u = byId(db.org_units, unit)!; const all = can('seeGroup') && allUnits;
  return <Page title="Overview" desc={all ? `${scopeLabel}: operational and financial performance.` : `${u.name}: operational and financial performance.`} help={<>
    <h3>OKR score</h3><p>The average score of a unit's own objectives for the period chosen. Each objective's score is the weighted progress of its key results against the period target, blended (by its "own share") with the weighted score of the department and division objectives below it. So the unit score reflects the whole cascade, organisation first.</p>
    <h3>Key results</h3><p>All organisation key results — unit, department and division — with their status judged on pace: early in a quarter, less is expected. "Updated" shows how many check-in key results were updated in the last 30 days.</p>
    <h3>Financial performance</h3><p>Pick one unit, all combined, or compare units; months or quarters; and the metric (revenue, gross profit, margin, opex, EBITDA, operating profit, net income, cash). Plan comes from the annual plan; actuals from Finance; cash actuals from the weekly tracker's bank positions.</p></>}>
    <div className="cmdbar"><UnitPicker allowAll /><span className="sp" /><PeriodPicker value={p} onChange={setP} /></div>
    {all && <GroupBoard db={db} p={p} />}
    {!all && <Operational db={db} unit={unit} p={p} />}
    {!line && <div style={{ marginTop: 12 }}><Financial db={db} units={all ? scopeUnits.map(x => x.id) : [unit]} label={all ? scopeLabel + ' combined' : u.name} /></div>}
  </Page>;
}

/** The finance view: money of every unit, to read. */
export function FinancePage() { const { db, scopeUnits, scopeLabel } = useData(); if (!db) return null; const ids = scopeUnits.map(u => u.id); const has = db.plan_lines.length + db.actuals.length > 0;
  return <Page title="Financial performance" desc="Plan and actual of every unit: one unit, all combined, or side by side."><div className="stack">{!has && <p className="banner">No revenue, budget or actual figures have been entered in the app yet. They appear here as soon as units plan them or Finance records them.</p>}<Financial db={db} units={ids} label={scopeLabel + ' combined'} /></div></Page>; }

/* ---------- One objective with what sits below it: how the strategy cascades, who owns each piece, how much each contributes ---------- */
function ObjNode({ o, p, depth, show, onPick, parentW }: { o: Row; p: Period; depth: number; show: (o: Row) => boolean; onPick: (o: Row) => void; parentW?: number }) {
  const { db } = useData(); const [open, setOpen] = useState(depth < 1); if (!db) return null;
  const kids = db.objectives.filter(c => c.parent_objective_id === o.id || (c.parent_kr_id && krsOf(db, o.id).some(k => k.id === c.parent_kr_id))).filter(show);
  const sc = objScore(db, o, p); const st = objState(db, o, p);
  const lvl = o.level === 'individual' ? 'Person' : o.level === 'unit' ? 'Unit' : o.level === 'department' ? 'Dept' : 'Div';
  return <div className="tnode">
    <div className="trow" onClick={() => onPick(o)} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') onPick(o); }}>
      {kids.length ? <button className="tog" onClick={e => { e.stopPropagation(); setOpen(!open); }} aria-label={open ? 'Collapse' : 'Expand'}>{open ? '−' : '+'}</button> : <span className="tog none" />}
      <Ring p={sc} size={30} /><span className={'lvlb ' + o.level}>{lvl}</span>
      <span className="tt">{o.text}<small>{posName(db, o.owner_position_id)} · {byId(db.org_units, o.org_unit_id)?.name}{o.weight_to_parent != null && depth > 0 ? ` · contributes ${Math.round(Number(o.weight_to_parent))}%${parentW != null && sc != null ? ` → ${pct(Number(o.weight_to_parent) / 100 * Math.min(1, sc))} of parent` : ''}` : ''}</small></span>
      <StatePill s={st} />{kids.length > 0 && <span className="mini">{kids.length} below</span>}
    </div>
    {open && kids.length > 0 && <div className="tkids">{kids.map(c => <ObjNode key={c.id} o={c} p={p} depth={depth + 1} show={show} onPick={onPick} parentW={1} />)}</div>}
  </div>;
}
function ObjDrawer({ o, p, onClose }: { o: Row; p: Period; onClose: () => void }) {
  const { db } = useData(); const { t } = useTerms(); const [kr, setKr] = useState<string | null>(null); if (!db) return null;
  const chain: string[] = []; let cur: Row | undefined = o; let guard = 0;
  while (cur && guard < 8) { const par: Row | undefined = byId(db.objectives, cur.parent_objective_id) || byId(db.objectives, byId(db.key_results, cur.parent_kr_id)?.objective_id); if (par) chain.unshift(par.text); else { const g = byId(db.unit_goals, cur.unit_goal_id); if (g) { chain.unshift(`${t('goal')}: ${g.name}`); const pil = byId(db.unit_pillars, g.pillar_id); if (pil) chain.unshift(`${t('pillar')}: ${pil.name}`); } } cur = par; guard++; }
  return <Drawer title={t('objective')} onClose={onClose}>
    <b style={{ fontSize: 16 }}>{o.text}</b>
    <div className="crumbs">{chain.map((c, i) => <span key={i}>{c}</span>)}<span><b>this</b></span></div>
    <div className="g3"><div className="tile"><div className="tv">{pct(objScore(db, o, p))}</div><div className="tl">{periodLabel(p)} score</div></div><div className="tile"><div className="tv">{krsOf(db, o.id).length}</div><div className="tl">{t('key_result', true)}</div></div><div className="tile"><div className="tv">{o.status}</div><div className="tl">{posName(db, o.owner_position_id)}</div></div></div>
    <div>{krsOf(db, o.id).map(k => { const s = krState(db, k, p); return <div key={k.id} className="lg row click" onClick={() => setKr(k.id)}><span style={{ flex: 1 }}>{k.title}<div className="mini">{posName(db, k.owner_position_id)} · weight {Math.round(Number(k.weight) || 0)}%</div></span><Bar p={s.progress} /><StatePill s={s} /></div>; })}</div>
    <div><h4>Comments</h4><Thread entity="objective" id={o.id} link="/strategy" title={o.text} /></div>
    {kr && <KrDrawer id={kr} p={p} onClose={() => setKr(null)} />}
  </Drawer>;
}

/* ---------- Who is doing what ---------- */
export function WhoDoesWhat() {
  const { db, unit, line, me, role } = useData(); const { t } = useTerms(); const [p, setP] = usePeriod(); const [org, setOrg] = useState(''); const [pick, setPick] = useState<Row | null>(null); const [sort, setSort] = useState<'name' | 'load' | 'result'>('load');
  if (!db || !unit) return null;
  const ids = subtreeIds(db, org || unit); const wk = ymd(weekStart(new Date()));
  const vis = me ? visiblePositionIds(db, me, role, unit) : new Set<string>();
  const rows = db.positions.filter(x => vis.has(x.id) && (ids.has(x.org_unit_id) || (!!line && !org)) && x.holder_name && (!line || line.people.has(x.id))).map(x => {
    const { objs, krs } = personOkrs(db, x.id);
    const pm = periodMonths(p); const dels = db.deliverables.filter(d => d.owner_position_id === x.id && pm.includes(d.month) && (p.full || d.month <= curMonth()) && d.status !== 'removed'); const acts = db.activities.filter(a => a.owner_position_id === x.id && a.week_start === wk);
    const r = personResult(db, x, p);
    return { x, objs: objs.length, krs: krs.length, krOff: krs.filter(k => krState(db, k, p).tone === 'bad').length, dels: dels.length, delAcc: dels.filter(d => d.status === 'accepted').length, acts: acts.length, done: acts.filter(a => a.status === 'Done').length, stuck: acts.filter(a => a.status === 'Stuck').length, load: objs.length * 3 + krs.length * 2 + dels.length * 2 + acts.length, R: r.R };
  }).sort((a, b) => sort === 'name' ? (a.x.holder_name || '').localeCompare(b.x.holder_name || '') : sort === 'load' ? b.load - a.load : (b.R ?? -1) - (a.R ?? -1));
  const orgs = Array.from(subtreeIds(db, unit)).map(id => byId(db.org_units, id)!).filter(u => u.kind !== 'unit' && (!line || line.orgs.has(u.id)));
  const maxLoad = Math.max(1, ...rows.map(r => r.load));
  return <Page title="People" desc={`Each person's ${t('objective', true).toLowerCase()}, ${t('key_result', true).toLowerCase()}, this month's ${t('deliverable', true).toLowerCase()} and this week's activities — spot overload and idle capacity.`} help={<p>Load is a simple indicator: objectives ×3, key results ×2, deliverables this month ×2, activities this week ×1. Click a person for their full picture.</p>}>
    <ViewTabs items={[['/insights/people', 'Results', 'Each person’s result and band for the period'], ['/insights/people-work', 'Workload', 'Who is doing what: objectives, deliverables and this week’s activities per person']]} />
    <Cmd right={<><select value={org} onChange={e => setOrg(e.target.value)} aria-label="Department"><option value="">{line ? 'Everyone under me' : 'Whole unit'}</option>{orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select><Seg value={sort} options={[['load', 'By load'], ['result', 'By result'], ['name', 'By name']]} onChange={setSort} /><PeriodPicker value={p} onChange={setP} /></>} />
    {!rows.length ? <Empty>No people here.</Empty> : <div className="tw"><table className="t"><thead><tr><th>Person</th><th className="n">{t('objective', true)}</th><th className="n">{t('key_result', true)}</th><th className="n">Off track</th><th className="n">{t('deliverable', true)} · {periodLabel(p)}</th><th className="n">This week</th><th className="n">Stuck</th><th>Load</th><th>Result</th></tr></thead><tbody>
      {rows.map(r => <tr key={r.x.id} className="click" onClick={() => setPick(r.x)}><td><b>{r.x.holder_name}</b><div className="mini">{r.x.title}</div></td><td className="n">{r.objs || ''}</td><td className="n">{r.krs || ''}</td><td className="n">{r.krOff ? <Pill tone="bad">{r.krOff}</Pill> : ''}</td><td className="n">{r.dels ? `${r.delAcc}/${r.dels}` : ''}</td><td className="n">{r.acts ? `${r.done}/${r.acts}` : <span className="note">none</span>}</td><td className="n">{r.stuck || ''}</td>
        <td><div className="loadbar"><i style={{ width: (r.load / maxLoad * 100) + '%' }} /></div></td><td><Bar p={r.R} /> {pct(r.R)}</td></tr>)}
    </tbody></table></div>}
    {pick && <PersonDrawer pos={pick} p={p} onClose={() => setPick(null)} />}
  </Page>;
}
export type { DB };


/* ---------- All units cascade: every unit's goals under each Group goal, down to the objectives, in one place ---------- */
export function AllUnitsCascade({ p }: { p: Period }) {
  const { db, unit, can } = useData(); const { t } = useTerms(); const [u, setU] = useState(''); const [q, setQ] = useState(''); const [pick, setPick] = useState<Row | null>(null); const [open, setOpen] = useState<Set<string>>(new Set());
  if (!db) return null;
  const grp = can('seeGroup'); const mine = grp ? null : unit;
  const show = (o: Row) => o.level !== 'individual' && liveObj(o);
  const unitsAll = db.org_units.filter(x => x.kind === 'unit' && (grp || x.id === mine)).sort((a, b) => a.name.localeCompare(b.name));
  const ql = q.trim().toLowerCase();
  const topOf = (g: Row) => db.objectives.filter(o => o.unit_goal_id === g.id && show(o) && !o.parent_objective_id);
  const match = (g: Row, un: string) => !ql || String(g.name).toLowerCase().includes(ql) || un.toLowerCase().includes(ql) || topOf(g).some(o => String(o.text).toLowerCase().includes(ql));
  const ugOf = (gid: string | null) => db.unit_goals.filter(g => (gid ? g.group_goal_id === gid : !g.group_goal_id) && unitsAll.some(x => x.id === g.unit_id) && (!u || g.unit_id === u));
  const tog = (id: string) => setOpen(x => { const n = new Set(x); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const UnitGoal = ({ g }: { g: Row }) => { const un = byId(db.org_units, g.unit_id)?.name || 'Unit'; const os = topOf(g); const o1 = open.has(g.id);
    return <div className="tgoal" style={{ marginLeft: 18 }}><div className="tgoalh click" role="button" tabIndex={0} onClick={() => tog(g.id)} onKeyDown={e => { if (e.key === 'Enter') tog(g.id); }}><Ring p={goalScore(db, g.id, p)} size={26} /><span className="lvlb unit">{un}</span><span>{g.code ? g.code + ' ' : ''}{g.name}</span><small>{os.length} {t('objective', os.length !== 1).toLowerCase()}</small><span className="sp" /><span className="mini">{o1 ? '−' : '+'}</span></div>
      {o1 && (os.length ? os.map(o => <ObjNode key={o.id} o={o} p={p} depth={0} show={show} onPick={setPick} />) : <p className="note" style={{ marginLeft: 36 }}>No objectives under this goal yet.</p>)}</div>; };
  const pillars = db.group_pillars.slice().sort((a, b) => a.sort - b.sort);
  const loose = ugOf(null).filter(g => match(g, byId(db.org_units, g.unit_id)?.name || ''));
  return <div>
    <div className="cmdbar">{grp && <select value={u} onChange={e => setU(e.target.value)}><option value="">All units</option>{unitsAll.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}<input type="text" placeholder="Find a unit, goal or objective" value={q} onChange={e => setQ(e.target.value)} /><button className="btn sm" onClick={() => setOpen(new Set(db.unit_goals.map(g => g.id)))}>Open all</button><button className="btn sm" onClick={() => setOpen(new Set())}>Close all</button></div>
    {pillars.map(pil => { const goals = db.group_goals.filter(g => g.pillar_id === pil.id).sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), undefined, { numeric: true }));
      return <section key={pil.id} className="tpil"><div className="tpilh"><b>{pil.code ? pil.code + ' · ' : ''}{pil.name}</b></div>
        {goals.map(gg => { const ugs = ugOf(gg.id).filter(g => match(g, byId(db.org_units, g.unit_id)?.name || '')).sort((a, b) => String(byId(db.org_units, a.unit_id)?.name).localeCompare(String(byId(db.org_units, b.unit_id)?.name)));
          if ((u || ql) && !ugs.length) return null;
          return <div key={gg.id} className="tgoal"><div className="tgoalh"><span><b>{gg.code}</b> {gg.name}</span><small>{ugs.length} unit goal{ugs.length === 1 ? '' : 's'}</small></div>
            {ugs.map(g => <UnitGoal key={g.id} g={g} />)}{!ugs.length && <p className="note" style={{ marginLeft: 18 }}>No unit has taken this goal on yet.</p>}</div>; })}</section>; })}
    {loose.length > 0 && <section className="tpil"><div className="tpilh warn"><b>Unit goals not linked to a Group goal · {loose.length}</b></div>{loose.sort((a, b) => String(byId(db.org_units, a.unit_id)?.name).localeCompare(String(byId(db.org_units, b.unit_id)?.name))).map(g => <UnitGoal key={g.id} g={g} />)}</section>}
    {pick && <ObjDrawer o={pick} p={p} onClose={() => setPick(null)} />}
  </div>;
}
