/* Behavioural (360-degree) evaluation — twice a year, out of 30.
   Final score = OKR result (out of hr_scale.max, default 70) + behavioural result (out of 30) = out of 100.
   The tables live outside the main loader (lib/data.tsx) so the app keeps working before migration 039 is applied. */
import { useCallback, useEffect, useState } from 'react';
import { sb, fetchAll } from './supabase';
import { FY, bandOf, type Period } from './calc';
import { byId, type DB, type Row } from './data';

export type Relation = 'supervisor' | 'peer' | 'subordinate' | 'self';
export type FormKey = 'employee' | 'manager' | 'ceo';
export type Criterion = { code: string; name: string };
export type Category = { code: string; name: string; weight: number; criteria: Criterion[] };
export type Form = { name: string; raters: Partial<Record<Relation, number>>; categories: Category[] };
export type Forms = Record<FormKey, Form>;

export const RELATIONS: Relation[] = ['supervisor', 'peer', 'subordinate', 'self'];
export const REL_NAME: Record<Relation, string> = { supervisor: 'Supervisor', peer: 'Peer', subordinate: 'Subordinate', self: 'Self' };
export const FORM_KEYS: FormKey[] = ['employee', 'manager', 'ceo'];
export const SCALE = [1, 2, 3, 4, 5];
export const SCALE_NAME: Record<number, string> = { 1: 'Poor', 2: 'Below expectations', 3: 'Meets expectations', 4: 'Exceeds expectations', 5: 'Outstanding' };

const C1: Category = { code: '1', name: 'Interpersonal & Communication Skills', weight: 10, criteria: [{ code: '1.1', name: 'Effective Communication' }, { code: '1.2', name: 'Teamwork & Collaboration' }, { code: '1.3', name: 'Conflict Resolution' }, { code: '1.4', name: 'Emotional Intelligence' }] };
const C2: Category = { code: '2', name: 'Work Ethic & Integrity', weight: 5, criteria: [{ code: '2.1', name: 'Accountability' }, { code: '2.2', name: 'Dependability & Punctuality' }, { code: '2.3', name: 'Ethical Conduct' }, { code: '2.4', name: 'Commitment to the Organization' }] };
const C3: Category = { code: '3', name: 'Problem Solving & Adaptability', weight: 5, criteria: [{ code: '3.1', name: 'Initiative' }, { code: '3.2', name: 'Adaptability & Flexibility' }, { code: '3.3', name: 'Decision-Making' }] };
const C4: Category = { code: '4', name: 'Personal Development & Growth', weight: 5, criteria: [{ code: '4.1', name: 'Continuous Learning' }, { code: '4.2', name: 'Openness to Feedback' }] };
const C5: Category = { code: '5', name: 'Leadership', weight: 5, criteria: [{ code: '5.1', name: 'People Management' }, { code: '5.2', name: 'Strategic Thinking' }, { code: '5.3', name: 'Delegation' }] };

/** The three forms from the "Employee 360-Degree Performance Evaluation Form" workbook. Editable in Studio → Behavioural evaluation → Forms. */
export const DEFAULT_FORMS: Forms = {
  employee: { name: 'Employee', raters: { supervisor: 42.5, peer: 42.5, self: 15 }, categories: [C1, C2, { ...C3, weight: 7.5 }, { ...C4, weight: 7.5 }] },
  manager: { name: 'Managerial position', raters: { supervisor: 50, peer: 25, subordinate: 15, self: 10 }, categories: [C1, C2, C3, C4, C5] },
  ceo: { name: 'CEO', raters: { peer: 42.5, subordinate: 42.5, self: 15 }, categories: [C1, C2, C3, C4, C5] },
};
export function formsOf(db: DB | null): Forms { const s = (db?.settings.behavior_forms || {}) as Partial<Forms>; return { employee: s.employee || DEFAULT_FORMS.employee, manager: s.manager || DEFAULT_FORMS.manager, ceo: s.ceo || DEFAULT_FORMS.ceo }; }
export const formMax = (f: Form) => f.categories.reduce((s, c) => s + (Number(c.weight) || 0), 0);
export const raterTotal = (f: Form) => RELATIONS.reduce((s, r) => s + (Number(f.raters[r]) || 0), 0);
/** Which form a position uses: the one set on the position, otherwise team members → employee, everyone else → manager. */
export function formKeyOf(pos: Row): FormKey { return (pos.behavior_form as FormKey) || (pos.role === 'employee' || pos.level === 'employee' ? 'employee' : 'manager'); }
export const okrMax = (db: DB) => Number(db.settings.hr_scale?.max ?? 70);
export const behMax = (db: DB) => Number(db.settings.behavior_scale?.max ?? 30);

/** Combined score from the submitted ratings of one person.
    Per rater group: average each criterion over the raters in the group, then category score = average ÷ 5 × category weight.
    Groups combine by their shares; a group with no submitted rating drops out and the others' shares grow in proportion. */
export function scorePerson(form: Form, ratings: { relation: Relation; scores: Record<string, number> }[]) {
  const byRel: Partial<Record<Relation, Record<string, number>[]>> = {};
  ratings.forEach(r => { if (!form.raters[r.relation]) return; (byRel[r.relation] ||= []).push(r.scores || {}); });
  const counts: Record<string, number> = {}; RELATIONS.forEach(r => { if (byRel[r]?.length) counts[r] = byRel[r]!.length; });
  const categories: Record<string, number | null> = {}; let total = 0, any = false;
  form.categories.forEach(c => {
    let num = 0, den = 0;
    RELATIONS.forEach(r => {
      const share = Number(form.raters[r]) || 0; const list = byRel[r]; if (!share || !list?.length) return;
      const vals = c.criteria.map(cr => { const xs = list.map(s => Number(s[cr.code])).filter(v => v >= 1 && v <= 5); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; }).filter(v => v != null) as number[];
      if (!vals.length) return;
      num += share * (vals.reduce((a, b) => a + b, 0) / vals.length / 5) * c.weight; den += share;
    });
    categories[c.code] = den ? num / den : null; if (den) { total += num / den; any = true; }
  });
  return { total: any ? total : null, max: formMax(form), categories, raters: counts };
}

/** The supervisor who can actually rate: the nearest filled head above the person (a vacant head is skipped and the next level up is used). */
export function filledSupervisor(db: DB, pos: Row): Row | undefined {
  let org = db.org_units.find(u => u.id === pos.org_unit_id);
  while (org) {
    const h = db.positions.find(p => p.org_unit_id === org!.id && (p.level !== 'employee' || p.acting) && p.id !== pos.id && p.holder_name && p.status !== 'Vacant');
    if (h) return h; org = db.org_units.find(u => u.id === org!.parent_id);
  }
  return undefined;
}

/** Assign raters from the org chart: supervisor = the nearest filled head above, peers = people with the same supervisor at the same level,
    subordinates = people whose supervisor is this person, self = the person. Only relations the form uses; vacant positions never rate. */
export function suggestRaters(db: DB, people: Row[], forms: Forms, opts: { peers: number; subs: number }) {
  const live = db.positions.filter(p => p.holder_name && p.status !== 'Vacant' && !p.okr_excluded);
  const mgr = new Map<string, string | undefined>(live.map(p => [p.id, filledSupervisor(db, p)?.id]));
  const lead = (p: Row) => p.level !== 'employee';
  const out: { position_id: string; rater_position_id: string; relation: Relation }[] = [];
  const byName = (a: Row, b: Row) => String(a.holder_name).localeCompare(String(b.holder_name));
  people.forEach(p => {
    const f = forms[formKeyOf(p)]; const m = mgr.has(p.id) ? mgr.get(p.id) : filledSupervisor(db, p)?.id;
    if (f.raters.self) out.push({ position_id: p.id, rater_position_id: p.id, relation: 'self' });
    if (f.raters.supervisor && m && m !== p.id) out.push({ position_id: p.id, rater_position_id: m, relation: 'supervisor' });
    if (f.raters.peer && m) live.filter(x => x.id !== p.id && x.id !== m && mgr.get(x.id) === m && lead(x) === lead(p)).sort(byName).slice(0, opts.peers).forEach(x => out.push({ position_id: p.id, rater_position_id: x.id, relation: 'peer' }));
    if (f.raters.subordinate) live.filter(x => x.id !== p.id && mgr.get(x.id) === p.id).sort(byName).slice(0, opts.subs).forEach(x => out.push({ position_id: p.id, rater_position_id: x.id, relation: 'subordinate' }));
  });
  return out;
}

/** Rounds, results and the raters the signed-in person can see (all of them for Group admins, otherwise their own). */
export function useBehaviour() {
  const [st, setSt] = useState<{ ready: boolean; missing: boolean; error: string | null; rounds: Row[]; raters: Row[]; results: Row[] }>({ ready: false, missing: false, error: null, rounds: [], raters: [], results: [] });
  const load = useCallback(async () => {
    try {
      const [rounds, raters, results] = await Promise.all([fetchAll('behavior_rounds', 'created_at'), fetchAll('behavior_raters', 'created_at'), fetchAll('behavior_results', 'round_id')]);
      setSt({ ready: true, missing: false, error: null, rounds, raters, results });
    } catch (e) {
      const m = String((e as Error)?.message || e); const missing = /does not exist|schema cache|not find the table/i.test(m);
      setSt({ ready: true, missing, error: missing ? null : m, rounds: [], raters: [], results: [] });
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { ...st, reload: load };
}

export const roundLabel = (r: Row) => `${r.fiscal_year} · ${r.half === 1 ? 'H1 (Q1–Q2)' : 'H2 (Q3–Q4)'}`;
/** The behavioural result that belongs to a period: a half → that half's round; the year → the average of the halves with a result. Months and quarters have none.
    With `live` (Group admins, who can read every rating): a round that is not closed yet — or closed but not calculated — is scored straight from the
    ratings submitted so far, and the result is marked provisional. */
export function behFor(rounds: Row[], results: Row[], posId: string, p: Period, live?: { db: DB; raters: Row[] } | null): { total: number; max: number; categories: Record<string, number>; round: Row | null; provisional: boolean } | null {
  if (p.t !== 'H' && p.t !== 'Y') return null;
  const rs = rounds.filter(r => r.fiscal_year === FY && (p.t === 'Y' || r.half === p.n));
  const fromRatings = (r: Row) => {
    if (!live) return null; const pos = byId(live.db.positions, posId); if (!pos) return null;
    const sub = live.raters.filter(x => x.round_id === r.id && x.position_id === posId && x.status === 'Submitted'); if (!sub.length) return null;
    const sc = scorePerson(formsOf(live.db)[formKeyOf(pos)], sub.map(x => ({ relation: x.relation, scores: x.scores }))); if (sc.total == null) return null;
    return { total: sc.total, max: sc.max, categories: sc.categories, provisional: true };
  };
  const res = rs.map(r => { const stored = results.find(x => x.round_id === r.id && x.position_id === posId && x.total != null);
    const v = r.status !== 'Closed' ? fromRatings(r) : stored ? { total: Number(stored.total), max: Number(stored.max) || 30, categories: stored.categories, provisional: false } : fromRatings(r);
    return v ? { r, v } : null; }).filter(Boolean) as { r: Row; v: { total: number; max: number; categories: Record<string, number | null>; provisional: boolean } }[];
  if (!res.length) return null;
  const max = res[0].v.max || 30;
  const total = res.reduce((s, o) => s + o.v.total / (o.v.max || 30) * max, 0) / res.length;
  return { total, max, categories: res.length === 1 ? res[0].v.categories as Record<string, number> : {}, round: res.length === 1 ? res[0].r : null, provisional: res.some(o => o.v.provisional) };
}
/** OKR part (out of 70) + behavioural part (out of 30). Band on the total when there is a behavioural result, otherwise on the OKR result. */
export function finalScore(db: DB, R: number | null, beh: { total: number; max: number } | null) {
  const om = okrMax(db), bm = behMax(db);
  const okr = R == null ? null : R * om; const b = beh ? beh.total / beh.max * bm : null;
  const total = okr == null || b == null ? null : okr + b; const outOf = om + bm;
  return { okr, beh: b, total, outOf, okrMax: om, behMax: bm, band: total != null ? bandOf(total / outOf, db) : bandOf(R, db), ratio: total != null ? total / outOf : R };
}

export async function saveForms(forms: Forms) { return sb.from('app_settings').upsert({ key: 'behavior_forms', value: forms }); }

/** People who are rated: filled positions not excluded from OKR, optionally one unit. */
export const rated = (db: DB, unit?: string | null) => db.positions.filter(p => p.holder_name && p.status !== 'Vacant' && !p.okr_excluded && (!unit || p.unit_id === unit));

/** Assign raters automatically for everyone rated (all active units, or one unit). Existing assignments are kept; only missing ones are added.
    Pending assignments whose rater is now vacant are removed (they could never be answered). */
export async function autoAssign(db: DB, round: Row, raters: Row[], unit?: string | null, opts = { peers: 3, subs: 5 }) {
  const people = rated(db, unit).filter(p => byId(db.org_units, p.unit_id)?.active !== false);
  const mine = raters.filter(r => r.round_id === round.id);
  const dead = mine.filter(r => r.status === 'Pending' && !Object.keys(r.scores || {}).length && (() => { const x = byId(db.positions, r.rater_position_id); return !x || !x.holder_name || x.status === 'Vacant'; })());
  for (const r of dead) { const { error } = await sb.from('behavior_raters').delete().eq('id', r.id).eq('status', 'Pending'); if (error) return { error, added: 0, removed: 0, people: people.length }; }
  const have = new Set(mine.map(r => r.position_id + '|' + r.rater_position_id));
  const fresh = suggestRaters(db, people, formsOf(db), opts).filter(x => !have.has(x.position_id + '|' + x.rater_position_id)).map(x => ({ ...x, round_id: round.id }));
  for (let i = 0; i < fresh.length; i += 500) { const { error } = await sb.from('behavior_raters').upsert(fresh.slice(i, i + 500), { onConflict: 'round_id,position_id,rater_position_id', ignoreDuplicates: true }); if (error) return { error, added: i, removed: dead.length, people: people.length }; }
  return { error: null, added: fresh.length, removed: dead.length, people: people.length };
}
export const assignedMsg = (a: { added: number; removed: number; people: number }) => `Raters assigned automatically for ${a.people} people: ${a.added} added${a.removed ? `, ${a.removed} vacant raters removed` : ''}`;

