import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { fetchMeals } from '../site/api.mjs';
import { validateMeals } from '../site/meals.mjs';

const directory = new URL('../site/data/weeks/', import.meta.url);
const row = {
  meal_date: '2026-12-31', meal_type: 'lunch', corner: '테스트 코너',
  menus: ['테스트 항목'], updated_at: '2026-12-28T00:00:00Z'
};

test('committed weekly files contain valid, unique rows for their filename week', async () => {
  const names = await readdir(directory);
  assert(names.length > 0);
  for (const name of names) {
    assert.match(name, /^\d{4}-\d{2}-\d{2}\.json$/);
    const rows = JSON.parse(await readFile(new URL(name, directory), 'utf8'));
    validateMeals(rows, name.slice(0, -5));
  }
});

test('same-week reads share the pending request and use the default HTTP cache after it settles', async t => {
  const response = Promise.withResolvers();
  const fetch = t.mock.method(globalThis, 'fetch', () => response.promise);
  const friday = { ...row, meal_date: '2027-01-01' };
  const week = fetchMeals('2026-12-28', '2027-01-01');
  const day = fetchMeals('2027-01-01', '2027-01-01');
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert(url.pathname.endsWith('/data/weeks/2026-12-28.json'));
  assert.equal(url.search, '');
  assert.equal(options.cache, undefined);
  response.resolve(Response.json([row, friday]));
  assert.deepEqual(await week, [row, friday]);
  assert.deepEqual(await day, [friday]);

  fetch.mock.mockImplementation(() => Promise.resolve(Response.json([row, friday])));
  assert.deepEqual(await fetchMeals('2026-12-29', '2026-12-29'), []);
  assert.equal(fetch.mock.callCount(), 2);
  await assert.rejects(fetchMeals('2027-01-01', '2026-12-31'), /범위/);
});

test('404 is empty, while failed reads and invalid week data are errors that can be retried', async t => {
  const read = () => fetchMeals('2026-12-31', '2026-12-31');
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  assert.deepEqual(await read(), []);
  fetch.mock.mockImplementation(async () => new Response(null, { status: 500 }));
  await assert.rejects(read(), /식단 파일/);
  fetch.mock.mockImplementation(async () => { throw new TypeError('offline'); });
  await assert.rejects(read(), /네트워크/);
  for (const body of ['{', '[]', JSON.stringify([row, row]), JSON.stringify([{ ...row, meal_date: '2027-01-04' }])]) {
    fetch.mock.mockImplementation(async () => new Response(body));
    await assert.rejects(read(), /데이터 형식/);
  }
  fetch.mock.mockImplementation(async () => Response.json([row]));
  assert.deepEqual(await read(), [row]);
});
