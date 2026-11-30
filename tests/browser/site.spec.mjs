import {test, expect} from '@playwright/test';

const dataRoute = '**/data/weeks/*.json';
const timestamp = '2026-11-25T01:00:00Z';

test('한국 시간 기준 이번 주로 열리고 이전·다음 주를 탐색한다', async ({page}) => {
  // Seoul is already Monday while the configured browser timezone is still Sunday.
  await page.clock.install({time:new Date('2026-11-29T15:05:00Z')});
  const requests = [];
  await page.route(dataRoute, async route => {
    requests.push([route.request().method(), new URL(route.request().url()).pathname]);
    await route.fulfill({status:404});
  });
  await page.goto('./?date=2025-08-21&view=date');
  await expect(page.getByRole('heading',{name:'stxw 타워 구내식당',exact:true})).toBeVisible();
  const table = page.getByRole('table');
  await expect(table).toHaveAccessibleName('2026.11.30 — 2026.12.04 주간 점심 식단');
  await expect(table.getByText('미등록',{exact:true})).toHaveCount(5);
  await expect(table.locator('th.today')).toHaveText(/11월 30일.*TODAY/);
  await expect(page.getByRole('button',{name:/^(오늘|날짜별|주간|이전 날짜|다음 날짜)$/})).toHaveCount(0);
  await expect(page.locator('input')).toHaveCount(0);
  await page.getByRole('button',{name:'이전 주'}).click();
  await expect(table).toHaveAccessibleName('2026.11.23 — 2026.11.27 주간 점심 식단');
  await page.getByRole('button',{name:'다음 주'}).click();
  await expect(table).toHaveAccessibleName('2026.11.30 — 2026.12.04 주간 점심 식단');
  await page.getByRole('button',{name:'다음 주'}).click();
  await expect(table).toHaveAccessibleName('2026.12.07 — 2026.12.11 주간 점심 식단');
  await page.reload();
  await expect(table).toHaveAccessibleName('2026.11.30 — 2026.12.04 주간 점심 식단');
  expect(requests).toEqual(['2026-11-30','2026-11-23','2026-11-30','2026-12-07','2026-11-30']
    .map(monday => ['GET', `/site/data/weeks/${monday}.json`]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:test.info().outputPath('empty.png'),fullPage:true});
});

test('서버 오류·오프라인은 명확한 오류, 새로고침으로 복구한다', async ({page}) => {
  await page.clock.install({time:new Date('2026-11-24T15:05:00Z')});
  let state = 'setup';
  await page.route(dataRoute, async route => {
    if (state === 'offline') return route.abort('failed');
    await route.fulfill({status:state==='setup'?500:404});
  });
  await page.goto('./');
  await expect(page.getByRole('alert')).toContainText('식단 파일');
  await expect(page.getByRole('table')).toHaveCount(0);
  state='offline'; await page.getByRole('button',{name:'새로고침 ↻'}).click();
  await expect(page.getByRole('alert')).toContainText('네트워크');
  state='ok'; await page.getByRole('button',{name:'새로고침 ↻'}).click();
  await expect(page.getByText('미등록',{exact:true})).toHaveCount(5);
});

// Synthetic browser responses only: no production meal fixtures or writes.
test('주간은 정확히 월~금 다섯 열이며 밥·국 원본 순서가 가로로 정렬된다', async ({page}, testInfo) => {
  await page.clock.install({time:new Date('2026-11-25T03:00:00Z')});
  const days = ['23','24','25','26','27'];
  const rows = days.map(day=>({meal_date:`2026-11-${day}`,meal_type:'lunch',corner:'점심',menus:[`밥${day}`,`국${day}`,`찬${day}`],updated_at:timestamp}));
  await page.route(dataRoute, route => route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}));
  await page.goto('./');
  const table = page.getByRole('table');
  await expect(table).toHaveAccessibleName('2026.11.23 — 2026.11.27 주간 점심 식단');
  await expect(table.locator('thead th[scope=col]')).toHaveCount(5);
  expect((await table.locator('thead th').allTextContents()).map(title=>title.match(/[월화수목금토일](?=\))/)?.[0])).toEqual(['월','화','수','목','금']);
  await expect(table.locator('tbody th')).toHaveCount(0);
  await expect(table.getByText(/^(구분|밥|국\/찌개|반찬\d+)$/)).toHaveCount(0);
  for (const [i,prefix] of ['밥','국','찬'].entries()) {
    const cells = table.locator('tbody tr').nth(i).locator('td');
    await expect(cells).toHaveText(days.map(day=>`${prefix}${day}`));
    const boxes = await cells.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y};}));
    for(let j=1;j<boxes.length;j++) { expect(boxes[j].y).toBeCloseTo(boxes[0].y,0); expect(boxes[j].x).toBeGreaterThan(boxes[j-1].x); }
  }
  await expect(table.locator('thead th.today')).toContainText('TODAY');
  await expect(table.locator('tbody td.today')).toHaveCount(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(testInfo.project.name==='mobile') {
    expect(await page.locator('.week-scroll').evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
    await page.locator('.week-scroll').evaluate(el=>el.scrollLeft=el.scrollWidth);
    await expect(table.getByText('밥27',{exact:true})).toBeInViewport();
  }
  await page.screenshot({path:testInfo.outputPath('weekly-table.png'),fullPage:true});
});

test('6·9개 메뉴 원본을 모두 보존하고 휴무·미등록은 음식 행과 구별한다', async ({page}, testInfo) => {
  await page.clock.install({time:new Date('2026-11-25T03:00:00Z')});
  const six = ['월 밥','월 국','월 찬1','월 찬2','월 찬3','월 찬4'];
  const nine = ['수 볶음밥','수 국','수 찬1','수 찬2','수 찬3','수 찬4','수 찬5','수 찬6','<img src=x onerror=alert(1)>'];
  const rows = [['23',six],['24',['휴무']],['25',nine],['27',six.map(x=>x.replace('월','금'))]].map(([day,menus])=>({meal_date:`2026-11-${day}`,meal_type:'lunch',corner:'합성 코너',menus,updated_at:timestamp}));
  const methods=[];
  await page.route(dataRoute, route=>{
    methods.push(route.request().method());
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)});
  });
  await page.goto('./');
  const table = page.getByRole('table');
  await expect(table.locator('tbody tr')).toHaveCount(9);
  for (const [column,menus] of [[0,six],[2,nine],[4,rows[3].menus]]) {
    const values = await table.locator(`tbody td[headers="day-2026-11-${['23','24','25','26','27'][column]}"]`).allTextContents();
    expect(values).toEqual([...menus,...Array(9-menus.length).fill('')]);
  }
  const closure = table.locator('td.closed');
  await expect(closure).toHaveText('휴무');
  await expect(closure).toHaveAttribute('rowspan','9');
  await expect(closure).toHaveAttribute('aria-label','11월 24일 (화) 휴무');
  const missing = table.locator('td.unregistered');
  await expect(missing).toHaveText('미등록');
  await expect(missing).toHaveAttribute('rowspan','9');
  await expect(table.locator('img')).toHaveCount(0);
  expect(methods).toEqual(['GET']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('mixed-week.png'),fullPage:true});
});

test('일요일에는 해당 주 월~금 식단을 표시한다', async ({page}) => {
  await page.clock.install({time:new Date('2026-11-29T03:00:00Z')});
  await page.route(dataRoute, route => route.fulfill({status:404}));
  const requested = page.waitForRequest('**/data/weeks/2026-11-23.json');
  await page.goto('./');
  await requested;
  const table = page.getByRole('table');
  await expect(table).toHaveAccessibleName('2026.11.23 — 2026.11.27 주간 점심 식단');
  await expect(table.locator('th.today')).toHaveCount(0);
});

test('하위 경로에서 실제 공개 식단 파일을 읽는다', async ({page}) => {
  await page.clock.install({time:new Date('2025-08-21T03:00:00Z')});
  const response = page.waitForResponse('**/site/data/weeks/2025-08-18.json');
  await page.goto('./');
  expect((await response).ok()).toBe(true);
  await expect(page.locator('tbody td[headers="day-2025-08-21"]').first()).toHaveText('흑미밥/백미밥');
});

test('연말 주간 새로고침은 진행 중인 월요일 파일 조회를 공유한다', async ({page}) => {
  await page.clock.install({time:new Date('2026-12-31T15:05:00Z')});
  const paths = [];
  let finish;
  const held = new Promise(resolve => { finish = resolve; });
  await page.route(dataRoute, async route => {
    const url = new URL(route.request().url());
    paths.push(url.pathname + url.search);
    if (!url.pathname.endsWith('/2026-12-28.json')) return route.fulfill({status:404});
    await held;
    await route.fulfill({json:[{
      meal_date:'2027-01-01', meal_type:'lunch', corner:'검증용 코너',
      menus:['연말 검증 메뉴'], updated_at:timestamp
    }]});
  });

  const requested = page.waitForRequest(dataRoute);
  await page.goto('./');
  await requested;
  await expect(page.locator('#period')).toHaveText('2026.12.28 — 2027.01.01');
  await page.getByRole('button',{name:'새로고침 ↻'}).click();
  finish();
  await expect(page.getByRole('table')).toContainText('연말 검증 메뉴');
  expect(paths).toEqual(['/site/data/weeks/2026-12-28.json']);

  await page.getByRole('button',{name:'다음 주'}).click();
  await expect(page.getByText('미등록',{exact:true})).toHaveCount(5);
  expect(paths).toEqual(['/site/data/weeks/2026-12-28.json','/site/data/weeks/2027-01-04.json']);
});
