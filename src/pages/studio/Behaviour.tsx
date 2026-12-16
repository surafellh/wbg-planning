/* Studio → Behavioural evaluation: rounds, raters, results and the forms (Group Strategy and the system admin). */
import { useMemo, useState } from 'react';
import { useData, useSave, byId, notifyPositions, ROLE_NAME, type DB, type Row } from '../../lib/data';
import { sb, SPACE } from '../../lib/supabase';
import { FY, fmt, personResult } from '../../lib/calc';
import { Page, Cmd, Seg, Pill, Empty, NumIn } from '../../lib/ui';
import { useBehaviour, formsOf, formKeyOf, formMax, raterTotal, scorePerson, roundLabel, finalScore, saveForms, autoAssign, assignedMsg, rated, DEFAULT_FORMS, FORM_KEYS, RELATIONS, REL_NAME, type Forms, type FormKey } from '../../lib/behaviour';
import { EVAL_HELP, RateForm } from '../work/Evaluations';
import { etDate } from '../../lib/ethiopian';

type B = ReturnType<typeof useBehaviour>;
const STATUS_TONE: Record<string, string> = { Draft: 'info', Open: 'warn', Closed: 'good' };
const csv = (name: string, rows: (string | number | null | undefined)[][]) => {
  const t = rows.map(r => r.map(v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + t], { type: 'text/csv' })); a.download = name + '.csv'; a.click();
};

export function BehaviourStudio() {
  const { db } = useData(); const B = useBehaviour(); const [tab, setTab] = useState<'rounds' | 'raters' | 'results' | 'forms'>('rounds');
  const [rid, setRid] = useState<string>('');
  if (!db) return null;
  const help = <>{EVAL_HELP}<h3>Steps for Group Strategy</h3><ol><li><b>Rounds:</b> create the round for the half year.</li><li><b>Raters:</b> assigned automatically for every unit when the round is created (and topped up when it is opened). Check and adjust if needed; set the CEO’s form to “CEO”.</li><li><b>Rounds:</b> open the round — raters are notified and find it under Work → Evaluations.</li><li><b>Results:</b> follow who has not submitted, then close the round. Closing calculates the results and shows them to the people rated, their managers and top management.</li></ol>
    <h3>How the score is calculated</h3><p>For each rater group (supervisor, peers, subordinates, self) each statement’s scores are averaged; a category scores average ÷ 5 × its points. The groups are combined by their shares (for example 50/25/15/10). If a group has no submitted rating — say, no subordinates — its share is spread over the other groups in proportion. The total is out of 30, added to the OKR result out of 70.</p></>;
  if (!B.ready) return <Page title="Behavioural evaluation"><p className="note">Loading…</p></Page>;
  if (B.missing) return <Page title="Behavioural evaluation" help={help}><div className="banner warn">The database part of this feature is not installed yet (migration <code>039_behavioural_evaluation.sql</code>). You can review the forms below; rounds and ratings start once it is applied.</div><FormsTab forms={formsOf(db)} /></Page>;
  if (B.error) return <Page title="Behavioural evaluation"><div className="banner bad">{B.error}</div></Page>;
  const rounds = [...B.rounds].sort((a, b) => (b.fiscal_year + b.half).localeCompare(a.fiscal_year + a.half));
  const round = rounds.find(r => r.id === rid) || rounds.find(r => r.status !== 'Closed') || rounds[0] || null;
  return <Page title="Behavioural evaluation" desc="360-degree behavioural rating twice a year — 30 points next to the OKR result's 70." help={help}>
    <div className="viewsw"><Seg value={tab} options={[['rounds', 'Rounds'], ['raters', 'Raters'], ['results', 'Results & follow-up'], ['forms', 'Forms']]} onChange={setTab} /></div>
    {tab !== 'rounds' && tab !== 'forms' && rounds.length > 0 && <div className="row" style={{ marginBottom: 10 }}><label className="f" style={{ maxWidth: 320 }}>Round<select value={round?.id || ''} onChange={e => setRid(e.target.value)}>{rounds.map(r => <option key={r.id} value={r.id}>{roundLabel(r)} · {r.status}</option>)}</select></label></div>}
    {tab === 'rounds' && <RoundsTab B={B} rounds={rounds} onPick={id => { setRid(id); setTab('raters'); }} />}
    {tab === 'raters' && (round ? <RatersTab B={B} round={round} /> : <Empty>Create a round first (Rounds tab).</Empty>)}
    {tab === 'results' && (round ? <ResultsTab B={B} round={round} /> : <Empty>Create a round first (Rounds tab).</Empty>)}
    {tab === 'forms' && <FormsTab forms={formsOf(db)} used={B.raters.some(r => r.status === 'Submitted')} />}
  </Page>;
}

/** Combined results for every person with at least one submitted rating in the round. */
async function calculate(db: DB, round: Row, raters: Row[]) {
  const forms = formsOf(db); const by = new Map<string, Row[]>();
  raters.filter(r => r.round_id === round.id && r.status === 'Submitted').forEach(r => { const l = by.get(r.position_id) || []; l.push(r); by.set(r.position_id, l); });
  const rows = Array.from(by.entries()).map(([pid, rs]) => { const pos = byId(db.positions, pid); const fk = pos ? formKeyOf(pos) : 'employee'; const s = scorePerson(forms[fk], rs.map(r => ({ relation: r.relation, scores: r.scores })));
    return { round_id: round.id, position_id: pid, form: fk, total: s.total, max: s.max, categories: s.categories, raters: s.raters, calculated_at: new Date().toISOString() }; });
  if (!rows.length) return { error: null, n: 0 };
  const { error } = await sb.from('behavior_results').upsert(rows, { onConflict: 'round_id,position_id' });
  return { error, n: rows.length };
}

/** Demo only: realistic sample scores, stable per person (each person gets a level; raters vary around it; self a bit higher). */
function sampleScores(db: DB, r: Row) {
  const h = (t: string) => { let x = 2166136261; for (const c of t) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return ((x >>> 0) % 1000) / 1000; };
  const pos = byId(db.positions, r.position_id); const form = formsOf(db)[pos ? formKeyOf(pos) : 'employee'];
  const level = 2.7 + h(r.position_id) * 1.9 + (r.relation === 'self' ? 0.35 : 0);
  return Object.fromEntries(form.categories.flatMap(c => c.criteria.map(x => [x.code, Math.max(1, Math.min(5, Math.round(level + (h(r.id + x.code) - 0.5) * 1.6)))])));
}

function RoundsTab({ B, rounds, onPick }: { B: B; rounds: Row[]; onPick: (id: string) => void }) {
  const { db, toast } = useData(); const [half, setHalf] = useState<number>(1); const [busy, setBusy] = useState(false); if (!db) return null;
  const run = async (fn: () => Promise<string | null>) => { setBusy(true); const e = await fn(); setBusy(false); if (e) toast('Not saved: ' + e); await B.reload(); };
  const exists = rounds.some(r => r.fiscal_year === FY && r.half === half);
  async function setStatus(r: Row, status: string) {
    await run(async () => {
      if (status === 'Closed') { if (!confirm(`Close ${roundLabel(r)}? Results are calculated and become visible to the people rated, their managers and top management. Ratings not yet submitted are left out.`)) return null; const c = await calculate(db!, r, B.raters); if (c.error) return c.error.message; }
      let raters = B.raters;
      if (status === 'Open' && r.status === 'Draft') { const a = await autoAssign(db!, r, B.raters); if (a.error) return a.error.message; if (a.added || a.removed) { const { data } = await sb.from('behavior_raters').select('*').eq('round_id', r.id); raters = data || raters; } }
      const { error } = await sb.from('behavior_rounds').update({ status, ...(status === 'Open' ? { opened_at: new Date().toISOString() } : {}), ...(status === 'Closed' ? { closed_at: new Date().toISOString() } : {}) }).eq('id', r.id);
      if (error) return error.message;
      if (status === 'Open') { const ids = Array.from(new Set(raters.filter(x => x.round_id === r.id && x.status === 'Pending').map(x => x.rater_position_id))); if (SPACE === 'demo') toast('Round open (Demo — no notifications sent; use Test-rate in the Raters tab)'); else { await notifyPositions(db!, ids, 'behaviour', `Behavioural evaluation ${roundLabel(r)} is open — please give your ratings`, '/evaluations'); toast(`Round open · ${ids.length} raters notified`); } }
      else toast(status === 'Closed' ? 'Round closed and results calculated' : 'Saved');
      return null;
    });
  }
  async function fillDemo(r: Row) {
    if (SPACE !== 'demo') return;
    if (!confirm(`Demo only: assign any missing raters, fill every rating not yet submitted in ${roundLabel(r)} with sample scores, then calculate results and close the round?`)) return;
    await run(async () => {
      const a = await autoAssign(db!, r, B.raters); if (a.error) return a.error.message;
      const { data: all, error: e1 } = await sb.from('behavior_raters').select('*').eq('round_id', r.id); if (e1) return e1.message;
      const now = new Date().toISOString();
      const rows = (all || []).filter(x => x.status === 'Pending').map(x => ({ ...x, scores: sampleScores(db!, x), comment: 'Demo sample rating', status: 'Submitted', submitted_at: now }));
      for (let i = 0; i < rows.length; i += 500) { const { error } = await sb.from('behavior_raters').upsert(rows.slice(i, i + 500)); if (error) return error.message; }
      const done = (all || []).map(x => rows.find(y => y.id === x.id) || x);
      const c = await calculate(db!, r, done); if (c.error) return c.error.message;
      const { error } = await sb.from('behavior_rounds').update({ status: 'Closed', closed_at: now, ...(r.opened_at ? {} : { opened_at: now }) }).eq('id', r.id); if (error) return error.message;
      toast(`Demo: ${rows.length} sample ratings filled, ${c.n} results calculated. See Insights → People with “Half”.`); return null;
    });
  }
  return <>
    <Cmd right={<><Seg value={half} options={[[1, 'H1 (Q1–Q2)'], [2, 'H2 (Q3–Q4)']]} onChange={setHalf} /><button className="btn pri" disabled={busy || exists} title={exists ? 'This round already exists' : ''} onClick={() => run(async () => { const { data, error } = await sb.from('behavior_rounds').insert({ fiscal_year: FY, half, title: `${FY} H${half} behavioural evaluation` }).select().single(); if (error) return error.message; const a = await autoAssign(db!, data, []); if (a.error) return a.error.message; toast('Round created. ' + assignedMsg(a)); return null; })}>Create round {FY} H{half}</button></>} />
    {!rounds.length ? <Empty>No rounds yet. Create the round for the half year above.</Empty> : <div className="tw"><table className="t"><thead><tr><th>Round</th><th>Status</th><th className="n">People</th><th className="n">Ratings submitted</th><th /></tr></thead><tbody>
      {rounds.map(r => { const rs = B.raters.filter(x => x.round_id === r.id); const sub = rs.filter(x => x.status === 'Submitted').length; const people = new Set(rs.map(x => x.position_id)).size;
        return <tr key={r.id}><td><b>{roundLabel(r)}</b>{r.closed_at && <div className="mini">closed {etDate(r.closed_at)}</div>}</td><td><Pill tone={STATUS_TONE[r.status]}>{r.status}</Pill></td><td className="n">{people}</td><td className="n">{sub}/{rs.length}</td>
          <td><div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn sm" onClick={() => onPick(r.id)}>Raters</button>
            {r.status !== 'Closed' && <button className="btn sm" disabled={busy} title="Add the supervisor, peers, subordinates and self for everyone in all units (keeps what is already set)" onClick={() => run(async () => { const a = await autoAssign(db!, r, B.raters); if (a.error) return a.error.message; toast(assignedMsg(a)); return null; })}>Assign raters</button>}
            {r.status !== 'Open' && <button className="btn sm pri" disabled={busy} onClick={() => setStatus(r, 'Open')}>{r.status === 'Closed' ? 'Reopen' : 'Open'}</button>}
            {r.status === 'Open' && <button className="btn sm pri" disabled={busy} onClick={() => setStatus(r, 'Closed')}>Close & calculate</button>}
            {SPACE === 'demo' && <button className="btn sm" disabled={busy} title="Demo only: assign any missing raters, give every rating not yet submitted a realistic sample score, then (re)calculate and close" onClick={() => fillDemo(r)}>{r.status === 'Closed' ? 'Fill missing & recalculate' : 'Fill sample ratings & close'}</button>}
            {r.status === 'Draft' && sub === 0 && <button className="btn sm danger" disabled={busy} onClick={() => { if (confirm(`Delete ${roundLabel(r)} and its ${rs.length} rater assignments? No rating has been submitted.`)) run(async () => (await sb.from('behavior_rounds').delete().eq('id', r.id)).error?.message || null); }}>Delete</button>}
          </div></td></tr>; })}
    </tbody></table></div>}
  </>;
}

function RatersTab({ B, round }: { B: B; round: Row }) {
  const { db, unit, toast } = useData(); const save = useSave(); const [peers, setPeers] = useState<number | null>(3); const [subs, setSubs] = useState<number | null>(5); const [busy, setBusy] = useState(false); const [q, setQ] = useState(''); const [test, setTest] = useState<Row | null>(null); const testing = SPACE === 'demo' && round.status === 'Open';
  const forms = formsOf(db); const people = useMemo(() => db ? rated(db, unit).sort((a, b) => String(a.holder_name).localeCompare(String(b.holder_name))) : [], [db, unit]);
  if (!db || !unit) return null;
  const locked = round.status === 'Closed'; const rs = B.raters.filter(r => r.round_id === round.id);
  async function suggest(all: boolean) {
    setBusy(true); const a = await autoAssign(db!, round, B.raters, all ? null : unit, { peers: peers ?? 3, subs: subs ?? 5 }); setBusy(false);
    if (a.error) { toast('Not saved: ' + a.error.message); return; } toast(assignedMsg(a)); await B.reload();
  }
  const list = people.filter(p => !q || (p.holder_name + ' ' + p.title).toLowerCase().includes(q.toLowerCase()));
  const missing = people.filter(p => !rs.some(r => r.position_id === p.id)).length;
  return <>
    <Cmd right={<><input placeholder="Find a person" value={q} onChange={e => setQ(e.target.value)} style={{ width: 170 }} /><label className="f inline">Peers each<NumIn w={50} value={peers} onChange={setPeers} /></label><label className="f inline">Subordinates each<NumIn w={50} value={subs} onChange={setSubs} /></label><button className="btn" disabled={busy || locked} onClick={() => suggest(false)}>Assign for this unit</button><button className="btn pri" disabled={busy || locked} onClick={() => suggest(true)}>Assign for all units</button></>} />
    {locked && <div className="banner">This round is closed. Reopen it (Rounds tab) to change raters.</div>}
    {SPACE === 'demo' && <div className="banner warn"><b>Demo test mode.</b> {round.status === 'Open' ? 'Click “Test-rate” next to any rater to fill that rating yourself and see how the evaluation and the score work. Find yourself with the search box to test your own evaluation.' : 'Open this round (Rounds tab) to test-rate.'} Test ratings stay in Demo; in Live only the real rater can rate.</div>}
    {test && <RateForm r={test} asTester onClose={() => setTest(null)} onDone={async () => { setTest(null); await B.reload(); }} />}
    <p className="note">{people.length} people in this unit · {missing} without raters yet. Raters are assigned automatically from the org chart when a round is created and when it is opened: supervisor = the nearest filled head above (a vacant head is skipped), peers = people under the same supervisor at the same level, subordinates = people who report to the person. Assigning again only adds what is missing and never removes a rating that has been started. You can still add or remove raters by hand.</p>
    {!list.length ? <Empty>No people here.</Empty> : <div className="tw"><table className="t"><thead><tr><th>Person</th><th>Form</th>{RELATIONS.map(r => <th key={r}>{REL_NAME[r]}</th>)}</tr></thead><tbody>
      {list.map(p => { const fk = formKeyOf(p); const f = forms[fk]; const mine = rs.filter(r => r.position_id === p.id);
        return <tr key={p.id}><td><b>{p.holder_name}</b><div className="mini">{p.title} · {ROLE_NAME[p.role as keyof typeof ROLE_NAME]}</div></td>
          <td><select value={p.behavior_form || ''} disabled={locked} aria-label="Form" onChange={e => save(() => sb.from('positions').update({ behavior_form: e.target.value || null }).eq('id', p.id), ['positions'], 'Form set')}>
            <option value="">Auto ({forms[p.role === 'employee' || p.level === 'employee' ? 'employee' : 'manager'].name})</option>{FORM_KEYS.map(k => <option key={k} value={k}>{forms[k].name}</option>)}</select></td>
          {RELATIONS.map(rel => <td key={rel} className="mini">{!f.raters[rel] ? <span className="note">not on this form</span> : <>
            {mine.filter(r => r.relation === rel).map(r => <div key={r.id} className="row" style={{ gap: 4 }}><span style={{ flex: 1 }}>{rel === 'self' ? 'Self' : byId(db.positions, r.rater_position_id)?.holder_name || '—'}</span>{testing && <button className="btn xs" title="Demo test: fill this rating yourself" onClick={() => setTest(r)}>{r.status === 'Submitted' ? 'View' : 'Test-rate'}</button>}{r.status === 'Submitted' ? <Pill tone="good">done</Pill> : <><Pill tone="info">pending</Pill>{!locked && <button className="x" aria-label="Remove rater" title="Remove" onClick={async () => { const { error } = await sb.from('behavior_raters').delete().eq('id', r.id); if (error) toast('Not saved: ' + error.message); await B.reload(); }}>×</button>}</>}</div>)}
            {!locked && rel !== 'self' && <AddRater db={db} exclude={[p.id, ...mine.map(r => r.rater_position_id)]} onAdd={async rater => { const { error } = await sb.from('behavior_raters').insert({ round_id: round.id, position_id: p.id, rater_position_id: rater, relation: rel }); if (error) toast('Not saved: ' + error.message); await B.reload(); }} />}
            {!locked && rel === 'self' && !mine.some(r => r.relation === 'self') && <button className="btn xs" onClick={async () => { const { error } = await sb.from('behavior_raters').insert({ round_id: round.id, position_id: p.id, rater_position_id: p.id, relation: 'self' }); if (error) toast('Not saved: ' + error.message); await B.reload(); }}>+ self</button>}
          </>}</td>)}</tr>; })}
    </tbody></table></div>}
  </>;
}

function AddRater({ db, exclude, onAdd }: { db: DB; exclude: string[]; onAdd: (posId: string) => void }) {
  const [v, setV] = useState(''); const opts = useMemo(() => db.positions.filter(p => p.holder_name && p.status !== 'Vacant' && !exclude.includes(p.id)).sort((a, b) => String(a.holder_name).localeCompare(String(b.holder_name))), [db, exclude]);
  const id = useMemo(() => Math.random().toString(36).slice(2), []);
  const pick = (s: string) => { const p = opts.find(o => `${o.holder_name} — ${o.title}` === s); if (p) { onAdd(p.id); setV(''); } else setV(s); };
  return <><input className="xs" list={'r' + id} placeholder="+ add" value={v} onChange={e => pick(e.target.value)} style={{ width: 110 }} aria-label="Add a rater" /><datalist id={'r' + id}>{opts.map(o => <option key={o.id} value={`${o.holder_name} — ${o.title}`} />)}</datalist></>;
}

function ResultsTab({ B, round }: { B: B; round: Row }) {
  const { db, unit, toast } = useData(); const [busy, setBusy] = useState(false); const [view, setView] = useState<'results' | 'pending'>('results'); if (!db || !unit) return null;
  const forms = formsOf(db); const rs = B.raters.filter(r => r.round_id === round.id); const p = { t: 'H' as const, n: round.half, full: true };
  const people = rated(db, unit).filter(x => rs.some(r => r.position_id === x.id));
  const rows = people.map(x => { const res = B.results.find(r => r.round_id === round.id && r.position_id === x.id); const R = personResult(db, x, p).R; const b = res && res.total != null ? { total: Number(res.total), max: Number(res.max) || 30 } : null;
    return { x, res, fs: finalScore(db, R, b), sub: rs.filter(r => r.position_id === x.id && r.status === 'Submitted').length, all: rs.filter(r => r.position_id === x.id).length }; }).sort((a, b) => (b.fs.total ?? -1) - (a.fs.total ?? -1));
  const pend = rs.filter(r => r.status === 'Pending' && people.some(x => x.id === r.position_id));
  const byRater = Array.from(new Set(pend.map(r => r.rater_position_id))).map(id => ({ id, n: pend.filter(r => r.rater_position_id === id).length })).sort((a, b) => b.n - a.n);
  const cats = Array.from(new Map(FORM_KEYS.flatMap(k => forms[k].categories).map(c => [c.code, c])).values());
  const om = rows[0]?.fs.okrMax ?? 70, bm = rows[0]?.fs.behMax ?? 30;
  async function recalc() { setBusy(true); const c = await calculate(db!, round, B.raters); setBusy(false); if (c.error) toast('Not saved: ' + c.error.message); else toast(`${c.n} results calculated`); await B.reload(); }
  async function remind() { await notifyPositions(db!, byRater.map(r => r.id), 'behaviour', `Reminder: please submit your behavioural ratings (${roundLabel(round)})`, '/evaluations'); toast(`${byRater.length} raters reminded`); }
  return <>
    <Cmd right={<><Seg value={view} options={[['results', 'Results'], ['pending', `Not submitted (${pend.length})`]]} onChange={setView} />
      <button className="btn" disabled={busy} onClick={recalc} title="Calculate from the ratings submitted so far">Calculate now</button>
      {view === 'results' && <button className="btn sm" onClick={() => csv(`behavioural-${round.fiscal_year.replace('/', '-')}-H${round.half}`, [['Name', 'Position', 'Organisation', 'Form', ...cats.map(c => c.name), `Behavioural (/${bm})`, `OKR (/${om})`, `Total (/${om + bm})`, 'Band', 'Ratings submitted'], ...rows.map(a => [a.x.holder_name, a.x.title, byId(db.org_units, a.x.org_unit_id)?.name, forms[formKeyOf(a.x)].name, ...cats.map(c => a.res?.categories?.[c.code] == null ? '' : fmt(a.res.categories[c.code], 2)), a.fs.beh == null ? '' : fmt(a.fs.beh, 1), a.fs.okr == null ? '' : fmt(a.fs.okr, 1), a.fs.total == null ? '' : fmt(a.fs.total, 1), a.fs.band, `${a.sub}/${a.all}`])])}>Export CSV</button>}</>} />
    {round.status !== 'Closed' && <div className="banner">Results shown here are visible only to Group Strategy and the system admin until the round is closed. {round.status === 'Open' ? 'Ratings are still coming in — “Calculate now” uses what has been submitted so far.' : ''}</div>}
    {view === 'pending' ? (!byRater.length ? <Empty>Everyone in this unit has submitted.</Empty> : <><div className="row" style={{ margin: '6px 0' }}><span className="sp" /><button className="btn sm pri" disabled={round.status !== 'Open'} onClick={remind}>Send a reminder to all {byRater.length}</button></div>
      <div className="tw"><table className="t"><thead><tr><th>Rater</th><th className="n">Ratings not submitted</th><th>For</th></tr></thead><tbody>{byRater.map(r => { const ps = byId(db.positions, r.id); return <tr key={r.id}><td><b>{ps?.holder_name}</b><div className="mini">{ps?.title}</div></td><td className="n">{r.n}</td><td className="mini">{pend.filter(x => x.rater_position_id === r.id).map(x => x.relation === 'self' ? 'self' : byId(db.positions, x.position_id)?.holder_name).join(', ')}</td></tr>; })}</tbody></table></div></>)
      : !rows.length ? <Empty>No one in this unit has raters in this round yet.</Empty> : <div className="tw"><table className="t"><thead><tr><th>Person</th><th>Form</th>{cats.map(c => <th key={c.code} className="n" title={c.name}>{c.code}. {c.name.split(' ')[0]}</th>)}<th className="n">Behavioural /{bm}</th><th className="n">OKR /{om}</th><th className="n">Total /{om + bm}</th><th>Band</th><th className="n">Ratings</th></tr></thead><tbody>
        {rows.map(a => <tr key={a.x.id}><td><b>{a.x.holder_name}</b><div className="mini">{a.x.title}</div></td><td className="mini">{forms[formKeyOf(a.x)].name}</td>
          {cats.map(c => <td key={c.code} className="n">{a.res?.categories?.[c.code] == null ? <span className="note">—</span> : fmt(a.res.categories[c.code], 1)}</td>)}
          <td className="n"><b>{a.fs.beh == null ? '—' : fmt(a.fs.beh, 1)}</b></td><td className="n">{a.fs.okr == null ? '—' : fmt(a.fs.okr, 1)}</td><td className="n"><b>{a.fs.total == null ? '—' : fmt(a.fs.total, 1)}</b></td>
          <td><Pill tone={a.fs.ratio == null ? 'none' : a.fs.ratio >= .75 ? 'good' : a.fs.ratio >= .4 ? 'warn' : 'bad'}>{a.fs.band}</Pill></td><td className="n">{a.sub}/{a.all}</td></tr>)}
      </tbody></table></div>}
  </>;
}

function FormsTab({ forms: initial, used }: { forms: Forms; used?: boolean }) {
  const { reload, toast, can } = useData(); const [forms, setForms] = useState<Forms>(() => JSON.parse(JSON.stringify(initial))); const [k, setK] = useState<FormKey>('employee'); const [busy, setBusy] = useState(false);
  const f = forms[k]; const set = (nf: typeof f) => setForms({ ...forms, [k]: nf }); const dirty = JSON.stringify(forms) !== JSON.stringify(initial); const edit = can('settings');
  const ok = FORM_KEYS.every(x => Math.abs(raterTotal(forms[x]) - 100) < 0.01 && forms[x].categories.every(c => c.criteria.length > 0 && c.name.trim()));
  async function store(v: Forms) { setBusy(true); const { error } = await saveForms(v); setBusy(false); if (error) { toast('Not saved: ' + error.message); return; } await reload(['app_settings']); toast('Forms saved'); }
  const nextCode = (codes: string[], prefix = '') => { let n = 1; while (codes.includes(prefix + n)) n++; return prefix + n; };
  return <>
    <Cmd right={<><Seg value={k} options={FORM_KEYS.map(x => [x, forms[x].name] as [FormKey, string])} onChange={setK} />{edit && <><button className="btn" disabled={busy} onClick={() => { if (confirm('Put back the three forms from the 360-degree workbook?')) { setForms(DEFAULT_FORMS); } }}>Reset to workbook</button><button className="btn pri" disabled={busy || !dirty || !ok} onClick={() => store(forms)}>Save forms</button></>}</>} />
    {used && <div className="banner warn">Ratings have already been submitted. Changing statements or weights changes how those ratings are scored the next time results are calculated.</div>}
    {!ok && <div className="banner bad">Each form’s rater shares must add up to 100%, and every category needs a name and at least one statement.</div>}
    <div className="card" style={{ marginBottom: 12 }}><h4>Who rates · shares of the score (total {fmt(raterTotal(f), 1)}%)</h4>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>{RELATIONS.map(r => <label key={r} className="f inline">{REL_NAME[r]} %<NumIn w={60} disabled={!edit} value={f.raters[r] ?? 0} onChange={v => set({ ...f, raters: { ...f.raters, [r]: v || 0 } })} /></label>)}</div>
      <p className="mini">Set a share to 0 to leave that rater group out of this form.</p></div>
    <div className="card"><h4>Categories and statements · total {fmt(formMax(f), 1)} points</h4>
      {f.categories.map((c, ci) => { const upd = (nc: typeof c) => set({ ...f, categories: f.categories.map((x, i) => i === ci ? nc : x) });
        return <div key={c.code} className="lg">
          <div className="row" style={{ gap: 8 }}><b>{c.code}.</b><input value={c.name} disabled={!edit} onChange={e => upd({ ...c, name: e.target.value })} style={{ flex: 1 }} aria-label="Category name" /><label className="f inline">Points<NumIn w={60} disabled={!edit} value={c.weight} onChange={v => upd({ ...c, weight: v || 0 })} /></label>
            {edit && <button className="btn xs danger" onClick={() => set({ ...f, categories: f.categories.filter((_, i) => i !== ci) })}>Remove category</button>}</div>
          {c.criteria.map((x, xi) => <div key={x.code} className="row" style={{ gap: 8, paddingLeft: 24 }}><span className="mini" style={{ width: 30 }}>{x.code}</span><input value={x.name} disabled={!edit} onChange={e => upd({ ...c, criteria: c.criteria.map((y, i) => i === xi ? { ...y, name: e.target.value } : y) })} style={{ flex: 1 }} aria-label="Statement" />
            {edit && <button className="x" aria-label="Remove statement" onClick={() => upd({ ...c, criteria: c.criteria.filter((_, i) => i !== xi) })}>×</button>}</div>)}
          {edit && <button className="btn xs" style={{ marginLeft: 24 }} onClick={() => upd({ ...c, criteria: [...c.criteria, { code: nextCode(FORM_KEYS.flatMap(x => forms[x].categories.flatMap(y => y.criteria.map(z => z.code))), c.code + '.'), name: 'New statement' }] })}>+ statement</button>}
        </div>; })}
      {edit && <button className="btn sm" onClick={() => set({ ...f, categories: [...f.categories, { code: nextCode(FORM_KEYS.flatMap(x => forms[x].categories.map(y => y.code))), name: 'New category', weight: 0, criteria: [] }] })}>+ category</button>}
      <p className="mini">The behavioural part of the final score is out of {fmt(formMax(f), 1)} points on this form; it is converted to the 30-point scale used in the total.</p>
    </div>
  </>;
}
