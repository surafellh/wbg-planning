/* WORK WINDOW — Cascade: the only page that shows how work connects between levels. The same objectives can be followed along three lines:
   the strategy (goal to objective), the organisation (unit to department to division) and the people (manager to team member). */
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData, byId, type Row } from '../../lib/data';
import { objScore, objState, krsOf, krState, orgScore, orgResult, ORG_BASIS, liveObj, fmt, pct, type Period } from '../../lib/calc';
import { seesOrg } from '../../lib/access';
import { Page, UnitPicker, Above, Ring, Bar, StatePill, Seg, PeriodPicker, usePeriod, Empty } from '../../lib/ui';
import { KrDrawer, PersonCascade } from '../Goals';
import { AllUnitsCascade } from '../insights/Insights';
import { headOf } from '../OrgDesign';
import { OurStrategy } from './Strategy';

type View = 'strategy' | 'org' | 'people';
const SAY: Record<View, [string, string]> = {
  strategy: ['By strategy', 'Starts from the pillar and goal. Shows which objectives deliver each goal, and which objectives feed the one above.'],
  org: ['By department', 'Starts from the unit. Shows what each department and division is responsible for, and its score.'],
  people: ['By person', 'Starts from the head. Shows each person’s own objectives, with the people who report to them below.'],
};

export function CascadePage() {
  const { db, me, role, unit, can, line } = useData(); const [q, setQ] = useSearchParams(); const [p, setP] = usePeriod(); if (!db || !me) return null;
  const all = can('seeGroup'); const lead = role !== 'employee'; const v0 = q.get('view') as View; const view: View = v0 in SAY && (v0 !== 'people' || lead) ? v0 : 'strategy';
  const s0 = q.get('scope'); const atGroup = byId(db.org_units, me.unit_id)?.kind === 'group'; const scope = s0 === 'all' && all && view === 'strategy' ? 'all' : s0 === 'mine' && !line && !(all && unit !== me.unit_id) && !atGroup ? 'mine' : 'unit';
  const set = (x: Record<string, string>) => setQ({ view, scope, ...x }, { replace: true }); const uid = all && unit ? unit : me.unit_id;
  const scopes: [string, string][] = [...(!atGroup && !line && uid === me.unit_id && view !== 'people' ? [['mine', 'My part']] : []), ['unit', line ? 'My line' : 'Whole unit'], ...(all && view === 'strategy' ? [['all', 'All units']] : [])] as [string, string][];
  return <Page title="Cascade" desc="How the work connects from one level to the next, and how results add up on the way." help={<><p>It is always the same objectives. The three views only change the line you follow:</p><ul>{(Object.keys(SAY) as View[]).map(k => <li key={k}><b>{SAY[k][0]}.</b> {SAY[k][1]}</li>)}</ul><p>Click a key result to see the activities behind it. This page is for reading; objectives and links are changed in Studio → Objective planner.</p></>}>
    <div className="cmdbar"><Seg value={view} options={(Object.keys(SAY) as View[]).filter(k => k !== 'people' || lead).map(k => [k, SAY[k][0]] as [View, string])} onChange={x => set({ view: x })} />{scope !== 'all' && <UnitPicker />}{scopes.length > 1 && <Seg value={scope} options={scopes as any} onChange={(x: any) => set({ scope: x })} />}<span className="sp" /><PeriodPicker value={p} onChange={setP} /></div>
    <p className="note" style={{ margin: '0 0 12px' }}>{SAY[view][1]}{db.seen && !seesOrg(db, me.unit_id) ? ' Levels above you show what they aim for, without their results.' : ''}</p>
    {view === 'strategy' ? scope === 'all' ? <AllUnitsCascade p={p} /> : <OurStrategy p={p} scope={scope === 'mine' ? 'mine' : 'unit'} /> : view === 'org' ? <OrgCascade unit={uid} mine={scope === 'mine'} p={p} /> : <PersonCascade unit={uid} p={p} />}
  </Page>;
}

/** Unit, then its departments, then their divisions: each with its own objectives and key results. */
function OrgCascade({ unit, mine, p }: { unit: string; mine: boolean; p: Period }) {
  const { db, me, line } = useData(); const [kr, setKr] = useState<string | null>(null); const [open, setOpen] = useState<Set<string>>(() => new Set([unit, me?.org_unit_id])); if (!db || !me) return null;
  const chain = new Set<string>(); let o = byId(db.org_units, me.org_unit_id); while (o) { chain.add(o.id); o = byId(db.org_units, o.parent_id); }
  const under = (x: Row): boolean => { let c: Row | undefined = x, n = 0; while (c && n++ < 9) { if (c.id === me.org_unit_id) return true; c = byId(db.org_units, c.parent_id); } return false; };
  const tog = (id: string) => setOpen(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const Org = ({ u }: { u: Row }) => { const objs = db.objectives.filter(x => x.org_unit_id === u.id && x.level !== 'individual' && liveObj(x) && (!line || line.objs.has(x.id))); const kids = db.org_units.filter(x => x.parent_id === u.id && x.active !== false && (!(mine || db.seen) || chain.has(x.id) || under(x) || seesOrg(db, x.id))).sort((a, b) => a.name.localeCompare(b.name)); const isOpen = open.has(u.id); const h = headOf(db, u);
    return <div className={'cnode' + (u.id === me.org_unit_id ? ' mine' : '')}><div className="chead" role="button" tabIndex={0} aria-expanded={isOpen} onClick={() => tog(u.id)} onKeyDown={e => { if (e.key === 'Enter') tog(u.id); }}>{seesOrg(db, u.id) ? <Ring p={orgScore(db, u.id, p)} size={38} /> : <Above />}<span style={{ flex: 1 }}><small>{u.kind}{u.id === me.org_unit_id ? ' · mine' : ''}</small><b>{u.name}</b><span className="mini">{h?.holder_name || 'No head'} · {objs.length ? `${objs.length} objective${objs.length === 1 ? '' : 's'}` : `no objectives of its own; score ${ORG_BASIS[orgResult(db, u.id, p).basis] || '—'}`}{kids.length ? ` · ${kids.length} below` : ''}</span></span><span className="mini">{isOpen ? '▾' : '▸'}</span></div>
      {isOpen && objs.map(x => <div key={x.id} className="ckrs"><div className="krline">{x._above ? <Above size={28} /> : <Ring p={objScore(db, x, p)} size={28} />}<b style={{ flex: 1 }}>{x.text}</b><StatePill s={objState(db, x, p)} /></div>
        {krsOf(db, x.id).map(k => { const s = krState(db, k, p); return <div key={k.id} className="krline click" style={{ paddingLeft: 38 }} role="button" tabIndex={0} onClick={() => setKr(k.id)} onKeyDown={e => { if (e.key === 'Enter') setKr(k.id); }}><span style={{ flex: 1 }}>{k.title}<div className="mini">{s.target != null ? `${fmt(s.actual, 1)} of ${fmt(s.target, 1)} ${k.uom || ''}` : ''}</div></span>{!k._above && <><Bar p={s.progress} /><span className="mini">{pct(s.progress)}</span></>}</div>; })}</div>)}
      {isOpen && kids.length > 0 && <div className="ckids">{kids.map(k => <Org key={k.id} u={k} />)}</div>}</div>; };
  const root = byId(db.org_units, unit); return <>{root ? <div className="ckids" style={{ marginLeft: 0, borderLeft: 0, paddingLeft: 0 }}>{Org({ u: root })}</div> : <Empty>Choose a unit.</Empty>}{kr && <KrDrawer id={kr} p={p} onClose={() => setKr(null)} />}</>;
}
