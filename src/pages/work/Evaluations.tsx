/* Work → Evaluations: the behavioural (360-degree) ratings the signed-in person has to give. */
import { useMemo, useState } from 'react';
import { useData, byId, type Row } from '../../lib/data';
import { sb, SPACE } from '../../lib/supabase';
import { Page, Pill, Empty, Modal } from '../../lib/ui';
import { useBehaviour, formsOf, formKeyOf, roundLabel, autoAssign, assignedMsg, rated, scorePerson, REL_NAME, RELATIONS, SCALE, SCALE_NAME, type Relation } from '../../lib/behaviour';
import { FY, fmt } from '../../lib/calc';
import { etDate } from '../../lib/ethiopian';

export const EVAL_HELP = <>
  <h3>What this is</h3><p>Twice a year (H1 = Q1–Q2, H2 = Q3–Q4) each person is rated on behaviour by their supervisor, peers, subordinates and themselves. The behavioural result counts <b>30 points</b>; the OKR result counts <b>70 points</b>; together they make the final score out of 100.</p>
  <h3>How to rate</h3><p>Give each statement a score from 1 to 5: 1 Poor · 2 Below expectations · 3 Meets expectations · 4 Exceeds expectations · 5 Outstanding. You can save a draft and come back. Once you submit, the rating is locked.</p>
  <h3>Who sees your rating</h3><p>Only Group Strategy and the system admin see who gave which score. The person rated, their manager and top management see only the combined result, after the round is closed.</p></>;

export function EvaluationsPage() {
  const { db, myPositions } = useData(); const B = useBehaviour(); const [open, setOpen] = useState<Row | null>(null); const [tester, setTester] = useState(false);
  const practice = SPACE === 'demo' && myPositions.some(p => p.role === 'super_admin' || p.role === 'group_strategy');
  const mine = useMemo(() => new Set(myPositions.map(p => p.id)), [myPositions]);
  if (!db) return null;
  if (!B.ready) return <Page title="Evaluations"><p className="note">Loading…</p></Page>;
  if (B.missing) return <Page title="Evaluations" help={EVAL_HELP}><Empty>Behavioural evaluation is not set up yet. Group Strategy will let you know when a round opens.</Empty></Page>;
  if (B.error) return <Page title="Evaluations"><div className="banner bad">{B.error}</div></Page>;
  const openRounds = B.rounds.filter(r => r.status === 'Open');
  const list = B.raters.filter(r => mine.has(r.rater_position_id) && openRounds.some(o => o.id === r.round_id))
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'Pending' ? -1 : 1) || (a.relation === 'self' ? -1 : b.relation === 'self' ? 1 : 0));
  const todo = list.filter(r => r.status === 'Pending').length;
  return <Page title="Evaluations" desc="Behavioural (360-degree) ratings you have been asked to give." help={EVAL_HELP}>
    {practice && <Practice B={B} onRate={r => { setTester(true); setOpen(r); }} />}
    {!openRounds.length ? <Empty>No evaluation round is open right now.</Empty> : <>
      <div className="kpis"><div className={'tile ' + (todo ? 'warn' : 'good')}><div className="tv">{todo}</div><div className="tl">Still to rate</div></div><div className="tile"><div className="tv">{list.length - todo}</div><div className="tl">Submitted</div></div>
        <div className="tile"><div className="tv">{openRounds.map(roundLabel).join(', ')}</div><div className="tl">Open round</div></div></div>
      {!list.length ? <Empty>You have no one to rate in this round.</Empty> : <div className="tw"><table className="t"><thead><tr><th>Person</th><th>You rate as</th><th>Status</th><th /></tr></thead><tbody>
        {list.map(r => { const p = byId(db.positions, r.position_id); return <tr key={r.id}>
          <td><b>{r.relation === 'self' ? 'Yourself' : p?.holder_name || p?.title}</b><div className="mini">{p?.title} · {byId(db.org_units, p?.org_unit_id)?.name}</div></td>
          <td>{REL_NAME[r.relation as Relation]}</td>
          <td>{r.status === 'Submitted' ? <Pill tone="good">Submitted</Pill> : Object.keys(r.scores || {}).length ? <Pill tone="warn">Draft saved</Pill> : <Pill tone="info">To do</Pill>}</td>
          <td><button className={'btn sm' + (r.status === 'Pending' ? ' pri' : '')} onClick={() => { setTester(false); setOpen(r); }}>{r.status === 'Pending' ? 'Rate' : 'View'}</button></td></tr>; })}
      </tbody></table></div>}
    </>}
    {open && <RateForm r={open} asTester={tester} onClose={() => setOpen(null)} onDone={async () => { setOpen(null); await B.reload(); }} />}
  </Page>;
}

/** asTester: Group Strategy filling a rating on someone's behalf to try the form — Demo only (the Studio shows it only there). */
export function RateForm({ r, onClose, onDone, asTester }: { r: Row; onClose: () => void; onDone: () => void; asTester?: boolean }) {
  const { db, toast } = useData(); const [scores, setScores] = useState<Record<string, number>>(r.scores || {}); const [comment, setComment] = useState<string>(r.comment || ''); const [busy, setBusy] = useState(false);
  if (!db) return null;
  const pos = byId(db.positions, r.position_id)!; const form = formsOf(db)[formKeyOf(pos)]; const locked = r.status === 'Submitted';
  const all = form.categories.flatMap(c => c.criteria.map(x => x.code)); const missing = all.filter(c => !scores[c]).length;
  async function send(final: boolean) {
    if (final && missing) { toast(`Rate all ${all.length} statements first (${missing} left)`); return; }
    if (final && !confirm('Submit this rating? You cannot change it afterwards.')) return;
    setBusy(true);
    const clean = Object.fromEntries(Object.entries(scores).filter(([k]) => all.includes(k)));
    const { error } = asTester
      ? await sb.from('behavior_raters').update({ scores: clean, comment: comment.trim() || null, status: final ? 'Submitted' : 'Pending', submitted_at: final ? new Date().toISOString() : null }).eq('id', r.id).eq('status', 'Pending')
      : await sb.rpc('submit_behavior', { rid: r.id, scores: clean, comment: comment.trim() || null, final });
    setBusy(false);
    if (error) { toast('Not saved: ' + error.message); return; }
    toast(final ? 'Submitted — thank you' : 'Draft saved'); onDone();
  }
  return <Modal wide title={`${r.relation === 'self' ? 'Self-evaluation' : 'Rate ' + (pos.holder_name || pos.title)} · ${form.name} form`} onClose={onClose}>
    {asTester && <div className="banner warn">Demo test: you are filling this rating on behalf of <b>{r.relation === 'self' ? pos.holder_name : byId(db.positions, r.rater_position_id)?.holder_name}</b>. This works only in Demo and never touches Live data.</div>}
    <p className="note">You rate as <b>{REL_NAME[r.relation as Relation]}</b>. 1 Poor · 2 Below expectations · 3 Meets expectations · 4 Exceeds expectations · 5 Outstanding.</p>
    {form.categories.map(c => <div key={c.code} className="card" style={{ marginBottom: 10 }}>
      <h4>{c.code}. {c.name} <span className="mini">· {c.weight} points</span></h4>
      <table className="t"><tbody>{c.criteria.map(x => <tr key={x.code}><td style={{ width: '45%' }}>{x.code} {x.name}</td>
        <td><div className="seg" role="radiogroup" aria-label={x.name}>{SCALE.map(v => <button key={v} role="radio" aria-checked={scores[x.code] === v} title={SCALE_NAME[v]} disabled={locked} className={scores[x.code] === v ? 'on' : ''} onClick={() => setScores({ ...scores, [x.code]: v })}>{v}</button>)}</div></td></tr>)}</tbody></table>
    </div>)}
    <label className="f">Comment (optional)<textarea rows={3} value={comment} disabled={locked} onChange={e => setComment(e.target.value)} /></label>
    <div className="row end" style={{ marginTop: 10 }}>
      {locked ? <><span className="note">Submitted{r.submitted_at ? ' on ' + etDate(r.submitted_at) : ''} — locked.</span><span className="sp" /><button className="btn" onClick={onClose}>Close</button></>
        : <><span className="note">{missing ? `${missing} of ${all.length} statements still to rate` : 'All statements rated'}</span><span className="sp" /><button className="btn" disabled={busy} onClick={() => send(false)}>Save draft</button><button className="btn pri" disabled={busy || missing > 0} onClick={() => send(true)}>Submit</button></>}
    </div>
  </Modal>;
}

/** Demo only, Group Strategy: practise the evaluation by rating any person as their supervisor, peer, subordinate or self. */
function Practice({ B, onRate }: { B: ReturnType<typeof useBehaviour>; onRate: (r: Row) => void }) {
  const { db, myPositions, toast } = useData(); const [who, setWho] = useState<string>(myPositions[0]?.id || ''); const [q, setQ] = useState(''); const [busy, setBusy] = useState(false);
  const people = useMemo(() => db ? rated(db).sort((a, b) => String(a.holder_name).localeCompare(String(b.holder_name))) : [], [db]);
  if (!db) return null;
  const round = B.rounds.find(r => r.status === 'Open'); const person = byId(db.positions, who);
  async function setup() {
    setBusy(true);
    let r = B.rounds.find(x => x.fiscal_year === FY && x.half === 1);
    if (!r) { const { data, error } = await sb.from('behavior_rounds').insert({ fiscal_year: FY, half: 1, title: `${FY} H1 behavioural evaluation (Demo practice)` }).select().single(); if (error) { setBusy(false); toast('Not saved: ' + error.message); return; } r = data; }
    const a = await autoAssign(db!, r!, B.raters); if (a.error) { setBusy(false); toast('Not saved: ' + a.error.message); return; }
    const { error } = await sb.from('behavior_rounds').update({ status: 'Open', opened_at: new Date().toISOString() }).eq('id', r!.id);
    setBusy(false); if (error) { toast('Not saved: ' + error.message); return; } toast('Practice round open. ' + assignedMsg(a)); await B.reload();
  }
  async function assign() { setBusy(true); const a = await autoAssign(db!, round!, B.raters); setBusy(false); if (a.error) toast('Not saved: ' + a.error.message); else toast(assignedMsg(a)); await B.reload(); }
  const rs = round ? B.raters.filter(r => r.round_id === round.id && r.position_id === who) : [];
  const form = person ? formsOf(db)[formKeyOf(person)] : null;
  const sofar = form ? scorePerson(form, rs.filter(r => r.status === 'Submitted').map(r => ({ relation: r.relation, scores: r.scores }))) : null;
  const pick = (v: string) => { const p = people.find(o => `${o.holder_name} — ${o.title}` === v); setQ(p ? '' : v); if (p) setWho(p.id); };
  return <div className="card" style={{ marginBottom: 14, borderColor: 'var(--warn, #9a6a00)' }}>
    <h4>Practise rating · Demo only</h4>
    <p className="note">Rate one person as their <b>supervisor, peer, subordinate and self</b> to see how the evaluation and the score work. Practice ratings stay in Demo and never reach Live; in Live only the real rater can rate.</p>
    {!round ? <div className="row"><span className="note">No evaluation round is open in Demo.</span><span className="sp" /><button className="btn pri" disabled={busy} onClick={setup}>Set up a practice round</button></div> : <>
      <div className="row" style={{ gap: 8, margin: '6px 0' }}><span>Person rated:</span><b>{person?.holder_name || '—'}</b><span className="mini">{person?.title}{form ? ` · ${form.name} form` : ''}</span><span className="sp" />
        <input list="practice-people" placeholder="Choose another person" value={q} onChange={e => pick(e.target.value)} style={{ width: 240 }} aria-label="Choose the person to rate" /><datalist id="practice-people">{people.map(o => <option key={o.id} value={`${o.holder_name} — ${o.title}`} />)}</datalist></div>
      {!rs.length ? <div className="row"><span className="note">No raters assigned to this person yet.</span><span className="sp" /><button className="btn sm" disabled={busy} onClick={assign}>Assign raters</button></div>
        : <div className="tw"><table className="t"><thead><tr><th>Rate as</th><th>Rater</th><th>Status</th><th /></tr></thead><tbody>
          {RELATIONS.flatMap(rel => rs.filter(r => r.relation === rel)).map(r => <tr key={r.id}><td><b>{REL_NAME[r.relation as Relation]}</b></td><td>{r.relation === 'self' ? person?.holder_name : byId(db.positions, r.rater_position_id)?.holder_name}</td>
            <td>{r.status === 'Submitted' ? <Pill tone="good">Submitted</Pill> : Object.keys(r.scores || {}).length ? <Pill tone="warn">Draft</Pill> : <Pill tone="info">To do</Pill>}</td>
            <td><button className={'btn sm' + (r.status === 'Pending' ? ' pri' : '')} onClick={() => onRate(r)}>{r.status === 'Pending' ? 'Rate as ' + REL_NAME[r.relation as Relation].toLowerCase() : 'View'}</button></td></tr>)}
        </tbody></table></div>}
      {sofar && sofar.total != null && <p className="note" style={{ marginTop: 8 }}>Score so far from the submitted ratings: <b>{fmt(sofar.total, 1)} / {fmt(sofar.max, 0)}</b> ({Object.entries(sofar.raters).map(([k, n]) => `${REL_NAME[k as Relation].toLowerCase()} ${n}`).join(', ')}). Missing rater groups are left out and the others count more.</p>}
      <p className="mini">Round: {roundLabel(round)}. To see the final score with the OKR part, close the round in Studio → Behavioural evaluation and open Insights → People with “Half”.</p></>}
  </div>;
}
