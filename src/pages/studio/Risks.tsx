/* Risk identification, register and management — 3x3 matrix like the ERP risk register. */
import { useMemo, useState } from 'react';
import { useData, useSave, byId, type Row } from '../../lib/data';
import { sb } from '../../lib/supabase';
import { Page, Cmd, Seg, Pill, Empty } from '../../lib/ui';
import { Sheet, useDraft, type Col } from '../../lib/sheet';
import { SaveBar } from '../work/Plan';

export const RISK_CATS = ['Strategic', 'Financial', 'Operational', 'Market & Competitive', 'Technological', 'Environmental & Social', 'Compliance & Legal'];
const STATUSES = ['Draft', 'Active', 'Mitigated', 'Closed'];
const PRIOS = ['Low', 'Medium', 'High', 'Immediate'];
const LVL: [string, string][] = [['1', '1 – Low'], ['2', '2 – Medium'], ['3', '3 – High']];
export const riskLevel = (s?: number | null) => !s ? '' : s >= 9 ? 'Critical' : s >= 6 ? 'Significant' : s >= 3 ? 'Moderate' : 'Low';
const tone = (l: string) => l === 'Critical' ? 'bad' : l === 'Significant' ? 'warn' : l === 'Moderate' ? 'info' : 'good';
const cellBg = (s: number) => s >= 9 ? 'var(--bad-soft)' : s >= 6 ? 'var(--warn-soft)' : s >= 3 ? 'var(--info-soft)' : 'var(--good-soft)';
const sc = (r: Row) => r.likelihood && r.impact ? Number(r.likelihood) * Number(r.impact) : null;

export function RiskRegister({ edit }: { edit?: boolean }) {
  const { db, can, unit, user } = useData(); const save = useSave(); const [busy, setBusy] = useState(false);
  const [v, setV] = useState<'register' | 'matrix' | 'reviews'>('register'); const [st, setSt] = useState(''); const [cat, setCat] = useState(''); const [cell, setCell] = useState<[number, number] | null>(null);
  const [rid, setRid] = useState(''); const [note, setNote] = useState('');
  const source = useMemo(() => db ? [...(db.risks || [])].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0) || (a.code || '').localeCompare(b.code || '', undefined, { numeric: true })).map(r => ({ ...r, unit_id: r.unit_id || '', unit_goal_id: r.unit_goal_id || '', likelihood: r.likelihood != null ? String(r.likelihood) : '', impact: r.impact != null ? String(r.impact) : '', residual_likelihood: r.residual_likelihood != null ? String(r.residual_likelihood) : '', residual_impact: r.residual_impact != null ? String(r.residual_impact) : '' })) : [], [db]);
  const d = useDraft(source, [source]);
  if (!db) return null;
  const canEdit = !!edit && (can('seeGroup') || can('editPlan'));
  const units: [string, string][] = [['', 'Group'], ...db.org_units.filter(u => u.kind === 'unit' && u.code !== 'pmo').map(u => [u.id, u.name] as [string, string])];
  const goals = db.unit_goals.map(g => [g.id, `${byId(db.org_units, g.unit_id)?.name}: ${g.name}`.slice(0, 70)] as [string, string]);
  const rows = d.rows.filter(r => (!st || r.status === st) && (!cat || r.category === cat) && (!cell || (Number(r.likelihood) === cell[0] && Number(r.impact) === cell[1])));
  const all = d.rows; const lv = (l: string) => all.filter(r => riskLevel(sc(r)) === l && r.status !== 'Closed').length;
  const today = new Date().toISOString().slice(0, 10);
  const cols: Col[] = [{ key: 'code', label: 'Code', type: 'text', width: 70 }, { key: 'title', label: 'Risk', type: 'text', width: 340 }, { key: 'category', label: 'Category', type: 'select', options: RISK_CATS.map(c => [c, c] as [string, string]), width: 150 },
    { key: 'unit_id', label: 'Company', type: 'select', options: units, width: 140 }, { key: 'department', label: 'Department', type: 'text', width: 200 },
    { key: 'likelihood', label: 'Likelihood', type: 'select', options: LVL, width: 100, tip: '1 Low · 2 Medium · 3 High' }, { key: 'impact', label: 'Impact', type: 'select', options: LVL, width: 100, tip: '1 Low · 2 Medium · 3 High' },
    { key: 'score', label: 'Score', type: 'ro', width: 60, fmt: (_, r) => sc(r) ?? '' }, { key: 'level', label: 'Level', type: 'ro', width: 100, fmt: (_, r) => { const l = riskLevel(sc(r)); return l ? <Pill tone={tone(l) as any}>{l}</Pill> : ''; } },
    { key: 'mitigation', label: 'Mitigation / control measures', type: 'text', width: 380 }, { key: 'owner_name', label: 'Responsible owner', type: 'text', width: 160 }, { key: 'monitoring', label: 'Monitoring / reporting', type: 'text', width: 200 },
    { key: 'priority', label: 'Mitigation priority', type: 'select', options: PRIOS.map(p => [p, p] as [string, string]), width: 110 }, { key: 'due_date', label: 'Action due', type: 'date', width: 100 },
    { key: 'residual_likelihood', label: 'Residual L', type: 'select', options: LVL, width: 90, tip: 'Likelihood expected after the mitigation works.' }, { key: 'residual_impact', label: 'Residual I', type: 'select', options: LVL, width: 90 },
    { key: 'next_review', label: 'Next review', type: 'date', width: 100, fmt: (x: any) => x && x < today ? <span style={{ color: 'var(--bad)' }}>{x}</span> : x },
    { key: 'status', label: 'Status', type: 'select', options: STATUSES.map(s => [s, s] as [string, string]), width: 100 }, { key: 'unit_goal_id', label: 'Strategic goal', type: 'select', options: goals, width: 220, tip: 'The strategic goal this risk threatens.' }];
  const num = (x: any) => x === '' || x == null ? null : Number(x);
  async function doSave() {
    setBusy(true); let err: string | null = null;
    for (const r of d.all.filter(r => r._dirty)) { if (r._deleted) { if (r.id) await sb.from('risks').delete().eq('id', r.id); continue; } if (!r.title?.trim()) continue;
      const row = { code: r.code || null, title: r.title.trim(), description: r.description || null, category: r.category || null, department: r.department || null, unit_id: r.unit_id || null, unit_goal_id: r.unit_goal_id || null, likelihood: num(r.likelihood), impact: num(r.impact), mitigation: r.mitigation || null, owner_name: r.owner_name || null, monitoring: r.monitoring || null, priority: r.priority || null, status: r.status || 'Draft', due_date: r.due_date || null, residual_likelihood: num(r.residual_likelihood), residual_impact: num(r.residual_impact), next_review: r.next_review || null, updated_at: new Date().toISOString() };
      const x = r._new ? await sb.from('risks').insert(row) : await sb.from('risks').update(row).eq('id', r.id); err = err || x.error?.message || null; }
    await save(() => Promise.resolve({ error: err }) as any, ['risks'], 'Risks saved'); setBusy(false);
  }
  const cur = db.risks.find(r => r.id === rid);
  const reviews = (db.risk_reviews || []).filter(r => !rid || r.risk_id === rid).sort((a, b) => (b.review_date || '').localeCompare(a.review_date || ''));
  async function review() {
    if (!cur) return; const mon = new Date(); mon.setMonth(mon.getMonth() + 3);
    await save(async () => { const a = await sb.from('risk_reviews').insert({ risk_id: cur.id, likelihood: cur.likelihood, impact: cur.impact, status: cur.status, note: note || null }); if (a.error) return a;
      return sb.from('risks').update({ next_review: mon.toISOString().slice(0, 10), updated_at: new Date().toISOString() }).eq('id', cur.id); }, ['risks', 'risk_reviews'], 'Review recorded (ratings as currently saved) — next review in 3 months'); setNote('');
  }
  return <Page title="Risk register" desc={canEdit ? 'Identify, rate, mitigate and review the risks to the plan.' : 'The risks to the plan, how serious they are and what is being done.'} help={<><p>Each risk is rated on a <b>3 × 3 matrix</b>: <b>Likelihood</b> (1 Low, 2 Medium, 3 High) × <b>Impact</b> (1–3) = <b>Score</b> 1–9. Level: <b>Critical</b> 9 · <b>Significant</b> 6 · <b>Moderate</b> 3–4 · <b>Low</b> 1–2. Give every risk a mitigation, an owner and a way it is monitored, then record reviews over time.</p><p>Status: <b>Draft</b> → <b>Active</b> → <b>Mitigated</b> → <b>Closed</b>. Residual L/I is the rating you expect once the mitigation works. Link a risk to the strategic goal it threatens. The first set of risks was loaded from the ERP Risk Register.</p></>}>
    <Cmd right={<><Seg value={v} options={[['register', 'Register'], ['matrix', 'Heat map'], ['reviews', 'Reviews']]} onChange={setV} />
      <select value={st} onChange={e => setSt(e.target.value)} aria-label="Status"><option value="">All statuses</option>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
      <select value={cat} onChange={e => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{RISK_CATS.map(s => <option key={s}>{s}</option>)}</select></>} />
    <div className="kpis"><div className="tile"><div className="tv">{all.filter(r => r.status !== 'Closed').length}</div><div className="tl">Open risks</div></div><div className="tile bad"><div className="tv">{lv('Critical')}</div><div className="tl">Critical</div></div><div className="tile warn"><div className="tv">{lv('Significant')}</div><div className="tl">Significant</div></div><div className="tile"><div className="tv">{lv('Moderate')}</div><div className="tl">Moderate</div></div><div className="tile good"><div className="tv">{lv('Low')}</div><div className="tl">Low</div></div>
      <div className="tile warn"><div className="tv">{all.filter(r => r.status !== 'Closed' && (!r.owner_name || !r.mitigation)).length}</div><div className="tl">No owner or mitigation</div></div></div>
    {v === 'matrix' && <div className="card" style={{ maxWidth: 640 }}><h4>Heat map — open risks (click a cell to list them)</h4>
      <table className="t" style={{ tableLayout: 'fixed' }}><tbody>{[3, 2, 1].map(l => <tr key={l}><th style={{ width: 90 }}>{['', 'Low', 'Medium', 'High'][l]} likelihood</th>{[1, 2, 3].map(i => { const xs = all.filter(r => r.status !== 'Closed' && Number(r.likelihood) === l && Number(r.impact) === i); const on = cell?.[0] === l && cell?.[1] === i;
        return <td key={i} onClick={() => { setCell(on ? null : [l, i]); setV('register'); }} style={{ background: cellBg(l * i), cursor: 'pointer', height: 84, textAlign: 'center', outline: on ? '2px solid var(--accent, #c9a227)' : undefined }}><div style={{ fontSize: 22, fontWeight: 700 }}>{xs.length}</div><div className="mini">{riskLevel(l * i)} · {l * i}</div></td>; })}</tr>)}
        <tr><th></th>{['Low', 'Medium', 'High'].map(x => <th key={x} style={{ textAlign: 'center' }}>{x} impact</th>)}</tr></tbody></table></div>}
    {v === 'register' && <>{cell && <p className="note">Showing likelihood {cell[0]} × impact {cell[1]} · <a href="#" onClick={e => { e.preventDefault(); setCell(null); }}>clear</a></p>}
      <Sheet cols={cols} rows={rows} onChange={(i, k, x) => { const j = d.rows.indexOf(rows[i]); if (j >= 0) d.change(j, k, x); }} readOnly={!canEdit} empty="No risks yet." onAdd={canEdit ? () => d.add({ title: '', status: 'Draft', unit_id: unit || '', likelihood: '', impact: '' } as Row) : undefined} onDelete={canEdit ? (i: number) => { const j = d.rows.indexOf(rows[i]); if (j >= 0) d.remove(j); } : undefined} />
      {canEdit && <SaveBar dirty={d.dirty} onSave={doSave} onDiscard={d.reset} busy={busy} />}</>}
    {v === 'reviews' && <><div className="row" style={{ marginBottom: 8 }}><select value={rid} onChange={e => setRid(e.target.value)} style={{ maxWidth: 520 }}><option value="">All risks (history)</option>{db.risks.map(r => <option key={r.id} value={r.id}>{(r.code ? r.code + ' · ' : '') + r.title.slice(0, 90)}</option>)}</select>
      {canEdit && cur && <><input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="Review note: what changed, what was done" style={{ flex: 1, minWidth: 220 }} /><button className="btn sm" onClick={review}>Record review</button></>}</div>
      {canEdit && !cur && <p className="note">Pick a risk to record a review. Change its ratings or status in the Register first, save, then record the review so the history shows the new rating.</p>}
      {!reviews.length ? <Empty>No reviews recorded yet.</Empty> : <div className="tw"><table className="t"><thead><tr><th className="first">Date</th><th>Risk</th><th className="n">L</th><th className="n">I</th><th className="n">Score</th><th>Status</th><th>Note</th></tr></thead><tbody>{reviews.map(r => { const k = byId(db.risks, r.risk_id); return <tr key={r.id}><td className="first">{r.review_date}</td><td>{k?.title?.slice(0, 80)}</td><td className="n">{r.likelihood}</td><td className="n">{r.impact}</td><td className="n">{r.likelihood && r.impact ? r.likelihood * r.impact : ''}</td><td>{r.status}</td><td>{r.note}</td></tr>; })}</tbody></table></div>}</>}
  </Page>;
}
