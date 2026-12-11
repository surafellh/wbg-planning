/** ERP OKR + Operating Plan export (Excel) → rows for the planning app's Live space.
 *  Same rules as scripts/load_erp_live.py: ids are uuid5 of the ERP ids, so loading a newer export updates the same rows.
 *  Owner of an activity = the person named in the operating plan, otherwise the owner of its linked key result.
 *  Each ERP employee gets a position; the position's email links the person to their OKRs when they sign in. */
import * as XLSX from 'xlsx';

type R = Record<string, any>;
const FY = '2026/27';

// ---------- uuid5 (RFC 4122, SHA-1) ----------
function sha1(bytes: Uint8Array): Uint8Array {
  const ml = bytes.length * 8; const withPad = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  withPad.set(bytes); withPad[bytes.length] = 0x80; const dv = new DataView(withPad.buffer);
  dv.setUint32(withPad.length - 4, ml >>> 0); dv.setUint32(withPad.length - 8, Math.floor(ml / 2 ** 32));
  let [a, b, c, d, e] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]; const w = new Uint32Array(80);
  for (let i = 0; i < withPad.length; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = dv.getUint32(i + t * 4);
    for (let t = 16; t < 80; t++) { const x = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16]; w[t] = (x << 1) | (x >>> 31); }
    let [A, B, C, D, E] = [a, b, c, d, e];
    for (let t = 0; t < 80; t++) {
      const f = t < 20 ? (B & C) | (~B & D) : t < 40 ? B ^ C ^ D : t < 60 ? (B & C) | (B & D) | (C & D) : B ^ C ^ D;
      const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const tmp = (((A << 5) | (A >>> 27)) + f + E + k + w[t]) >>> 0; E = D; D = C; C = (B << 30) | (B >>> 2); B = A; A = tmp;
    }
    a = (a + A) >>> 0; b = (b + B) >>> 0; c = (c + C) >>> 0; d = (d + D) >>> 0; e = (e + E) >>> 0;
  }
  const out = new Uint8Array(20); const o = new DataView(out.buffer); [a, b, c, d, e].forEach((v, i) => o.setUint32(i * 4, v)); return out;
}
const NS = '6f1c1d2e8a514c0e9a577d2b1e0c0a11'.match(/../g)!.map(h => parseInt(h, 16));
const enc = new TextEncoder();
export function uid(...p: any[]): string {
  const name = enc.encode(p.map(String).join('|')); const buf = new Uint8Array(16 + name.length); buf.set(NS); buf.set(name, 16);
  const h = sha1(buf).slice(0, 16); h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = Array.from(h, v => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

// ---------- helpers ----------
const clean = (s: any): string | null => { if (s == null) return null; const t = String(s).replace(/\s+/g, ' ').trim(); return t || null; };
const num = (v: any): number | null => { if (v == null || v === '') return null; const f = Number(v); return Number.isFinite(f) ? f : null; };
const toInt = (v: any) => Math.trunc(Number(v));
const COMPANY_SUFFIX = /\s*-\s*(wagwago trading plc|niyat consultancy plc|wanza logistics plc|trucksload.*|geez.*)$/i;
const key = (s: any): string | null => {
  let t = clean(s); if (!t) return null;
  t = t.replace(COMPANY_SUFFIX, '').toLowerCase().replace(/g\//g, 'g ').replace(/w\//g, 'w ').replace(/[^a-z ]/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
};
const nm = (s: string) => s.toLowerCase().replace(/\band\b/g, '&').replace(/[^a-z0-9&]/g, '');

const COMPANY_UNIT: [string, string][] = [['NIYAT', 'Niyat Consultancy'], ['Wanza', 'Wanza Logistics PLC'], ['Trucksload', 'Trucksload Logistics Solutions PLC'], ['Geez', 'Geez ED Tech']];
const TRADING: [string, string][] = [
  ['ceo office / coo- manufacturing sector', 'Wagwago Electric'], ['ceo office / engineering & manufacturing', 'Wagwago Electric'],
  ['courier operation', 'Wagwago Electric'], ['ceo office / chief technology officer', 'Group Technology Office'],
  ['ceo office / chief internal audit', 'Group IA & BA'], ['ceo office / corporate supply chain office', 'Corporate Supply Chain'],
  ['ceo office / corporate marketing office', 'Group Marketing Function'], ['ceo office / finance', 'Group Finance Function'],
  ['ceo office / hr and general service', 'HR and General Service'], ['ceo office / pmo', 'PMO'],
  ['ceo office / planning', 'Group Strategy Office'], ['ceo office / research & development', 'Group Research & Development'],
  ['ceo / deputy general manager', 'Niyat Consultancy'], ['ceo / marketing', 'Group Marketing Function']];
const ROOTS = ['ceo office / coo- manufacturing sector', 'ceo office / engineering & manufacturing', 'ceo office / chief technology officer',
  'ceo office / chief internal audit & business assurance.', 'ceo office / corporate supply chain office', 'ceo office / corporate marketing office',
  'ceo office / finance', 'ceo office / hr and general service', 'ceo office / pmo', 'ceo office / planning', 'ceo office / research & development',
  'ceo / deputy general manager', 'ceo office', 'ceo', 'gm office', 'gm'];
const ALIAS: Record<string, string> = { finanace: 'finance', 'it infrastractuer': 'it infrastructure', 'account managment': 'account management', 'finance -e': 'finance',
  'design & engineering-e': 'design & engineering', dpmo: 'digital pmo', 'financial planning and analysts': 'fp&a', 'finance and admn.': 'finance',
  'finance and admin': 'finance & admin', operation: 'operations management', 'it& systems': 'it&systems', 'gm/ it': 'it', 'it and regional manager': 'it',
  '2d animation department': '2d/3d', 'business development dep’t': 'business development', 'learning & development program': 'learning & development',
  'vts director': 'vts', procurement: 'local purchase', 'strategic planning': 'strategy' };
const normPath = (p: any) => (clean(p) || '').toLowerCase().replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').replace('gceo office', 'ceo office').replace(/^[ /]+|[ /]+$/g, '').replace(/\s+true$/, '');
const STATUS: Record<string, string> = { approved: 'Approved', under_execution: 'Approved', closed: 'Approved', review: 'Submitted', draft: 'Draft' };

export interface ErpImport { org_units: R[]; positions: R[]; emails: { id: string; email: string }[]; objectives: R[]; key_results: R[]; activity_plan_lines: R[]; summary: R; }

/** The ERP's calculation method, corrected when the year target is plainly the total of the months
 *  (e.g. 12 monthly reports = 12 a year) but the method says average: that plan is added up, not averaged. */
function methodOf(r: any): string {
  const m = String(r.calc_method || '').trim() || 'average';
  const v = Array.from({ length: 12 }, (_, i) => Number(r[`m${i + 1}`]) || 0).filter(x => x > 0);
  const t = Number(r.annual_target);
  if (m === 'average' && v.length > 1 && isFinite(t) && Math.abs(t - v.reduce((a, b) => a + b, 0)) < 0.01 && Math.abs(t - v.reduce((a, b) => a + b, 0) / v.length) > 0.01) return 'sum';
  return m;
}
export function readErpExport(buf: ArrayBuffer, db: { org_units: R[]; positions: R[]; known: R[] }, space: 'demo' | 'live' = 'live'): ErpImport {
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = (n: string): R[] => { const ws = wb.Sheets[n]; if (!ws) throw new Error(`The file has no "${n}" sheet. Use the ERP OKR and Operating Plan export.`); return XLSX.utils.sheet_to_json(ws, { raw: false, defval: null }); };
  const O = sheet('OKRs'), K = sheet('Key Results'), P = sheet('AOP Plans'), A = sheet('Activities'), PA = sheet('Plan vs Actual');

  // ----- organisation -----
  const orgs = new Map<string, R>(db.org_units.map(o => [o.id, { ...o }]));
  const unitByName = new Map(db.org_units.filter(o => o.kind === 'unit').map(o => [o.name, o.id]));
  const children = new Map<string, R[]>();
  for (const o of orgs.values()) if (o.parent_id) (children.get(o.parent_id) || children.set(o.parent_id, []).get(o.parent_id)!).push(o);
  const kids = (id: string) => children.get(id) || [];
  const newOrgs: R[] = [];
  const desc = (id: string): R[] => kids(id).flatMap(c => [c, ...desc(c.id)]);
  const child = (parentId: string, name: string, kind: string): string => {
    const want = nm(ALIAS[name] || name);
    for (const c of kids(parentId)) if (nm(c.name) === want || nm(c.erp_name || '').endsWith(want)) return c.id;
    const top = orgs.get(parentId)!.unit_id || parentId;
    for (const c of desc(top)) if (nm(c.name) === want) return c.id;
    for (const c of kids(parentId)) { const cn = nm(c.name); if (want && (cn.includes(want) || want.includes(cn)) && Math.min(want.length, cn.length) >= 4) return c.id; }
    const id = uid('org-erp', parentId, want);
    const pretty = (ALIAS[name] || name).split(' ').map(w => w === w.toUpperCase() ? w : w[0].toUpperCase() + w.slice(1)).join(' ');
    const o = { id, name: pretty, kind, unit_id: top, parent_id: parentId, erp_name: name };
    orgs.set(id, o); (children.get(parentId) || children.set(parentId, []).get(parentId)!).push(o); newOrgs.push(o);
    return id;
  };
  const place = (company: any, dept: any): [string, string] => {
    const co = String(company || ''); const p = normPath(dept);
    const unit = COMPANY_UNIT.find(([c]) => co.startsWith(c))?.[1] || (p === 'ceo office' ? 'Lead Executive Assistance (LEA)' : p === 'gm office' ? 'Trucksload Logistics Solutions PLC' : null)
      || TRADING.find(([pre]) => p.startsWith(pre))?.[1] || 'Group Strategy Office';
    const u = unitByName.get(unit); if (!u) throw new Error(`Unit "${unit}" is missing in the organisation.`);
    const root = ROOTS.find(r => p === r || p.startsWith(r + ' / '));
    let rest = (root ? p.slice(root.length) : p).split(' / ').map(x => x.replace(/\s*\(\d+\)$/, '').trim()).filter(Boolean)
      .filter(x => !['wagwago electric', 'gm', 'gm office', 'head', 'general manager'].includes(x) && !(x === 'marketing' && unit === 'Group Marketing Function'));
    if (unit === 'Geez ED Tech' && rest[0] === 'it and regional manager' && rest[1] === '2d animation department') rest = ['2d animation department'];
    if (unit === 'Trucksload Logistics Solutions PLC' && rest[0] === 'commercial & account management') rest = ['marketing & sales', ...rest.slice(1, 2)];
    let org = u; rest.slice(0, 2).forEach((seg, i) => { org = child(org, seg, i === 0 ? 'department' : 'division'); });
    return [u, org];
  };

  // ----- people -----
  const pos: R[] = db.positions.map(p => ({ ...p }));
  const posByKey = new Map<string, R[]>();
  const index = (p: R, names: any[]) => names.map(key).filter(Boolean).forEach(k => (posByKey.get(k!) || posByKey.set(k!, []).get(k!)!).push(p));
  pos.forEach(p => index(p, [p.erp_employee, p.holder_name]));
  const emails = new Map<string, Set<string>>();
  db.known.forEach(k => { const kk = key(k.full_name); if (kk && k.email) (emails.get(kk) || emails.set(kk, new Set()).get(kk)!).add(String(k.email).toLowerCase()); });
  const taken = new Set(pos.map(p => p.email && String(p.email).toLowerCase()).filter(Boolean));
  const newPos: R[] = []; const posEmail = new Map<string, string>();
  const findPos = (name: string, unitId: string): R | null => {
    const k = key(name); if (!k) return null;
    let cand = posByKey.get(k) || [];
    const t = k.split(' ').slice(0, 2);
    if (!cand.length && t.length === 2) cand = [...posByKey.entries()].filter(([kk]) => kk.split(' ').slice(0, 2).join(' ') === t.join(' ')).flatMap(([, ps]) => ps);
    if (!cand.length && k.endsWith('t')) cand = posByKey.get(k.slice(0, -1)) || [];
    if (cand.length > 1) { const same = cand.filter(c => c.unit_id === unitId); if (same.length) cand = same; }
    return cand[0] || null;
  };
  const person = (raw: any, unitId: string, orgId: string, create = true): string | null => {
    const name = clean(raw); if (!name || /\d/.test(name)) return null;
    let p = findPos(name, unitId);
    if (!p && !create) return null;
    if (!p) {
      const disp = name.replace(COMPANY_SUFFIX, '');
      p = { id: uid('pos-erp', key(name)), org_unit_id: orgId, unit_id: unitId, title: 'Team member · ' + orgs.get(orgId)!.name, role: 'employee', level: 'employee',
        holder_name: disp, erp_employee: name, status: 'Filled', sort: 900, email: null };
      pos.push(p); newPos.push(p); index(p, [name, disp]);
    }
    if (!p.email && !posEmail.has(p.id)) {
      const k = key(p.holder_name || name); let em = emails.get(k!) || emails.get(key(name)!);
      if (!em) { const t = (k || '').split(' ').slice(0, 2); if (t.length === 2) em = [...emails.entries()].find(([kk]) => kk.split(' ').slice(0, 2).join(' ') === t.join(' '))?.[1]; }
      if (em && em.size === 1) { const e = [...em][0]; if (!taken.has(e)) { posEmail.set(p.id, e); taken.add(e); } }
    }
    return p.id;
  };

  // ----- OKRs -----
  // Units switched off in the organisation (e.g. LEA, set aside for now) are left out with their key results and activities.
  const off = new Set(db.org_units.filter(o => o.kind === 'unit' && o.active === false).map(o => o.id));
  // People marked "OKR excluded" in the app (e.g. staff who left) are left out with their OKRs.
  // this fiscal year only (July 2026 – June 2027): labelled 2026/27, or unlabelled but created from June 2026 on.
  // The calendar-2026 plans (January–December 2026) are the previous plan and stay out.
  const FY_START = '2026-06-01';
  const okrs = O.filter(r => r.fiscal_year === '2026/27' || (!r.fiscal_year && String(r.create_date || '') >= FY_START)).filter(r => { const [u] = place(r.company_id, r.department_id);
    return !off.has(u) && !(clean(r.employee_id) && findPos(clean(r.employee_id)!, u)?.okr_excluded); });
  const okrIds = new Set(okrs.map(r => String(r.id)));
  const okrPlace = new Map<string, [string, string, string | null]>();
  // Each section of an ERP OKR is an objective (an OKR with no sections is one objective); its key results are the lines under it.
  const byOkr = new Map<string, R[]>();
  K.filter(r => okrIds.has(String(r.okr_id__id))).forEach(r => (byOkr.get(String(r.okr_id__id)) || byOkr.set(String(r.okr_id__id), []).get(String(r.okr_id__id))!).push(r));
  const secs = new Map<string, { id: string; title: string; lines: R[] }[]>();
  for (const r of okrs) {
    const rows = (byOkr.get(String(r.id)) || []).sort((a, b) => (num(a.sequence) ?? 0) - (num(b.sequence) ?? 0) || toInt(a.id) - toInt(b.id));
    const list: { id: string; title: string; lines: R[] }[] = [];
    for (const l of rows) {
      if (String(l.display_type) === 'line_section') { const t = clean(l.name); if (t) list.push({ id: uid(space + '-okr', r.id, list.length), title: t, lines: [] }); continue; }
      if (!list.length) list.push({ id: uid(space + '-okr', r.id, 0), title: clean(r.name) || 'Objective', lines: [] });
      list[list.length - 1].lines.push(l);
    }
    if (!list.length) list.push({ id: uid(space + '-okr', r.id, 0), title: clean(r.name) || 'Objective', lines: [] });
    secs.set(String(r.id), list);
  }
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const objectives: R[] = [];
  for (const r of okrs) {
    const [u, org] = place(r.company_id, r.department_id); const owner = person(r.employee_id, u, org); okrPlace.set(String(r.id), [u, org, owner]);
    const kind = orgs.get(org)!.kind; const parent = r.parent_okr_id__id && okrIds.has(String(r.parent_okr_id__id)) ? secs.get(String(r.parent_okr_id__id))! : null;
    for (const [i, sec] of secs.get(String(r.id))!.entries()) {
      // under the parent OKR's objective with the same title, otherwise its first objective
      const par = parent ? (parent.find(p => norm(p.title) === norm(sec.title)) || parent[0]) : null;
      objectives.push({ id: sec.id, unit_id: u, org_unit_id: org, fiscal_year: FY, level: ['unit', 'department', 'division'].includes(kind) ? kind : 'individual',
        parent_objective_id: par ? par.id : null, text: sec.title, weight_to_parent: par ? (sec.lines.reduce((a, l) => a + (num(l.weight) || 0), 0) || num(r.parent_okr_weight) || null) : null,
        owner_position_id: owner, status: STATUS[String(r.state)] || 'Draft', erp_okr_id: toInt(r.id), sort: toInt(r.id) * 100 + i, origin: 'erp',
        own_weight: num(r.weight), space });
    }
  }

  const krOf = new Map<string, [string, string | null, string, string]>();
  const key_results: R[] = [];
  for (const r of okrs) {
    const [u, org, owner] = okrPlace.get(String(r.id))!;
    for (const sec of secs.get(String(r.id))!) {
      let i = 0;
      for (const l of sec.lines) {
        const title = clean(l.key_result); if (!title) continue;
        i++; const id = uid(space + '-kr', l.id); const o = person(l.employee_id, u, org) || owner;
        krOf.set(String(l.id), [id, o, u, org]);
        key_results.push({ id, objective_id: sec.id, title, weight: num(l.weight), erp_weight: num(l.weight), owner_position_id: o, measure: 'manual', kr_type: 'cumulative', aggregation: 'average',
          direction: 'increase', target_mode: 'annual', state: 'active', erp_kr_text: [clean(l.expected_outcome), clean(l.standard)].filter(Boolean).join(' — ') || null,
          erp_line_id: toInt(l.id), erp_score: num(l.performance_score), erp_actual: num(l.actual_result), sort: i, space });
      }
    }
  }

  // ----- activities + progress -----
  const plans = new Map(P.filter(p => p.fiscal_year === '2026/27' && String(p.start_date || '9999') >= FY_START).map(p => [String(p.id), p]));
  const acts = A.filter(a => plans.has(String(a.plan_id__id)));
  const actSet = new Set(acts.map(a => String(a.id)));
  const actual = new Map<string, (number | null)[]>();
  for (const r of PA) {
    if (r.period_scope !== 'month' || !actSet.has(String(r.aop_activity_id__id))) continue;
    const m = toInt(r.period_month); const v = num(r.actual_amount); if (!(m >= 1 && m <= 12) || v == null) continue;
    const arr = actual.get(String(r.aop_activity_id__id)) || Array(12).fill(null); arr[m - 1] = (arr[m - 1] || 0) + v; actual.set(String(r.aop_activity_id__id), arr);
  }
  const activity_plan_lines = acts.map(r => {
    const pl = plans.get(String(r.plan_id__id))!; const kr = krOf.get(String(r.okr_line_id__id));
    let u: string, org: string, krOwner: string | null = null;
    if (kr) { [, krOwner, u, org] = kr; } else { [u, org] = place(pl.company_id, pl.department_id); if (off.has(u)) return null; }
    const owner = (clean(r.responsible_person) ? person(r.responsible_person, u, org, false) : null) || krOwner;
    return { id: uid(space + '-act', r.id), unit_id: u, org_unit_id: org, fiscal_year: FY, code: `ERP-${r.id}`, name: clean(r.name), department: orgs.get(org)!.name,
      uom: clean(r.uom_id), target_logic: methodOf(r), monthly: Array.from({ length: 12 }, (_, i) => num(r[`m${i + 1}`]) || 0),
      annual_target: num(r.annual_target), key_result_id: kr ? kr[0] : null, source: 'erp', sort: toInt(r.id), erp_activity_id: toInt(r.id), owner_position_id: owner,
      responsible: clean(r.responsible_person), plan_name: clean(pl.name), actual_monthly: actual.get(String(r.id)) || Array(12).fill(null), space, synced_at: new Date().toISOString() };
  }).filter((a): a is NonNullable<typeof a> => a != null);

  const order: Record<string, number> = { group: 0, unit: 1, department: 2, division: 3 };
  const people = new Set<string>([...objectives, ...key_results, ...activity_plan_lines].map(x => x.owner_position_id).filter(Boolean));
  const summary = { objectives: objectives.length, key_results: key_results.length, activities: activity_plan_lines.length,
    activities_with_owner: activity_plan_lines.filter(a => a.owner_position_id).length, activities_with_kr: activity_plan_lines.filter(a => a.key_result_id).length,
    activities_with_actual: activity_plan_lines.filter(a => a.actual_monthly.some((x: any) => x != null)).length,
    new_departments: newOrgs.length, new_people: newPos.length, people: people.size,
    people_with_email: [...people].filter(id => pos.find(p => p.id === id)?.email || posEmail.has(id)).length };
  return { org_units: newOrgs.sort((a, b) => order[a.kind] - order[b.kind]).map(o => ({ id: o.id, name: o.name, kind: o.kind, unit_id: o.unit_id, parent_id: o.parent_id, erp_name: o.erp_name })),
    positions: newPos.map(({ email, ...p }) => p), emails: [...posEmail].map(([id, email]) => ({ id, email })), objectives, key_results, activity_plan_lines, summary };
}

/** Keep only one unit's part of an import: its own level, and the departments and divisions below it when asked.
 *  Parents that are not in the app yet are dropped so the load never points at a missing objective. */
export function scopeImport(pre: ErpImport, unitId: string, below: boolean, db: { org_units: R[]; objectives: R[] }): ErpImport {
  const orgs = new Set<string>([unitId]);
  if (below) { db.org_units.forEach(o => o.unit_id === unitId && orgs.add(o.id)); pre.org_units.forEach(o => o.unit_id === unitId && orgs.add(o.id)); }
  const known = new Set(db.objectives.map(o => o.id));
  const mine = pre.objectives.filter(o => o.unit_id === unitId && orgs.has(o.org_unit_id));
  const have = new Set([...known, ...mine.map(o => o.id)]);
  const objectives = mine.map(o => o.parent_objective_id && !have.has(o.parent_objective_id) ? { ...o, parent_objective_id: null, weight_to_parent: null } : o);
  const oid = new Set(objectives.map(o => o.id));
  const key_results = pre.key_results.filter(k => oid.has(k.objective_id));
  const activity_plan_lines = pre.activity_plan_lines.filter(a => a.unit_id === unitId && orgs.has(a.org_unit_id));
  const used = new Set<string>([...objectives, ...key_results, ...activity_plan_lines].map(x => x.owner_position_id).filter(Boolean));
  const positions = pre.positions.filter(p => p.unit_id === unitId && used.has(p.id));
  const org_units = below ? pre.org_units.filter(o => o.unit_id === unitId) : [];
  const emails = pre.emails.filter(e => used.has(e.id));
  const summary = { ...pre.summary, objectives: objectives.length, key_results: key_results.length, activities: activity_plan_lines.length,
    activities_with_owner: activity_plan_lines.filter(a => a.owner_position_id).length, activities_with_kr: activity_plan_lines.filter(a => a.key_result_id).length,
    activities_with_actual: activity_plan_lines.filter(a => a.actual_monthly.some((x: any) => x != null)).length,
    new_departments: org_units.length, new_people: positions.length, people: used.size, people_with_email: emails.length };
  return { org_units, positions, emails, objectives, key_results, activity_plan_lines, summary };
}
