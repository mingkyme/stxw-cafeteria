import { parseDate } from './lib.mjs';
import { validateMeals } from './meals.mjs';

const dataURL = new URL('./data/meals.json', import.meta.url);

export async function fetchMeals(start, end, { url = dataURL, signal, timeoutMs = 15000 } = {}) {
  parseDate(start);
  parseDate(end);
  if (start > end) throw new Error('날짜 범위를 확인하세요.');

  const timeout = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: 'no-store'
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('식단을 불러올 수 없습니다. 네트워크를 확인하고 다시 시도해 주세요.');
  }
  if (!response.ok) throw new Error('식단 파일을 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.');

  let rows;
  try {
    rows = validateMeals(await response.json());
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new Error('식단을 불러오는 시간이 초과되었습니다. 다시 시도해 주세요.');
    throw new Error('식단 데이터 형식을 확인할 수 없습니다. 운영자에게 문의해 주세요.');
  }
  return rows.filter(row => row.meal_date >= start && row.meal_date <= end);
}
