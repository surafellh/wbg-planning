/* Studio → Structure & people → Structure: the organisation as a diagram that can be changed.
   Two charts of the same people: Departments (what sits under what, who heads it) and Reporting lines (who reports to whom).
   Drag a box onto another to move it; click a box to open and edit it. */
import { hrScope, financeScope, seesPerson } from '../lib/access';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PE } from 'react';
import { useData, useSave, byId, managerOf, isVacant, ROLE_NAME, roleName, rolesFor, scopeOf, useWindows, type DB, type Row } from '../lib/data';
import { sb } from '../lib/supabase';
import { Drawer, Modal, Pill, Seg, Empty } from '../lib/ui';
import { personResult, currentPeriod, orgScore, pct } from '../lib/calc';
import { PlacePeople, sameName } from './PlacePeople';
import { DeptModal, MergeModal, MovePerson, needsUpdate, saveDept } from './Departments';

const LEADS = ['unit_head', 'dept_head', 'div_head', 'planning_head', 'finance'];
const GROUP = ['super_admin', 'group_strategy', 'executive'];
const HEAD_ROLE: Record<string, string> = { unit: 'unit_head', department: 'dept_head', division: 'div_head' };
const KIND: Record<string, string> = { group: 'Group', unit: 'Unit', department: 'Department', division: 'Division' };
const T = ['org_units', 'positions'];

/** The person (or empty seat) that heads an organisation. */
export function headOf(db: DB, o: Row): Row | undefined {
  const want = o.kind === 'unit' ? ['unit_head'] : o.kind === 'division' ? ['div_head', 'dept_head'] : ['dept_head', 'planning_head', 'finance', 'div_head'];
  const here = db.positions.filter(p => p.org_unit_id === o.id); const pick = (full: boolean) => { for (const r of want) { const h = here.find(p => p.role === r && !isVacant(p) === full); if (h) return h; } return undefined; };
  return pick(true) || (o.kind === 'unit' ? here.find(p => p.role === 'executive' && !isVacant(p)) || here.find(p => p.role === 'group_strategy' && !isVacant(p)) : undefined) || pick(false);
}
/** Where a person stands with getting in. */
export const savePerson = (d: Row) => sb.rpc('save_person', { p_id: d.id || null, p_org: d.org_unit_id, p_name: d.holder_name || '', p_title: d.title_raw ?? d.title ?? '', p_role: d.role, p_email: d.email || null, p_boss: d.reports_to_position_id || null });
export const signIn = (p: Row): { t: string; tone: string; tip: string } => p.user_id ? { t: 'In the app', tone: 'good', tip: 'Has signed in and is linked to this seat' }
  : p.email ? { t: 'Can sign in', tone: 'warn', tip: `Email set. They get this seat the first time they sign in with ${p.email}` } : { t: 'No email', tone: 'none', tip: 'Add their work email, or place them when they open Planning from the tracker' };

type Node = { id: string; parent: string | null; kind: 'org' | 'person'; row: Row; title: string; sub: string; line: string; tone?: string; count: number };
const W = 216, H = 84, GX = 20, GY = 46;

/** Places the boxes. Down: children side by side under their parent. Across: children stacked to the right of it. */
function layout(nodes: Node[], shut: Set<string>, across: boolean) {
  const kids = new Map<string, Node[]>(); const ids = new Set(nodes.map(n => n.id)); const roots: Node[] = [];
  nodes.forEach(n => { if (n.parent && ids.has(n.parent)) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)!).push(n); else roots.push(n); });
  const at = new Map<string, { x: number; y: number }>(); let next = 0; const seen = new Set<string>();
  const place = (n: Node, d: number): number => { if (seen.has(n.id)) return next; seen.add(n.id);
    const ks = shut.has(n.id) ? [] : (kids.get(n.id) || []); const cs = ks.map(k => place(k, d + 1)); const c = cs.length ? (across ? cs[0] : (cs[0] + cs[cs.length - 1]) / 2) : next++;
    at.set(n.id, across ? { x: d * (W + GY), y: c * (H + 12) } : { x: c * (W + GX), y: d * (H + GY) }); return c; };
  roots.forEach(r => place(r, 0));
  // a loop in the reporting lines has no top: start it anywhere rather than hide those people
  const reach = new Set<string>(); const walk = (n: Node) => { if (reach.has(n.id)) return; reach.add(n.id); (kids.get(n.id) || []).forEach(walk); }; roots.forEach(walk); nodes.forEach(n => { if (!reach.has(n.id)) { place(n, 0); walk(n); } });
  const xs = Array.from(at.values()); return { at, kids, w: Math.max(W, ...xs.map(p => p.x + W)), h: Math.max(H, ...xs.map(p => p.y + H)) };
}

function Chart({ nodes, onOpen, onDrop, mayDrop, fresh }: { nodes: Node[]; onOpen: (n: Node) => void; onDrop: (n: Node, to: Node) => void; mayDrop: (n: Node, to: Node) => boolean; fresh: string }) {
  const box = useRef<HTMLDivElement>(null); const [z, setZ] = useState(1); const [shut, setShut] = useState<Set<string>>(new Set()); const [dir, setDir] = useState<'auto' | 'down' | 'across'>('auto'); const [q, setQ] = useState('');
  const [drag, setDrag] = useState<{ n: Node; x: number; y: number; over: string | null; moved: boolean } | null>(null); const from = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const base = useMemo(() => layout(nodes, new Set(), false), [nodes]); const leaves = nodes.filter(n => !(base.kids.get(n.id) || []).length).length;
  // big branches start closed so the first look is the shape, not every name
  useEffect(() => { const s = new Set<string>(); if (nodes.length > 30) nodes.forEach(n => { const k = base.kids.get(n.id) || []; if (n.parent && k.length > 6) s.add(n.id); }); setShut(s); }, [fresh]);
  const visible = nodes.length > 30 ? layout(nodes, shut, false).at.size : nodes.length; const across = dir === 'across' || (dir === 'auto' && Math.min(leaves, visible) > 8);
  const L = useMemo(() => layout(nodes, shut, across), [nodes, shut, across]);
  const fit = () => { const el = box.current; if (el) setZ(Math.max(.45, Math.min(1, (el.clientWidth - 40) / (L.w + 20)))); };
  useLayoutEffect(fit, [fresh, across]);
  const byI = new Map(nodes.map(n => [n.id, n])); const hit = q.trim().toLowerCase(); const isHit = (n: Node) => !!hit && (n.title + ' ' + n.sub + ' ' + n.line).toLowerCase().includes(hit);
  const under = (e: PE) => { const el = document.elementsFromPoint(e.clientX, e.clientY).map(x => (x as HTMLElement).closest?.('[data-node]') as HTMLElement | null).find(x => x && x.dataset.node !== drag?.n.id); const id = el?.dataset.node || null; const to = id ? byI.get(id) : null; return drag && to && mayDrop(drag.n, to) ? id : null; };
  return <div>
    <div className="cmdbar" style={{ marginBottom: 8 }}><input type="text" placeholder="Find a name or department" value={q} onChange={e => { setQ(e.target.value); if (e.target.value) setShut(new Set()); }} /><Seg value={across ? 'across' : 'down'} options={[['down', 'Top down'], ['across', 'Left to right']]} onChange={v => setDir(v as any)} />
      <span className="sp" /><button className="btn sm" onClick={() => setShut(new Set())}>Open all</button><button className="btn sm" onClick={() => setShut(new Set(nodes.filter(n => n.parent && byI.has(n.parent) && (base.kids.get(n.id) || []).length).map(n => n.id)))}>Close all</button>
      <button className="btn sm" aria-label="Smaller" onClick={() => setZ(v => Math.max(.3, v - .1))}>−</button><button className="btn sm" onClick={fit}>Fit</button><button className="btn sm" aria-label="Larger" onClick={() => setZ(v => Math.min(1.4, v + .1))}>+</button></div>
    <div className="orgbox" ref={box}><div style={{ width: L.w * z + 40, height: L.h * z + 40, position: 'relative' }}><div className="orgin" style={{ width: L.w, height: L.h, transform: `scale(${z})` }}>
      <svg width={L.w} height={L.h} aria-hidden="true">{nodes.map(n => { const a = n.parent && L.at.get(n.parent), b = L.at.get(n.id); if (!a || !b) return null;
        const d = across ? `M${a.x + W} ${a.y + H / 2}H${a.x + W + GY / 2}V${b.y + H / 2}H${b.x}` : `M${a.x + W / 2} ${a.y + H}V${a.y + H + GY / 2}H${b.x + W / 2}V${b.y}`; return <path key={n.id} d={d} />; })}</svg>
      {nodes.map(n => { const a = L.at.get(n.id); if (!a) return null; const ks = L.kids.get(n.id) || []; const dn = drag?.n.id === n.id && drag.moved;
        return <div key={n.id} data-node={n.id} className={`onode ${n.row.kind || 'person'}${n.tone ? ' ' + n.tone : ''}${drag?.over === n.id ? ' over' : ''}${dn ? ' dragging' : ''}${isHit(n) ? ' hit' : ''}`} style={{ left: a.x + (dn ? drag!.x : 0), top: a.y + (dn ? drag!.y : 0), width: W, height: H }} role="button" tabIndex={0} aria-label={`${n.title}, ${n.sub}`}
          onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(n); }}
          onPointerDown={e => { if (e.button || (e.target as HTMLElement).closest('button')) return; from.current = { x: e.clientX, y: e.clientY }; if (e.pointerType !== 'touch') e.currentTarget.setPointerCapture(e.pointerId); setDrag({ n, x: 0, y: 0, over: null, moved: false }); }}
          onPointerMove={e => { if (!drag || drag.n.id !== n.id || e.pointerType === 'touch') return; const x = (e.clientX - from.current.x) / z, y = (e.clientY - from.current.y) / z; const moved = drag.moved || Math.abs(x) + Math.abs(y) > 8; setDrag({ ...drag, x, y, moved, over: moved ? under(e) : null }); }}
          onPointerCancel={() => setDrag(null)}
          onPointerUp={e => { if (!drag || drag.n.id !== n.id) return; const to = drag.moved ? under(e) : null; const was = drag.moved; setDrag(null); if (!was) onOpen(n); else if (to) onDrop(n, byI.get(to)!); }}>
          <small>{n.line}</small><b>{n.title}</b><span>{n.sub}</span>
          {ks.length > 0 && <button className="otog" aria-label={shut.has(n.id) ? 'Open' : 'Close'} onClick={() => setShut(s => { const x = new Set(s); x.has(n.id) ? x.delete(n.id) : x.add(n.id); return x; })}>{shut.has(n.id) ? `+${ks.length}` : '−'}</button>}</div>; })}
    </div></div></div>
  </div>;
}

export function Structure({ unit, start }: { unit: string; start?: 'place' }) {
  const { db, me, role, can: cap } = useData(); const Win = useWindows(); const admin = Win.studioAdmin; const group = Win.structure === 'group'; const mayEdit = Win.structure !== 'none' && (group || me?.unit_id === unit); const save = useSave();
  const [view, setView] = useState<'orgs' | 'people' | 'place'>(start || 'orgs'); const [wide, setWide] = useState(false); const [open, setOpen] = useState<{ org?: string; pos?: string } | null>(null); const [dept, setDept] = useState<Row | null>(null); const [mg, setMg] = useState<{ o: Row; del: boolean } | null>(null);
  const [drop, setDrop] = useState<{ n: Node; to: Node } | null>(null); const [ed, setEd] = useState<Row | null>(null); const [mv, setMv] = useState<{ p: Row; mode: 'transfer' | 'leave' } | null>(null);
  const nodes = useMemo<Node[]>(() => { if (!db) return [];
    if (view === 'orgs') { const list = db.org_units.filter(o => o.active !== false && (wide ? o.kind === 'group' || (o.kind === 'unit' && o.pilot) : o.id === unit || o.unit_id === unit)).sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name));
      return list.map(o => { const h = headOf(db, o); const ppl = db.positions.filter(p => (wide && o.kind === 'unit' ? p.unit_id === o.id : p.org_unit_id === o.id) && p.holder_name && p.id !== h?.id).length;
        return { id: o.id, parent: o.id === unit && !wide ? null : o.parent_id, kind: 'org', row: o, title: o.name, line: KIND[o.kind] || '', sub: `${h?.holder_name ? h.holder_name : o.kind === 'group' ? 'Wagwago Business Group' : 'No head'}${ppl ? ` · ${ppl} ${ppl === 1 ? 'person' : 'people'}` : ''}`, tone: o.kind !== 'group' && !h?.holder_name ? 'nohead' : '', count: ppl }; }); }
    const list = db.positions.filter(p => p.unit_id === unit && p.holder_name && !isVacant(p)); const ids = new Set(list.map(p => p.id)); const rank = [...LEADS, 'employee'];
    return list.sort((a, b) => rank.indexOf(a.role) - rank.indexOf(b.role) || a.holder_name.localeCompare(b.holder_name)).map(p => { const m = managerOf(db, p); return { id: p.id, parent: m && ids.has(m.id) ? m.id : null, kind: 'person', row: { ...p, kind: 'person' }, title: p.holder_name, sub: p.title, line: `${byId(db.org_units, p.org_unit_id)?.name || ''}`, tone: LEADS.includes(p.role) ? 'lead' : '', count: 0 }; });
  }, [db, unit, view, wide]);
  if (!db || !me) return null; const off = needsUpdate(db); const u = byId(db.org_units, unit); if (!u) return null;
  const mayOrg = admin || (mayEdit && !off);
  const inside = (id: string, root: string) => { let o = byId(db.org_units, id), n = 0; while (o && n++ < 9) { if (o.id === root) return true; o = byId(db.org_units, o.parent_id); } return false; };
  const bossOf = (id: string, target: string) => { let p = byId(db.positions, id), n = 0; while (p && n++ < 12) { if (p.id === target) return true; p = managerOf(db, p); } return false; };
  const mayDrop = (n: Node, to: Node) => n.id !== to.id && n.parent !== to.id && (n.kind === 'org' ? mayOrg && n.row.kind !== 'group' && (n.row.kind === 'unit' ? wide && admin && to.row.kind !== 'department' : !wide) && !inside(to.id, n.id) : mayEdit && !bossOf(to.id, n.id));
  const org = open?.org ? byId(db.org_units, open.org) : null; const pos = open?.pos ? byId(db.positions, open.pos) : null;
  const seats = db.positions.filter(p => p.unit_id === unit && p.holder_name); const got = seats.filter(p => p.user_id).length, can = seats.filter(p => !p.user_id && p.email).length;
  const newPerson = (o: Row): Row => ({ org_unit_id: o.id, unit_id: o.unit_id || o.id, role: 'employee', title: '', holder_name: '', email: '', reports_to_position_id: null });
  return <div>
    <div className="row" style={{ margin: '10px 0', flexWrap: 'wrap' }}><Seg value={wide ? 'group' : view} options={[['orgs', 'Departments'], ...(mayEdit ? [['place', 'Place people'] as [string, string]] : []), ['people', 'Reporting lines'], ...(group && cap('seeGroup') ? [['group', 'Whole Group'] as [string, string]] : [])] as [string, string][]} onChange={v => { setWide(v === 'group'); setView(v === 'people' || v === 'place' ? v : 'orgs'); }} />
      <span className="sp" />
      {!wide && <span className="mini">{seats.length} people · {got} in the app · {can} can sign in · {seats.length - got - can} without email</span>}
      {mayOrg && !wide && view === 'orgs' && <button className="btn pri" onClick={() => setDept({ kind: 'department', parent_id: unit, unit_id: unit, name: '' })}>+ Department</button>}
      {mayEdit && !wide && <button className="btn" onClick={() => setEd(newPerson(u))}>+ Person</button>}</div>
    {view !== 'place' && <p className="note" style={{ margin: '0 0 8px' }}>{view === 'people' ? 'Who reports to whom. Drag a person onto their new manager.' : wide ? 'Every unit. Drag a unit under the office it reports to.' : 'What sits under what. Drag a box onto another to move it; click a box to edit it, see its people or add someone.'}</p>}
    {view === 'place' ? <PlacePeople key={unit} unit={unit} onPerson={id => setOpen({ pos: id })} /> : !nodes.length ? <Empty>Nobody here yet.</Empty> : <Chart key={view + wide + unit} fresh={view + wide + unit} nodes={nodes} mayDrop={mayDrop} onDrop={(n, to) => setDrop({ n, to })} onOpen={n => setOpen(n.kind === 'org' ? { org: n.id } : { pos: n.id })} />}

    {drop && <Modal title="Move?" onClose={() => setDrop(null)}><p>{drop.n.kind === 'org' ? <><b>{drop.n.title}</b> will sit under <b>{drop.to.title}</b>{drop.n.row.kind !== 'unit' && (byId(db.org_units, drop.to.id)?.kind === 'unit' ? '' : ', as a division')}. Its people, objectives and results move with it.</> : <><b>{drop.n.title}</b> will report to <b>{drop.to.title}</b>. Their department stays {drop.n.line}; approvals go to the new manager.</>}</p>
      <div className="row end"><button className="btn" onClick={() => setDrop(null)}>Cancel</button><button className="btn pri" onClick={async () => { const { n, to } = drop; const ok = n.kind === 'person' ? await save(() => sb.rpc('set_reports_to', { pid: n.id, boss: to.id }), ['positions'], 'Reporting line changed')
        : n.row.kind === 'unit' ? await save(() => sb.from('org_units').update({ parent_id: to.id }).eq('id', n.id), ['org_units'], 'Moved')
        : await saveDept(save, db, admin, { ...n.row, parent_id: to.id, kind: to.row.kind === 'unit' ? 'department' : 'division' }, 'Moved'); if (ok) setDrop(null); }}>Move</button></div></Modal>}

    {org && <OrgPanel o={org} mayOrg={mayOrg && org.kind !== 'group'} mayEdit={mayEdit || group} admin={admin} off={off} onClose={() => setOpen(null)} onEdit={() => setDept({ ...org })} onAdd={() => setDept({ kind: org.kind === 'unit' ? 'department' : 'division', parent_id: org.id, unit_id: org.unit_id || org.id, name: '' })} onMerge={del => setMg({ o: org, del })} onPerson={id => setOpen({ pos: id })} onNew={() => setEd(newPerson(org))} />}
    {pos && <PersonPanel p={pos} admin={admin} onClose={() => setOpen(null)} onOrg={() => setOpen({ org: pos.org_unit_id })} onEdit={() => setEd({ ...pos, title: pos.title_raw ?? pos.title })} onMove={mode => setMv({ p: pos, mode })} />}
    {dept && <DeptModal ed={dept} setEd={setDept} unit={dept.unit_id || unit} admin={admin} />}
    {mg && <MergeModal mg={mg} unit={mg.o.unit_id} onClose={ok => { setMg(null); if (ok) setOpen(null); }} />}
    {ed && <PersonModal ed={ed} setEd={setEd} />}
    {mv && <MovePerson pos={mv.p} mode={mv.mode} wide={admin} onClose={() => { setMv(null); setOpen(null); }} />}
  </div>;
}

function OrgPanel({ o, mayOrg, mayEdit, admin, off, onClose, onEdit, onAdd, onMerge, onPerson, onNew }: { o: Row; mayOrg: boolean; mayEdit: boolean; admin: boolean; off: boolean; onClose: () => void; onEdit: () => void; onAdd: () => void; onMerge: (del: boolean) => void; onPerson: (id: string) => void; onNew: () => void }) {
  const { db } = useData(); const save = useSave(); const [pick, setPick] = useState(''); const [hq, setHq] = useState(false); if (!db) return null;
  const h = headOf(db, o); const rank = [...GROUP, ...LEADS, 'employee']; const ppl = db.positions.filter(p => p.org_unit_id === o.id && p.holder_name).sort((a, b) => (a.id === h?.id ? -1 : b.id === h?.id ? 1 : 0) || rank.indexOf(a.role) - rank.indexOf(b.role) || a.holder_name.localeCompare(b.holder_name)); const kids = db.org_units.filter(x => x.parent_id === o.id && x.active !== false);
  const cand = db.positions.filter(p => p.unit_id === (o.unit_id || o.id) && p.holder_name && (p.id !== h?.id || p.acting) && !GROUP.includes(p.role) && p.role !== 'unit_head').sort((a, b) => (a.org_unit_id === o.id ? 0 : 1) - (b.org_unit_id === o.id ? 0 : 1) || a.holder_name.localeCompare(b.holder_name));
  const setHead = async () => { const p = byId(db.positions, pick); if (!p) return; const r = HEAD_ROLE[o.kind];
    // an empty head seat owns the department's objectives, so the person goes into it; otherwise they get the head role where they are
    if (p.acting && p.org_unit_id === o.id) { if (await save(() => sb.rpc('set_acting_head', { p_org: o.id, p_pid: p.id, p_keep: true }), ['positions'], `${p.holder_name} now heads ${o.name}`)) { setHq(false); setPick(''); } return; }
    const ok = h && isVacant(h) ? await save(() => sb.rpc('merge_position', { from_pos: p.id, into_pos: h.id }), ['positions', 'objectives', 'key_results', 'activity_plan_lines'], `${p.holder_name} now heads ${o.name}`)
      : await save(async () => { if (h && !h.acting) { const x = await savePerson({ ...h, role: 'employee' }); if (x.error) return x; } return savePerson({ ...p, role: r, org_unit_id: o.id }); }, ['positions'], `${p.holder_name} now heads ${o.name}`);
    if (ok) { setHq(false); setPick(''); } };
  const act = (pid: string | null) => save(() => sb.rpc('set_acting_head', { p_org: o.id, p_pid: pid }), ['positions', 'org_units'], pid ? `${byId(db.positions, pid)?.holder_name} is the acting head` : 'No acting head');
  const mates = o.kind === 'department' || o.kind === 'division' ? ppl.filter(p => p.role === 'employee' || p.acting) : []; const needs = (!h?.holder_name || !!h?.acting) && !ppl.some(p => p.role !== 'employee' && !p.acting) && mates.length > 0;
  const sc = orgScore(db, o.id, currentPeriod('Q'));
  return <Drawer title={o.name} onClose={onClose}>
    <p className="note">{KIND[o.kind]}{o.kind !== 'group' && o.kind !== 'unit' ? ` under ${byId(db.org_units, o.parent_id)?.name}` : ''} · {ppl.length} {ppl.length === 1 ? 'person' : 'people'}{kids.length ? ` · ${kids.length} below it` : ''}{sc != null ? ` · ${pct(sc)} this quarter` : ''}</p>
    {mayOrg && <div className="row" style={{ flexWrap: 'wrap' }}><button className="btn sm" disabled={o.kind === 'unit' && !admin} onClick={onEdit}>{o.kind === 'unit' ? 'Rename' : 'Rename or move'}</button><button className="btn sm" onClick={onAdd}>+ {o.kind === 'unit' ? 'Department' : 'Division'} under it</button>{o.kind !== 'unit' && <><button className="btn sm" disabled={off} onClick={() => onMerge(false)}>Merge into…</button><button className="btn sm" disabled={off} style={{ color: 'var(--bad)' }} onClick={() => onMerge(true)}>Delete</button></>}</div>}
    {mayOrg && off && o.kind !== 'unit' && <p className="note">Merge and delete open once the database update is applied.</p>}
    {o.kind !== 'group' && <div><h4>Head</h4><div className="row"><span style={{ flex: 1 }}>{h?.holder_name ? <><b>{h.holder_name}</b>{h.acting && <> <Pill tone="info">acting</Pill></>}<div className="mini">{h.title}</div></> : <span className="note">Nobody yet. Work and approvals go to the next head above.</span>}</span>{mayEdit && <button className="btn sm" onClick={() => setHq(!hq)}>{h?.acting ? 'Place a head' : h?.holder_name ? 'Change head' : 'Choose head'}</button>}</div>
      {mayEdit && needs && <label className="f" style={{ marginTop: 6 }}>Acting head until then<select value={h?.acting ? h.id : ''} onChange={e => act(e.target.value || null)}><option value="">Nobody</option>{mates.map(p => <option key={p.id} value={p.id}>{p.holder_name}</option>)}</select><span className="mini">They see and edit the department’s plan and people’s work, and approve for it. It ends by itself when a head is placed. Their own result is still measured as a team member.</span></label>}
      {hq && <div className="card stack" style={{ marginTop: 8 }}><label className="f">Who heads {o.name}<select value={pick} onChange={e => setPick(e.target.value)}><option value="">Choose…</option>{cand.map(p => <option key={p.id} value={p.id}>{p.holder_name} · {byId(db.org_units, p.org_unit_id)?.name}</option>)}</select></label>
        <p className="note">{h?.holder_name && !h.acting ? `${h.holder_name} becomes a team member of ${o.name}. If they left or moved during the year, open their name and use Left or replaced, or Transfer, so results stay with the right months.` : 'They take over the department’s own objectives.'} Not in the list? Add them with + Person first.</p><div className="row end"><button className="btn sm pri" disabled={!pick} onClick={setHead}>Save</button></div></div>}</div>}
    <div><div className="row"><h4 style={{ flex: 1 }}>People</h4>{mayEdit && o.kind !== 'group' && <button className="btn sm" onClick={onNew}>+ Person</button>}</div>{ppl.length ? ppl.map(p => { const s = signIn(p); return <div key={p.id} className="lg row click" role="button" tabIndex={0} onClick={() => onPerson(p.id)} onKeyDown={e => { if (e.key === 'Enter') onPerson(p.id); }}><span style={{ flex: 1 }}>{p.holder_name}<div className="mini">{p.title}{p.role !== 'employee' ? ` · ${roleName(p)}` : ''}</div></span><span data-tip={s.tip}><Pill tone={s.tone}>{s.t}</Pill></span></div>; }) : <p className="note">Nobody directly in {o.name}.</p>}</div>
    {kids.length > 0 && <div><h4>Below it</h4>{kids.map(k => <div key={k.id} className="lg row"><span style={{ flex: 1 }}>{k.name}<div className="mini">{headOf(db, k)?.holder_name || 'No head'}</div></span></div>)}</div>}
  </Drawer>;
}

function PersonPanel({ p, admin, onClose, onOrg, onEdit, onMove }: { p: Row; admin: boolean; onClose: () => void; onOrg: () => void; onEdit: () => void; onMove: (m: 'transfer' | 'leave') => void }) {
  const { db, me, role } = useData(); const Win = useWindows(); const save = useSave(); if (!db) return null; const edit = rolesFor(role, Win.structure).includes(p.role) && (Win.structure === 'group' || p.unit_id === me?.unit_id) && (admin || p.user_id !== me?.user_id); const auto = scopeOf(db, { ...p, structure_scope: null }); const SC = { none: 'nothing', unit: 'their own unit', group: 'every unit' }; const s = signIn(p); const m = managerOf(db, p); const r = personResult(db, p, currentPeriod('Q')); const team = db.positions.filter(x => x.holder_name && managerOf(db, x)?.id === p.id);
  const lead = edit || (role !== 'employee' && p.user_id !== me?.user_id && !GROUP.includes(p.role)); const Line = ({ l, v }: { l: string; v: React.ReactNode }) => <div className="lg row"><span className="note" style={{ width: 120 }}>{l}</span><span style={{ flex: 1 }}>{v}</span></div>;
  return <Drawer title={p.holder_name || p.title} onClose={onClose}>
    <div><Line l="Job title" v={p.title} /><Line l="Department" v={<button className="linkbtn" onClick={onOrg}>{byId(db.org_units, p.org_unit_id)?.name}</button>} /><Line l="Role in the app" v={roleName(p) + (p.group_access ? ' + Group Strategy access' : '')} /><Line l="Reports to" v={m ? `${m.holder_name}${p.reports_to_position_id ? '' : ' (nearest head above)'}` : '—'} /><Line l="Access" v={<><Pill tone={s.tone}>{s.t}</Pill> <span className="mini">{s.tip}</span></>} />{seesPerson(db, p.id) && <Line l="This quarter" v={pct(r.R)} />}</div>
    <div className="row" style={{ flexWrap: 'wrap' }}>{edit && <button className="btn sm pri" onClick={onEdit}>Edit</button>}{lead && <button className="btn sm" onClick={() => onMove('transfer')}>Transfer to another department</button>}{lead && !GROUP.includes(p.role) && <button className="btn sm" onClick={() => onMove('leave')}>Left or replaced</button>}</div>
    {admin && !GROUP.includes(p.role) && <label className="f">May edit the structure, people and titles of<select value={p.structure_scope || ''} onChange={e => save(() => sb.from('positions').update({ structure_scope: e.target.value || null }).eq('id', p.id), ['positions'], 'Saved')}><option value="">Automatic: {SC[auto]}</option><option value="none">Nothing</option><option value="unit">Their own unit</option><option value="group">Every unit</option></select></label>}
    {admin && !GROUP.includes(p.role) && 'group_access' in p && p.user_id !== me?.user_id && <label className="row" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><input type="checkbox" checked={!!p.group_access} onChange={e => { if (!e.target.checked || confirm(`Give ${p.holder_name} Group Strategy access? They can then see and change every unit, its people and the configuration.`)) save(() => sb.rpc('set_group_access', { pid: p.id, v: e.target.checked }), ['positions'], 'Saved'); }} /><span><b>Group Strategy access</b><div className="note">On top of their own role: every unit, approvals and configuration.</div></span></label>}
    {admin && !GROUP.includes(p.role) && 'hr_view' in p && <label className="row" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><input type="checkbox" checked={hrScope(db, [p]) !== 'none'} onChange={e => save(() => sb.rpc('set_hr_view', { pid: p.id, v: e.target.checked }), ['positions'], 'Saved')} /><span><b>HR view</b><div className="note">Can open a separate view with everyone’s results, to read. HR heads have it already.</div></span></label>}
    {admin && !GROUP.includes(p.role) && 'finance_view' in p && <label className="row" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><input type="checkbox" checked={financeScope(db, [p])} onChange={e => save(() => sb.rpc('set_finance_view', { pid: p.id, v: e.target.checked }), ['positions'], 'Saved')} /><span><b>Finance view</b><div className="note">Can open a separate view with the financial figures of every unit, to read. Group finance heads have it already.</div></span></label>}
    {team.length > 0 && <div><h4>Reports to {String(p.holder_name).split(' ')[0]} · {team.length}</h4>{team.slice(0, 60).map(x => <div key={x.id} className="lg">{x.holder_name}<div className="mini">{x.title}</div></div>)}</div>}
  </Drawer>;
}

/** Add or edit one person: who, where, what they do, who they report to and how they get in. */
function PersonModal({ ed, setEd }: { ed: Row; setEd: (r: Row | null) => void }) {
  const { db, role, me, can } = useData(); const Win = useWindows(); const save = useSave(); const [warn, setWarn] = useState(''); const [other, setOther] = useState(false); if (!db) return null; const twins = ed.id ? [] : sameName(db, ed.holder_name || '');
  const units = db.org_units.filter(o => o.kind === 'unit' && o.active !== false && ((Win.structure === 'group' && can('seeGroup')) || o.id === ed.unit_id || o.id === me?.unit_id)); const locked = !!ed.id && !!byId(db.positions, ed.id)?.user_id && !Win.studioAdmin; const uid = ed.unit_id; const orgs = db.org_units.filter(o => (o.unit_id === uid || o.id === uid) && o.active !== false); const old = ed.id ? byId(db.positions, ed.id) : null; const moved = !!old && old.org_unit_id !== ed.org_unit_id;
  const bosses = db.positions.filter(p => p.holder_name && p.id !== ed.id && (p.unit_id === uid || GROUP.includes(p.role))).sort((a, b) => a.holder_name.localeCompare(b.holder_name)); const em = String(ed.email || '').trim().toLowerCase(); const dup = em && (db.positions_all || db.positions).find(p => p.id !== ed.id && p.status !== 'Archived' && String(p.email || '').toLowerCase() === em);
  const go = async () => { if (em && !/^\S+@\S+\.\S+$/.test(em)) return setWarn('That email does not look right.'); if (dup) return setWarn(`${dup.holder_name || dup.title} already has that email. Open their name and move them instead.`);
    if (await save(() => savePerson({ ...ed, title_raw: undefined, email: em || null }), ['positions'], ed.id ? 'Saved' : em ? 'Added. They get in when they open Planning from the tracker with that email' : 'Added')) setEd(null); };
  return <Modal title={ed.id ? `Edit ${old?.holder_name || 'person'}` : 'Add a person'} onClose={() => setEd(null)}>
    <div className="g2"><label className="f">Full name<input type="text" autoFocus value={ed.holder_name || ''} onChange={e => setEd({ ...ed, holder_name: e.target.value })} /></label><label className="f">Job title<input type="text" value={ed.title || ''} placeholder="e.g. Operations head" onChange={e => setEd({ ...ed, title: e.target.value })} /></label></div>
    {twins.length > 0 && <div className="banner warn"><b>Already listed?</b>{twins.map(t => <div key={t.id} className="row" style={{ marginTop: 4 }}><span style={{ flex: 1 }}>{t.holder_name} · {t.title} · {byId(db.org_units, t.org_unit_id)?.name}</span>{(Win.structure === 'group' || t.unit_id === me?.unit_id) && <button className="btn sm" onClick={() => { setWarn(''); setEd({ ...t, title: t.title_raw ?? t.title, email: t.email || ed.email }); }}>Use this one</button>}</div>)}<label className="row mini" style={{ gap: 6, marginTop: 6 }}><input type="checkbox" checked={other} onChange={e => setOther(e.target.checked)} />This is a different person</label></div>}
    <div className="g2"><label className="f">Unit<select value={uid} onChange={e => setEd({ ...ed, unit_id: e.target.value, org_unit_id: e.target.value, reports_to_position_id: null })}>{units.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <label className="f">Department<select value={ed.org_unit_id} onChange={e => setEd({ ...ed, org_unit_id: e.target.value })}>{orgs.map(o => <option key={o.id} value={o.id}>{o.id === uid ? `${o.name} (directly under the unit)` : o.name}</option>)}</select></label></div>
    <div className="g2"><label className="f">Role in the app<select value={ed.role} onChange={e => setEd({ ...ed, role: e.target.value })}>{rolesFor('', Win.structure).concat(GROUP.includes(ed.role) ? [ed.role] : []).map(r => <option key={r} value={r}>{ROLE_NAME[r as keyof typeof ROLE_NAME]}</option>)}</select></label>
      <label className="f">Reports to<select value={ed.reports_to_position_id || ''} onChange={e => setEd({ ...ed, reports_to_position_id: e.target.value || null })}><option value="">Automatic: the nearest head above</option>{bosses.map(p => <option key={p.id} value={p.id}>{p.holder_name} · {p.title}</option>)}</select></label></div>
    <label className="f">Work email<input type="email" disabled={locked} value={ed.email || ''} placeholder="They get this seat the first time they sign in with it" onChange={e => { setWarn(''); setEd({ ...ed, email: e.target.value }); }} /></label>
    {ed.role !== 'employee' && ed.org_unit_id === uid && ed.role !== 'unit_head' && <p className="banner warn">A {ROLE_NAME[ed.role as keyof typeof ROLE_NAME].toLowerCase()} normally sits in a department. Placed directly under the unit, nobody is shown under them.</p>}
    {moved && <p className="banner">This corrects a department that was recorded wrongly: the whole year moves with them. If they changed department during the year, use Transfer instead.</p>}
    {warn && <p className="banner warn">{warn}</p>}
    <div className="row end"><button className="btn" onClick={() => setEd(null)}>Cancel</button><button className="btn pri" disabled={!String(ed.holder_name || '').trim() || (twins.length > 0 && !other)} onClick={go}>{ed.id ? 'Save' : 'Add'}</button></div>
  </Modal>;
}
