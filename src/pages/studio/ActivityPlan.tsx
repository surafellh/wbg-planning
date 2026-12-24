import { Fragment, useMemo, useState } from 'react';
import { useData, useSave, byId, visiblePositionIds, type Row } from '../../lib/data';
import { sb, SPACE } from '../../lib/supabase';
import { MONTHS, fmt, isPlanActivity, curMonth } from '../../lib/calc';
import { PlanExcel } from './PlanExcel';
import { ChangeHistory, MyRequests, WhyFields, flowOn, startOptions, useApprover, useAsk } from '../work/Approvals';
import { Page, Cmd, Modal, NumIn, Empty, Pill } from '../../lib/ui';

const METHODS: [string, string][] = [['sum', 'Sum — total achieved ÷ total planned'], ['average', 'Average — average achieved ÷ average planned'], ['last', 'Last — latest achieved ÷ latest planned'], ['last_regressive', 'Last, lower is better — latest planned ÷ latest achieved']];
/** What is wrong with an activity's plan, in plain words (empty when it is fine). */
export function planIssues(a: Row): string[] {
  const P = Array.from({ length: 12 }, (_, i) => Number((a.monthly || [])[i]) || 0); const A = Array.from({ length: 12 }, (_, i) => (a.actual_monthly || [])[i]);
  const v = P.filter(x => x > 0); const out: string[] = [];
  if (!v.length) out.push('No monthly plan: nothing is ever due, so it is never measured');
  if (!a.key_result_id) out.push('Not linked to a key result');
  const amax = Math.max(0, ...A.map(x => Number(x) || 0));
  if (v.length && amax > Math.max(...v) * 1.5) out.push('Achieved is far above the plan: the plan may be a weight or a different unit, not a target');
  if (A.some((x, i) => i + 1 > curMonth() && x != null && Number(x) !== 0)) out.push('Achievement recorded for a month that has not started');
  return out;
}
const yearOf = (logic: string, ms: number[]) => { const v = ms.filter(x => x); if (!v.length) return null; if (logic === 'sum') return v.reduce((a, b) => a + b, 0); if (logic.startsWith('last')) return v[v.length - 1]; return v.reduce((a, b) => a + b, 0) / v.length; };

/** Studio → Activity plan: the operating-plan activities of a unit, by key result, with their monthly plan. Planners add and edit them here;
 *  achievement is recorded in Work → Activities. */
export function ActivityPlan() {
  const { db, unit, can, me, role } = useData();
  const [edit, setEdit] = useState<Row | null>(null);
  const [q, setQ] = useState(''); const [org, setOrg] = useState(''); const [bad, setBad] = useState(false); const [xl, setXl] = useState(false);
  const orgs = useMemo(() => !db || !unit ? [] : db.org_units.filter(o => o.id === unit || o.unit_id === unit).sort((a, b) => (a.kind === 'unit' ? -1 : 0) - (b.kind === 'unit' ? -1 : 0) || String(a.name).localeCompare(b.name)), [db, unit]);
  if (!db) return null;
  if (!unit) return <Page title="Activity plan"><Empty>Pick a unit.</Empty></Page>;
  const mayEdit = can('editPlan'); const mine = (a: Row) => !!me && a.owner_position_id === me.id; const mayAdd = mayEdit || !!me;
  const left = (a: Row) => { const p = byId(db.positions, a.owner_position_id); return !p || p.okr_excluded; };
  const vis = me ? visiblePositionIds(db, me, role, unit) : new Set<string>();
  const base = db.activity_plan_lines.filter(a => a.unit_id === unit && vis.has(a.owner_position_id) && isPlanActivity(a) && !left(a) && (!org || a.org_unit_id === org) && (!q || String(a.name).toLowerCase().includes(q.toLowerCase())));
  const nBad = base.filter(a => planIssues(a).length).length;
  const acts = bad ? base.filter(a => planIssues(a).length) : base;
  const groups = new Map<string, { k?: Row; o?: Row; rows: Row[] }>();
  acts.forEach(a => { const k = byId(db.key_results, a.key_result_id); const o = k && byId(db.objectives, k.objective_id); const g = k?.id || 'none'; (groups.get(g) || groups.set(g, { k, o, rows: [] }).get(g)!).rows.push(a); });
  const list = [...groups.values()].sort((a, b) => String(a.o?.text || '~').localeCompare(String(b.o?.text || '~')) || (a.k?.sort || 0) - (b.k?.sort || 0));
  const owner = (id: string) => byId(db.positions, id)?.holder_name || '—';
  return <Page title="Activity plan" desc="The operating-plan activities that deliver each key result, with what is planned each month. Achievement is recorded in Work → Activities."
    help={<><p>Each activity serves one key result and has an owner, a unit of measure, a calculation method and a plan for each month (July–June). Leave a month empty when nothing is planned for it; a quarterly activity has figures only in its quarter months.</p>
      <p>The key result is measured by its activities: its progress is the average achievement of the activities due.</p>
      <p>Activities from the ERP are marked <i>ERP</i>. You can correct them here, but loading a new ERP export replaces their plan with the ERP's. Activities added here stay as they are.</p><p>Everyone can add activities to their own plan. Planners of the unit can add and edit anyone's.</p><p><b>Excel template</b> gives you a file with the key results already in it. Fill it in, upload it and check it before it is added. Planners can download one for everyone who has key results but no activities.</p></>}
    actions={mayAdd ? <><button className="btn" onClick={() => setXl(true)}>Excel template</button><button className="btn pri" onClick={() => setEdit({ unit_id: unit, target_logic: 'average', monthly: Array(12).fill(null), owner_position_id: mayEdit ? undefined : me?.id })}>+ Activity</button></> : undefined}>
    <Cmd><label className="mini">Organisation <select value={org} onChange={e => setOrg(e.target.value)}><option value="">Whole unit</option>{orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <input placeholder="Search activities" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 220 }} />
      <label className="mini"><input type="checkbox" checked={bad} onChange={e => setBad(e.target.checked)} /> Needs attention ({nBad})</label><span className="mini">{acts.length} activities</span></Cmd>
    {flowOn(db, 'plan') && <MyRequests onAgain={c => setEdit({ ...(byId(db.activity_plan_lines, c.target_id) || {}), ...c.after, id: c.kind === 'activity_edit' ? c.target_id : undefined, unit_id: c.unit_id, owner_position_id: c.position_id, _again: c })} />}
    {!acts.length ? <Empty>No activities yet.{mayAdd && ' Use + Activity to add one, or fill in the Excel template with your key results already in it.'}</Empty> :
    <div className="tw"><table className="t"><thead><tr><th>Activity</th><th>Owner</th><th>Measure</th>{MONTHS.map(x => <th key={x} className="n">{x}</th>)}<th className="n">Year</th></tr></thead>
      <tbody>{list.map(g => <Fragment key={g.k?.id || 'none'}>
        <tr className="g"><td colSpan={16}><b>{g.k ? g.k.title : 'Not linked to a key result'}</b>{g.o && <div className="mini">{g.o.text}</div>}</td></tr>
        {g.rows.sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(a => <tr key={a.id} className={mayEdit || mine(a) ? 'click' : undefined} onClick={() => (mayEdit || mine(a)) && setEdit(a)}>
          <td className="ind">{a.name}{a.source === 'erp' ? <> <Pill>ERP</Pill></> : <> <Pill tone="good">Studio</Pill></>}{planIssues(a).length > 0 && <div className="mini" style={{ color: 'var(--bad)' }}>⚠ {planIssues(a).join(' · ')}</div>}</td>
          <td>{owner(a.owner_position_id)}</td><td className="mini">{a.uom || '—'} · {a.target_logic}</td>
          {MONTHS.map((x, i) => { const v = (a.monthly || [])[i]; return <td key={x} className="n mini">{v ? fmt(Number(v), 2) : ''}</td>; })}
          <td className="n">{a.annual_target != null ? fmt(Number(a.annual_target), 2) : '—'}</td></tr>)}
      </Fragment>)}</tbody></table></div>}
    {xl && <PlanExcel onClose={() => setXl(false)} />}
    {edit && <ActivityModal init={edit} onClose={() => setEdit(null)} />}
  </Page>;
}

export function ActivityModal({ init, onClose }: { init: Row; onClose: () => void }) {
  const ask = useAsk(); const who = useApprover(); const again = init._again as Row | undefined; const [why, setWhy] = useState({ reason: again?.reason || '', note: again?.note || '', from: again?.from_month || startOptions()[0][0] }); const [busy, setBusy] = useState(false); const [yearTyped, setYearTyped] = useState(!init.id);
  const { db, can, me, user } = useData(); const save = useSave(); const planner = can('editPlan');
  const [f, setF] = useState<Row>({ ...init, monthly: Array.from({ length: 12 }, (_, i) => { const v = (init.monthly || [])[i]; return v == null || Number(v) === 0 ? null : Number(v); }) });
  const set = (k: string, v: any) => setF(x => ({ ...x, [k]: v }));
  if (!db) return null;
  const unit = f.unit_id;
  // key results people own in this unit (combined organisation key results are measured from these, not from activities)
  const krs = db.key_results.filter(k => k.measure !== 'rollup' && (k.state || 'active') === 'active' && byId(db.objectives, k.objective_id)?.unit_id === unit && byId(db.objectives, k.objective_id)?.status !== 'Archived');
  const byObj = new Map<string, Row[]>(); krs.forEach(k => (byObj.get(k.objective_id) || byObj.set(k.objective_id, []).get(k.objective_id)!).push(k));
  // what is mine first, then my department, then the rest of the unit; so nobody has to search a long list
  const own = f.owner_position_id ? byId(db.positions, f.owner_position_id) : me; const canDirect = !db.missing.includes('position_history');
  const rank = (oid: string) => { const o = byId(db.objectives, oid); return krs.some(k => k.objective_id === oid && k.owner_position_id === own?.id) || o?.owner_position_id === own?.id ? 0 : o?.org_unit_id === own?.org_unit_id ? 1 : 2; };
  const RANK = ['Mine', 'My department', 'Elsewhere in the unit'];
  const direct = canDirect ? db.key_results.filter(k => k.measure === 'rollup' && (k.state || 'active') === 'active' && !k.retired_at && byId(db.objectives, k.objective_id)?.org_unit_id === own?.org_unit_id && byId(db.objectives, k.objective_id)?.status !== 'Archived') : [];
  const people = db.positions.filter(p => p.unit_id === unit && p.holder_name && !p.okr_excluded && (planner || p.id === me?.id)).sort((a, b) => String(a.holder_name).localeCompare(b.holder_name));
  const suggested = yearOf(f.target_logic, (f.monthly as (number | null)[]).map(x => x || 0));
  // one's own plan goes to the manager; planners write other people's plans directly
  const asks = flowOn(db, 'plan') && !!me && me.user_id === user.id && f.owner_position_id === me.id && (!f.id || init.owner_position_id === me.id); const change = asks && !!f.id; const was = change ? byId(db.activity_plan_lines, f.id) : undefined;
  const locked = (i: number) => change && why.reason !== 'correction' && i + 1 < why.from; const reasoned = !change || (!!why.reason && why.note.trim().length > 2);
  const ok = reasoned && !busy && String(f.name || '').trim() && f.owner_position_id && (f.monthly as any[]).some(x => x);
  async function go() {
    const pos = byId(db!.positions, f.owner_position_id);
    const row: Row = { name: String(f.name).trim(), key_result_id: f.key_result_id || null, owner_position_id: f.owner_position_id, responsible: pos?.holder_name || null,
      org_unit_id: pos?.org_unit_id || unit, unit_id: unit, uom: f.uom || null, target_logic: f.target_logic, monthly: (f.monthly as any[]).map(x => x || 0),
      annual_target: f.annual_target ?? suggested, plan_name: f.plan_name || null, fiscal_year: '2026/27' };
    if (asks) { setBusy(true); const ms = (f.monthly as any[]).map((x, i) => locked(i) ? Number((was?.monthly || [])[i]) || 0 : x || 0); const year = yearTyped && f.annual_target != null ? f.annual_target : yearOf(f.target_logic, ms);
      const sent = await ask([{ kind: f.id ? 'activity_edit' : 'activity_add', target: f.id || null, after: { owner_position_id: row.owner_position_id, name: row.name, key_result_id: row.key_result_id, uom: row.uom, target_logic: row.target_logic, monthly: ms, annual_target: year, plan_name: row.plan_name } }], change ? why : undefined, again?.id); setBusy(false); if (sent) onClose(); return; }
    const r = f.id ? await save(() => sb.from('activity_plan_lines').update(row).eq('id', f.id), ['activity_plan_lines'], 'Activity saved')
      : await save(() => sb.from('activity_plan_lines').insert({ ...row, source: 'app', actual_monthly: Array(12).fill(null) }), ['activity_plan_lines'], 'Activity added');
    if (r) { await relink(); onClose(); }
  }
  // the database links the key result to its activities by itself (migration 064); before that, the older call does it
  const relink = async () => { if (db!.missing.includes('position_history')) await sb.rpc('link_kr_activities', { sp: SPACE }); await save(() => Promise.resolve({ error: null }) as any, ['key_results']); };
  async function del() {
    if (change) { if (!why.reason || why.note.trim().length < 3) { alert('Choose the reason and say what happened first.'); return; } if (confirm(`Ask to stop this activity from ${MONTHS[why.from - 1]}? What was done before stays.`) && await ask([{ kind: 'activity_drop', target: f.id }], why)) onClose(); return; }
    if (!confirm(f.source === 'erp' ? 'Remove this ERP activity? It comes back with the next ERP export.' : 'Delete this activity and its recorded achievement?')) return;
    if (await save(() => sb.from('activity_plan_lines').delete().eq('id', f.id), ['activity_plan_lines'], 'Activity removed')) { await relink(); onClose(); }
  }
  return <Modal title={change ? 'Change an activity in my plan' : f.id ? 'Edit activity' : 'New activity'} onClose={onClose} wide>
    <div className="stack">
      {f.source === 'erp' && <p className="note">From the ERP. Changes here are replaced by the ERP's plan when a new export is loaded.</p>}
      {change && <WhyFields v={why} set={p => setWhy({ ...why, ...p })} />}{asks && !change && <p className="note">{who} approves it before it joins your plan and counts.</p>}
      <label className="f">Activity<input type="text" value={f.name || ''} onChange={e => set('name', e.target.value)} placeholder="What will be done" /></label>
      <div className="g2">
        <label className="f">Key result it delivers<select value={f.key_result_id || ''} onChange={e => set('key_result_id', e.target.value)}><option value="">Not linked yet (counts for the person, not for the department)</option>
          {direct.length > 0 && <optgroup label="Straight to a key result of my department">{direct.map(k => <option key={k.id} value={k.id}>{String(k.title).slice(0, 110)}</option>)}</optgroup>}
          {[...byObj.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([oid, ks]) => <optgroup key={oid} label={`${RANK[rank(oid)]} · ${String(byId(db.objectives, oid)?.text || '').slice(0, 80)}`}>{ks.map(k => <option key={k.id} value={k.id}>{String(k.title).slice(0, 110)}</option>)}</optgroup>)}</select></label>
        <label className="f">Owner<select disabled={change} value={f.owner_position_id || ''} onChange={e => set('owner_position_id', e.target.value)}><option value="">Choose…</option>{people.map(p => <option key={p.id} value={p.id}>{p.holder_name} · {p.title}</option>)}</select></label>
      </div>
      <div className="g3">
        <label className="f">Unit of measure<input type="text" value={f.uom || ''} onChange={e => set('uom', e.target.value)} placeholder="Percentage, PCS, Birr…" /></label>
        <label className="f">Calculation method<select value={f.target_logic} onChange={e => set('target_logic', e.target.value)}>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="f">Plan / group (optional)<input type="text" value={f.plan_name || ''} onChange={e => set('plan_name', e.target.value)} /></label>
      </div>
      <div><b>Plan by month</b><div className="tw"><table className="t"><thead><tr>{MONTHS.map(x => <th key={x} className="n">{x}</th>)}<th className="n">Year</th></tr></thead>
        <tbody><tr>{MONTHS.map((x, i) => <td key={x}><NumIn w={64} disabled={locked(i)} value={locked(i) ? Number((was?.monthly || [])[i]) || null : f.monthly[i]} onChange={v => set('monthly', (f.monthly as any[]).map((y, j) => j === i ? v : y))} /></td>)}
          <td><NumIn w={80} value={asks && !yearTyped ? suggested : f.annual_target ?? suggested} onChange={v => { setYearTyped(v != null); set('annual_target', v); }} /></td></tr></tbody></table></div>
        <div className="mini">Year target follows the method ({f.target_logic === 'sum' ? 'total of the months' : f.target_logic.startsWith('last') ? 'last planned month' : 'average of the planned months'}) unless you type one.</div></div>
      <div className="row">{f.id && <button className="btn danger" onClick={del}>{change ? 'Ask to stop it' : f.source === 'erp' ? 'Remove' : 'Delete'}</button>}<span className="sp" />
        <button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!ok} onClick={go}>{asks ? `Send to ${who}` : 'Save'}</button></div>
      {f.id && <ChangeHistory id={f.id} />}
    </div>
  </Modal>;
}
