import { resume, seed } from './seed';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * 桌機開庭前、開場陳述前、離開桌面前那幾句（設計師 steam-1080p/rest/spec.md）：鏡頭鋪滿、逐句播，
 * 說話的人在畫面裡（法官 → 法官席，其餘 → 辯方席），固定深色；手機也一樣。
 */
const load = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')).ep1;

async function open(page: Page, scene: number, name = 'court-kowalski', keep = false) {
  const p = structuredClone(load(name));
  p.scene = scene;
  p.step = 0;
  if (!keep) p.scenes = {};
  await page.addInitScript(
    (save) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-ep-auto', save);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p }),
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await resume(page);
}

const cam = (page: Page) => page.locator('.court-plate');
const next = (page: Page) => page.locator('.sub-actions > .next');

test('遴選：海爾在辯方席、法官在法官席，最後一句才能開庭', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌機版型');
  await open(page, 16);
  await expect(cam(page)).toHaveAttribute('data-cam', 'defense');
  await expect(page.locator('.sub-card')).toContainText('你挑十二個');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
    'dark',
  );
  const box = (await cam(page).boundingBox())!;
  expect([box.width, box.height]).toEqual([1440, 900]);
  for (let i = 0; i < 6 && (await next(page).innerText()) === '繼續'; i++) await next(page).click();
  await expect(cam(page)).toHaveAttribute('data-cam', 'bench');
  await expect(page.locator('.sub-card')).toContainText('法官');
  await expect(next(page)).toHaveText('開庭');
  await next(page).click();
  await expect(page.locator('button.cand').first()).toBeVisible();
});

test('結束調查：盧卡斯的辦公室，海爾那句說完才出席預審', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌機版型');
  await open(page, 7, 'court-kowalski', true);
  await expect(page.locator('[data-plate="lucas-office-2130"]')).toBeVisible();
  for (let i = 0; i < 10 && (await next(page).innerText()) === '繼續'; i++)
    await next(page).click();
  await expect(page.locator('.sub-card')).toContainText('先讓他把話說死，再把路鋪好');
  await expect(next(page)).toHaveText('出席預審');
});

test('手機：傳喚證人前也是鋪滿的鏡頭、逐句播，不跳淺灰頁（#694）', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', '手機版型');
  await open(page, 18);
  await expect(cam(page)).toHaveAttribute('data-cam', 'defense');
  await expect(page.locator('.sub-card')).toBeVisible();
  await expect(page.getByRole('button', { name: '傳喚證人' })).toHaveCount(0);
  // 羅根來提點：他和盧卡斯的頭整顆在畫面裡，伊森整個人在框外，不切掉半個（#734，設計師裁定）。
  const heads = await page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('.cam-stage[data-cam="defense"] .cam-pose .cam-standee')].map(
        (e) => {
          const r = e.getBoundingClientRect();
          const whole = r.left + r.width * 0.3 >= 0 && r.right - r.width * 0.3 <= innerWidth;
          const gone = r.right <= 0 || r.left >= innerWidth;
          return [e.getAttribute('data-who') ?? '光', whole ? '整顆' : gone ? '框外' : '切到'];
        },
      ),
    ),
  );
  expect(heads).toMatchObject({ lucas: '整顆', 羅根: '整顆', ethan: '框外' });
});

for (const [width, height, px, box] of [
  [1920, 1080, 27, 800],
  [1366, 768, 20, 760],
])
  test(`鋪滿底圖的對話 ${width}×${height}：字幕和法庭一樣大，場記貼左邊 24`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', '桌機版型');
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await seed(page, { episode: 'ep1', scene: 3 }, { clear: true, lang: 'zh' });
    await page.reload();
    await resume(page);
    const card = page.locator('.scene.plated > .sub-card');
    await page
      .locator('.place-beat')
      .click({ timeout: 3000 })
      .catch(() => {});
    await expect(card).toBeVisible();
    const m = await card.evaluate((e) => ({
      px: parseFloat(getComputedStyle(e).fontSize),
      box: e.getBoundingClientRect().width,
      left: document.querySelector('.plate-eyebrow')!.getBoundingClientRect().left,
    }));
    expect(m.px).toBeCloseTo(px, 1);
    expect(m.box).toBeCloseTo(box, 0);
    expect(m.left).toBeCloseTo(24, 0);
  });
