import { useEffect, useMemo, useState } from 'react';
import { useData, useSave, byId, managerOf, rolesFor, ROLE_NAME, useWindows, type Row } from '../lib/data';
import { subtreeIds } from '../lib/calc';
import { sb } from '../lib/supabase';
import { Page, Modal, Empty, Seg, UnitPicker } from '../lib/ui';
import { useSearchParams } from 'react-router-dom';
import { Departments, MovePerson } from './Departments';
import { Structure } from './OrgDesign';
import { waiting } from './PlacePeople';

/** Which roles a leader may move (mirrors the database rule in set_position_org). */
const MOVABLE: Record<string, string[]> = {
  unit_head: ['employee', 'finance', 'dept_head', 'div_head', 'planning_head'],
  planning_head: ['employee', 'finance', 'dept_head', 'div_head'],
  dept_head: ['employee', 'div_head'],
  div_head: ['employee'],
};

/** Team & departments: a leader sees the people in their department (or unit) and can change which department each one sits in. */
export default function Team() {
  const { db, me, role, unit: unitSel, units, setUnit, can: cap } = useData(); const W = useWindows(); const save = useSave(); const admin = W.structure === 'group'; const [own, setOwn] = useState('');
  // Group HR edits every unit without being a Group role elsewhere in the app, so this page has its own unit list for them
  const unit = cap('seeGroup') ? unitSel : admin ? own || me?.unit_id || null : me?.unit_id || null;
  const [sp, setSp] = useSearchParams(); const [mv, setMv] = useState<{ p: Row; mode: 'transfer' | 'leave' } | null>(null); const [q, setQ] = useState(''); const [ed, setEd] = useState<Row | null>(null); const [to, setTo] = useState(''); const [rep, setRep] = useState<Row | null>(null); const [boss, setBoss] = useState('');
  useEffect(() => { const u = sp.get('unit'); if (u && admin) { if (cap('seeGroup')) setUnit(u); else setOwn(u); } }, [sp.get('unit'), admin]);
  const scope = useMemo(() => {
    if (!db || !me) return new Set<string>();
    if (admin) return new Set(db.org_units.filter(o => o.unit_id === unit || o.id === unit).map(o => o.id));
    if (role === 'unit_head' || role === 'planning_head') return new Set(db.org_units.filter(o => o.unit_id === me.unit_id || o.id === me.unit_id).map(o => o.id));
    return subtreeIds(db, me.org_unit_id);
  }, [db, me, role, admin, unit]);
  if (!db || !me) return null;
  const rows = db.positions.filter(p => scope.has(p.org_unit_id) && p.id !== me.id && (!q || [p.holder_name, p.title].some(x => (x || '').toLowerCase().includes(q.toLowerCase()))))
    .sort((a, b) => (byId(db.org_units, a.org_unit_id)?.name || '').localeCompare(byId(db.org_units, b.org_unit_id)?.name || '') || (a.holder_name || '~').localeCompare(b.holder_name || '~'));
  const orgs = db.org_units.filter(o => scope.has(o.id)).sort((a, b) => a.name.localeCompare(b.name));
  const orgAdmin = W.structure !== 'none'; const tab = orgAdmin ? (sp.get('tab') === 'departments' ? 'list' : sp.get('tab')) || 'structure' : 'people'; const nClaims = waiting(db, me).filter(c => admin || c.unit_id === me.unit_id).length;
  const can = (p: Row) => (W.structure !== 'none' && rolesFor(role, W.structure).includes(p.role) && p.user_id !== me.user_id) || W.studioAdmin || ((MOVABLE[role] || []).includes(p.role) && p.user_id !== me.user_id);
  const mayGrant = (p: Row) => (W.studioAdmin || role === 'unit_head' || role === 'planning_head') && p.id !== me.id && p.holder_name && !p.okr_excluded && p.status !== 'Archived';
  return <Page title="Structure & people" desc="Design the organisation, place people in it and let them in." help={<><p><b>To bring someone in:</b> open their department in the diagram, press + Person, and write their name, title, role and work email. They get the seat the first time they open Planning. Without an email they still get in: the first time they open Planning from the tracker they appear under <b>Place people</b>; drag them into their department, or onto their name if it is already there.</p><p><b>Transfer</b> when someone moves during the year: what they did before the move stays theirs and stays with the old department. <b>Left or replaced</b> when someone goes: their results stay with the department and the next person starts clean. <b>Fix a wrong department</b> only when it was recorded wrongly from the start.</p><p><b>Departments</b> can be added, renamed, moved, merged or removed; people, plans and results always move along.</p><p>You can do this inside your own {role === 'unit_head' || role === 'planning_head' ? 'unit' : 'department'}. Role, email and sign-in stay as they are; those are set by Corporate Planning (People &amp; access).</p><p>People at your own level or above cannot be moved from here, and neither can you move yourself.</p></>}>
 {orgAdmin && <div className="cmdbar">{admin && (cap('seeGroup') ? <UnitPicker /> : <label className="row">Unit <select value={unit || ''} onChange={e => setOwn(e.target.value)}>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>)}<Seg value={tab} options={[['structure', 'Structure'], ['list', 'Department list'], ['people', 'People']]} onChange={v => setSp(v === 'structure' ? {} : { tab: v }, { replace: true })} /></div>}
    {nClaims > 0 && tab === 'structure' && sp.get('place') !== '1' && <div className="banner" style={{ marginTop: 10 }}>{nClaims === 1 ? 'One person is' : `${nClaims} people are`} waiting to get in. <button className="linkbtn" onClick={() => setSp({ place: '1' })}>Place them</button></div>}
    {tab === 'structure' && <Structure key={sp.get('place') || 'd'} start={sp.get('place') === '1' ? 'place' : undefined} unit={admin ? unit! : me.unit_id} />}
    {tab === 'list' && <Departments unit={admin ? unit! : me.unit_id} admin={W.studioAdmin} />}
    {tab === 'people' && <>
    <div className="cmdbar"><input type="text" placeholder="Find" value={q} onChange={e => setQ(e.target.value)} /></div>
    {!rows.length ? <Empty>No one else in your {role === 'unit_head' || role === 'planning_head' ? 'unit' : 'department'} yet.</Empty> : <div className="tw"><table className="t"><thead><tr><th>Position</th><th>Holder</th><th>Department</th><th>Role</th><th>Reports to</th><th>Edits the whole unit's plan</th><th /></tr></thead><tbody>
      {rows.map(p => <tr key={p.id}><td>{p.title}</td><td>{p.holder_name || <span className="note">Vacant</span>}</td><td>{byId(db.org_units, p.org_unit_id)?.name}</td><td>{ROLE_NAME[p.role as keyof typeof ROLE_NAME]}</td><td>{p.status === 'Vacant' || !p.holder_name ? <span className="note">Vacant seat</span> : <>{managerOf(db, p)?.holder_name || '—'}{p.reports_to_position_id && <span className="note"> (set)</span>}</>}{mayGrant(p) && <> <button className="btn sm" onClick={() => { setRep(p); setBoss(p.reports_to_position_id || ''); }}>Change</button></>}</td>
        <td>{mayGrant(p) ? <button className={'btn sm' + (p.plans_for_unit ? ' pri' : '')} onClick={() => save(() => sb.rpc('set_unit_planner', { pid: p.id, v: !p.plans_for_unit }), ['positions'], p.plans_for_unit ? 'Planner access removed' : 'Can now edit the whole unit plan')}>{p.plans_for_unit ? 'Yes · remove' : 'Give'}</button> : p.plans_for_unit ? 'Yes' : ''}</td>
        <td>{can(p) && <select value="" aria-label={`Move ${p.holder_name || p.title}`} onChange={e => { const v = e.target.value; if (v === 'fix') { setEd(p); setTo(p.org_unit_id); } else if (v) setMv({ p, mode: v as 'transfer' | 'leave' }); }}><option value="">Move…</option>{p.holder_name && <option value="transfer">Transfer to another department</option>}{p.holder_name && !['super_admin', 'group_strategy', 'executive'].includes(p.role) && <option value="leave">Left or replaced</option>}<option value="fix">Fix a wrong department</option></select>}</td></tr>)}
    </tbody></table></div>}</>}
    {mv && <MovePerson pos={mv.p} mode={mv.mode} wide={admin} onClose={() => setMv(null)} />}
    {rep && <Modal title="Who they report to" onClose={() => setRep(null)}>
      <p><b>{rep.holder_name}</b> <span className="note">{rep.title}</span></p>
      <label className="f">Reports to<select value={boss} onChange={e => setBoss(e.target.value)}><option value="">Automatic (the nearest filled head above)</option>{db.positions.filter(x => x.id !== rep.id && x.holder_name && x.status !== 'Archived' && x.status !== 'Vacant' && x.unit_id === rep.unit_id).sort((a, b) => a.holder_name.localeCompare(b.holder_name)).map(x => <option key={x.id} value={x.id}>{x.holder_name} · {x.title}</option>)}</select></label>
      <p className="note">Vacant seats are skipped automatically: work goes to the next filled head above until the seat is filled. Use this only to send someone's reporting to a different person.</p>
      <div className="row end"><button className="btn" onClick={() => setRep(null)}>Cancel</button><button className="btn pri" onClick={async () => { if (await save(() => sb.rpc('set_reports_to', { pid: rep.id, boss: boss || null }), ['positions'], 'Reporting line changed')) setRep(null); }}>Save</button></div>
    </Modal>}
    {ed && <Modal title="Fix department" onClose={() => setEd(null)}>
      <p><b>{ed.holder_name || ed.title}</b> <span className="note">{ed.title}</span></p>
      <label className="f">Department<select value={to} onChange={e => setTo(e.target.value)}>{orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <p className="note">For a department that was recorded wrongly: the whole year moves with them. If they really changed department during the year, use Transfer instead.</p>
      <div className="row end"><button className="btn" onClick={() => setEd(null)}>Cancel</button><button className="btn pri" disabled={!to || to === ed.org_unit_id} onClick={async () => { if (await save(() => sb.rpc('set_position_org', { pid: ed.id, org: to }), ['positions'], 'Department changed')) setEd(null); }}>Save</button></div>
    </Modal>}
  </Page>;
}
