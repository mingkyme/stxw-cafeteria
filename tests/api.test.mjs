import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fetchMeals } from '../site/api.mjs';
import { validateMeals } from '../site/meals.mjs';

const meals = JSON.parse(await readFile(new URL('../site/data/meals.json', import.meta.url), 'utf8'));

test('committed meal archive has valid, unique lunch records', () => {
  assert.equal(validateMeals(meals), meals);
});

test('static file reads include both date boundaries and return empty unregistered ranges', async () => {
  const rows = [
    { ...meals[0], meal_date: '2026-01-01' },
    { ...meals[0], meal_date: '2026-01-02', corner: '두 번째 코너' },
    { ...meals[0], meal_date: '2026-01-05' }
  ];
  const url = 'data:application/json,' + encodeURIComponent(JSON.stringify(rows));
  assert.deepEqual(await fetchMeals('2026-01-01', '2026-01-02', { url }), rows.slice(0, 2));
  assert.deepEqual(await fetchMeals('2026-01-03', '2026-01-04', { url }), []);
  await assert.rejects(fetchMeals('2026-01-04', '2026-01-03', { url }), /범위/);
});

test('invalid archives fail even when the requested date has no rows', async () => {
  for (const data of ['{', [], [meals[0], meals[0]], [{ ...meals[0], source_path: 'extra' }]]) {
    const url = 'data:application/json,' + encodeURIComponent(JSON.stringify(data));
    await assert.rejects(fetchMeals('2000-01-01', '2000-01-01', { url }), /데이터 형식/);
  }
});
