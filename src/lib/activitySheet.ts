import type { Row, DB } from './data';
/* The Excel template for an activity plan: built with real drop-down lists (people, their key results, method, unit of measure) and read back with every
   problem named by its row. No database calls here, so it can be tested on its own. */
export const MON = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
export const METHOD_LABELS: [string, string][] = [['average', 'Average of the months'], ['sum', 'Total of the months'], ['last', 'Latest month'], ['last_regressive', 'Latest month, lower is better']];
const UOMS = ['Percentage', 'PCS', 'Birr', 'Number', 'Days', 'Hours', 'KG', 'Score', 'Ratio'];
const FIRST = 5; // first row people fill; the headings are the row above
const norm = (s: any) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
export const yearTarget = (logic: string, ms: (number | null)[]) => { const v = ms.filter(x => x) as number[]; if (!v.length) return null; const t = v.reduce((a, b) => a + b, 0); return logic === 'sum' ? t : logic.startsWith('last') ? v[v.length - 1] : t / v.length; };

/** The key results a person can plan activities for: their own, then those of their department that are measured straight from activities. */
export function planKrs(db: DB, p: Row): Row[] {
  const live = (k: Row) => { const o = db.objectives.find(x => x.id === k.objective_id); return o && (k.state || 'active') === 'active' && !k.retired_at && o.status !== 'Archived' ? o : null; };
  const own: Row[] = [], dept: Row[] = [];
  db.key_results.forEach(k => { const o = live(k); if (!o) return;
    if (k.measure !== 'rollup') { if (o.unit_id === p.unit_id && (k.owner_position_id || o.owner_position_id) === p.id) own.push(k); }
    else if (o.org_unit_id && o.org_unit_id === p.org_unit_id && !db.missing.includes('position_history')) dept.push(k); });
  const by = (a: Row, b: Row) => String(a.objective_id).localeCompare(String(b.objective_id)) || (a.sort || 0) - (b.sort || 0);
  return [...own.sort(by), ...dept.sort(by)];
}
const isOwn = (k: Row) => k.measure !== 'rollup';
/** People of the unit who have key results of their own and not one activity. */
export function withoutPlan(db: DB, unit: string): Row[] {
  const obj = new Map(db.objectives.map(o => [o.id, o])); const krs = new Set<string>(); const ownerOfKr = new Map(db.key_results.map(k => [k.id, k.owner_position_id || obj.get(k.objective_id)?.owner_position_id]));
  // an activity nobody is named on belongs to the owner of its key result
  const has = new Set(db.activity_plan_lines.map(a => a.owner_position_id || ownerOfKr.get(a.key_result_id)));
  db.key_results.forEach(k => { const o = obj.get(k.objective_id); if (o && o.status !== 'Archived' && isOwn(k) && !k.retired_at && (k.state || 'active') === 'active') krs.add(k.owner_position_id || o.owner_position_id); });
  return db.positions.filter(p => p.unit_id === unit && p.holder_name && !p.okr_excluded && p.status !== 'Archived' && krs.has(p.id) && !has.has(p.id)).sort((a, b) => String(a.holder_name).localeCompare(b.holder_name));
}
/** Labels that are unique in their list, because Excel can only give back the text that was chosen. */
function labels(rows: Row[], name: (r: Row) => string, more: (r: Row) => string) {
  const out = new Map<string, Row>(); const n = new Map<string, number>(); rows.forEach(r => n.set(norm(name(r)), (n.get(norm(name(r))) || 0) + 1));
  const used = new Set<string>();
  rows.forEach(r => { let l = name(r).replace(/\s+/g, ' ').trim(); if (n.get(norm(l))! > 1) l = `${l} — ${more(r)}`; const base = l; for (let i = 2; used.has(norm(l)); i++) l = `${base} (${i})`; used.add(norm(l)); out.set(l, r); });
  return out;
}

export async function buildTemplate(db: DB, people: Row[], space: string): Promise<ArrayBuffer> {
  const X: any = await import('exceljs'); const wb = new (X.default || X).Workbook(); const objText = new Map(db.objectives.map(o => [o.id, String(o.text || '')]));
  const ws = wb.addWorksheet('Activity plan', { views: [{ state: 'frozen', xSplit: 3, ySplit: FIRST - 1 }] }); const how = wb.addWorksheet('Key results'); const li = wb.addWorksheet('Lists', { state: 'hidden' });
  // hidden list: person, key result as shown, their ids
  const ppl = labels(people, p => String(p.holder_name), p => String(p.title || '')); const lines: { person: string; kr: string; k: Row; p: Row }[] = [];
  ppl.forEach((p, person) => labels(planKrs(db, p), k => String(k.title), k => (objText.get(k.objective_id) || '').slice(0, 80)).forEach((k, kr) => lines.push({ person, kr, k, p })));
  li.addRow(['Person', 'Key result', 'Key result id', 'Person id', 'People', 'Method', 'Unit of measure', 'Made in', space]);
  const names = [...ppl.keys()];
  for (let i = 0; i < Math.max(lines.length, names.length, UOMS.length); i++) { const l = lines[i]; li.addRow([l?.person ?? null, l?.kr ?? null, l?.k.id ?? null, l?.p.id ?? null, names[i] ?? null, METHOD_LABELS[i]?.[1] ?? null, UOMS[i] ?? null]); }
  // the sheet people fill: one row waiting for each of their key results, then empty rows
  const head = ['Person', 'Key result it delivers', 'Activity: what will be done', 'Unit of measure', 'How the year adds up', ...MON, 'Year target'];
  ws.columns = [24, 46, 46, 16, 24, ...MON.map(() => 8), 12].map(width => ({ width }));
  ws.getCell('A1').value = 'Activity plan 2026/27'; ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getCell('A2').value = 'Write one activity per row and the plan for each month. Pick the person, key result and method from the lists. Add as many rows as you need for the same key result. Leave a month empty when nothing is planned.';
  ws.getCell('A3').value = 'Rows without an activity are ignored. When finished, save and upload this file in Planning → Activity plan → Excel template. Write percentages as 80, not 0.8.';
  [2, 3].forEach(r => { ws.getCell(`A${r}`).font = { color: { argb: 'FF666666' } }; });
  const H = ws.getRow(FIRST - 1); H.values = head; H.height = 30;
  H.eachCell((c: any) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
  const waiting: [string, string | null][] = []; ppl.forEach((_p, person) => { const mine = lines.filter(l => l.person === person); const own = mine.filter(l => isOwn(l.k)); (own.length ? own : [{ kr: null }]).forEach(l => waiting.push([person, l.kr])); });
  const last = FIRST - 1 + waiting.length + Math.max(40, people.length * 3); const one = names.length === 1; const nL = lines.length + 1;
  const col = (i: number) => String.fromCharCode(65 + i); const mA = col(5), mB = col(16);
  for (let r = FIRST; r <= last; r++) {
    const w = waiting[r - FIRST]; const row = ws.getRow(r);
    if (w) { row.getCell(1).value = w[0]; row.getCell(2).value = w[1]; } else if (one) row.getCell(1).value = names[0];
    if (w || one) row.getCell(5).value = METHOD_LABELS[0][1];
    const m = `${mA}${r}:${mB}${r}`;
    row.getCell(18).value = { formula: `IFERROR(IF(COUNTIF(${m},"<>0")-COUNTBLANK(${m})<=0,"",IF($E${r}="${METHOD_LABELS[1][1]}",SUM(${m}),IF(LEFT($E${r},6)="Latest",LOOKUP(2,1/(${m}<>0),${m}),AVERAGEIF(${m},"<>0")))),"")`, result: '' };
    row.getCell(18).font = { color: { argb: 'FF666666' } }; row.getCell(18).numFmt = '#,##0.##';
    for (let c = 1; c <= 18; c++) row.getCell(c).alignment = { vertical: 'top', wrapText: c === 2 || c === 3 };
  }
  // one rule per column, written for the first row, so the ranges never overlap
  const dv = (a: number, b: number, rule: any) => (ws as any).dataValidations.add(`${col(a)}${FIRST}:${col(b)}${last}`, { allowBlank: true, showErrorMessage: true, errorStyle: 'stop', ...rule });
  const pick = (c: number, f: string, errorTitle: string, error: string, errorStyle = 'stop') => dv(c, c, { type: 'list', formulae: [f], errorTitle, error, errorStyle });
  pick(0, `Lists!$E$2:$E$${names.length + 1}`, 'Person', 'Pick a person from the list.');
  // only the key results of the person in that row
  if (lines.length) pick(1, one ? `Lists!$B$2:$B$${nL}` : `OFFSET(Lists!$B$1,MATCH($A${FIRST},Lists!$A$1:$A$${nL},0)-1,0,COUNTIF(Lists!$A$1:$A$${nL},$A${FIRST}),1)`, 'Key result', 'Pick a key result from the list. Choose the person first.');
  pick(3, `Lists!$G$2:$G$${UOMS.length + 1}`, 'Unit of measure', 'This is not in the list. You can keep it.', 'information');
  pick(4, `Lists!$F$2:$F$${METHOD_LABELS.length + 1}`, 'Method', 'Pick a method from the list.');
  dv(5, 16, { type: 'decimal', operator: 'greaterThanOrEqual', formulae: [0], errorTitle: 'Month', error: 'Write a number, or leave the month empty.' });
  how.columns = [{ width: 24 }, { width: 60 }, { width: 60 }, { width: 26 }]; how.addRow(['Person', 'Objective', 'Key result', 'Whose']).font = { bold: true };
  lines.forEach(l => { how.addRow([l.person, objText.get(l.k.objective_id) || '', l.kr, isOwn(l.k) ? 'Their own' : 'Their department']).alignment = { wrapText: true, vertical: 'top' }; });
  return wb.xlsx.writeBuffer();
}

export type Parsed = { row: number; person: string; kr: string; name: string; months: (number | null)[]; year: number | null; problem?: string; skip?: string; line?: Row };
/** Reads a filled template. `may` says whose plan the reader can write. Nothing is saved here. */
export async function readTemplate(db: DB, buf: ArrayBuffer, may: (p: Row) => boolean, space: string): Promise<{ rows: Parsed[]; error?: string }> {
  const X: any = await import('exceljs'); const wb = new (X.default || X).Workbook();
  try { await wb.xlsx.load(buf); } catch { return { rows: [], error: 'This file could not be read. Save it as an Excel workbook (.xlsx) and try again.' }; }
  const li = wb.getWorksheet('Lists'); const ws = wb.getWorksheet('Activity plan');
  if (!li || !ws) return { rows: [], error: 'This is not the activity plan template. Download the template here, fill it in and upload that file.' };
  const txt = (c: any): string => { const v = c.value; if (v == null) return ''; if (typeof v === 'object') return v.richText ? v.richText.map((x: any) => x.text).join('').trim() : String(v.text ?? v.result ?? '').trim(); return String(v).trim(); };
  const made = txt(li.getCell('I1')); if (made && made !== space) return { rows: [], error: `This template was made in the ${made === 'demo' ? 'Demo' : 'Live'} space. Download a new one here, or switch space.` };
  const people = new Map<string, string>(), krs = new Map<string, string>();
  li.eachRow((r: any, i: number) => { if (i === 1) return; const p = norm(txt(r.getCell(1))); if (!p) return; people.set(p, txt(r.getCell(4))); krs.set(p + '|' + norm(txt(r.getCell(2))), txt(r.getCell(3))); });
  // someone without key results is only in the list of names
  li.eachRow((r: any, i: number) => { const n = norm(txt(r.getCell(5))); if (i > 1 && n && !people.has(n)) { const m = db.positions.filter(p => norm(p.holder_name) === n); if (m.length === 1) people.set(n, m[0].id); } });
  let top = 0; ws.eachRow((r: any, i: number) => { if (!top && norm(txt(r.getCell(1))) === 'person' && norm(txt(r.getCell(2))).startsWith('key result')) top = i; });
  if (!top) return { rows: [], error: 'The heading row was changed. Download the template again and copy your rows into it.' };
  const num = (c: any): number | null | 'bad' => { let v = c.value; if (v != null && typeof v === 'object') v = v.result ?? null; if (v == null || v === '') return null;
    let x: number; if (typeof v === 'number') x = String(c.numFmt || '').includes('%') ? Math.round(v * 1e8) / 1e6 : v; else { const s = String(v).replace(/[,\s%]/g, ''); if (!s || s === '-') return null; x = Number(s); }
    return isNaN(x) || x < 0 ? 'bad' : x; };
  const key = (o: string, k: string | null, n: string) => `${o}|${k || ''}|${norm(n)}`; const seen = new Set<string>(); const have = new Set(db.activity_plan_lines.map(a => key(a.owner_position_id, a.key_result_id, a.name)));
  const allowed = new Map<string, Set<string>>(); const rows: Parsed[] = [];
  for (let i = top + 1; i <= ws.rowCount; i++) {
    const r = ws.getRow(i); const person = txt(r.getCell(1)), kr = txt(r.getCell(2)), name = txt(r.getCell(3)).replace(/\s+/g, ' '); const raw = MON.map((_, m) => num(r.getCell(6 + m))); const any = raw.some(x => x);
    if (!name && !any) continue; // a waiting row nobody filled
    const out: Parsed = { row: i, person, kr, name, months: raw.map(x => x === 'bad' ? null : x || null), year: null }; rows.push(out); const bad = (s: string) => { out.problem = s; };
    const pos = db.positions.find(p => p.id === people.get(norm(person)));
    if (!name) { bad('Write what the activity is'); continue; }
    if (!person) { bad('Pick the person'); continue; }
    if (!pos) { bad(`“${person}” is not in the template’s list of people`); continue; }
    if (!may(pos)) { bad(`You cannot plan for ${pos.holder_name}`); continue; }
    if (!kr) { bad('Pick the key result it delivers'); continue; }
    const kid = krs.get(norm(person) + '|' + norm(kr)); if (!kid) { bad(`This key result does not belong to ${pos.holder_name}. Pick one from the list`); continue; }
    if (!allowed.has(pos.id)) allowed.set(pos.id, new Set(planKrs(db, pos).map(k => k.id)));
    if (!allowed.get(pos.id)!.has(kid)) { bad('This key result changed or was removed since the template was downloaded'); continue; }
    const wrong = MON.filter((_, m) => raw[m] === 'bad'); if (wrong.length) { bad(`${wrong.join(', ')}: write a number, or leave it empty`); continue; }
    if (!any) { bad('Fill in at least one month'); continue; }
    const mt = txt(r.getCell(5)); const logic = !mt ? 'average' : METHOD_LABELS.find(([k, l]) => norm(l) === norm(mt) || k === norm(mt))?.[0]; if (!logic) { bad(`“${mt}” is not a method in the list`); continue; }
    // a typed year target wins; the formula of the template is worked out again here
    const yc = r.getCell(18).value; const typed = yc != null && typeof yc !== 'object' ? num(r.getCell(18)) : null; if (typed === 'bad') { bad('The year target is not a number'); continue; }
    out.year = typed ?? yearTarget(logic, out.months);
    const k = key(pos.id, kid, name); if (have.has(k)) { out.skip = 'Already in the plan'; continue; } if (seen.has(k)) { out.skip = 'Twice in this file'; continue; } seen.add(k);
    out.line = { name, key_result_id: kid, owner_position_id: pos.id, responsible: pos.holder_name, org_unit_id: pos.org_unit_id || pos.unit_id, unit_id: pos.unit_id, uom: txt(r.getCell(4)) || null, target_logic: logic, monthly: out.months.map(x => x || 0), annual_target: out.year, plan_name: null, fiscal_year: '2026/27', source: 'app', actual_monthly: Array(12).fill(null) };
  }
  return { rows };
}
