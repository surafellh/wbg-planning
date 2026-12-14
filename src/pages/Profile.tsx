import { useState } from 'react';
import { useData, ROLE_NAME, byId } from '../lib/data';
import { sb } from '../lib/supabase';
import { Page } from '../lib/ui';

/** My profile: who I am in the app, my display name, and my own password. */
export default function Profile() {
  const { user, me, role, db, reload, toast } = useData();
  const prof = db?.profiles.find(p => p.id === user.id);
  const [name, setName] = useState<string>(prof?.full_name || user.user_metadata?.full_name || me?.holder_name || '');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const [title, setTitle] = useState<string>(me?.title || '');
  const org = me ? byId(db?.org_units || [], me.org_unit_id)?.name : '';

  async function saveName(e: React.FormEvent) {
    e.preventDefault(); const n = name.trim(); if (!n) return; setBusy(true); setMsg(null);
    const a = await sb.auth.updateUser({ data: { full_name: n } });
    const b = await sb.from('profiles').update({ full_name: n }).eq('id', user.id);
    const err = a.error || b.error;
    if (err) setMsg({ tone: 'bad', text: err.message }); else { await reload(['profiles']); toast?.('Name saved'); setMsg({ tone: 'good', text: 'Name saved.' }); }
    setBusy(false);
  }
  async function saveTitle(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const { error } = await sb.rpc('set_my_position_title', { t: title });
    if (error) setMsg({ tone: 'bad', text: error.message }); else { await reload(['positions']); toast?.('Position title saved'); setMsg({ tone: 'good', text: 'Position title saved.' }); }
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
  return <Page title="My profile" desc="Your sign-in details, position title and password.">
    <div className="card stack" style={{ maxWidth: 560 }}>
      <h2>About you</h2>
      <div className="tw"><table className="t"><tbody>
        <tr><td>Work email</td><td><b>{user.email}</b></td></tr>
        <tr><td>Organisation</td><td>{org || '—'}</td></tr>
        <tr><td>Role</td><td>{ROLE_NAME[role]}</td></tr>
      </tbody></table></div>
      <p className="note">Your email, organisation and role are set by Corporate Planning (People &amp; access). Your position title is yours to edit below.</p>
    </div>
    <form className="card stack" style={{ maxWidth: 560 }} onSubmit={saveTitle}>
      <h2>Position title</h2>
      <label className="f">Title<input type="text" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} required /></label>
      <div><button className="btn pri" disabled={busy || title.trim().length < 2 || title.trim() === (me?.title || '')}>Save title</button></div>
    </form>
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
