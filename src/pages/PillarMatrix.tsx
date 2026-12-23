import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData, useSave, type DB, type Row } from '../lib/data';
import { sb } from '../lib/supabase';
import { fmt } from '../lib/calc';
import { Page, Cmd, Seg, NumIn, Pill } from '../lib/ui';

/** share(u,p) = fixed share if one is set; otherwise (100 − fixed shares in the column) × size_u^α × focus(u,p) ÷ Σ over the other units.
 *  Every pillar column adds to exactly 100. */
export function pillarMatrix(db: DB) {
  const cfg = db.settings.pillar_contribution || {}; const alpha = Number(cfg.alpha ?? 0.5); const floorPct = Number(cfg.floor_pct ?? 2);
  const pillars = db.group_pillars.slice().sort((a, b) => a.sort - b.sort);
  const excl: string[] = Array.isArray(cfg.exclude) ? cfg.exclude : []; // aggregate units (e.g. Wagwago Corporate = all corporate functions) are not counted separately
  const units = db.org_units.filter(u => u.kind === 'unit' && u.active !== false && !excl.includes(u.id));
  const sizeRaw = new Map(units.map(u => [u.id, Number(db.unit_size.find(s => s.unit_id === u.id)?.size) || 0]));
  const mx = Math.max(1, ...Array.from(sizeRaw.values())); const fl = mx * floorPct / 100;
  const size = new Map(units.map(u => [u.id, Math.max(sizeRaw.get(u.id) || 0, fl)]));
  const focus = (u: string, p: string) => Number(db.pillar_focus.find(f => f.unit_id === u && f.pillar_id === p)?.focus) || 0;
  const pw = pillars.map(p => Number(p.weight) || 0); const pwT = pw.reduce((a, b) => a + b, 0) || 1;
  const share = new Map<string, number[]>(units.map(u => [u.id, []]));
  const pinned = (u: string, p: string) => { const v = db.pillar_focus.find(f => f.unit_id === u && f.pillar_id === p)?.pinned; return v == null || v === '' ? null : Number(v); };
  const overPinned: string[] = [];
  pillars.forEach(p => { const pins = units.map(u => pinned(u.id, p.id)); const pinSum = pins.reduce<number>((a, v) => a + (v ?? 0), 0); if (pinSum > 100) overPinned.push(p.code);
    const left = Math.max(0, 100 - pinSum); const raw = units.map((u, i) => pins[i] != null ? 0 : Math.pow(size.get(u.id)!, alpha) * focus(u.id, p.id)); const t = raw.reduce((a, b) => a + b, 0);
    units.forEach((u, i) => share.get(u.id)!.push(pins[i] != null ? pins[i]! * (pinSum > 100 ? 100 / pinSum : 1) : t ? left * raw[i] / t : 0)); });
  const overall = new Map(units.map(u => [u.id, share.get(u.id)!.reduce((a, s, i) => a + s * pw[i] / pwT, 0)]));
  return { cfg, alpha, floorPct, pillars, units, size, sizeRaw, focus, pinned, overPinned, share, overall, pw: pw.map(x => x * 100 / pwT) };
}

const HELP = <>
    <p><b>The rule.</b> A unit's share of a pillar = (its size ^ size influence) × (its focus on that pillar), divided by the same figure added over all units. So every column adds to exactly 100 and every unit shows, however small.</p>
    <p><b>Focus</b> is how the unit spreads its own work across the seven Group pillars — taken from the unit's own strategy-alignment submission where there is one (values marked * are suggestions where the unit gave 0%). <b>Size</b> is the unit's real scale of work (planned revenue + cost; units with no size take the floor so they still appear).</p>
    <p><b>Fixed shares (📌)</b> override the rule for one unit on one pillar — for example Wagwago Electric at 70% of Capital Growth and Sustainable Growth. The rest of that column is split among the other units.</p>
    <p><b>Size influence</b> 0 splits each column by focus alone; 1 makes a unit's share fully proportional to its size. The default of 0.5 lets the large business units lead without crushing the functions.</p>
    <p><b>Overall</b> = pillar shares added with the pillar weights of the Group strategy.</p></>;

/** STUDIO — configure the pillar contribution matrix (focus, size, fixed shares, size influence, approval). */
export function PillarMatrix() {
  return <Page title="Pillar contribution" desc="Every unit against all seven Group pillars. Set each unit's focus, size and any fixed shares; each pillar column adds to 100%." help={HELP}><PillarContribution studio /></Page>;
}

/** The matrix itself. In Studio it can be edited (by approvers); in Reports it is read-only. */
export function PillarContribution({ studio }: { studio?: boolean }) {
  const { db, setUnit, can } = useData(); const save = useSave(); const [edit, setEdit] = useState(false);
  if (!db) return null;
  const m = pillarMatrix(db); const may = !!studio && can('approve');
  const cell = (u: string, p: string) => db.pillar_focus.find(f => f.unit_id === u && f.pillar_id === p);
  const setCfg = (patch: Row) => save(() => sb.from('app_settings').upsert({ key: 'pillar_contribution', value: { ...m.cfg, ...patch } }), ['app_settings'], 'Saved');
  const setFocus = (u: string, p: string, v: number | null) => save(() => sb.from('pillar_focus').upsert({ unit_id: u, pillar_id: p, focus: v ?? 0, source: 'edited' }), ['pillar_focus'], 'Focus saved');
  const setPin = (u: string, p: string, v: number | null) => save(() => sb.from('pillar_focus').upsert({ unit_id: u, pillar_id: p, focus: m.focus(u, p), pinned: v, source: 'edited' }), ['pillar_focus'], v == null ? 'Fixed share removed' : 'Fixed share saved');
  const setSize = (u: string, v: number | null) => save(() => sb.from('unit_size').upsert({ unit_id: u, size: v, basis: 'entered' }), ['unit_size'], 'Size saved');
  const heat = (v: number) => ({ background: v > 0 ? `color-mix(in srgb, var(--accent) ${Math.min(55, v * 1.1)}%, transparent)` : undefined });
  const groups: [string, Row[]][] = [['Business units', m.units.filter(u => u.unit_type === 'business')], ['Corporate functions', m.units.filter(u => u.unit_type !== 'business')]];
  const colSum = (pi: number) => m.units.reduce((a, u) => a + m.share.get(u.id)![pi], 0);
  const approved = !!m.cfg.approved;
  return <>
    {!studio && <p className="note" style={{ margin: '8px 0' }}>How much of each Group pillar each unit delivers; each column adds to 100%. {can('approve') && <Link to="/studio/pillars">Configure in Studio →</Link>}</p>}
    <div className="cmdbar">{may && <Seg value={edit ? 'e' : 'v'} options={[['v', 'View'], ['e', 'Edit focus & size']]} onChange={v => setEdit(v === 'e')} />}
      <span className="sp" /><label className="mini">Size influence <b>{Math.round(m.alpha * 100)}%</b>{!may && approved ? ' · Approved' : !may ? ' · Draft' : ''} {may ? <input type="range" min={0} max={100} step={5} value={Math.round(m.alpha * 100)} onChange={e => setCfg({ alpha: Number(e.target.value) / 100 })} style={{ verticalAlign: 'middle', width: 140 }} /> : null}</label>
      {may && <button className={'btn sm' + (approved ? '' : ' pri')} onClick={() => setCfg({ approved: !approved })}>{approved ? 'Approved — reopen' : 'Approve this matrix'}</button>}</div>
    {m.overPinned.length > 0 && <p className="note" style={{ color: 'var(--bad)' }}>Fixed shares add to more than 100% in pillar {m.overPinned.join(', ')}; they are scaled down to fit.</p>}
    {studio && <p className="note" style={{ margin: '8px 0' }}>{approved ? 'Approved. Scores can use these shares.' : 'Draft — not yet approved.'}</p>}
    <div className="tw"><table className="t"><thead><tr><th>Unit</th>{edit && <th className="n" data-tip="Planned revenue + cost. Empty takes the floor.">Size</th>}{m.pillars.map((p, i) => <th key={p.id} className="n" data-tip={p.name}>{p.code}<div className="mini">{fmt(m.pw[i], 0)}%</div></th>)}<th className="n">Overall</th></tr></thead><tbody>
      {groups.map(([g, us]) => [<tr key={g} className="g"><td colSpan={m.pillars.length + (edit ? 3 : 2)}><b>{g}</b></td></tr>,
        ...us.slice().sort((a, b) => (m.overall.get(b.id) || 0) - (m.overall.get(a.id) || 0)).map(u => { const none = m.pillars.every(p => !m.focus(u.id, p.id));
          return <tr key={u.id}><td className="ind"><Link to="/cascade?view=strategy" onClick={() => setUnit(u.id)}>{u.name}</Link>{none && <> <Pill tone="bad">no focus set</Pill></>}<div className="mini">{(() => { const srcs = db.pillar_focus.filter(f => f.unit_id === u.id).map(f => f.source); const sug = srcs.filter(x => x === 'suggested').length;
              return srcs.includes('edited') ? 'Focus: edited here' : srcs.includes('expert rating') ? 'Focus & size: expert rating (from submission + OKRs)' : srcs.includes('unit submission') ? 'Focus: unit\'s own submission' + (sug ? ` (${sug} suggested *)` : '') : 'Focus: draft — no submission yet'; })()}</div></td>
            {edit && <td className="n"><NumIn w={70} value={m.sizeRaw.get(u.id) || null} onChange={v => setSize(u.id, v)} /></td>}
            {m.pillars.map((p, i) => edit ? <td key={p.id} className="n"><NumIn w={46} value={m.focus(u.id, p.id)} onChange={v => setFocus(u.id, p.id, v)} /><div className="mini" data-tip="Fixed share of this pillar (empty = by the rule)">fix <NumIn w={42} value={m.pinned(u.id, p.id)} onChange={v => setPin(u.id, p.id, v)} /></div></td>
              : <td key={p.id} className="n" style={heat(m.share.get(u.id)![i])} data-tip={m.pinned(u.id, p.id) != null ? 'Fixed share' : undefined}>{fmt(m.share.get(u.id)![i], 1)}{m.pinned(u.id, p.id) != null && ' 📌'}{cell(u.id, p.id)?.source === 'suggested' && <span data-tip="Suggested — the unit gave 0%"> *</span>}</td>)}
            <td className="n"><b>{fmt(m.overall.get(u.id) || 0, 1)}</b></td></tr>; })])}
      {!edit && <tr className="g"><td><b>Total</b></td>{m.pillars.map((p, i) => <td key={p.id} className="n"><b>{fmt(colSum(i), 1)}</b></td>)}<td className="n"><b>{fmt(Array.from(m.overall.values()).reduce((a, b) => a + b, 0), 1)}</b></td></tr>}
    </tbody></table></div>
    {edit && <p className="note" style={{ margin: '8px 0' }}>Focus values are relative within a unit (they need not add to 100). The shares are recalculated so each pillar column adds to 100. Size: leave empty if unknown.</p>}
  </>;
}
