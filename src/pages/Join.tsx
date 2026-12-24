/* Someone who has a tracker login but no seat in Planning yet: they wait here, already on the list of the people who place them.
   People with a company address can also choose their own unit and department and start at once. */
import { useCallback, useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { useData, type Row } from '../lib/data';
import { toTracker } from '../lib/tracker';
import { alike, words } from './PlacePeople';

const ROLES: [string, string, string][] = [['employee', 'Team member', 'You plan and record your own work.'], ['div_head', 'Division head', 'You lead a division.'], ['dept_head', 'Department head', 'You lead a department.'], ['finance', 'Finance', 'You enter the unit’s financial actuals.'], ['planning_head', 'Planning head', 'You plan for the whole unit.'], ['unit_head', 'Unit head', 'You lead the whole unit (chief, director or GM).']];
type Opt = { domain_ok: boolean; units: { id: string; name: string; departments: { id: string; name: string; kind: string; parent: string | null }[] }[] };

export function JoinScreen() {
  const { user, reload } = useData(); const [opt, setOpt] = useState<Opt | null>(null); const [form, setForm] = useState(false); const [wait, setWait] = useState<Row | null>(null);
  const [name, setName] = useState<string>(user.user_metadata?.full_name || ''); const [unit, setUnit] = useState(''); const [org, setOrg] = useState(''); const [role, setRole] = useState('employee');
  const [seats, setSeats] = useState<Row[]>([]); const [seat, setSeat] = useState<string>(''); const [touched, setTouched] = useState(false); const [newOrg, setNewOrg] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Row | null>(null); const [codeOn, setCodeOn] = useState(false); const [code, setCode] = useState('');
  const check = useCallback(async () => { const { data, error } = await sb.rpc('arrive'); if (error) { setErr(error.message); return null; } const r = data as Row; if (r.status === 'in') { await reload(); return null; } if (r.status === 'outside') { toTracker(); return null; } setWait(r); return r; }, [reload]);
  useEffect(() => { (async () => { const r = await check(); if (!r) return; const { data } = await sb.rpc('join_options'); setOpt(data as Opt); setUnit(r.unit || ''); setOrg(r.org || ''); })(); }, [user.id, check]);
  // opens by itself as soon as someone gives them a place
  useEffect(() => { if (res?.status === 'role_waiting') return; const t = setInterval(() => { if (!document.hidden && !busy) check(); }, 15000); return () => clearInterval(t); }, [check, busy, res]);
  useEffect(() => { if (!form || !unit || name.trim().length < 3) { setSeats([]); return; } let live = true; const t = setTimeout(async () => { const { data } = await sb.rpc('join_matches', { p_name: name, p_unit: unit }); if (live) setSeats(data || []); }, 300); return () => { live = false; clearTimeout(t); }; }, [unit, name, form]);
  const people = seats.filter(s => !s.vacant); const vacant = seats.filter(s => s.vacant && (!org || s.org_unit_id === org));
  const like = people.filter(s => words(name).length > 1 && alike(name, s.holder_name) >= 1); const best = like.find(s => s.unit_id === unit); const [sure, setSure] = useState(false);
  useEffect(() => { if (!touched) setSeat(best ? best.id : people.length ? '?' : ''); }, [best?.id, touched, people.length]); // with names on the list nothing is assumed: they choose
  const double = seat === '' && like.length > 0;
  const u = opt?.units.find(x => x.id === unit); const picked = seats.find(s => s.id === seat);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    const { data, error } = await sb.rpc('join_app', { p_unit: unit, p_org: org === 'none' || !org ? null : org, p_name: name, p_role: role, p_seat: seat || null, p_title: null, p_note: [org === 'none' && 'Their department is not in the list', double && `Says they are not ${like[0].holder_name}`].filter(Boolean).join(' · ') || null });
    setBusy(false); if (error) { setErr(error.message); return; }
    if (org === 'none') await sb.rpc('ask_department', { p_name: newOrg });
    const r = data as Row; if (r.status === 'in' || r.status === 'already') { await reload(); return; }
    if (r.status === 'role_waiting') { const c = await sb.rpc('join_code_on'); setCodeOn(!!c.data); setRes(r); return; } setForm(false); check();
  }
  async function sendCode() { setBusy(true); setErr(null); const { data, error } = await sb.rpc('approve_with_code', { cid: res!.claim, code }); setBusy(false);
    if (error) return setErr(error.message); if (data === 'ok') { await reload(); return; } setErr(data === 'locked' ? 'Too many wrong tries. Wait 15 minutes.' : data === 'off' ? 'The approval code is not switched on.' : 'That code is not right.'); }
  const shell = (inner: React.ReactNode) => <div className="login"><div className="card stack" style={{ width: 'min(560px,100%)' }}><div className="brand" style={{ padding: 0 }}><span>WBG</span>Planning</div>{inner}<div className="row"><span className="note" style={{ flex: 1 }}>{user.email}</span><a className="linkbtn" href="/">Back to the weekly tracker</a></div></div></div>;
  if (!wait) return shell(err ? <div className="banner bad">{err}</div> : <p className="note">Loading…</p>);
  if (res) return shell(<><h2>You are in</h2><p>{res.position && picked ? 'Your own plan is there. Until your role is confirmed you work with team-member access.' : 'You can start now with team-member access.'} Your role as <b>{(ROLES.find(r => r[0] === (picked && picked.role !== 'employee' ? picked.role : role)) || ROLES[0])[1].toLowerCase()}</b> is waiting to be confirmed; you will see it on the bell.</p>
    {codeOn && <div className="stack"><label className="f">Is Group Strategy with you? They can type the approval code here<input type="password" autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>{err && <div className="banner bad">{err}</div>}<div><button className="btn" disabled={busy || !code} onClick={sendCode}>Approve with code</button></div></div>}
    <div><button className="btn pri" onClick={() => reload()}>Start</button></div></>);
  const at = opt?.units.find(x => x.id === wait.unit); const dep = at?.departments.find(d => d.id === wait.org)?.name;
  if (!form) return shell(<><h2>Welcome, {String(wait.name || name).split(' ')[0]}. You are on the list</h2><p>{at ? <>Your unit head, planning head and HR in <b>{at.name}{dep ? ` › ${dep}` : ''}</b> have been told, and they give you your place.</> : <>Group Strategy and HR have been told, and they give you your place.</>} You can leave this page open: it opens Planning by itself when they do.</p>
    {opt?.domain_ok && <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}><p>Don’t want to wait? Choose your unit and department and start now.</p><div><button className="btn pri" onClick={() => setForm(true)}>Choose my place</button></div></div>}</>);
  return shell(<form className="stack" onSubmit={go}><h2>Where do you work?</h2>
    <label className="f">Your full name<input type="text" value={name} onChange={e => setName(e.target.value)} required minLength={3} autoComplete="name" /></label>
    <label className="f">Unit<select value={unit} onChange={e => { setUnit(e.target.value); setOrg(''); setTouched(false); }} required><option value="">Choose your unit</option>{opt!.units.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    {u && <label className="f">Department<select value={org} onChange={e => setOrg(e.target.value)} required><option value="">{u.departments.length ? 'Choose your department' : 'No departments yet: choose what fits you'}</option>{u.departments.map(d => <option key={d.id} value={d.id}>{d.parent ? `${d.parent} › ` : ''}{d.name}</option>)}<option value={u.id}>I work directly under the head of {u.name}</option><option value="none">My department is not created yet</option></select></label>}
    {org === 'none' && <><label className="f">What is your department called? (if you know)<input type="text" maxLength={80} value={newOrg} onChange={e => setNewOrg(e.target.value)} placeholder="e.g. Business Assurance" /></label><p className="note">You can start now. HR, your planning head or Group Strategy creates the department and puts you in it; your plan and results move with you.</p></>}
    <label className="f">Role<select value={role} onChange={e => setRole(e.target.value)}>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
    <p className="note" style={{ marginTop: -6 }}>{ROLES.find(r => r[0] === role)![2]}{role !== 'employee' && ' You start as a team member until this is confirmed.'}</p>
    {unit && (people.length > 0 || vacant.length > 0) && <fieldset className="stack" style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12, gap: 6 }}><legend className="mini">Find your name: your plan may already be here</legend>
      {people.map(s => <label key={s.id} className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><input type="radio" name="seat" checked={seat === s.id} onChange={() => { setSeat(s.id); setTouched(true); }} /><span><b>{s.holder_name}</b> <span className="note">{s.org}{s.unit_id !== unit ? ` · ${s.unit}` : ''}{s.role !== 'employee' ? ' · your plan opens now, the role is confirmed after' : s.other_email ? ' · has another email on it, needs confirmation' : ''}</span></span></label>)}
      {vacant.length > 0 && <><span className="mini" style={{ marginTop: 4 }}>Or taking over an empty seat</span>{vacant.map(s => <label key={s.id} className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><input type="radio" name="seat" checked={seat === s.id} onChange={() => { setSeat(s.id); setTouched(true); }} /><span>{s.title} <span className="note">{s.org}</span></span></label>)}</>}
      <label className="row" style={{ gap: 8 }}><input type="radio" name="seat" checked={seat === ''} onChange={() => { setSeat(''); setTouched(true); }} />None of these is me, I am new here</label>
      {double && <label className="banner warn row" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-start' }}><input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} /><span><b>{like[0].holder_name}</b> looks like you. If it is, choose it: a new seat starts without your plan. Tick here only if it is someone else.</span></label>}</fieldset>}
    {err && <div className="banner bad">{err}</div>}
    <div className="row"><button type="button" className="btn" onClick={() => setForm(false)}>Back</button><button className="btn pri" disabled={busy || !unit || !org || seat === '?' || (double && !sure) || name.trim().length < 3}>{busy ? 'Please wait…' : 'Start'}</button></div></form>);
}
