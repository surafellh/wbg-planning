import { useMemo, useRef, useState } from 'react';
import { useData, useSave, byId, type Row } from '../../lib/data';
import { sb } from '../../lib/supabase';
import { isPlanActivity } from '../../lib/calc';
import { Page, Cmd, Empty, Pill } from '../../lib/ui';
import { ET_MONTHS, etDate, toEthDay } from '../../lib/ethiopian';

const STOP = new Set(['the', 'and', 'for', 'with', 'of', 'to', 'in', 'on', 'a', 'an', 'all', 'from', 'by', 'at', 'is', 'are', 'that', 'this', 'weekly', 'monthly']);
const words = (s: string) => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')));
const overlap = (a: Set<string>, b: Set<string>) => { if (!a.size || !b.size) return 0; let n = 0; a.forEach(w => b.has(w) && n++); return n / Math.sqrt(a.size * b.size); };

/** Suggest the ERP activity a tracker task most likely delivers: wording of the task against the activity and its key result, plus a small boost when the owner matches. */
function suggest(db: NonNullable<ReturnType<typeof useData>['db']>, t: Row, acts: Row[]): { a: Row; score: number } | null {
  const tw = words(`${t.title} ${t.dept || ''} ${t.goal || ''}`); const first = String(t.owner_name || '').toLowerCase().split(/[\s&/,]+/).filter(Boolean);
  let best: { a: Row; score: number } | null = null;
  for (const a of acts) {
    const k = byId(db.key_results, a.key_result_id); const own = String(byId(db.positions, a.owner_position_id)?.holder_name || '').toLowerCase();
    let s = overlap(tw, words(a.name)) * 0.65 + overlap(tw, words(k?.title || '')) * 0.35;
    if (first.some(f => f.length > 2 && own.includes(f))) s += 0.1;
    if (!best || s > best.score) best = { a, score: s };
  }
  return best && best.score >= 0.2 ? best : null;
}

/** Studio → Tracker links: connect weekly-tracker tasks to the ERP activity they deliver. A link is evidence only; the ERP monthly actual stays the measure. */
export function TrackerLinks() {
  const { db, unit, can, role, reload, toast } = useData(); const save = useSave(); const fileRef = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<'todo' | 'confirmed' | 'none'>('todo');
  const [month, setMonth] = useState('all'); const [week, setWeek] = useState('all');
  const mayEdit = can('editPlan');
  const acts = useMemo(() => !db || !unit ? [] : db.activity_plan_lines.filter(a => a.unit_id === unit && !a._hidden && isPlanActivity(a) && !byId(db.positions, a.owner_position_id)?.okr_excluded), [db, unit]);
  const tasks: Row[] = useMemo(() => !db || !unit ? [] : (db.tracker_task_links || []).filter((t: Row) => t.unit_id === unit), [db, unit]);
  const sugg = useMemo(() => db ? new Map(tasks.filter(t => t.state !== 'confirmed' && t.state !== 'rejected' && t.state !== 'no_match').map(t => [t.id, suggest(db, t, acts)])) : new Map(), [db, tasks, acts]);
  if (!db) return null;
  if (!unit) return <Page title="Tracker links"><Empty>Pick a unit.</Empty></Page>;
  const admin = role === 'super_admin' || role === 'group_strategy';
  const upload = async (f: File | undefined) => {
    if (!f) return; setBusy(true);
    try {
      const rows = JSON.parse(await f.text()); if (!Array.isArray(rows)) throw new Error('The file must be the tracker export (a list of tasks).');
      let demo = 0; const skipped = new Set<string>(); const codes = new Set<string>();
      for (let i = 0; i < rows.length; i += 150) {
        toast(`Loading tasks ${Math.min(i + 150, rows.length)} of ${rows.length}…`);
        const { data, error } = await sb.rpc('import_tracker_tasks', { rows: rows.slice(i, i + 150) }); if (error) throw new Error(error.message);
        demo += (data as any).demo; ((data as any).skipped_units || []).forEach((u: string) => skipped.add(u));
      }
      rows.forEach((r: any) => { if (!skipped.has(r.u)) codes.add(r.u); });
      const byCode = new Map(db.org_units.map((o: Row) => [o.code, o.id]));
      let sug = 0; for (const c of codes) { const id = byCode.get(c); if (!id) continue; const { data } = await sb.rpc('suggest_tracker_links', { unit: id, sp: 'demo' }); sug += Number(data) || 0; }
      await reload(['tracker_task_links']);
      toast(`Loaded ${demo} tasks into Demo; ${sug} matches suggested${skipped.size ? `. Not loaded (no unit here): ${[...skipped].join(', ')}` : ''}`);
    } catch (e: any) { toast('Not loaded: ' + e.message); }
    setBusy(false); if (fileRef.current) fileRef.current.value = '';
  };
  const confirmAll = async () => { setBusy(true); const { data, error } = await sb.rpc('confirm_suggested_links', { unit, min_score: 0.5 }); setBusy(false); if (error) { toast('Not saved: ' + error.message); return; } await reload(['tracker_task_links']); toast(`${data} links confirmed (match 50% or more)`); };
  const refresh = async () => { setBusy(true); const { data, error } = await sb.rpc('suggest_tracker_links', { unit }); setBusy(false); if (error) { toast('Not saved: ' + error.message); return; } await reload(['tracker_task_links']); toast(`${data} tasks matched again`); };
  const set = (t: Row, patch: Row, msg: string) => save(async () => sb.from('tracker_task_links').update({ ...patch, linked_at: new Date().toISOString() }).eq('id', t.id), ['tracker_task_links'], msg);
  // grouped by Ethiopian month: key 'YYYY-MM' of the Ethiopian year and month
  const monthOf = (t: Row) => { const w = String(t.last_week || ''); if (!/^\d{4}-\d{2}-\d{2}/.test(w)) return ''; const e = toEthDay(new Date(w.slice(0, 10) + 'T00:00:00Z')); return `${e.y}-${String(e.m).padStart(2, '0')}`; };
  const monthLabel = (m: string) => { const [y, mm] = m.split('-'); return `${ET_MONTHS[Number(mm) - 1] || m} ${y}`; };
  const weekLabel = (w: string) => { const s = etDate(w, { year: false }); return s ? `Week of ${s}` : w; };
  const months = [...new Set(tasks.map(monthOf).filter(Boolean))].sort().reverse();
  const weeks = [...new Set(tasks.filter(t => month === 'all' || monthOf(t) === month).map(t => String(t.last_week || '')).filter(Boolean))].sort().reverse();
  const list = tasks.filter(t => show === 'confirmed' ? t.state === 'confirmed' : show === 'none' ? t.state === 'no_match' || t.state === 'rejected' : !['confirmed', 'no_match', 'rejected'].includes(t.state)).filter(t => (month === 'all' || monthOf(t) === month) && (week === 'all' || String(t.last_week || '') === week)).sort((a, b) => String(b.last_week || '').localeCompare(String(a.last_week || '')) || String(a.tracker_ref).localeCompare(String(b.tracker_ref)));
  const nC = tasks.filter(t => t.state === 'confirmed').length;
  const actName = (id: string) => byId(db.activity_plan_lines, id)?.name || '—';
  return <Page title="Tracker links" desc="Connect each weekly-tracker task to the ERP activity it delivers. The ERP monthly plan and actual still measure the activity."
    help={<><p>Weekly tasks come from the weekly tracker (a read-only copy). Many tasks can serve one ERP activity.</p><p>A link shows what weekly work stands behind an activity. It does not change any score: the activity is measured only by its ERP plan and actual. Months with no target are left out of measurement.</p><p>Suggestions use the wording of the task against the activity and its key result, and the owner's name. Confirm the right ones, pick another activity when the suggestion is wrong, or mark a task as having no ERP activity.</p></>}>
    <Cmd><select value={show} onChange={e => setShow(e.target.value as any)}><option value="todo">To review ({tasks.length - nC - tasks.filter(t => ['no_match', 'rejected'].includes(t.state)).length})</option><option value="confirmed">Linked ({nC})</option><option value="none">No ERP activity</option></select>
      <select value={month} onChange={e => { setMonth(e.target.value); setWeek('all'); }} aria-label="Month"><option value="all">All months</option>{months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
      <select value={week} onChange={e => setWeek(e.target.value)} aria-label="Week"><option value="all">All weeks</option>{weeks.map(w => <option key={w} value={w}>{weekLabel(w)}</option>)}</select>
      <span className="mini">{list.length} shown of {tasks.length} tracker tasks · {acts.length} ERP activities</span>
      {mayEdit && <><button className="btn" disabled={busy} onClick={refresh} title="Match the tasks that are not linked yet to activities again">Refresh matches</button>
        <button className="btn pri" disabled={busy} onClick={confirmAll} title="Confirm every suggestion with a match of 50% or more">Confirm matches ≥ 50%</button></>}
      {admin && <><input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => upload(e.target.files?.[0])} />
        <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()} title="Group Strategy: load the tracker export into Demo (Live gets a unit's tasks when the unit is loaded)">Upload tracker tasks</button></>}</Cmd>
    {!tasks.length ? <Empty>No tracker tasks loaded for this unit yet.</Empty> : !list.length ? <Empty>Nothing here.</Empty> :
    <div className="tw"><table className="t"><thead><tr><th>Tracker task</th><th>Owner</th><th className="n">Done</th><th>ERP activity</th><th /></tr></thead>
      <tbody>{list.map(t => { const s = sugg.get(t.id) as { a: Row; score: number } | null | undefined; const cur = t.activity_line_id || s?.a?.id || '';
        return <tr key={t.id}>
          <td className="ind">{t.title}<div className="mini">{t.tracker_ref}{t.dept ? ` · ${t.dept}` : ''}</div></td>
          <td className="mini">{t.owner_name || '—'}</td><td className="n mini">{t.pct != null ? `${Math.round(Number(t.pct))}%` : '—'}</td>
          <td>{t.state === 'confirmed' ? <>{actName(t.activity_line_id)} <Pill tone="good">linked</Pill></> :
            <select disabled={!mayEdit} defaultValue={cur} onChange={e => set(t, { activity_line_id: e.target.value || null, state: e.target.value ? 'suggested' : 'unlinked', method: 'manual' }, 'Saved')} style={{ maxWidth: 360 }}>
              <option value="">— choose —</option>{acts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
            {s && t.state !== 'confirmed' && <div className="mini">Suggested · match {Math.round(s.score * 100)}%</div>}</td>
          <td style={{ whiteSpace: 'nowrap' }}>{mayEdit && (t.state === 'confirmed'
            ? <button className="btn" onClick={() => set(t, { state: 'unlinked', activity_line_id: null }, 'Link removed')}>Remove</button>
            : <><button className="btn pri" disabled={!cur} onClick={() => set(t, { activity_line_id: cur, state: 'confirmed', method: t.method || (s ? 'text' : 'manual'), confidence: s?.score ?? null, linked_by: undefined }, 'Linked')}>Confirm</button>{' '}
              <button className="btn" onClick={() => set(t, { state: 'no_match', activity_line_id: null }, 'Marked: no ERP activity')}>No ERP activity</button></>)}</td></tr>; })}</tbody></table></div>}
  </Page>;
}
