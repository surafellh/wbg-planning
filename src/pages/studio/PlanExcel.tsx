import { useMemo, useRef, useState } from 'react';
import { useData, useSave, byId, type Row } from '../../lib/data';
import { sb, SPACE } from '../../lib/supabase';
import { MONTHS, fmt } from '../../lib/calc';
import { Modal, Pill } from '../../lib/ui';
import { flowOn, useApprover, useAsk } from '../work/Approvals';
import { buildTemplate, readTemplate, withoutPlan, planKrs, type Parsed } from '../../lib/activitySheet';

/** "Excel" on the activity plan: download a template with the key results already in it, fill it in, upload it, check it, add it. */
export function PlanExcel({ onClose }: { onClose: () => void }) {
  const { db, unit, can, me, toast, user } = useData(); const save = useSave(); const ask = useAsk(); const who2 = useApprover(); const planner = can('editPlan') && !!unit; const file = useRef<HTMLInputElement>(null);
  const [who, setWho] = useState<string>(''); const [busy, setBusy] = useState(''); const [res, setRes] = useState<{ name: string; rows: Parsed[]; error?: string } | null>(null);
  const none = useMemo(() => db && planner ? withoutPlan(db, unit!) : [], [db, planner, unit]);
  if (!db) return null;
  const all = planner ? db.positions.filter(p => p.unit_id === unit && p.holder_name && !p.okr_excluded && p.status !== 'Archived').sort((a, b) => String(a.holder_name).localeCompare(b.holder_name)) : [];
  const orgs = db.org_units.filter(o => all.some(p => p.org_unit_id === o.id)).sort((a, b) => String(a.name).localeCompare(b.name));
  const sel = who || (planner && none.length ? 'none' : 'me');
  const people: Row[] = !planner || sel === 'me' ? (me ? [me] : []) : sel === 'none' ? none : sel.startsWith('o:') ? all.filter(p => p.org_unit_id === sel.slice(2)) : all.filter(p => p.id === sel);
  const nKr = people.reduce((n, p) => n + planKrs(db, p).filter(k => k.measure !== 'rollup').length, 0);
  async function download() {
    setBusy('down');
    try { const buf = await buildTemplate(db!, people, SPACE); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const n = people.length === 1 ? people[0].holder_name : sel.startsWith('o:') ? byId(db!.org_units, sel.slice(2))?.name : byId(db!.org_units, unit!)?.name; a.download = `Activity plan - ${String(n || 'WBG').replace(/[^\p{L}\p{N} ._-]/gu, '')}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    catch (e: any) { toast('The template could not be made: ' + (e?.message || e)); }
    setBusy('');
  }
  async function read(f?: File) { if (!f) return; setBusy('read');
    try { setRes({ name: f.name, ...await readTemplate(db!, await f.arrayBuffer(), p => p.id === me?.id || (planner && p.unit_id === unit), SPACE) }); } catch (e: any) { setRes({ name: f.name, rows: [], error: 'This file could not be read: ' + (e?.message || e) }); }
    setBusy(''); if (file.current) file.current.value = ''; }
  const good = res?.rows.filter(r => r.line) || []; const bad = res?.rows.filter(r => r.problem) || []; const skip = res?.rows.filter(r => r.skip) || [];
  async function add() { setBusy('add'); const lines = good.map(r => r.line!);
    // my own rows go to my manager; the rows of others are written in one request, so either every activity is added or none
    const own = flowOn(db, 'plan') && me?.user_id === user.id ? lines.filter(l => l.owner_position_id === me?.id) : [], rest = lines.filter(l => !own.includes(l));
    const a = !rest.length || await save(() => sb.from('activity_plan_lines').insert(rest), ['activity_plan_lines', 'key_results'], `${rest.length} ${rest.length === 1 ? 'activity' : 'activities'} added`);
    if (a && (!own.length || await ask(own.map(l => ({ kind: 'activity_add', after: l }))))) { if (!bad.length) return onClose(); setRes({ ...res!, rows: bad }); }
    setBusy(''); }
  return <Modal title="Activity plan in Excel" onClose={onClose} wide><div className="stack">
    <section><h4>1. Download the template</h4><p className="mini">The key results are already in it, one row waiting for each. Every row has lists to pick the key result, method and unit of measure.</p>
      <div className="row">{planner && <label className="mini">For <select aria-label="Template for" value={sel} onChange={e => setWho(e.target.value)}>
        {none.length > 0 && <option value="none">Everyone with key results but no activities ({none.length})</option>}{me && <option value="me">Me</option>}
        <optgroup label="A department">{orgs.map(o => <option key={o.id} value={'o:' + o.id}>{o.name}</option>)}</optgroup><optgroup label="One person">{all.filter(p => p.id !== me?.id).map(p => <option key={p.id} value={p.id}>{p.holder_name}</option>)}</optgroup></select></label>}
        <button className="btn pri" disabled={!!busy || !people.length} onClick={download}>{busy === 'down' ? 'Preparing…' : 'Download template'}</button><span className="mini">{people.length > 1 ? `${people.length} people · ` : ''}{nKr} key results</span></div>
      {sel === 'none' && planner && <details className="mini"><summary>Who they are</summary>{none.map(p => p.holder_name).join(', ')}</details>}</section>
    <section><h4>2. Upload it when it is filled in</h4><p className="mini">You see every row before anything is added.</p>
      <input ref={file} type="file" accept=".xlsx" aria-label="Filled template" disabled={!!busy} onChange={e => read(e.target.files?.[0])} />{busy === 'read' && <span className="mini"> Reading…</span>}</section>
    {res && <section><h4>3. Check and add</h4>
      {res.error ? <p className="note" style={{ color: 'var(--bad)' }}>{res.error}</p> : !res.rows.length ? <p className="note">No activities are filled in yet in {res.name}.</p> : <>
        <p><Pill tone="good">{good.length} ready</Pill> {bad.length > 0 && <Pill tone="bad">{bad.length} to fix</Pill>} {skip.length > 0 && <Pill>{skip.length} already there</Pill>}</p>
        {bad.length > 0 && <p className="mini">Fix these rows in Excel and upload the file again. Rows already added are not added twice.</p>}
        <div className="tw" style={{ maxHeight: 340, overflow: 'auto' }}><table className="t"><thead><tr><th>Row</th><th>Activity</th>{planner && <th>Person</th>}<th>Key result</th><th>Plan</th><th className="n">Year</th><th>Result</th></tr></thead><tbody>
          {[...bad, ...good, ...skip].map(r => <tr key={r.row}><td>{r.row}</td><td>{r.name || '—'}</td>{planner && <td>{r.person || '—'}</td>}<td className="mini">{r.kr || '—'}</td><td className="mini">{r.months.map((v, i) => v ? `${MONTHS[i]} ${fmt(v, 2)}` : '').filter(Boolean).join(' · ') || '—'}</td><td className="n">{r.year == null ? '—' : fmt(r.year, 2)}</td>
            <td>{r.problem ? <span style={{ color: 'var(--bad)' }}>{r.problem}</span> : r.skip ? <span className="mini">{r.skip}</span> : <Pill tone="good">Ready</Pill>}</td></tr>)}</tbody></table></div></>}
    </section>}
    <div className="row"><span className="sp" /><button className="btn" onClick={onClose}>Close</button>{good.length > 0 && <button className="btn pri" disabled={!!busy} onClick={add}>{busy === 'add' ? 'Adding…' : `${flowOn(db, 'plan') && good.every(g => g.line!.owner_position_id === me?.id) ? `Send to ${who2}:` : 'Add'} ${good.length} ${good.length === 1 ? 'activity' : 'activities'}`}</button>}</div>
  </div></Modal>;
}
