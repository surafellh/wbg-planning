import { test } from 'node:test';
import assert from 'node:assert/strict';
const load = () => import('../src/lib/names');
test('names: short forms match, different people do not', async () => { const { alike } = await load();
  assert.ok(alike('Solomon Gebreslassie', 'Solomon G/Slassie Kidanu') >= 1); assert.ok(alike('Meresa Desaley', 'Meresa Desaley fsha') >= 1); assert.ok(alike('Tekle W/Gebriel', 'Tekle Woldegebriel Haile') >= 1);
  assert.ok(alike('Solomon Gebreslassie', 'Solomon Tesfaye Abera') < 1); assert.ok(alike('Berhane Yibrah', 'Yibrah Berhane') < 1); });
