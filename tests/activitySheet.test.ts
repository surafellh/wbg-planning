import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplate, readTemplate, withoutPlan, planKrs } from '../src/lib/activitySheet';
const db: any = { missing: [], positions: [{ id: 'a', unit_id: 'U', org_unit_id: 'D', holder_name: 'Abel T', title: 'Officer' }, { id: 'b', unit_id: 'U', org_unit_id: 'D', holder_name: 'Bethel K', title: 'Officer' }, { id: 'c', unit_id: 'U', org_unit_id: 'D', holder_name: 'Chala M', title: 'Officer' }],
  objectives: [{ id: 'oa', unit_id: 'U', org_unit_id: 'D', owner_position_id: 'a', text: 'Obj A' }, { id: 'oa2', unit_id: 'U', org_unit_id: 'D', owner_position_id: 'a', text: 'Obj A2' }, { id: 'ob', unit_id: 'U', org_unit_id: 'D', owner_position_id: 'b', text: 'Obj B' }, { id: 'od', unit_id: 'U', org_unit_id: 'D', text: 'Dept' }],
  key_results: [{ id: 'k1', objective_id: 'oa', title: 'Same title', measure: 'manual' }, { id: 'k2', objective_id: 'oa2', title: 'Same title', measure: 'manual' }, { id: 'k3', objective_id: 'ob', title: 'B result', measure: 'manual' }, { id: 'kd', objective_id: 'od', title: 'Dept result', measure: 'rollup' }],
  activity_plan_lines: [{ id: 'x', owner_position_id: null, key_result_id: 'k3', name: 'Old one' }] };
const load = async (b: ArrayBuffer) => { const X: any = await import('exceljs'); const wb = new (X.default || X).Workbook(); await wb.xlsx.load(b); return wb; };
test('people without activities: an unnamed activity counts for the owner of its key result', () => { assert.deepEqual(withoutPlan(db, 'U').map(p => p.id), ['a']); assert.deepEqual(planKrs(db, db.positions[0]).map(k => k.id), ['k1', 'k2', 'kd']); });
test('template round trip: same-named key results stay apart, problems are named, nothing twice', async () => {
  const wb = await load(await buildTemplate(db, db.positions, 'live')); const ws = wb.getWorksheet('Activity plan');
  assert.equal(ws.getCell('B5').value, 'Same title — Obj A'); assert.equal(ws.getCell('B6').value, 'Same title — Obj A2');
  const set = (r: number, v: Record<string, any>) => Object.entries(v).forEach(([c, x]) => { ws.getCell(c + r).value = x; });
  set(5, { C: 'One', F: 80, H: 90 }); set(6, { C: 'Two', F: 0.5 }); ws.getCell('F6').style = { numFmt: '0%' }; /* its own style: exceljs shares one between cells */ set(7, { C: 'Not mine', F: 1 }); set(9, { A: 'Abel T', B: 'B result', C: 'Wrong owner', F: 1 }); set(10, { A: 'Abel T', B: 'Same title — Obj A', C: ' one', F: 3 });
  const buf = await wb.xlsx.writeBuffer(); const { rows } = await readTemplate(db, buf, p => p.id === 'a', 'live'); const at = (r: number) => rows.find(x => x.row === r)!;
  assert.equal(at(5).line!.key_result_id, 'k1'); assert.equal(at(5).year, 85); assert.equal(at(6).line!.key_result_id, 'k2'); assert.equal(at(6).line!.monthly[0], 50);
  assert.match(at(7).problem!, /cannot plan/); assert.match(at(9).problem!, /does not belong/); assert.equal(at(10).skip, 'Twice in this file'); assert.equal(rows.length, 5);
  assert.match((await readTemplate(db, buf, () => true, 'demo')).error!, /Live space/);
});
