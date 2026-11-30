import { weekStart } from './lib.mjs';

const fields = ['meal_date', 'meal_type', 'corner', 'menus', 'updated_at'];
const hasText = value => typeof value === 'string' && value.trim().length > 0;

export function mealKey(row) {
  return JSON.stringify([row.meal_date, row.meal_type, row.corner]);
}

export function validateMeals(rows, monday) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('공개 식단 배열이 비어 있거나 올바르지 않습니다.');
  const keys = new Set();
  for (const [index, row] of rows.entries()) {
    if (!row || Object.keys(row).length !== fields.length ||
        !fields.every(field => Object.hasOwn(row, field)) ||
        row.meal_type !== 'lunch' || !hasText(row.corner) ||
        !Array.isArray(row.menus) || !row.menus.length || !row.menus.every(hasText) ||
        typeof row.updated_at !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.updated_at) ||
        !Number.isFinite(Date.parse(row.updated_at))) {
      throw new Error(`공개 식단 ${index + 1}행의 형식이 올바르지 않습니다.`);
    }
    if (weekStart(row.meal_date) !== monday) {
      throw new Error(`공개 식단 ${index + 1}행의 날짜가 파일의 주와 다릅니다.`);
    }
    const key = mealKey(row);
    if (keys.has(key)) throw new Error(`공개 식단 ${index + 1}행의 날짜·끼니·코너가 중복됩니다.`);
    keys.add(key);
  }
  return rows;
}
