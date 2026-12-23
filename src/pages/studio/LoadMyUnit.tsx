import { useState } from 'react';
import { useData, byId } from '../../lib/data';
import { sb, SPACE } from '../../lib/supabase';
import { Page, Empty } from '../../lib/ui';
import { ErpRefresh } from '../Settings';

/** One button for a unit head: copy this unit's strategy links, OKRs, key results and activity plan from Demo into Live. */
export function LoadMyUnit() {
  const { db, unit, can, reload } = useData();
  const [below, setBelow] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  if (!db) return null;
  const u = unit && byId(db.org_units, unit);
  if (!u) return <Page title="Load my unit"><Empty>Pick your unit at the top first.</Empty></Page>;
  if (!can('editPlan')) return <Page title="Load my unit"><Empty>Only unit heads, planning heads and Group admins can load a unit.</Empty></Page>;
  const go = async () => {
    setBusy(true); setErr(null); setMsg(null);
    const { data, error } = await sb.rpc('copy_unit_to_live', { unit: u.id, below });
    if (error) { setBusy(false); setErr(error.message); return; }
    const cp = await sb.rpc('copy_tracker_tasks_to_live', { unit: u.id }); // the unit's weekly tracker tasks come along
    const sug = cp.error ? cp : await sb.rpc('suggest_tracker_links', { unit: u.id, sp: 'live' }); // weekly tracker tasks of this unit get a suggested activity
    setBusy(false);
    const r = data as Record<string, number>;
    setMsg(r.objectives + r.key_results + r.activities + (r.links || 0) === 0 ? `${u.name} is already loaded in Live. Nothing new to add.` : `Loaded ${u.name} into Live: ${r.objectives} objectives, ${r.key_results} key results, ${r.activities} activities, linked to the strategy.` + (r.links ? ` ${r.links} unit and department key results connected to the team's key results.` : '') + (cp.data ? ` ${cp.data} weekly tracker tasks loaded.` : '') + (sug.data ? ` ${sug.data} weekly tracker tasks matched to activities (check them in Tracker links).` : ''));
    await reload();
  };
  return <Page title={`Load ${u.name}`} desc="Copy your unit's OKRs and activity plan from the prepared Demo version into Live, linked to the strategy, in one step.">
    <div className="card stack">
      <h2>Load {u.name} into Live</h2>
      {SPACE !== 'live' ? <p className="note">You are in <b>Demo</b>. Switch to <b>Live</b> (top of the page) and open this page again.</p> : <>
        <p className="note">This copies the strategy links, objectives, key results (with their targets) and the activity plan with recorded progress of <b>{u.name}</b> from Demo to Live. Demo is not changed. Pressing it again only adds what is missing and never overwrites what is already in Live.</p>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={below} disabled={busy} onChange={e => setBelow(e.target.checked)} /> Also load the departments and divisions below {u.name}. Off: only {u.name}'s own level.</label>
        <div><button className="btn pri" disabled={busy} onClick={go}>{busy ? 'Loading…' : `Load ${u.name} into Live`}</button></div>
        {msg && <p className="note"><b>{msg}</b></p>}
        {err && <p className="note" style={{ color: 'var(--bad, #e5584f)' }}>{err}</p>}
      </>}
    </div>
    <details className="card" style={{ marginTop: 12 }}><summary><b>Advanced: update from a newer ERP export</b></summary><ErpRefresh unitScope={u.id} /></details>
  </Page>;
}
