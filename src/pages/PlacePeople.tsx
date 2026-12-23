/* Structure → Place people: every department is a box with its people. Drag a person (or several) into another department, or drag someone who is
   waiting into the department or onto the name that is already there for them. */
import { useMemo, useState, type DragEvent } from 'react';
import { useData, useSave, useWindows, byId, rolesFor, ROLE_NAME, type DB, type Row } from '../lib/data';
import { curMonth, MONTHS } from '../lib/calc';
import { sb } from '../lib/supabase';
import { Modal, Pill } from '../lib/ui';
import { headOf, signIn } from './OrgDesign';

const words = (x: string) => String(x || '').toLowerCase().trim().split(/[^\p{L}]+/u).filter(Boolean);
/** How alike two names are: shared words, first name first, small spelling differences allowed. */
const near = (a: string, b: string) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b.slice(0, 4)) && Math.abs(a.length - b.length) < 3));
export const alike = (a: string, b: string) => { const x = words(a), y = words(b); if (!x.length || !y.length) return 0; let n = 0; x.forEach((w, i) => { if (y.some((v, j) => near(w, v) && (i === j || i > 0))) n += i === 0 ? 1.2 : 1; }); return near(x[0], y[0]) ? n / Math.min(x.length, y.length) : 0; };
export const waiting = (db: DB, me: Row | null) => db.position_claims.filter(c => c.status === 'Pending' && c.user_id !== me?.user_id);
const CLAIM_T = ['position_claims', 'positions'];

/** Let one waiting person in: the name already listed for them, or a new seat. */
export function LetIn({ c, org, seat, onClose }: { c: Row; org?: string; seat?: string; onClose: () => void }) {
  const { db, me, role, units, unit: selUnit } = useData(); const W = useWindows(); const save = useSave();
  const s0 = seat ? byId(db!.positions, seat) : undefined; const all = W.structure === 'group';
  const guess = useMemo(() => { if (!db || s0 || org) return undefined; return db.positions.filter(p => !p.user_id && p.holder_name && (!c.unit_id || p.unit_id === c.unit_id)).map(p => ({ p, k: alike(c.full_name, p.holder_name) })).filter(x => x.k >= 1).sort((a, b) => b.k - a.k)[0]?.p; }, [db, c, org, s0]);
  const start = s0 || byId(db!.positions, c.position_id) || guess; const [o, setO] = useState<string>(start?.org_unit_id || org || c.org_unit_id || c.unit_id || (all ? selUnit : me?.unit_id) || ''); const [s, setS] = useState<string>(start?.id || ''); const [title, setTitle] = useState(''); const [r, setR] = useState<string>(c.want_role || 'employee'); if (!db) return null;
  const u = byId(db.org_units, o)?.unit_id || o; const orgs = db.org_units.filter(x => (x.unit_id === u || x.id === u) && x.active !== false).sort((a, b) => (a.id === u ? -1 : b.id === u ? 1 : a.name.localeCompare(b.name)));
  const may = rolesFor(role, W.structure); const free = db.positions.filter(p => p.org_unit_id === o && !p.user_id && may.includes(p.role)).map(p => ({ p, k: p.holder_name ? alike(c.full_name, p.holder_name) : 0 })).sort((a, b) => b.k - a.k || String(a.p.holder_name || '~').localeCompare(String(b.p.holder_name || '~'))); const chosen = free.find(x => x.p.id === s)?.p;
  return <Modal title={`Let ${c.full_name || c.email} in`} onClose={onClose}>
    <p className="note">{c.email}{c.note ? ` · ${c.note}` : ''}</p>
    {start && start.id === s && !s0 && <div className="banner">{start.holder_name} is already listed in {byId(db.org_units, start.org_unit_id)?.name}. If it is the same person, press Let in and the existing plan is theirs.</div>}
    <div className="g2">{all && <label className="f">Unit<select value={u} onChange={e => { setO(e.target.value); setS(''); }}>{units.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}{!units.some(x => x.id === u) && <option value={u}>{byId(db.org_units, u)?.name || 'Choose…'}</option>}</select></label>}
      <label className="f">Department<select value={o} onChange={e => { setO(e.target.value); setS(''); }}>{orgs.map(x => <option key={x.id} value={x.id}>{x.id === u ? `${x.name} (directly under the unit)` : x.name}</option>)}</select></label></div>
    <label className="f">Are they already listed there?<select value={s} onChange={e => setS(e.target.value)}><option value="">No, add them as a new person</option>{free.map(({ p, k }) => <option key={p.id} value={p.id}>{p.holder_name ? `${p.holder_name} · ${p.title}` : `Empty seat · ${p.title}`}{k >= 1 ? '  (similar name)' : ''}</option>)}</select></label>
    <div className="g2"><label className="f">Job title<input type="text" value={title} placeholder={chosen?.title || 'e.g. Operations head'} onChange={e => setTitle(e.target.value)} /></label>
      <label className="f">Role in the app<select value={chosen ? chosen.role : r} disabled={!!chosen} onChange={e => setR(e.target.value)}>{may.filter(x => rolesFor('', 'group').includes(x) || x === chosen?.role).map(x => <option key={x} value={x}>{ROLE_NAME[x as keyof typeof ROLE_NAME]}</option>)}</select></label></div>
    <div className="row end"><button className="btn" style={{ marginRight: 'auto', color: 'var(--bad)' }} onClick={async () => { if (await save(() => sb.rpc('decide_claim', { cid: c.id, approve: false, pid: null }), CLAIM_T, 'Refused')) onClose(); }}>Refuse</button><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!o} onClick={async () => { if (await save(() => sb.rpc('place_waiting', { cid: c.id, p_org: o, p_seat: s || null, p_title: title.trim() || null, p_role: chosen ? chosen.role : r }), CLAIM_T, `${c.full_name || c.email} is in`)) onClose(); }}>Let in</button></div>
  </Modal>;
}

export function PlacePeople({ unit, onPerson }: { unit: string; onPerson: (id: string) => void }) {
  const { db, me, role } = useData(); const W = useWindows(); const save = useSave(); const { reload, toast } = useData() as any; const [q, setQ] = useState(''); const [sel, setSel] = useState<Set<string>>(new Set()); const [over, setOver] = useState(''); const [mv, setMv] = useState<{ ids: string[]; to: string } | null>(null); const [how, setHow] = useState<'fix' | 'move'>('fix'); const [m, setM] = useState(curMonth()); const [busy, setBusy] = useState(false); const [inn, setInn] = useState<{ c: Row; org?: string; seat?: string } | null>(null);
  if (!db || !me) return null; const all = W.structure === 'group'; const may = rolesFor(role, W.structure);
  const orgs: { o: Row; d: number }[] = []; const walk = (id: string, d: number) => { const o = byId(db.org_units, id); if (!o || o.active === false) return; orgs.push({ o, d }); db.org_units.filter(x => x.parent_id === id && x.id !== id).sort((a, b) => a.name.localeCompare(b.name)).forEach(x => walk(x.id, d + 1)); }; walk(unit, 0);
  const wait = waiting(db, me).filter(c => c.unit_id === unit || (all && !c.unit_id)); const elsewhere = all ? waiting(db, me).length - wait.length : 0; const hit = (x: string) => !q || x.toLowerCase().includes(q.toLowerCase());
  const canMove = (p: Row) => may.includes(p.role) && (p.user_id !== me.user_id || W.studioAdmin); const tog = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const drop = (org: string, seat?: Row) => (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(''); const d = e.dataTransfer.getData('text/plain'); if (d.startsWith('w:')) { const c = db.position_claims.find(x => x.id === d.slice(2)); if (c) setInn({ c, org, seat: seat && !seat.user_id ? seat.id : undefined }); return; }
    const id = d.slice(2); const ids = (sel.has(id) ? Array.from(sel) : [id]).filter(x => byId(db.positions, x)?.org_unit_id !== org); if (ids.length) { setHow('fix'); setMv({ ids, to: org }); } };
  const go = async () => { if (!mv) return; setBusy(true); const bad: string[] = []; for (const id of mv.ids) { const { error } = how === 'fix' ? await sb.rpc('set_position_org', { pid: id, org: mv.to }) : await sb.rpc('transfer_person', { pid: id, to_org: mv.to, from_m: m }); if (error) bad.push(`${byId(db.positions, id)?.holder_name}: ${error.message}`); }
    await reload(['positions', 'position_history', 'activity_plan_lines', 'objectives', 'key_results']); setBusy(false); toast(bad.length ? `Not moved: ${bad.join('; ')}` : `Moved ${mv.ids.length}`); if (!bad.length) setSel(new Set()); setMv(null); };
  void save; const tn = mv && byId(db.org_units, mv.to)?.name;
  return <div className="place">
    <aside className="ptray"><h4>Waiting to get in · {wait.length}</h4>{wait.length ? wait.filter(c => hit(c.full_name || c.email)).map(c => <div key={c.id} className="pchip wait" draggable onDragStart={e => e.dataTransfer.setData('text/plain', 'w:' + c.id)}><span><b>{c.full_name || c.email}</b><small>{c.note || c.email}</small></span><button className="btn sm pri" onClick={() => setInn({ c })}>Let in</button></div>) : <p className="note">Nobody. People who open Planning from the tracker for the first time wait here.</p>}{elsewhere > 0 && <p className="mini">{elsewhere} more in other units. Choose the unit above.</p>}
      {wait.length > 0 && <p className="mini">Drag a name into a department, or onto their own name if it is already there.</p>}</aside>
    <div><div className="cmdbar" style={{ marginBottom: 8 }}><input type="text" placeholder="Find a name" value={q} onChange={e => setQ(e.target.value)} />{sel.size > 0 ? <><b>{sel.size} selected</b><select value="" aria-label="Move the selected people to" onChange={e => { if (e.target.value) { setHow('fix'); setMv({ ids: Array.from(sel), to: e.target.value }); } }}><option value="">Move to…</option>{orgs.map(({ o, d }) => <option key={o.id} value={o.id}>{'\u2003'.repeat(d)}{o.name}</option>)}</select><button className="btn sm" onClick={() => setSel(new Set())}>Clear</button></> : <span className="note">Drag a person into another department. To move several, tick them first.</span>}</div>
      <div className="pgrid">{orgs.map(({ o, d }) => { const h = headOf(db, o); const ppl = db.positions.filter(p => p.org_unit_id === o.id && p.holder_name).sort((a, b) => (a.id === h?.id ? -1 : b.id === h?.id ? 1 : 0) || a.holder_name.localeCompare(b.holder_name)); const show = ppl.filter(p => hit(p.holder_name + ' ' + p.title)); if (q && !show.length) return null;
        return <section key={o.id} className={'pcol' + (over === o.id ? ' over' : '')} onDragOver={e => { e.preventDefault(); if (over !== o.id) setOver(o.id); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as any)) setOver(''); }} onDrop={drop(o.id)}><h4>{d > 1 && <small>{byId(db.org_units, o.parent_id)?.name} ›</small>}{o.name} <span className="mini">{ppl.length}</span></h4>
          <div className="plist">{show.map(p => { const x = signIn(p); return <div key={p.id} className={'pchip' + (sel.has(p.id) ? ' on' : '')} draggable={canMove(p)} onDragStart={e => { e.stopPropagation(); e.dataTransfer.setData('text/plain', 'p:' + p.id); }} onDragOver={e => e.preventDefault()} onDrop={drop(o.id, p)}>{canMove(p) ? <input type="checkbox" aria-label={`Select ${p.holder_name}`} checked={sel.has(p.id)} onChange={() => tog(p.id)} /> : <i />}<button className="pname" onClick={() => onPerson(p.id)}><b>{p.holder_name}</b><small>{p.title}</small></button><span className={'dot ' + x.tone} data-tip={x.t + ': ' + x.tip} /></div>; })}{!ppl.length && <p className="mini">Empty. Drop people here.</p>}</div></section>; })}</div></div>
    {mv && <Modal title={`Move ${mv.ids.length === 1 ? byId(db.positions, mv.ids[0])?.holder_name : mv.ids.length + ' people'} to ${tn}`} onClose={() => setMv(null)}>
      <label className="row" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><input type="radio" checked={how === 'fix'} onChange={() => setHow('fix')} /><span><b>The list was wrong</b><div className="note">They have been in {tn} all year. Their whole year counts there.</div></span></label>
      <label className="row" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><input type="radio" checked={how === 'move'} onChange={() => setHow('move')} /><span><b>They changed department this year</b><div className="note">What they did before stays with the old department, and planned work from then on stays there for whoever takes over.</div></span></label>
      {how === 'move' && <label className="f">First month in {tn}<select value={m} onChange={e => setM(+e.target.value)}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select></label>}
      {mv.ids.length > 1 && <p className="mini">{mv.ids.map(id => byId(db.positions, id)?.holder_name).join(', ')}</p>}
      <div className="row end"><button className="btn" onClick={() => setMv(null)}>Cancel</button><button className="btn pri" disabled={busy} onClick={go}>{busy ? 'Moving…' : 'Move'}</button></div></Modal>}
    {inn && <LetIn c={inn.c} org={inn.org} seat={inn.seat} onClose={() => setInn(null)} />}
  </div>;
}

/** The waiting list as a plain list, with one button per person; used in People & access. */
export function WaitingList({ always, unit }: { always?: boolean; unit?: string }) {
  const { db, me } = useData(); const save = useSave(); const [inn, setInn] = useState<Row | null>(null); if (!db) return null;
  const list = waiting(db, me).filter(c => !unit || !c.unit_id || c.unit_id === unit); const fresh = db.position_claims.filter(c => c.status === 'Linked' && c.user_id !== me?.user_id && c.created_at > new Date(Date.now() - 14 * 864e5).toISOString() && (!unit || c.unit_id === unit));
  if (!list.length && !fresh.length) return always ? <div className="empty">Nobody is waiting.</div> : null;
  const place = (c: Row) => [byId(db.org_units, c.unit_id)?.name, c.org_unit_id !== c.unit_id && byId(db.org_units, c.org_unit_id)?.name].filter(Boolean).join(' › ') || 'Unit not known';
  return <div className="card stack" style={{ marginBottom: 14 }}>
    {list.length > 0 && <><h2>Waiting to get in · {list.length}</h2>{list.map(c => <div key={c.id} className="lg row"><span style={{ flex: 1 }}><b>{c.full_name || c.email}</b><div className="mini">{place(c)}{c.want_role && c.want_role !== 'employee' ? ` · asks to be ${ROLE_NAME[c.want_role as keyof typeof ROLE_NAME].toLowerCase()}` : ''}{c.note ? ` · ${c.note}` : ''}</div></span><button className="btn sm pri" onClick={() => setInn(c)}>Let in</button></div>)}</>}
    {fresh.length > 0 && <details><summary className="linkbtn">Joined by themselves in the last 14 days · {fresh.length}</summary>{fresh.map(c => <div key={c.id} className="lg row"><span style={{ flex: 1 }}>{c.full_name || c.email}<div className="mini">{place(c)}</div></span><Pill tone="good">In</Pill><button className="btn sm" onClick={() => { if (confirm(`Take ${c.full_name || c.email} out again? Their seat stays; only the sign-in is removed.`)) save(() => sb.rpc('decide_claim', { cid: c.id, approve: false, pid: null }), CLAIM_T, 'Removed'); }}>Undo</button></div>)}</details>}
    {inn && <LetIn c={inn} onClose={() => setInn(null)} />}
  </div>;
}
