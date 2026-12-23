/* Configuration → Show & hide: switch any page or function on or off, for everyone or for chosen roles, units or people. */
import { useState } from 'react';
import { useData, useSave, byId, ROLE_NAME } from '../../lib/data';
import { sb } from '../../lib/supabase';
import { FEATURES, type FeatureRule, type Feature } from '../../lib/features';
import { Pill } from '../../lib/ui';

const MODES: [string, string][] = [['default', 'As designed'], ['all', 'Everyone'], ['none', 'Nobody (hidden)'], ['only', 'Only these…'], ['except', 'Everyone except…']];
export function ShowHide() {
  const { db } = useData(); const save = useSave(); const [q, setQ] = useState(''); const [ch, setCh] = useState(false); if (!db) return null;
  const rules = (db.settings.feature_access || {}) as Record<string, FeatureRule>;
  const put = (k: string, r: FeatureRule | null) => { const v = { ...rules }; if (r) v[k] = r; else delete v[k]; save(() => sb.from('app_settings').upsert({ key: 'feature_access', value: v }), ['app_settings'], 'Saved'); };
  const roles = Object.keys(ROLE_NAME).filter(r => r !== 'none'); const units = db.org_units.filter(o => o.kind === 'unit' && o.active !== false).sort((a, b) => a.name.localeCompare(b.name)); const people = db.positions.filter(p => p.holder_name).sort((a, b) => a.holder_name.localeCompare(b.holder_name));
  const hit = (f: Feature) => (!q || (f.label + ' ' + f.what).toLowerCase().includes(q.toLowerCase())) && (!ch || rules[f.k]);
  const Row = ({ f }: { f: Feature }) => { const r = rules[f.k]; const list = r && (r.mode === 'only' || r.mode === 'except'); const add = (v: string) => { const [t, id] = v.split(':'); const key = t as 'roles' | 'units' | 'people'; put(f.k, { ...r!, [key]: Array.from(new Set([...(r![key] || []), id])) }); };
    const chip = (key: 'roles' | 'units' | 'people', id: string, l: string) => <Pill key={key + id}>{l} <button className="linkbtn" aria-label={`Remove ${l}`} onClick={() => put(f.k, { ...r!, [key]: (r![key] || []).filter(x => x !== id) })}>×</button></Pill>;
    const none = list && !(r.roles?.length || r.units?.length || r.people?.length);
    return <tr><td style={{ minWidth: 200 }}><b>{f.label}</b>{f.what && <div className="mini">{f.what}</div>}</td><td style={{ width: 190 }}><select aria-label={`Who sees ${f.label}`} value={r?.mode || 'default'} onChange={e => put(f.k, e.target.value === 'default' ? null : { roles: r?.roles || [], units: r?.units || [], people: r?.people || [], mode: e.target.value as FeatureRule['mode'] })}>{MODES.map(([k, l]) => <option key={k} value={k}>{k === 'default' && f.off ? 'As designed (hidden)' : l}</option>)}</select></td>
      <td>{list && <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>{(r.roles || []).map(x => chip('roles', x, ROLE_NAME[x as keyof typeof ROLE_NAME] || x))}{(r.units || []).map(x => chip('units', x, byId(db.org_units, x)?.name || 'Unit'))}{(r.people || []).map(x => chip('people', x, byId(db.positions, x)?.holder_name || 'Person'))}
        <select value="" aria-label="Add a role, unit or person" onChange={e => e.target.value && add(e.target.value)}><option value="">+ Add…</option><optgroup label="Roles">{roles.map(x => <option key={x} value={'roles:' + x}>{ROLE_NAME[x as keyof typeof ROLE_NAME]}</option>)}</optgroup><optgroup label="Units">{units.map(x => <option key={x.id} value={'units:' + x.id}>{x.name}</option>)}</optgroup><optgroup label="People">{people.map(x => <option key={x.id} value={'people:' + x.id}>{x.holder_name}</option>)}</optgroup></select>
        {none && <span className="mini" style={{ color: 'var(--warn)' }}>{r.mode === 'only' ? 'Nobody is chosen yet, so nobody sees it' : 'Nobody is chosen yet, so nothing changes'}</span>}</div>}</td></tr>; };
  return <><div className="card stack"><h2>Show & hide</h2><p className="note">Choose who sees each page and function. <b>As designed</b> follows the usual roles. Hiding keeps all data, and it comes back when you show it again. To check a choice, use <b>See it as</b> at the bottom of the menu. This decides what people see; what they can read and change is still protected by the database. Configuration itself always stays visible to admins.</p>
    <div className="row"><input type="text" placeholder="Find a page or function" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 260 }} /><label className="mini"><input type="checkbox" checked={ch} onChange={e => setCh(e.target.checked)} /> Only what I changed ({Object.keys(rules).length})</label></div></div>
    {FEATURES.map(g => { const xs = g.items.filter(hit); return xs.length > 0 && <div key={g.group} className="card" style={{ marginTop: 12 }}><h3>{g.group}</h3><div className="tw"><table className="t"><tbody>{xs.map(f => <Row key={f.k} f={f} />)}</tbody></table></div></div>; })}</>;
}
