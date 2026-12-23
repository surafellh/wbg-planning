import { readErpExport, scopeImport, type ErpImport } from '../lib/erpImport';
import { resultRule } from '../lib/calc';
import { TransferModal } from './studio/Transfer';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useData, useSave, byId, ROLE_NAME, CAPS, type Row } from '../lib/data';
import { sb, SPACE } from '../lib/supabase';
import { Page, NumIn, Pill, Modal } from '../lib/ui';
import { ClaimsPanel } from './Claim';

/** How objective scores roll up and how a person's result is built — per level. */
export function ScoringRules() {
  const { db } = useData(); const save = useSave(); if (!db) return null;
  const put = (key: string, value: any) => save(() => sb.from('app_settings').upsert({ key, value }), ['app_settings'], 'Saved');
  const os = db.settings.own_share || {}; const rr = db.settings.result_rules || {};
  const LV: [string, string][] = [['unit', 'Unit head'], ['department', 'Department head'], ['division', 'Division head'], ['employee', 'Team member']];
  const notSet = db.objectives.filter(o => o.level !== 'individual' && o.status !== 'Archived' && (o.own_weight == null || o.own_weight === '') && db.key_results.some(k => k.objective_id === o.id) && db.objectives.some(c => c.parent_objective_id === o.id && c.status !== 'Archived'));
  const orgOn = rr.include_org !== false; const exU = Object.entries(rr.units || {}) as [string, boolean][]; const exP = Object.entries(rr.people || {}) as [string, boolean][]; const put2 = (v: Row) => put('result_rules', { ...rr, ...v });
  const without = (o: Record<string, boolean>, k: string) => { const n = { ...o }; delete n[k]; return n; };
  return <><div className="card stack"><h2>Organisation performance in people's results</h2>
    <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={orgOn} onChange={e => put2({ include_org: e.target.checked })} /><b>Include the score of the organisation a leader leads</b></label>
    <p className="note">{orgOn ? 'On: leaders carry part of the score of what they lead, by the weights below. Off: everyone is measured on their own work only.' : 'Off: everyone is measured on their own work only. The weights below are kept for when you switch it on again.'} Set an exception for a unit or a person here:</p>
    <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>{exU.map(([id, v]) => <span key={id} className="pill">{byId(db.org_units, id)?.name}: {v ? 'included' : 'left out'} <button className="linkbtn" onClick={() => put2({ units: without(rr.units, id) })}>×</button></span>)}{exP.map(([id, v]) => <span key={id} className="pill">{byId(db.positions, id)?.holder_name || 'Person'}: {v ? 'included' : 'left out'} <button className="linkbtn" onClick={() => put2({ people: without(rr.people, id) })}>×</button></span>)}
      <select value="" aria-label="Add an exception" onChange={e => { const [t, id] = e.target.value.split(':'); if (id) put2({ [t]: { ...(rr[t] || {}), [id]: !orgOn } }); }}><option value="">+ {orgOn ? 'Leave out for' : 'Include for'}…</option><optgroup label="Units">{db.org_units.filter(o => o.kind === 'unit' && o.active !== false).sort((a, b) => a.name.localeCompare(b.name)).map(o => <option key={o.id} value={'units:' + o.id}>{o.name}</option>)}</optgroup><optgroup label="Leaders">{db.positions.filter(x => x.holder_name && x.role !== 'employee').sort((a, b) => a.holder_name.localeCompare(b.holder_name)).map(x => <option key={x.id} value={'people:' + x.id}>{x.holder_name}</option>)}</optgroup></select></div>
    <label className="f" style={{ maxWidth: 460 }}>Own work is measured from<select value={rr.personal_source || 'okr'} onChange={e => put2({ personal_source: e.target.value })}><option value="okr">Objectives, key results and activities (recommended)</option><option value="deliverables">Accepted monthly deliverables</option></select></label></div>
  <div className="card stack"><h2>A person's result</h2>
    <p className="note">Result = weight × organisation part + (100% − weight) × personal part. The organisation part is only for leaders and is the organisation they <b>lead</b>: a unit head with the unit's score, a department head with the department's, a division head with the division's. Team members are measured on their own work only. What someone leads is read from the seat, not from access rights: an admin who sits in a department is a team member there. Personal part: their objectives, key results and activities; months that have not finished do not count, and items with no target are left out.</p>
    <div className="tw"><table className="t"><thead><tr><th>Level</th><th data-tip="Which organisation's score is the organisation part.">Organisation part</th><th className="n" data-tip="How much the organisation part weighs in the result. 0% = personal work only.">Weight %</th><th>Example</th></tr></thead><tbody>
      {LV.map(([k, l]) => { const r = resultRule(db, k); return <tr key={k}><td><b>{l}</b></td>
        <td><select value={r.source} onChange={e => put('result_rules', { ...rr, [k]: { ...r, source: e.target.value } })}>{k !== 'employee' && <option value="led">The organisation they lead</option>}<option value="own">The department / division they sit in</option><option value="unit">The whole business unit</option><option value="none">None — personal work only</option></select></td>
        <td className="n"><NumIn value={r.share} w={70} onChange={v => v != null && v >= 0 && v <= 100 && put('result_rules', { ...rr, [k]: { ...r, share: v } })} /></td>
        <td className="mini">{r.source === 'none' ? '100% personal' : `${r.share}% ${r.source === 'led' ? 'organisation led' : r.source === 'unit' ? 'unit' : 'own department/division'} + ${100 - r.share}% personal`}</td></tr>; })}
    </tbody></table></div></div>
  <div className="card stack"><h2>Performance bands</h2><p className="note">A result at or above a band's minimum gets that band. Highest first.</p>
    <div className="tw"><table className="t"><thead><tr><th>Band</th><th className="n">From (%)</th><th /></tr></thead><tbody>
      {((db.settings.bands || []) as Row[]).map((b, i, arr) => <tr key={i}><td><input type="text" defaultValue={b.name} onBlur={e => e.target.value.trim() && e.target.value !== b.name && put('bands', arr.map((x, j) => j === i ? { ...x, name: e.target.value.trim() } : x))} /></td>
        <td className="n"><NumIn value={b.min} w={70} onChange={v => v != null && put('bands', arr.map((x, j) => j === i ? { ...x, min: v } : x).sort((a, c) => c.min - a.min))} /></td><td><button className="btn sm" onClick={() => put('bands', arr.filter((_, j) => j !== i))}>×</button></td></tr>)}
    </tbody></table></div><div><button className="btn sm" onClick={() => put('bands', [...(db.settings.bands || []), { name: 'New band', min: 0 }])}>+ Band</button></div></div>
  <div className="card stack"><h2>Objective roll-up: own key results vs objectives below</h2>
    <p className="note">When an objective has its own key results <b>and</b> objectives cascaded below it, its score = own share × its key results + (100% − own share) × the objectives below. Each owner sets the own share on their objective (Objective planner → edit objective). Until they do, the default for the level below is used.</p>
    <div className="g4">{([['unit', 'Unit objectives'], ['department', 'Department objectives'], ['division', 'Division objectives']] as const).map(([k, l]) => <label key={k} className="f">{l} — default own share (%)<NumIn value={os[k] ?? 50} onChange={v => v != null && v >= 0 && v <= 100 && put('own_share', { ...os, [k]: v })} /></label>)}</div>
    {notSet.length > 0 ? <div className="banner warn">{notSet.length} objectives with both their own key results and objectives below still use the default: {notSet.slice(0, 5).map(o => o.text.slice(0, 50)).join(' · ')}{notSet.length > 5 ? ' …' : ''}</div> : <div className="banner good">Every objective with both its own key results and objectives below has its own share set.</div>}
  </div></>;
}

export function SettingsRules() {
  const { db } = useData(); const save = useSave(); if (!db) return null;
  const s = db.settings; const sm = s.status_method || {}; const w = s.org_weights || {}; const t = s.status_thresholds || {}; const hr = s.hr_scale || {}; const cur = s.current || {};
  const put = (key: string, value: any) => save(() => sb.from('app_settings').upsert({ key, value }), ['app_settings'], 'Saved');
  return <>
    <div className="card stack"><h2>Status: on track, behind, off track</h2>
      <div className="g4">
        <label className="f">How progress is judged<select value={sm.method || 'pace'} onChange={e => put('status_method', { ...sm, method: e.target.value })}><option value="pace">On pace — against the share of the period passed</option><option value="absolute">Absolute — against the full period target</option></select></label>
        <label className="f">On track from (% of expected)<NumIn value={t.on_track} onChange={v => v != null && put('status_thresholds', { ...t, on_track: v })} /></label>
        <label className="f">Off track below (% of expected)<NumIn value={t.off_track} onChange={v => v != null && put('status_thresholds', { ...t, off_track: v })} /></label>
        <label className="f">"Too early" for the first (% of the period)<NumIn value={sm.grace_pct ?? 15} onChange={v => v != null && put('status_method', { ...sm, grace_pct: v })} /></label>
      </div>
      <label className="f" style={{ maxWidth: 420 }}>When the owner's confidence is Low<select value={sm.low_confidence || 'behind'} onChange={e => put('status_method', { ...sm, low_confidence: e.target.value })}><option value="behind">Show at most "Behind"</option><option value="ignore">Ignore confidence</option></select></label>
      <div className="banner"><div><b>Example with the current rules:</b> six weeks into a 13-week quarter (46% passed), a key result whose quarter target is 100 needs about {Math.round(46 * (t.on_track || 95) / 100)} to be on track and is off track below {Math.round(46 * (t.off_track || 70) / 100)}. Key results taken from the plan, deliverables or objectives below are already "to date" and are compared directly. Once the period ends, the full target applies.</div></div></div>
    <div className="card stack"><h2>HR</h2><div className="g4">
      <label className="f">Results sent to HR out of (%)<NumIn value={hr.max} onChange={v => v != null && put('hr_scale', { ...hr, max: v })} /></label>
      <label className="f" hidden>Current quarter<select value={cur.quarter} onChange={e => put('current', { ...cur, quarter: Number(e.target.value) })}>{[1, 2, 3, 4].map(q => <option key={q} value={q}>Q{q}</option>)}</select></label></div>
      </div>
    <div className="card" hidden><h2>Who sees what</h2><div className="tw"><table className="t"><thead><tr><th>Can</th>{(Object.keys(ROLE_NAME) as (keyof typeof ROLE_NAME)[]).filter(r => r !== 'none').map(r => <th key={r}>{ROLE_NAME[r]}</th>)}</tr></thead><tbody>
      {Object.entries({ seeGroup: 'See every unit', editOKR: 'Edit OKRs', editPlan: 'Edit the annual plan', enterActuals: 'Enter actuals', approve: 'Approve plans', finalApprove: 'Final approval', managePeople: 'Accept deliverables', reports: 'See reports', settings: 'Change settings' }).map(([k, l]) =>
        <tr key={k}><td>{l}</td>{(Object.keys(ROLE_NAME) as (keyof typeof ROLE_NAME)[]).filter(r => r !== 'none').map(r => <td key={r}>{CAPS[k].includes(r) ? '✓' : ''}</td>)}</tr>)}
    </tbody></table></div><p className="note">Everyone sees their own unit's strategy, OKRs and scores, and their own work and result. The database enforces the same rules.</p></div>
  </>;
}

/** Who gets in by themselves, and the approval code for leadership roles. */
export function JoinSettings() {
  const { db, toast } = useData(); const save = useSave(); const [code, setCode] = useState(''); const [on, setOn] = useState<boolean | null>(null); useEffect(() => { sb.rpc('join_code_on').then(({ data, error }) => setOn(error ? null : !!data)); }, []); if (!db) return null;
  const doms: string[] = db.settings.join?.domains || []; const setC = async (v: string) => { const { error } = await sb.rpc('set_join_code', { code: v }); if (error) { toast('Not saved: ' + error.message); return; } setCode(''); setOn(!!v); toast(v ? 'Approval code set' : 'Approval code switched off'); };
  return <div className="card stack"><h2>Joining</h2><p className="note">Anyone with a company address picks their unit and department and starts as a team member. Leadership roles are confirmed by the unit head, the planning head or Group Strategy (Structure & people → Joining, or People & access).</p>
    <label className="f">Company email addresses end with (comma between them)<input type="text" defaultValue={doms.join(', ')} onBlur={e => { const v = e.target.value.split(/[,\s]+/).map(x => x.replace(/^@/, '').toLowerCase()).filter(x => x.includes('.')); if (v.join() !== doms.join()) save(() => sb.from('app_settings').upsert({ key: 'join', value: { ...(db.settings.join || {}), domains: v } }), ['app_settings'], 'Saved'); }} /></label>
    <div className="row" style={{ alignItems: 'end' }}><label className="f" style={{ flex: 1, maxWidth: 320 }}>Approval code to confirm a leader on their own screen {on === null ? '' : on ? '(on)' : '(off)'}<input type="password" autoComplete="new-password" value={code} onChange={e => setCode(e.target.value)} placeholder="At least 6 characters" /></label><button className="btn" disabled={code.trim().length < 6} onClick={() => setC(code)}>Set code</button>{on && <button className="btn" onClick={() => setC('')}>Switch off</button>}</div></div>;
}

/** Temporary password for someone who cannot sign in: creates or resets the account, confirms the email and links the position. */
function TempPassword({ pos, onClose }: { pos: Row; onClose: () => void }) {
  const { reload } = useData(); const [busy, setBusy] = useState(false); const [res, setRes] = useState<Row | null>(null); const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  async function sendLink() { setBusy(true); setErr(null); const { error } = await sb.auth.resetPasswordForEmail(String(pos.email).trim().toLowerCase(), { redirectTo: location.origin + import.meta.env.BASE_URL }); if (error) setErr(error.message); else setSent(`A reset link was requested for ${pos.email}. If it does not arrive within a few minutes (also check spam), use a temporary password instead.`); setBusy(false); }
  async function go() { setBusy(true); setErr(null); const { data, error } = await sb.functions.invoke('admin-users', { body: { position_id: pos.id } });
    if (error || data?.error) { let m = data?.error || error?.message; try { const b = await (error as any)?.context?.json?.(); if (b?.error) m = b.error; } catch { /* keep m */ } setErr(m || 'Could not set the password.'); } else { setRes(data); await reload(['positions', 'profiles']); } setBusy(false); }
  const msg = res ? `WBG Planning sign-in\nLink: ${location.origin}/planning/\nEmail: ${res.email}\nTemporary password: ${res.password}\nYou will be asked to choose your own password after signing in.` : '';
  return <Modal title={`Sign-in help · ${pos.holder_name || pos.title}`} onClose={onClose}>
    {!res ? <><p><b>Send reset link</b> emails them the normal reset link. <b>Set temporary password</b> works without email: it sets a temporary password for <b>{pos.email}</b>. If there is no account yet, it is created with the email already confirmed, and the position is linked. At the first sign-in they must choose their own password.</p>
      <p className="note">Any password they had before stops working. Share the temporary password privately (phone, Telegram, in person).</p>
      {err && <div className="banner bad">{err}</div>}{sent && <div className="banner good">{sent}</div>}
      <div className="row end"><button className="btn" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={sendLink} data-tip="Emails them the standard reset link">Send reset link</button><button className="btn pri" disabled={busy} onClick={go}>{busy ? 'Setting…' : 'Set temporary password'}</button></div></>
    : <><div className="banner good">{res.created ? 'Account created' : 'Password reset'} and linked to the position.</div>
      <label className="f">Send this to {pos.holder_name || 'them'}<textarea rows={5} readOnly value={msg} onFocus={e => e.target.select()} /></label>
      <div className="row end"><button className="btn" onClick={() => navigator.clipboard?.writeText(msg)}>Copy message</button><button className="btn pri" onClick={onClose}>Done</button></div></>}
  </Modal>;
}

export function SettingsPeople() {
  const { db, units, can } = useData(); const save = useSave(); const [q, setQ] = useState(''); const [u, setU] = useState(''); const [ed, setEd] = useState<Row | null>(null); const [tp, setTp] = useState<Row | null>(null); const [arch, setArch] = useState(false); const [xp, setXp] = useState<Row | null>(null); const [sf, setSf] = useState('all'); const [mg, setMg] = useState<Row | null>(null); const [mt, setMt] = useState(''); const [shown, setShown] = useState<Set<string>>(new Set());
  if (!db) return null;
  const all = db.positions_all || db.positions; const nArch = all.filter(p => p.status === 'Archived').length;
  const archive = (p: Row, on: boolean) => { if (on && !confirm(`Archive ${p.holder_name || p.title}? Their sign-in is unlinked and their objectives, key results and activities leave every list and score. You can restore them later.`)) return; save(() => sb.rpc('archive_position', { pid: p.id, archive: on }), ['positions', 'objectives'], on ? 'Archived' : 'Restored'); };
  const ownsWork = (p: Row) => db.objectives.some(o => o.owner_position_id === p.id) || db.key_results.some(k => k.owner_position_id === p.id || k.updater_position_id === p.id) || db.activity_plan_lines.some(a => a.owner_position_id === p.id) || db.deliverables.some(d => d.owner_position_id === p.id);
  const del = (p: Row) => { if (!confirm(`Delete ${p.holder_name || p.title} for good? This cannot be undone. Only positions with no sign-in and no work can be deleted.`)) return; save(() => sb.rpc('delete_position', { pid: p.id }), ['positions'], 'Deleted'); };
  const first = (p: Row) => String(p.holder_name || '').trim().toLowerCase().split(/\s+/)[0];
  const dupKey = new Map<string, number>(); all.filter(p => p.status !== 'Archived' && p.holder_name).forEach(p => { const k = p.unit_id + '|' + first(p); dupKey.set(k, (dupKey.get(k) || 0) + 1); });
  const isDup = (p: Row) => !!p.holder_name && (dupKey.get(p.unit_id + '|' + first(p)) || 0) > 1;
  const sOk = (p: Row) => sf === 'all' || (sf === 'linked' ? !!p.user_id : sf === 'waiting' ? !p.user_id && !!p.email : sf === 'none' ? !p.user_id && !p.email && !!p.holder_name : sf === 'vacant' ? !p.holder_name : isDup(p));
  // unit, then the department path, so the list reads like the structure
  const path = (id: string): string => { const o = byId(db.org_units, id); if (!o) return ''; return (o.kind === 'unit' || o.kind === 'group' ? '' : path(o.parent_id) + ' › ') + (o.kind === 'group' ? ' ' : '') + o.name; }; const orgKey = (p: Row) => path(p.org_unit_id);
  const list = all.filter(p => sOk(p) && (arch ? p.status === 'Archived' : p.status !== 'Archived') && (!u || p.unit_id === u) && (!q || [p.holder_name, p.title, p.email].some(x => (x || '').toLowerCase().includes(q.toLowerCase())))).sort((a, b) => orgKey(a).localeCompare(orgKey(b)) || (a.role === 'employee' ? 1 : 0) - (b.role === 'employee' ? 1 : 0) || String(a.holder_name || '~').localeCompare(String(b.holder_name || '~')));
  const heads = new Map<string, number>(); list.forEach(p => { heads.set('u' + p.unit_id, (heads.get('u' + p.unit_id) || 0) + 1); heads.set('o' + p.org_unit_id, (heads.get('o' + p.org_unit_id) || 0) + 1); });
  const openU = (id: string) => !!u || !!q || sf !== 'all' || shown.has(id);
  const linked = db.positions.filter(p => p.user_id).length;
  return <Page title="People & access" desc="Positions, who holds them, and which sign-in is linked to each." help={<><p>Access follows the <b>position</b>, not the person. To give someone access, put their work email on their position: when they sign in (or create an account) with that email, the position is linked automatically. Their role decides what they can see and do.</p><p>People already in the weekly tracker are linked automatically by their email. Anyone else picks their unit and department the first time they sign in and starts as a team member; leadership roles wait for confirmation here or by their unit head. You get a notification either way and can undo it.</p><p>When someone moves, leaves or is replaced, use <b>Structure & people</b>: Transfer, or Left or replaced. Their results up to that month are kept, and the next person starts clean.</p></>}>
    <ClaimsPanel />
    <div className="cmdbar"><label className="scope"><span>Unit</span><select value={u} onChange={e => setU(e.target.value)}><option value="">All</option>{db.org_units.filter(x => x.kind === 'unit').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <input type="text" placeholder="Find" value={q} onChange={e => setQ(e.target.value)} /><label className="scope"><span>Sign-in</span><select value={sf} onChange={e => setSf(e.target.value)}><option value="all">All</option><option value="linked">Linked</option><option value="waiting">Waiting (email set, not signed in)</option><option value="none">No email yet</option><option value="vacant">Vacant seats</option><option value="dup">Possible duplicates (same first name)</option></select></label><label className="mini"><input type="checkbox" checked={arch} onChange={e => setArch(e.target.checked)} /> Archived ({nArch})</label><span className="sp" /><span className="note">{linked} of {db.positions.length} positions linked to a sign-in</span>
      <button className="btn pri" onClick={() => setEd({ unit_id: units[0]?.id, org_unit_id: units[0]?.id, role: 'employee', level: 'employee', status: 'Filled' })}>+ Position</button></div>
    <div className="tw"><table className="t"><thead><tr><th>Position</th><th>Holder</th><th>Organisation</th><th>Role</th><th>Email</th><th>Sign-in</th><th /></tr></thead><tbody>
      {list.map((p, i) => { const pr = list[i - 1]; const nu = !pr || pr.unit_id !== p.unit_id, no = !pr || pr.org_unit_id !== p.org_unit_id; const o = byId(db.org_units, p.org_unit_id); const uo = openU(p.unit_id); return <Fragment key={p.id}>
        {nu && <tr className="g click" onClick={() => setShown(s => { const n = new Set(s); n.has(p.unit_id) ? n.delete(p.unit_id) : n.add(p.unit_id); return n; })}><td colSpan={7}><b>{uo ? '▾' : '▸'} {byId(db.org_units, p.unit_id)?.name || 'Group'}</b> <span className="mini">{heads.get('u' + p.unit_id)} {heads.get('u' + p.unit_id) === 1 ? 'seat' : 'seats'}</span></td></tr>}
        {uo && no && o && o.kind !== 'unit' && o.kind !== 'group' && <tr><td colSpan={7} style={{ background: 'var(--sunk)' }}><b>{path(o.id).replace(/^ › /, '').split(' › ').slice(1).join(' › ') || o.name}</b> <span className="mini">{heads.get('o' + p.org_unit_id)}</span></td></tr>}
        {uo && <tr><td>{p.title}</td><td>{p.holder_name || <span className="note">Vacant</span>}</td><td>{byId(db.org_units, p.org_unit_id)?.name}</td><td>{ROLE_NAME[p.role as keyof typeof ROLE_NAME]}</td><td>{p.email || ''}</td>
        <td>{p.user_id ? <Pill tone="good">linked</Pill> : p.email ? <Pill tone="warn">waiting</Pill> : ''}</td><td><div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>{p.email && p.holder_name && can('approve') && <button className="btn sm" onClick={() => setTp(p)} data-tip="Set a temporary password for someone who cannot sign in">Sign-in help</button>}{p.status !== 'Archived' && <button className="btn sm" onClick={() => setEd({ ...p, title: p.title_raw ?? p.title })}>Edit</button>}{can('managePeople') && p.holder_name && p.status !== 'Archived' && <button className="btn sm" onClick={() => { setMg(p); setMt(''); }} data-tip="This person is already listed in another seat: move their sign-in and work there and retire this duplicate">Same person as…</button>}{can('managePeople') && p.holder_name && db.objectives.some(o => o.owner_position_id === p.id && (o.status !== 'Archived' || o.archived_with_position)) && <button className="btn sm" onClick={() => setXp(p)} data-tip="Give this person's objectives, key results and activities to someone else">Transfer work</button>}{can('managePeople') && (p.status === 'Archived' ? <button className="btn sm" onClick={() => archive(p, false)}>Restore</button> : p.holder_name && <button className="btn sm" onClick={() => archive(p, true)} data-tip="Removes a person AND their results from every list and score. When someone left during the year use Structure & people → Left or replaced instead: the department keeps what they did">Archive</button>)}{can('managePeople') && !p.user_id && !ownsWork(p) && <button className="btn sm" style={{ color: 'var(--bad)' }} onClick={() => del(p)} data-tip="Remove this position completely (no sign-in, no work)">Delete</button>}</div></td></tr>}</Fragment>; })}
    </tbody></table></div>
    {mg && <Modal title="Same person as another seat" onClose={() => setMg(null)}>
      <p><b>{mg.holder_name}</b> <span className="note">{mg.title}</span></p>
      <label className="f">Move them into this seat<select value={mt} onChange={e => setMt(e.target.value)}><option value="">Choose a seat in the same unit</option>{all.filter(x => x.id !== mg.id && x.unit_id === mg.unit_id && x.status !== 'Archived' && !(x.user_id && mg.user_id)).sort((a, b) => (a.holder_name ? 1 : 0) - (b.holder_name ? 1 : 0) || String(a.title).localeCompare(String(b.title))).map(x => <option key={x.id} value={x.id}>{x.title} · {byId(db.org_units, x.org_unit_id)?.name} · {x.holder_name || 'Vacant'}</option>)}</select></label>
      <p className="note">The sign-in, name, email, objectives, key results, activities and deliverables move to the chosen seat, and the seat takes that position's role and place in the organisation. This seat is archived (it can be restored, but the sign-in stays with the chosen seat). Only Group Strategy or a system admin can do this.</p>
      <div className="row end"><button className="btn" onClick={() => setMg(null)}>Cancel</button><button className="btn pri" disabled={!mt} onClick={async () => { if (!confirm('Merge now? The sign-in and all work move to the chosen seat.')) return; if (await save(() => sb.rpc('merge_position', { from_pos: mg.id, into_pos: mt }), ['positions', 'objectives', 'key_results', 'activity_plan_lines'], 'Merged')) setMg(null); }}>Merge</button></div>
    </Modal>}
    {tp && <TempPassword pos={tp} onClose={() => setTp(null)} />}
    {xp && <TransferModal kind="person" item={xp} onClose={() => setXp(null)} />}
    {ed && <Modal title={ed.id ? 'Edit position' : 'New position'} onClose={() => setEd(null)}>
      <div className="g2"><label className="f">Position title<input type="text" value={ed.title || ''} onChange={e => setEd({ ...ed, title: e.target.value })} /></label><label className="f">Holder<input type="text" value={ed.holder_name || ''} onChange={e => setEd({ ...ed, holder_name: e.target.value })} /></label></div>
      <div className="g2"><label className="f">Organisation<select value={ed.org_unit_id} onChange={e => { const o = byId(db.org_units, e.target.value); setEd({ ...ed, org_unit_id: e.target.value, unit_id: o?.unit_id || o?.id }); }}>{db.org_units.filter(o => o.kind !== 'group').map(o => <option key={o.id} value={o.id}>{(o.kind === 'unit' ? '' : (byId(db.org_units, o.unit_id)?.name || '') + ' / ') + o.name}</option>)}</select></label>
        <label className="f">Role<select value={ed.role} onChange={e => { const r = e.target.value; setEd({ ...ed, role: r, level: ({ unit_head: 'unit', planning_head: 'department', finance: 'department', dept_head: 'department', div_head: 'division', employee: 'employee' } as any)[r] || 'group' }); }}>{Object.entries(ROLE_NAME).filter(([k]) => k !== 'none').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></div>
      <div className="g2"><label className="f">Work email (links the sign-in)<input type="email" value={ed.email || ''} onChange={e => setEd({ ...ed, email: e.target.value })} /></label>
        <label className="f">Status<select value={ed.status} onChange={e => setEd({ ...ed, status: e.target.value })}><option>Filled</option><option>Vacant</option><option>Acting</option></select></label></div>
      <label className="f">Linked sign-in<select value={ed.user_id || ''} onChange={e => setEd({ ...ed, user_id: e.target.value || null })}><option value="">— not linked —</option>{db.profiles.map(p => <option key={p.id} value={p.id}>{p.email}{p.full_name ? ' · ' + p.full_name : ''}</option>)}</select></label>
      <div className="row end"><button className="btn" onClick={() => setEd(null)}>Cancel</button><button className="btn pri" disabled={!ed.title?.trim()} onClick={async () => {
        const row = { title: ed.title.trim(), holder_name: ed.holder_name || null, org_unit_id: ed.org_unit_id, unit_id: ed.unit_id, role: ed.role, level: ed.level, email: ed.email?.trim() || null, status: ed.status, user_id: ed.user_id || null };
        if (await save(() => ed.id ? sb.from('positions').update(row).eq('id', ed.id) : sb.from('positions').insert(row), ['positions'], 'Position saved')) setEd(null); }}>Save</button></div>
    </Modal>}
  </Page>;
}

const ORDER = ['org_units', 'positions', 'group_pillars', 'group_goals', 'unit_pillars', 'unit_goals', 'objectives', 'key_results', 'kr_targets', 'check_ins', 'projects', 'plan_lines', 'actuals', 'cash_items', 'cash_values', 'activity_plan_lines', 'funds', 'need_priority', 'plan_status', 'kpis', 'kpi_values'];
/** Refresh OKRs, key results and activity progress in Live from the ERP "OKR and Operating Plan" Excel export. */
export function ErpRefresh({ unitScope }: { unitScope?: string } = {}) {
  const { reload, db } = useData(); const [log, setLog] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [raw, setRaw] = useState<ErpImport | null>(null); const [below, setBelow] = useState(false);
  const pre = useMemo(() => raw && unitScope && db ? scopeImport(raw, unitScope, below, db) : raw, [raw, unitScope, below, db]);
  const unitName = unitScope ? byId(db?.org_units || [], unitScope)?.name : null;
  async function read(file: File) {
    setBusy(true); setLog([]); setRaw(null);
    try {
      const { data: known } = await sb.from('known_people').select('email,full_name');
      setRaw(readErpExport(await file.arrayBuffer(), { org_units: db!.org_units, positions: db!.positions, known: known || [] }, SPACE));
    } catch (e: any) { setLog(['Could not read the file — ' + e.message]); }
    setBusy(false);
  }
  async function load() {
    if (!pre) return; setBusy(true); setLog([]); const add = (m: string) => setLog(l => [...l, m]);
    try {
      const put = async (t: string, rows: Row[]) => { let n = 0; for (let i = 0; i < rows.length; i += 250) {
        const { data, error } = unitScope ? await sb.rpc('import_unit_rows', { tbl: t, rows: rows.slice(i, i + 250), unit: unitScope, below }) : await sb.rpc('import_rows', { tbl: t, rows: rows.slice(i, i + 250) });
        if (error) throw new Error(`${t}: ${error.message}`); n += data as number; } add(`${t}: ${n} rows`); };
      if (pre.org_units.length) await put('org_units', pre.org_units); if (pre.positions.length || !unitScope) await put('positions', pre.positions);
      for (const e of pre.emails) await sb.from('positions').update({ email: e.email }).eq('id', e.id).is('email', null);
      if (pre.emails.length) add(`emails linked: ${pre.emails.length}`);
      // a person's objective that now sits under a unified organisation objective stays there (the ERP knows only its own cascade)
      const unified = new Set(db!.objectives.filter(o => o.origin === 'unified').map(o => o.id));
      const kept = new Map(db!.objectives.filter(o => o.parent_objective_id && unified.has(o.parent_objective_id)).map(o => [o.id, o]));
      const objs = pre.objectives.map(r => { const e = kept.get(r.id); return e ? { ...r, parent_objective_id: e.parent_objective_id, unit_goal_id: null, level: e.level, weight_to_parent: e.weight_to_parent } : r; });
      const ids = new Set<string>(); const out: Row[] = []; let left = objs;
      while (left.length) { const ready = left.filter(r => !r.parent_objective_id || ids.has(r.parent_objective_id) || !left.some(x => x.id === r.parent_objective_id)); if (!ready.length) { out.push(...left); break; } ready.forEach(r => { ids.add(r.id); out.push(r); }); left = left.filter(r => !ids.has(r.id)); }
      await put('objectives', out); await put('key_results', pre.key_results); // achievement recorded in the app is kept for months the ERP has nothing for
      const had = new Map(db!.activity_plan_lines.map(a => [a.id, a.actual_monthly || []]));
      const acts = pre.activity_plan_lines.map(r => { const h = had.get(r.id) as any[] | undefined; if (!h) return r;
        return { ...r, actual_monthly: Array.from({ length: 12 }, (_, i) => { const v = (r.actual_monthly || [])[i]; return v != null && Number(v) !== 0 ? v : h[i] ?? v ?? null; }) }; });
      await put('activity_plan_lines', acts);
      // key results with activities are measured by them; weights at every level are set again from the ERP weights
      for (const f of ['link_kr_activities', 'rebalance_weights']) { const { error } = await sb.rpc(f, { sp: SPACE }); if (error) { if (unitScope) add(`${f}: skipped (${error.message})`); else throw new Error(`${f}: ${error.message}`); } }
      add('Key results linked to their activities; weights set at every level');
      add(unitScope ? `Done. ${unitName} is loaded into ${SPACE === 'live' ? 'Live' : 'Demo'}.` : `Done. ${SPACE === 'live' ? 'Live' : 'Demo'} now has this export.`); setRaw(null); await reload();
    } catch (e: any) { add('Stopped — ' + e.message); }
    setBusy(false);
  }
  const s = pre?.summary;
  return <div className="card stack"><h2>{unitScope ? `Load ${unitName} from the ERP export` : 'Refresh from the ERP export'}</h2>
    {unitScope && <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={below} disabled={busy} onChange={e => setBelow(e.target.checked)} /> Also load the departments and divisions below {unitName}. Off: only {unitName}'s own level.</label>}
    {unitScope && <p className="note">Only the part that belongs to <b>{unitName}</b> is loaded; nothing of other units is read into the app or changed. Loading a newer export later updates the same rows.</p>}
    <p className="note">Choose the ERP "OKR and Operating Plan" Excel export. OKRs, key results and activities (with their monthly plan and recorded progress) go into <b>{SPACE === 'live' ? 'Live' : 'Demo'}</b>, the view you are in now; the other view is not touched. Loading a newer export updates the same rows.</p>
    <input type="file" accept=".xlsx" disabled={busy} onChange={e => e.target.files?.[0] && read(e.target.files[0])} />
    {busy && <p>Working… keep this page open.</p>}
    {s && <><div className="g4">
      <div className="tile"><div className="tv">{s.objectives}</div><div className="tl">OKRs</div></div>
      <div className="tile"><div className="tv">{s.key_results}</div><div className="tl">Key results</div></div>
      <div className="tile"><div className="tv">{s.activities}</div><div className="tl">Activities</div><div className="t2">{s.activities_with_actual} with progress · {s.activities_with_owner} with an owner</div></div>
      <div className="tile"><div className="tv">{s.people}</div><div className="tl">People with OKRs or activities</div><div className="t2">{s.people_with_email} have an email · {s.new_people} new · {s.new_departments} new departments</div></div></div>
      <p className="note">People without an email cannot see their OKRs yet: add their company email in People &amp; access.</p>
      <button className="btn pri" disabled={busy || (!!unitScope && !s.objectives && !s.activities)} onClick={load}>Load into {SPACE === 'live' ? 'Live' : 'Demo'}</button></>}
    {log.length > 0 && <div className="tw"><table className="t"><tbody>{log.map((l, i) => <tr key={i}><td>{l}</td></tr>)}</tbody></table></div>}
  </div>;
}

export function SettingsImport() {
  const { reload, db } = useData(); const [log, setLog] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  async function run(file: File) {
    setBusy(true); setLog([]);
    const add = (m: string) => setLog(l => [...l, m]);
    try {
      const T = JSON.parse(await file.text());
      for (const t of ORDER) {
        let rows: Row[] = T[t]; if (!rows?.length) continue;
        if (t === 'objectives') { // parents before children
          const ids = new Set<string>(); const out: Row[] = []; let left = rows;
          while (left.length) { const ready = left.filter(r => !r.parent_objective_id || ids.has(r.parent_objective_id) || !left.some(x => x.id === r.parent_objective_id)); if (!ready.length) { out.push(...left); break; } ready.forEach(r => { ids.add(r.id); out.push(r); }); left = left.filter(r => !ids.has(r.id)); }
          rows = out;
        }
        if (t === 'org_units') rows = [...rows].sort((a, b) => ({ group: 0, unit: 1, department: 2, division: 3 } as any)[a.kind] - ({ group: 0, unit: 1, department: 2, division: 3 } as any)[b.kind]);
        let n = 0;
        for (let i = 0; i < rows.length; i += 250) {
          const { data, error } = await sb.rpc('import_rows', { tbl: t, rows: rows.slice(i, i + 250) });
          if (error) throw new Error(`${t}: ${error.message}`);
          n += data as number;
        }
        add(`${t}: ${n} rows`);
      }
      add('Done.'); await reload();
    } catch (e: any) { add('Stopped — ' + e.message); }
    setBusy(false);
  }
  return <Page title="Data import" desc="Load or refresh data from a prepared import file." help={<><p>An import file holds rows for the app's tables (organisation, positions, strategy, OKRs, annual plans, actuals, cash flow). Rows with the same id are updated, new ones are added, nothing is deleted — so the same file can be loaded again safely.</p><p>The pilot import file was prepared from the ERP Corporate Planning dataset (2026/27 OKRs and key results of the pilot departments, employees, strategic goals), the strategy documents, and the unit annual plan workbooks.</p></>}>
    <ErpRefresh />
    <div className="card stack"><h2>Load an import file</h2>
      <input type="file" accept=".json,application/json" disabled={busy} onChange={e => e.target.files?.[0] && run(e.target.files[0])} />
      {busy && <p>Loading… keep this page open.</p>}
      {log.length > 0 && <div className="tw"><table className="t"><tbody>{log.map((l, i) => <tr key={i}><td>{l}</td></tr>)}</tbody></table></div>}
    </div>
    <div className="card"><h2>What is in the app now</h2><div className="g4">{(['org_units', 'positions', 'objectives', 'key_results', 'plan_lines', 'actuals', 'projects', 'cash_items'] as const).map(t => <div key={t} className="tile"><div className="tv">{db?.[t].length ?? 0}</div><div className="tl">{t.replace('_', ' ')}</div></div>)}</div></div>
  </Page>;
}
