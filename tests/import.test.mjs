import test from 'node:test';
import assert from 'node:assert/strict';

// 이 파일의 값은 검증용 합성 fixture이며 실제 식단으로 배포·가져오기하지 않는다.
const entry = () => ({ meal_date: '2026-11-25', weekday: '수', date_confirmed: true, meal_type: 'lunch', corner: '테스트 코너', menus: ['테스트 항목'] });
test('가져오기: 확정 날짜·요일·끼니·메뉴를 검증하고 공개 파일 필드만 반환한다', async () => {
  const { validateImport } = await import('../scripts/import.mjs');
  assert.deepEqual(validateImport({ meals: [entry()] }), [{ meal_date: '2026-11-25', meal_type: 'lunch', corner: '테스트 코너', menus: ['테스트 항목'] }]);
  for (const patch of [{date:'2026-02-30'}, {weekday:'목'}, {weekday:undefined}, {date_confirmed:false}, {date_confirmed:undefined}, {meal_type:'unknown'}, {meal_type:'breakfast'}, {meal_type:'dinner'}, {meal_date:'2026-02-30'}, {meal_date:'11/25'}, {menus:[]}, {menus:['']}, {corner:' '}, {date:'11/25'}, {uncertain:true}, {menus:['메뉴?']}]) {
    assert.throws(() => validateImport({meals:[{...entry(), ...patch}]}), JSON.stringify(patch));
  }
  assert.throws(() => validateImport({meals: [entry(), entry()]}), /중복/);
  assert.throws(() => validateImport({meals: []}));
});

test('주말 식단은 가져오기 전에 거부하며 평일 휴무는 보존한다', async () => {
  const { validateImport } = await import('../scripts/import.mjs');
  for (const [meal_date,weekday] of [['2026-11-28','토'],['2026-11-29','일']]) {
    assert.throws(()=>validateImport({meals:[{...entry(),meal_date,weekday}]}), /주말 휴무/);
  }
  assert.deepEqual(validateImport({meals:[{...entry(),menus:['휴무']} ]})[0].menus,['휴무']);
});

test('로컬 업데이트는 검증, 부분 변경, 타임스탬프 유지, 재실행을 지원한다', async t => {
  const { mkdtemp, readFile, rm, stat, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { importMeals } = await import('../scripts/import.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'cafeteria-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = join(directory, '2026-11-23.json');
  const historical = join(directory, '2026-11-16.json');
  const { weekday, date_confirmed, ...meal } = entry();
  const old = { ...meal, updated_at: '2026-11-24T00:00:00.123456+00:00' };
  const other = { ...old, corner: '다른 코너' };
  const original = JSON.stringify([old, other]);
  await writeFile(filename, original);
  const historicalContents = JSON.stringify([{ ...old, meal_date: '2026-11-18' }]);
  await writeFile(historical, historicalContents);
  const historicalStat = await stat(historical);

  const input = { meals: [{ ...entry(), menus: ['수정 항목'] }, { ...entry(), corner: '새 코너' }] };
  const now = () => new Date('2026-11-25T00:00:00Z');
  const options = { directory, apply: true, now };
  assert.equal(await importMeals(input, { directory }), 2);
  await assert.rejects(importMeals({ meals: [...input.meals, { ...entry(), menus: [] }] }, options));
  assert.equal(await readFile(filename, 'utf8'), original);
  assert.equal(await importMeals(input, options), 2);
  const saved = await readFile(filename, 'utf8');
  const rows = JSON.parse(saved);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.find(row => row.corner === other.corner), other);
  assert.deepEqual(rows.find(row => row.corner === old.corner), {
    ...old, menus: ['수정 항목'], updated_at: now().toISOString()
  });
  assert.equal(rows.find(row => row.corner === '새 코너').updated_at, now().toISOString());
  assert.equal(await importMeals(input, { ...options, now: () => new Date() }), 0);
  assert.equal(await readFile(filename, 'utf8'), saved);

  const yearEnd = { ...entry(), meal_date: '2027-01-01', weekday: '금' };
  const yearEndFile = join(directory, '2026-12-28.json');
  assert.equal(await importMeals({ meals: [yearEnd] }, options), 1);
  assert.equal(JSON.parse(await readFile(yearEndFile, 'utf8'))[0].meal_date, yearEnd.meal_date);
  assert.equal(await readFile(historical, 'utf8'), historicalContents);
  assert.equal((await stat(historical)).ino, historicalStat.ino);
  assert.equal((await stat(historical)).mtimeMs, historicalStat.mtimeMs);

  await writeFile(filename, '[]');
  await assert.rejects(importMeals(input, options), /비어 있거나/);
  assert.equal(await readFile(filename, 'utf8'), '[]');
});
