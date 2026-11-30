import { todayKST, parseDate, shiftDate, weekDates, weekStart } from './lib.mjs';
import { fetchMeals } from './api.mjs';

const $ = selector => document.querySelector(selector);
const firstWeek = '2000-01-03';
const lastWeek = '2100-12-27';
const prev = $('#prev'), next = $('#next'), status = $('#status'), container = $('#meals');
const today = todayKST();
let selected = weekStart(today < firstWeek ? firstWeek : today);
let request;
const fmt = date => new Intl.DateTimeFormat('ko-KR',{timeZone:'UTC',month:'long',day:'numeric',weekday:'short'}).format(parseDate(date));
const compact = date => `${date.slice(0,4)}.${date.slice(5,7)}.${date.slice(8,10)}`;
function node(tag, className, text) { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; }
function drawWeek(dates, rows) {
  const today = todayKST();
  const wrapper = node('div','week-scroll');
  wrapper.tabIndex = 0;
  wrapper.setAttribute('role','region');
  wrapper.setAttribute('aria-label','주간 식단 표 · 가로로 스크롤');
  const table = node('table','week-table');
  table.append(node('caption','sr-only',`${compact(dates[0])} — ${compact(dates.at(-1))} 주간 점심 식단`));
  const head = node('thead'), headings = node('tr');
  const columns = dates.map(date => rows.filter(row=>row.meal_date === date).flatMap(row=>row.menus));
  dates.forEach(date=>{
    const th = node('th',date === today ? 'today' : '',fmt(date));
    th.scope = 'col'; th.id = `day-${date}`;
    if (date === today) th.append(node('span','today-chip','TODAY'));
    headings.append(th);
  });
  head.append(headings); table.append(head);
  const body = node('tbody');
  const height = Math.max(2,...columns.map(menus=>menus.length));
  for (let index=0; index<height; index++) {
    const tr = node('tr');
    tr.setAttribute('aria-label',index === 0 ? '밥' : index === 1 ? '국/찌개' : `반찬${index-1}`);
    dates.forEach((date,column)=>{
      const menus = columns[column];
      const closed = menus.length === 1 && menus[0] === '휴무';
      const missing = menus.length === 0;
      if ((closed || missing) && index > 0) return;
      const cell = node('td',date === today ? 'today' : '',closed ? '휴무' : missing ? '미등록' : menus[index] ?? '');
      cell.setAttribute('headers',`day-${date}`);
      if (closed || missing) {
        cell.rowSpan = height;
        cell.classList.add(closed ? 'closed' : 'unregistered');
        cell.setAttribute('aria-label',`${fmt(date)} ${closed ? '휴무' : '등록된 식단이 없습니다.'}`);
      }
      tr.append(cell);
    });
    body.append(tr);
  }
  table.append(body); wrapper.append(table); return wrapper;
}
async function load() {
  request?.abort(); request = new AbortController(); const current = request;
  const dates = weekDates(selected);
  prev.disabled = selected <= firstWeek;
  next.disabled = selected >= lastWeek;
  $('#period').textContent = `${compact(dates[0])} — ${compact(dates.at(-1))}`;
  container.replaceChildren(); container.setAttribute('aria-busy','true');
  status.setAttribute('role','status'); status.textContent = '식단을 불러오는 중입니다…';
  try {
    const rows = await fetchMeals(dates[0], dates.at(-1));
    if (current.signal.aborted) return;
    container.replaceChildren(drawWeek(dates, rows));
    status.textContent = '';
  } catch (error) {
    if (current.signal.aborted) return;
    status.setAttribute('role','alert'); status.textContent = error.message;
  } finally { if (!current.signal.aborted) container.setAttribute('aria-busy','false'); }
}
for (const [button, step] of [[prev, -7], [next, 7]]) {
  button.addEventListener('click', () => {
    selected = shiftDate(selected, step);
    load();
  });
}
$('#refresh').addEventListener('click',load);
load();
