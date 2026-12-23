/* First sign-in: pick your unit and department from the list and start, like the weekly tracker. No free typing of departments. */
import { useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { useData, type Row } from '../lib/data';
import { ClaimScreen } from './Claim';

const ROLES: [string, string, string][] = [['employee', 'Team member', 'You plan and record your own work.'], ['div_head', 'Division head', 'You lead a division.'], ['dept_head', 'Department head', 'You lead a department.'], ['finance', 'Finance', 'You enter the unit’s financial actuals.'], ['planning_head', 'Planning head', 'You plan for the whole unit.'], ['unit_head', 'Unit head', 'You lead the whole unit (chief, director or GM).']];
type Opt = { domain_ok: boolean; units: { id: string; name: string; departments: { id: string; name: string; kind: string; parent: string | null }[] }[] };

export function JoinScreen() {
  const { user, reload } = useData(); const [opt, setOpt] = useState<Opt | null>(null); const [old, setOld] = useState(false);
  const [name, setName] = useState<string>(user.user_metadata?.full_name || ''); const [unit, setUnit] = useState(''); const [org, setOrg] = useState(''); const [role, setRole] = useState('employee');
  const [seats, setSeats] = useState<Row[]>([]); const [seat, setSeat] = useState<string>(''); const [touched, setTouched] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Row | null>(null); const [codeOn, setCodeOn] = useState(false); const [code, setCode] = useState(''); const [pending, setPending] = useState<Row | null>(null);
  useEffect(() => { (async () => { const { data, error } = await sb.rpc('join_options'); if (error || !data) { setOld(true); return; } setOpt(data as Opt);
    const c = await sb.from('position_claims').select('*').eq('user_id', user.id).eq('status', 'Pending').limit(1); setPending(c.data?.[0] || null); })(); }, [user.id]);
  useEffect(() => { if (!unit || name.trim().length < 3) { setSeats([]); return; } let live = true; const t = setTimeout(async () => { const { data } = await sb.rpc('join_matches', { p_name: name, p_unit: unit }); if (live) setSeats(data || []); }, 300); return () => { live = false; clearTimeout(t); }; }, [unit, name]);
  const people = seats.filter(s => !s.vacant); const vacant = seats.filter(s => s.vacant && (!org || s.org_unit_id === org)); const words = (x: string) => x.toLowerCase().trim().split(/\s+/);
  const best = people.find(s => s.unit_id === unit && words(name).length > 1 && words(name).slice(0, 2).every((w, i) => words(s.holder_name)[i] === w));
  useEffect(() => { if (!touched) setSeat(best ? best.id : ''); }, [best?.id, touched]);
  if (old) return <ClaimScreen />;
  const u = opt?.units.find(x => x.id === unit); const picked = seats.find(s => s.id === seat);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    const { data, error } = await sb.rpc('join_app', { p_unit: unit, p_org: org === 'none' || !org ? null : org, p_name: name, p_role: role, p_seat: seat || null, p_title: null, p_note: org === 'none' ? 'Their department is not in the list' : null });
    setBusy(false); if (error) { setErr(error.message); return; }
    const r = data as Row; if (r.status === 'in' || r.status === 'already') { await reload(); return; }
    if (r.status === 'role_waiting') { const c = await sb.rpc('join_code_on'); setCodeOn(!!c.data); } setRes(r);
  }
  async function sendCode() { setBusy(true); setErr(null); const { data, error } = await sb.rpc('approve_with_code', { cid: res!.claim, code }); setBusy(false);
    if (error) return setErr(error.message); if (data === 'ok') { await reload(); return; } setErr(data === 'locked' ? 'Too many wrong tries. Wait 15 minutes.' : data === 'off' ? 'The approval code is not switched on.' : 'That code is not right.'); }
  const shell = (inner: React.ReactNode) => <div className="login"><div className="card stack" style={{ width: 'min(560px,100%)' }}><div className="brand" style={{ padding: 0 }}><span>WBG</span>Planning</div>{inner}<div className="row"><span className="note" style={{ flex: 1 }}>{user.email}</span><button type="button" className="btn sm" onClick={() => sb.auth.signOut()}>Sign out</button></div></div></div>;
  if (!opt) return shell(<p className="note">Loading…</p>);
  if (pending || res?.status === 'waiting') return shell(<><h2>Your request was sent</h2><p>{opt.domain_ok ? '' : `${user.email} is not a company address, so someone has to let you in. `}Your unit’s leaders and Group Strategy have been told. Open this page again after they confirm.</p><div><button className="btn" onClick={() => location.reload()}>Check again</button></div></>);
  if (res) return shell(<><h2>You are in</h2><p>You can start now with team-member access. Your role as <b>{(ROLES.find(r => r[0] === (picked && picked.role !== 'employee' ? picked.role : role)) || ROLES[0])[1].toLowerCase()}</b> is waiting to be confirmed by your unit head, planning head or Group Strategy; you will see it on the bell.</p>
    {codeOn && <div className="stack"><label className="f">Is Group Strategy with you? They can type the approval code here<input type="password" autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>{err && <div className="banner bad">{err}</div>}<div><button className="btn" disabled={busy || !code} onClick={sendCode}>Approve with code</button></div></div>}
    <div><button className="btn pri" onClick={() => reload()}>Start</button></div></>);
  return shell(<form className="stack" onSubmit={go}><h2>Welcome. Where do you work?</h2>
    <label className="f">Your full name<input type="text" value={name} onChange={e => setName(e.target.value)} required minLength={3} autoComplete="name" /></label>
    <label className="f">Unit<select value={unit} onChange={e => { setUnit(e.target.value); setOrg(''); setTouched(false); }} required><option value="">Choose your unit</option>{opt.units.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    {u && <label className="f">Department<select value={org} onChange={e => setOrg(e.target.value)} required={u.departments.length > 0}><option value="">{u.departments.length ? 'Choose your department' : 'This unit has no departments'}</option>{u.departments.map(d => <option key={d.id} value={d.id}>{d.parent ? `${d.parent} › ` : ''}{d.name}</option>)}<option value={u.id}>I work directly under the head of {u.name}</option><option value="none">My department is not in the list</option></select></label>}
    {org === 'none' && <p className="note">You can start now. Your planning head is told and puts you in the right department; your plan and results move with you.</p>}
    <label className="f">Role<select value={role} onChange={e => setRole(e.target.value)}>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
    <p className="note" style={{ marginTop: -6 }}>{ROLES.find(r => r[0] === role)![2]}{role !== 'employee' && ' You start as a team member until this is confirmed.'}</p>
    {unit && (people.length > 0 || vacant.length > 0) && <fieldset className="stack" style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12, gap: 6 }}><legend className="mini">Is a plan already here for you?</legend>
      {people.map(s => <label key={s.id} className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><input type="radio" name="seat" checked={seat === s.id} onChange={() => { setSeat(s.id); setTouched(true); }} /><span><b>{s.holder_name}</b> <span className="note">{s.org}{s.unit_id !== unit ? ` · ${s.unit}` : ''}{s.role !== 'employee' ? ' · leadership seat, needs confirmation' : s.other_email ? ' · has another email on it, needs confirmation' : ''}</span></span></label>)}
      {vacant.length > 0 && <><span className="mini" style={{ marginTop: 4 }}>Or taking over an empty seat</span>{vacant.map(s => <label key={s.id} className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><input type="radio" name="seat" checked={seat === s.id} onChange={() => { setSeat(s.id); setTouched(true); }} /><span>{s.title} <span className="note">{s.org}</span></span></label>)}</>}
      <label className="row" style={{ gap: 8 }}><input type="radio" name="seat" checked={seat === ''} onChange={() => { setSeat(''); setTouched(true); }} />None of these, I am new here</label></fieldset>}
    {err && <div className="banner bad">{err}</div>}
    <button className="btn pri" disabled={busy || !unit || name.trim().length < 3}>{busy ? 'Please wait…' : 'Start'}</button></form>);
}
