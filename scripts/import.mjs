import { parseDate } from '../site/lib.mjs';
import { mealKey, validateMeals } from '../site/meals.mjs';
import { mkdir, mkdtemp, readFile, rename, rmdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const dataFile = fileURLToPath(new URL('../site/data/meals.json', import.meta.url));

function mergeMeals(existing, incoming, updatedAt) {
  const rows = new Map(existing.map(row => [mealKey(row), row]));
  let changed = 0;
  for (const row of incoming) {
    const key = mealKey(row);
    if (JSON.stringify(rows.get(key)?.menus) === JSON.stringify(row.menus)) continue;
    rows.set(key, { ...row, updated_at: updatedAt });
    changed++;
  }
  return {
    changed,
    rows: [...rows.values()].sort((a, b) =>
      a.meal_date.localeCompare(b.meal_date) || a.corner.localeCompare(b.corner, 'en'))
  };
}

export async function importMeals(input, { filename = dataFile, apply = false, now = () => new Date() } = {}) {
  const incoming = validateImport(input);
  const update = async () => {
    const existing = validateMeals(JSON.parse(await readFile(filename, 'utf8')));
    const { changed, rows } = mergeMeals(existing, incoming, now().toISOString());
    if (!apply || !changed) return changed;

    validateMeals(rows);
    const temp = await mkdtemp(join(dirname(filename), '.meals-'));
    try {
      const candidate = join(temp, 'meals.json');
      await writeFile(candidate, JSON.stringify(rows, null, 2) + '\n');
      await rename(candidate, filename);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
    return changed;
  };

  if (!apply) return update();
  const lock = `${filename}.lock`;
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('다른 식단 업데이트가 진행 중입니다.');
    throw error;
  }
  try {
    return await update();
  } finally {
    await rmdir(lock);
  }
}

export async function main(args = process.argv.slice(2)) {
  const [filename, flag] = args;
  if (!filename || filename.startsWith('--') || args.length > 2 ||
      (flag !== undefined && !['--apply', '--dry-run'].includes(flag))) {
    throw new Error('사용법: node scripts/import.mjs <확인된.json> [--dry-run | --apply]');
  }
  const input = JSON.parse(await readFile(filename, 'utf8'));
  const apply = flag === '--apply';
  const changed = await importMeals(input, { apply });
  console.log(apply
    ? `로컬 식단 업데이트 완료: ${changed}건 변경.`
    : `검증 통과: ${input.meals.length}건 중 ${changed}건 변경 예정. dry-run으로 파일을 저장하지 않았습니다.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

export function validateImport(input) {
  if (!input || Object.keys(input).some(k => k !== 'meals') || !Array.isArray(input.meals) || !input.meals.length || input.meals.length > 500) throw new Error('meals 배열(1~500건)이 필요합니다.');
  const seen = new Set();
  return input.meals.map((row, index) => {
    const fail = message => { throw new Error(`${index + 1}행: ${message}`); };
    if (!row || typeof row !== 'object') fail('식단 객체가 필요합니다.');
    const allowed = ['meal_date','weekday','date_confirmed','meal_type','corner','menus'];
    if (Object.keys(row).some(k => !allowed.includes(k))) fail('지원하지 않는 필드가 있습니다. 불확실한 정보는 먼저 확인하세요.');
    const date = parseDate(row.meal_date);
    if ([0,6].includes(date.getUTCDay())) fail('주말 휴무이므로 토요일·일요일 식단은 등록하지 않습니다.');
    if (row.date_confirmed !== true) fail('사진의 연·월·일을 확인하고 date_confirmed=true로 표시하세요.');
    if (row.weekday !== '일월화수목금토'[date.getUTCDay()]) fail('날짜와 요일이 다르거나 요일이 없습니다. 추측하지 마세요.');
    if (row.meal_type !== 'lunch') fail('점심만 운영합니다. meal_type은 lunch여야 합니다.');
    const validText = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200 && !/[?？\u0000-\u001f]/u.test(value);
    if (!validText(row.corner)) fail('확정된 코너 이름이 필요합니다.');
    if (!Array.isArray(row.menus) || row.menus.length < 1 || row.menus.length > 50 || !row.menus.every(validText)) fail('확정된 메뉴 목록(1~50개)이 필요합니다.');
    const corner = row.corner.trim();
    const key = mealKey({ ...row, corner });
    if (seen.has(key)) fail('날짜·끼니·코너 중복입니다.');
    seen.add(key);
    return { meal_date: row.meal_date, meal_type: row.meal_type, corner, menus: row.menus.map(x => x.trim()) };
  });
}
