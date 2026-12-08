import { useMemo, useState } from 'react';
import { useData, useSave, byId, type Row } from '../../lib/data';
import { sb, SPACE } from '../../lib/supabase';
import { Modal } from '../../lib/ui';

type Kind = 'objective' | 'kr' | 'person';

/** Transfer an objective, a key result, or everything a person owns to someone else. The key results and operating-plan
 *  activities the old owner held move with them; results already recorded stay. Weights are set again afterwards. */
export function TransferModal({ kind, item, onClose }: { kind: Kind; item: Row; onClose: () => void }) {
  const { db } = useData(); const save = useSave();
  const all = db?.positions_all || db?.positions || [];
  const fromPos = kind === 'person' ? item : byId(all, item.owner_position_id);
  const homeUnit = kind === 'person' ? item.unit_id : item.unit_id || byId(db?.objectives || [], item.objective_id)?.unit_id;
  const [wide, setWide] = useState(false);
  const [to, setTo] = useState(''); const [place, setPlace] = useState('');
  const toPos = byId(all, to);
  const people = useMemo(() => (db?.positions || []).filter(p => p.holder_name && p.status !== 'Archived' && p.id !== fromPos?.id && (wide || p.unit_id === homeUnit))
    .sort((a, b) => String(a.holder_name).localeCompare(b.holder_name)), [db, wide, homeUnit, fromPos]);
  if (!db) return null;
  const orgName = (id: string) => byId(db.org_units, id)?.name || '';
  // where it can go in the receiver's organisation: their organisation's objectives and the one above it
  const toOrgs = toPos ? [toPos.org_unit_id, byId(db.org_units, toPos.org_unit_id)?.parent_id].filter(Boolean) : [];
  const parents = db.objectives.filter(o => toOrgs.includes(o.org_unit_id) && o.status !== 'Archived' && o.level !== 'individual' && o.id !== item.id);
  const toObjs = toPos ? db.objectives.filter(o => o.status !== 'Archived' && o.id !== item.objective_id && (o.owner_position_id === toPos.id || toOrgs.includes(o.org_unit_id))) : [];
  const objs = kind === 'person' ? db.objectives.filter(o => o.owner_position_id === item.id && (o.status !== 'Archived' || o.archived_with_position)) : [];
  const krsElsewhere = kind === 'person' ? db.key_results.filter(k => k.owner_position_id === item.id && !objs.some(o => o.id === k.objective_id)) : [];
  const acts = kind === 'person' ? db.activity_plan_lines.filter(a => a.owner_position_id === item.id) : [];
  const title = kind === 'objective' ? 'Transfer objective' : kind === 'kr' ? 'Transfer key result' : `Transfer ${item.holder_name || item.title}'s objectives`;
  async function go() {
    const call = kind === 'objective' ? sb.rpc('transfer_objective', { oid: item.id, to_pos: to, to_parent: place || null })
      : kind === 'kr' ? sb.rpc('transfer_kr', { kid: item.id, to_pos: to, to_obj: place || null })
      : sb.rpc('transfer_all', { from_pos: item.id, to_pos: to });
    if (await save(() => call, ['objectives', 'key_results', 'activity_plan_lines'], 'Transferred to ' + (toPos?.holder_name || ''))) {
      await sb.rpc('link_kr_activities', { sp: SPACE }); await save(() => sb.rpc('rebalance_weights', { sp: SPACE }), ['objectives', 'key_results', 'unit_goals']); onClose();
    }
  }
  return <Modal title={title} onClose={onClose}>
    <div className="stack">
      {kind === 'person' ? <p className="note">{objs.length} objectives, {krsElsewhere.length} key results on other objectives and {acts.length} activities move to the person you choose.{fromPos?.status === 'Archived' && ' Objectives archived with this person come back under the new owner.'}</p>
        : <p className="note"><b>{item.text || item.title}</b><br />Now with {fromPos?.holder_name || 'nobody'}{fromPos ? ' · ' + orgName(fromPos.org_unit_id) : ''}.
          {kind === 'objective' ? ' Its key results and the activities the current owner holds on them move too.' : ' The activities the current owner holds on it move too.'} Recorded results stay.</p>}
      <label className="f">Transfer to<select value={to} onChange={e => { setTo(e.target.value); setPlace(''); }}><option value="">Choose a person…</option>
        {people.map(p => <option key={p.id} value={p.id}>{p.holder_name} · {orgName(p.org_unit_id)}{wide ? ' · ' + (byId(db.org_units, p.unit_id)?.name || '') : ''}</option>)}</select></label>
      <label className="mini"><input type="checkbox" checked={wide} onChange={e => setWide(e.target.checked)} /> Show people in other units</label>
      {kind === 'objective' && toPos && <label className="f">Place it under<select value={place} onChange={e => setPlace(e.target.value)}><option value="">Keep where it is now</option>
        {parents.map(o => <option key={o.id} value={o.id}>{orgName(o.org_unit_id)} · {String(o.text).slice(0, 100)}</option>)}</select></label>}
      {kind === 'kr' && toPos && <label className="f">Move to objective<select value={place} onChange={e => setPlace(e.target.value)}><option value="">Keep it on its current objective</option>
        {toObjs.map(o => <option key={o.id} value={o.id}>{o.owner_position_id === toPos.id ? 'Theirs' : orgName(o.org_unit_id)} · {String(o.text).slice(0, 100)}</option>)}</select></label>}
      <div className="row end"><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!to} onClick={go}>Transfer</button></div>
    </div>
  </Modal>;
}
