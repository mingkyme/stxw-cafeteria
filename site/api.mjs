import { weekStart } from './lib.mjs';
import { validateMeals } from './meals.mjs';

const pendingWeeks = new Map();

async function readWeek(monday) {
  const url = new URL(`./data/weeks/${monday}.json`, import.meta.url);
  const signal = AbortSignal.timeout(15000);
  let response;
  try {
    response = await fetch(url, { signal });
  } catch {
    throw new Error('식단을 불러올 수 없습니다. 네트워크를 확인하고 다시 시도해 주세요.');
  }
  if (response.status === 404) return [];
  if (!response.ok) throw new Error('식단 파일을 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.');

  try {
    return validateMeals(await response.json(), monday);
  } catch {
    if (signal.aborted) throw new Error('식단을 불러오는 시간이 초과되었습니다. 다시 시도해 주세요.');
    throw new Error('식단 데이터 형식을 확인할 수 없습니다. 운영자에게 문의해 주세요.');
  }
}

export async function fetchMeals(start, end) {
  const monday = weekStart(start);
  if (weekStart(end) !== monday || start > end) throw new Error('날짜 범위를 확인하세요.');

  // Share only in-flight requests. Subsequent reads use the browser's HTTP cache.
  if (!pendingWeeks.has(monday)) {
    pendingWeeks.set(monday, readWeek(monday).finally(() => pendingWeeks.delete(monday)));
  }
  const rows = await pendingWeeks.get(monday);
  return rows.filter(row => row.meal_date >= start && row.meal_date <= end);
}
