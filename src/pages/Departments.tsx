/* Departments of a unit: add, rename, move, merge, remove. And moving people: transfer to another department, or left / replaced. */
import { useState } from 'react';
import { useData, useSave, byId, managerOf, ROLE_NAME, type DB, type Row } from '../lib/data';
import { sb } from '../lib/supabase';
import { MONTHS, curMonth, isPlanActivity, ownerAt, personResult, periodLabel, pct, currentPeriod } from '../lib/calc';
import { Modal, Empty, Pill } from '../lib/ui';

export const needsUpdate = (db: DB) => db.missing.includes('position_history');
export const UpdateNote = () => <div className="banner warn">This needs the database update 063–066, which is not applied yet. It works as soon as it is.</div>;
const nice = (e: any) => { if (e?.error) e.error.message = String(e.error.message).replace(/^.*Could not find the function.*$/, 'the database update is not applied yet'); return e; };
const words = (c: ReturnType<typeof count>) => [c.people && (c.people === 1 ? '1 person' : `${c.people} people`), c.objs && `${c.objs} objective${c.objs === 1 ? '' : 's'}`, c.acts && `${c.acts} activit${c.acts === 1 ? 'y' : 'ies'}`, c.kids && `${c.kids} below it`].filter(Boolean).join(' · ') || 'empty';
const TBL = ['org_units', 'positions', 'objectives', 'key_results', 'activity_plan_lines', 'position_history', 'position_claims'];

function count(db: DB, id: string) { return { people: db.positions.filter(p => p.org_unit_id === id && p.holder_name).length, objs: db.objectives.filter(o => o.org_unit_id === id && o.status !== 'Archived').length, acts: db.activity_plan_lines.filter(a => a.org_unit_id === id).length, kids: db.org_units.filter(o => o.parent_id === id).length }; }

/** Add, rename or move a department. Group Strategy may write it directly, so this works before the database update too. */
export const saveDept = (save: ReturnType<typeof useSave>, db: DB, admin: boolean, d: Row, ok: string) => save(async () => {
  const nm = String(d.name).trim().replace(/\s+/g, ' ');
  if (!needsUpdate(db)) return nice(await sb.rpc('save_department', { p_id: d.id || null, p_unit: d.unit_id || d.id, p_parent: d.parent_id || d.unit_id, p_name: nm, p_kind: d.kind }));
  if (!admin) return { error: { message: 'the database update is not applied yet' } };
  if (d.kind !== 'unit' && db.org_units.some(o => o.unit_id === d.unit_id && o.id !== d.id && o.id !== d.unit_id && o.active !== false && o.name.toLowerCase() === nm.toLowerCase())) return { error: { message: `there is already a "${nm}" in this unit` } };
  const old = d.id ? byId(db.org_units, d.id) : null; const erp = old && old.name !== nm ? { erp_name: old.erp_name || old.name } : {};
  if (d.kind === 'unit') return sb.from('org_units').update({ name: nm, ...erp }).eq('id', d.id);
  const row = { name: nm, kind: d.kind, parent_id: d.parent_id || d.unit_id, ...erp };
  return d.id ? sb.from('org_units').update(row).eq('id', d.id) : sb.from('org_units').insert({ ...row, unit_id: d.unit_id, active: true, pilot: false, sort: 99 });
}, TBL, ok);

const below = (db: DB, id: string): Set<string> => { const s = new Set([id]); let g = true; while (g) { g = false; db.org_units.forEach(o => { if (s.has(o.parent_id) && !s.has(o.id)) { s.add(o.id); g = true; } }); } return s; };
const orgsOf = (db: DB, unit: string) => db.org_units.filter(o => o.unit_id === unit && o.id !== unit && o.active !== false).sort((a, b) => a.name.localeCompare(b.name));

export function DeptModal({ ed, setEd, unit, admin }: { ed: Row; setEd: (r: Row | null) => void; unit: string; admin: boolean }) {
  const { db } = useData(); const save = useSave(); if (!db) return null; const u = byId(db.org_units, unit)!; const isUnit = ed.kind === 'unit'; const no = ed.id ? below(db, ed.id) : new Set<string>();
  return <Modal title={isUnit ? 'Rename the unit' : ed.id ? 'Rename or move' : 'New department or division'} onClose={() => setEd(null)}>
    <label className="f">Name<input type="text" value={ed.name} maxLength={90} autoFocus onChange={e => setEd({ ...ed, name: e.target.value })} /></label>
    {!isUnit && <div className="g2"><label className="f">Type<select value={ed.kind} onChange={e => setEd({ ...ed, kind: e.target.value })}><option value="department">Department</option><option value="division">Division (part of a department)</option></select></label>
      <label className="f">Sits under<select value={ed.parent_id || unit} onChange={e => setEd({ ...ed, parent_id: e.target.value })}><option value={unit}>{u.name}</option>{orgsOf(db, unit).filter(o => !no.has(o.id)).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label></div>}
    <div className="row end"><button className="btn" onClick={() => setEd(null)}>Cancel</button><button className="btn pri" disabled={ed.name.trim().length < 2} onClick={async () => { if (await saveDept(save, db, admin, ed, ed.id ? 'Saved' : 'Added')) setEd(null); }}>Save</button></div></Modal>;
}

export function MergeModal({ mg, unit, onClose }: { mg: { o: Row; del: boolean }; unit: string; onClose: (done?: boolean) => void }) {
  const { db } = useData(); const save = useSave(); const [to, setTo] = useState(''); if (!db) return null; const u = byId(db.org_units, unit)!; const no = below(db, mg.o.id);
  const c = count(db, mg.o.id); const empty = !c.people && !c.objs && !c.acts && !c.kids; const vacant = db.positions_all.filter(p => p.org_unit_id === mg.o.id).length; const need = !mg.del || !empty || vacant > 0;
  return <Modal title={`${mg.del ? 'Delete' : 'Merge'} ${mg.o.name}`} onClose={() => onClose()}>
    <p>{need ? <>{mg.o.name} holds {words(c)}{vacant > c.people ? ` · ${vacant - c.people} vacant or earlier seats` : ''}. Everything moves to the department you choose, then {mg.o.name} is removed. No plan or result is lost.</> : <>{mg.o.name} is empty and can be deleted.</>}</p>
    {need && <label className="f">Move everything to<select value={to} onChange={e => setTo(e.target.value)}><option value="">Choose…</option>{orgsOf(db, unit).filter(o => !no.has(o.id)).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}<option value={unit}>{u.name} (directly under the unit)</option></select></label>}
    <div className="row end"><button className="btn" onClick={() => onClose()}>Cancel</button><button className={'btn ' + (mg.del ? 'danger' : 'pri')} disabled={need && !to} onClick={async () => { if (await save(async () => nice(await sb.rpc('delete_department', { oid: mg.o.id, move_to: need ? to : null })), TBL, mg.del ? 'Removed' : 'Merged')) onClose(true); }}>{mg.del ? 'Delete' : 'Merge'}</button></div></Modal>;
}

/** The same structure as a plain list. */
export function Departments({ unit, admin }: { unit: string; admin: boolean }) {
  const { db } = useData(); const [ed, setEd] = useState<Row | null>(null); const [mg, setMg] = useState<{ o: Row; del: boolean } | null>(null);
  if (!db) return null; const u = byId(db.org_units, unit); if (!u) return null; const off = needsUpdate(db);
  const rows: { o: Row; d: number }[] = []; const walk = (id: string, d: number) => db.org_units.filter(o => o.parent_id === id && o.kind !== 'unit').sort((a, b) => a.name.localeCompare(b.name)).forEach(o => { rows.push({ o, d }); walk(o.id, d + 1); }); walk(unit, 0);
  return <div>{off && !admin && <UpdateNote />}
    <div className="row" style={{ margin: '10px 0' }}><span className="note" style={{ flex: 1 }}>These are the departments people choose from when they join. Renaming keeps all people, plans and results.</span><button className="btn pri" disabled={off && !admin} onClick={() => setEd({ kind: 'department', parent_id: unit, unit_id: unit, name: '' })}>+ Department</button></div>
    {!rows.length ? <Empty>{u.name} has no departments yet.</Empty> : <div className="tw"><table className="t"><thead><tr><th>Department</th><th>Type</th><th>Head</th><th>Holds</th><th /></tr></thead><tbody>
      {rows.map(({ o, d }) => { const c = count(db, o.id); const h = db.positions.find(p => p.org_unit_id === o.id && ['dept_head', 'div_head', 'planning_head', 'finance'].includes(p.role)); return <tr key={o.id} style={o.active === false ? { opacity: .55 } : undefined}><td style={{ paddingLeft: 12 + d * 22 }}><b>{o.name}</b>{o.active === false && <> <Pill>hidden</Pill></>}</td><td>{o.kind === 'division' ? 'Division' : 'Department'}</td><td>{h ? h.holder_name || <span className="note">Vacant</span> : <span className="note">—</span>}</td><td className="mini">{words(c)}</td>
        <td><div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}><button className="btn sm" disabled={off && !admin} onClick={() => setEd({ ...o })}>Rename or move</button><button className="btn sm" disabled={off} onClick={() => { setMg({ o, del: false }); }}>Merge into…</button><button className="btn sm" disabled={off} style={{ color: 'var(--bad)' }} onClick={() => { setMg({ o, del: true }); }}>Delete</button></div></td></tr>; })}</tbody></table></div>}
    {ed && <DeptModal ed={ed} setEd={setEd} unit={unit} admin={admin} />}
    {mg && <MergeModal mg={mg} unit={unit} onClose={() => setMg(null)} />}
  </div>;
}

/** Transfer a person from a month on, or record that they left and who replaces them. */
export function MovePerson({ pos, mode, wide, onClose }: { pos: Row; mode: 'transfer' | 'leave'; wide: boolean; onClose: () => void }) {
  const { db } = useData(); const save = useSave(); const [org, setOrg] = useState(''); const [m, setM] = useState(Math.min(12, curMonth())); const [rest, setRest] = useState<'boss' | 'other' | 'seat' | 'drop'>('boss'); const [other, setOther] = useState('');
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [role, setRole] = useState('employee');
  if (!db) return null; const off = needsUpdate(db); const boss = managerOf(db, pos); const oname = (id: any) => byId(db.org_units, id)?.name || '';
  const orgs = db.org_units.filter(o => o.kind !== 'group' && o.active !== false && o.id !== pos.org_unit_id && (wide || (o.unit_id || o.id) === pos.unit_id)).map(o => ({ o, l: (o.kind === 'unit' ? '' : wide ? oname(o.unit_id) + ' › ' : '') + o.name })).sort((a, b) => a.l.localeCompare(b.l));
  const left = db.activity_plan_lines.filter(a => isPlanActivity(a) && a.owner_position_id === pos.id && Array.from({ length: 13 - m }, (_, i) => m + i).some(x => Number((a.monthly || [])[x - 1]) > 0)); const before = db.activity_plan_lines.filter(a => isPlanActivity(a) && Array.from({ length: m - 1 }, (_, i) => i + 1).some(x => Number((a.monthly || [])[x - 1]) > 0 && ownerAt(a, x) === pos.id)).length;
  const r = personResult(db, pos, currentPeriod('Q')); const colleagues = db.positions.filter(p => p.unit_id === pos.unit_id && p.holder_name && p.id !== pos.id).sort((a, b) => a.holder_name.localeCompare(b.holder_name)); const head = !['employee', 'super_admin', 'group_strategy', 'executive'].includes(pos.role);
  const go = async () => { const ok = await save(async () => nice(mode === 'transfer' ? await sb.rpc('transfer_person', { pid: pos.id, to_org: org, from_m: m, handover: rest === 'boss' ? boss?.id || null : rest === 'other' ? other : null, rest: rest === 'drop' ? 'drop' : 'handover', new_role: head && role !== 'employee' && wide ? role : null })
    : await sb.rpc('replace_person', { pid: pos.id, from_m: m, new_name: name || null, new_email: email || null })), TBL, mode === 'transfer' ? `${pos.holder_name} moved to ${oname(org)}` : name ? `${name} takes over from ${MONTHS[m - 1]}` : 'Recorded; the seat is vacant'); if (ok) onClose(); };
  return <Modal title={mode === 'transfer' ? `Transfer ${pos.holder_name}` : `${pos.holder_name} left or is replaced`} onClose={onClose}>{off && <UpdateNote />}
    <p className="note">Now in {oname(pos.org_unit_id)}{r.R != null ? ` · ${periodLabel(currentPeriod('Q'))} result so far ${pct(r.R)}` : ''}</p>
    <div className="g2">{mode === 'transfer' && <label className="f">New department<select value={org} onChange={e => setOrg(e.target.value)}><option value="">Choose…</option>{orgs.map(x => <option key={x.o.id} value={x.o.id}>{x.l}</option>)}</select></label>}
      <label className="f">{mode === 'transfer' ? 'First month in the new department' : 'First month without them'}<select value={m} onChange={e => setM(Number(e.target.value))}>{MONTHS.map((x, i) => <option key={x} value={i + 1}>{x}{i + 1 === curMonth() ? ' (now)' : ''}</option>)}</select></label></div>
    {mode === 'transfer' ? <><label className="f">Their remaining planned work ({left.length} activities from {MONTHS[m - 1]} on)<select value={rest} onChange={e => setRest(e.target.value as any)}>{boss && <option value="boss">Goes to {boss.holder_name}, their manager</option>}<option value="other">Goes to a colleague…</option><option value="seat">Stays with the empty seat until someone fills it</option><option value="drop">Is dropped from the plan from {MONTHS[m - 1]} on</option></select></label>
      {rest === 'other' && <label className="f">Colleague<select value={other} onChange={e => setOther(e.target.value)}><option value="">Choose…</option>{colleagues.map(p => <option key={p.id} value={p.id}>{p.holder_name} · {oname(p.org_unit_id)}</option>)}</select></label>}
      {head && wide && <label className="f">Role in the new department<select value={role} onChange={e => setRole(e.target.value)}>{['employee', 'div_head', 'dept_head', 'planning_head', 'finance', 'unit_head'].map(x => <option key={x} value={x}>{ROLE_NAME[x as keyof typeof ROLE_NAME]}</option>)}</select></label>}</>
      : <div className="g2"><label className="f">Who replaces them (leave empty if nobody yet)<input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Full name" /></label><label className="f">Their work email<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="They get access when they sign in" /></label></div>}
    <div className="banner" style={{ display: 'block' }}><b>What happens to the results</b><ul style={{ margin: '4px 0 0 18px' }}><li>{before ? `${before} activities planned before ${MONTHS[m - 1]} stay` : `Anything done before ${MONTHS[m - 1]} stays`} {pos.holder_name}'s, and still count{before ? '' : 's'} for {oname(pos.org_unit_id)}.</li>
      <li>{mode === 'transfer' ? `From ${MONTHS[m - 1]} they are measured on new work in the new department. A quarter that covers both adds the two parts up by months.` : `${name || 'The next person'} is measured only from ${MONTHS[m - 1]}; nothing before that is charged to them.`}</li>{head && <li>The department's own objectives stay with the department.</li>}</ul></div>
    <div className="row end"><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={off || (mode === 'transfer' && (!org || (rest === 'other' && !other)))} onClick={go}>{mode === 'transfer' ? 'Transfer' : 'Save'}</button></div>
  </Modal>;
}
