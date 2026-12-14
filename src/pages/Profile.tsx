import { useEffect, useState } from 'react';
import { useData, ROLE_NAME, byId } from '../lib/data';
import { sb } from '../lib/supabase';
import { Page, Pill } from '../lib/ui';

const FIXED = ['super_admin', 'group_strategy', 'executive'];

/** My profile: who I am in the app, my display name, and my own password. */
export default function Profile() {
  const { user, me, role, db, reload, toast } = useData();
  const prof = db?.profiles.find(p => p.id === user.id);
  const [name, setName] = useState<string>(prof?.full_name || user.user_metadata?.full_name || me?.holder_name || '');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const [q, setQ] = useState(''); const [rows, setRows] = useState<any[]>([]); const [pending, setPending] = useState<any>(null); const [pmsg, setPmsg] = useState<{ tone: string; text: string } | null>(null);
  useEffect(() => { const t = setTimeout(async () => { if (q.trim().length < 2) { setRows([]); return; } const { data } = await sb.rpc('unlinked_positions', { q }); setRows((data || []).filter((r: any) => r.role === role && r.id !== me?.id)); }, 250); return () => clearTimeout(t); }, [q, role, me?.id]);
  useEffect(() => { sb.from('position_claims').select('*').eq('user_id', user.id).eq('status', 'Pending').then(({ data }) => setPending((data || [])[0] || null)); }, [user.id, pmsg]);
  async function move(pid: string) {
    setBusy(true); setPmsg(null);
    const { data, error } = await sb.rpc('change_my_position', { pid, note: null });
    setBusy(false);
    if (error) { setPmsg({ tone: 'bad', text: error.message }); return; }
    if (data === 'Linked') { await reload(); toast?.('Position changed'); setQ(''); setPmsg({ tone: 'good', text: 'Done. You now hold the new position. Your role stays the same.' }); }
    else setPmsg({ tone: 'good', text: 'Request sent. Group Strategy has been notified; nothing changes until they confirm.' });
  }
  const org = me ? byId(db?.org_units || [], me.org_unit_id)?.name : '';

  async function saveName(e: React.FormEvent) {
    e.preventDefault(); const n = name.trim(); if (!n) return; setBusy(true); setMsg(null);
    const a = await sb.auth.updateUser({ data: { full_name: n } });
    const b = await sb.from('profiles').update({ full_name: n }).eq('id', user.id);
    const err = a.error || b.error;
    if (err) setMsg({ tone: 'bad', text: err.message }); else { await reload(['profiles']); toast?.('Name saved'); setMsg({ tone: 'good', text: 'Name saved.' }); }
    setBusy(false);
  }
  async function savePw(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    if (pw.length < 6) return setMsg({ tone: 'bad', text: 'Use at least 6 characters.' });
    if (pw !== pw2) return setMsg({ tone: 'bad', text: 'The two passwords do not match.' });
    setBusy(true);
    const r = await sb.auth.updateUser({ password: pw, data: { must_change_password: false } });
    if (r.error) setMsg({ tone: 'bad', text: r.error.message }); else { setPw(''); setPw2(''); setMsg({ tone: 'good', text: 'Password changed. Use it the next time you sign in.' }); }
    setBusy(false);
  }
  return <Page title="My profile" desc="Your sign-in details, position and password.">
    <div className="card stack" style={{ maxWidth: 560 }}>
      <h2>About you</h2>
      <div className="tw"><table className="t"><tbody>
        <tr><td>Work email</td><td><b>{user.email}</b></td></tr>
        <tr><td>Position</td><td>{me?.title || '—'}</td></tr>
        <tr><td>Organisation</td><td>{org || '—'}</td></tr>
        <tr><td>Role</td><td>{ROLE_NAME[role]}</td></tr>
      </tbody></table></div>
      <p className="note">Your email and role are set by Corporate Planning (People &amp; access). You can move yourself to another position with the same role below.</p>
    </div>
    <div className="card stack" style={{ maxWidth: 560 }}>
      <h2>Change my position</h2>
      {FIXED.includes(role) || !me ? <p className="note">Your position is changed by Group Strategy.</p> : <>
        <p className="note">Pick the position you now hold. Your role stays <b>{ROLE_NAME[role]}</b>, so only open positions with that role are listed. {role === 'employee' ? 'The change takes effect straight away.' : 'Group Strategy confirms the change before it takes effect.'} Work already assigned to your old position stays with it; ask Corporate Planning to transfer it if needed.</p>
        {pending && <div className="banner">Waiting for Group Strategy to confirm your request.</div>}
        <label className="f">Search by name or job title<input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Planning or Marketing" /></label>
        {rows.length > 0 && <div className="tw"><table className="t"><tbody>{rows.map(r => <tr key={r.id}><td><b>{r.holder_name || 'Vacant'}</b><div className="note">{r.title} · {r.org}{r.unit && r.unit !== r.org ? ' · ' + r.unit : ''}</div></td><td style={{ textAlign: 'right' }}>{role !== 'employee' && <Pill tone="info">needs confirmation</Pill>} <button className="btn sm pri" disabled={busy || !!pending} onClick={() => move(r.id)}>Move here</button></td></tr>)}</tbody></table></div>}
        {q.trim().length >= 2 && !rows.length && <p className="note">No open position with your role matches "{q}".</p>}
        {pmsg && <div className={'banner ' + pmsg.tone}>{pmsg.text}</div>}
      </>}
    </div>
    <form className="card stack" style={{ maxWidth: 560 }} onSubmit={saveName}>
      <h2>Display name</h2>
      <label className="f">Full name<input type="text" value={name} onChange={e => setName(e.target.value)} required /></label>
      <div><button className="btn pri" disabled={busy || !name.trim()}>Save name</button></div>
    </form>
    <form className="card stack" style={{ maxWidth: 560 }} onSubmit={savePw}>
      <h2>Change password</h2>
      <label className="f">New password<input type="password" autoComplete="new-password" minLength={6} value={pw} onChange={e => setPw(e.target.value)} required /></label>
      <label className="f">Repeat new password<input type="password" autoComplete="new-password" minLength={6} value={pw2} onChange={e => setPw2(e.target.value)} required /></label>
      {msg && <div className={'banner ' + msg.tone}>{msg.text}</div>}
      <div className="row"><button className="btn pri" disabled={busy}>Change password</button><button type="button" className="btn" onClick={() => sb.auth.signOut()}>Sign out</button></div>
    </form>
  </Page>;
}
