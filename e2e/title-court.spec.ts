import { expect, test } from '@playwright/test';
import { seed } from './seed';

/** 標題背後的法庭（Issue 799）：直式手機用直式機位；圖解完才一次出現；讀檔清單撐長頁面時圖不放大。 */
for (const [w, h, plate] of [
  [1440, 900, 'court-0023D'],
  [844, 390, 'court-0023D'],
  [390, 844, 'court-0023P'],
] as const)
  test(`${w}×${h}：背後是法庭，圖鋪滿視窗`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    const img = page.locator('.title-plate img');
    await expect(img).toBeVisible();
    expect(await img.evaluate((e: HTMLImageElement) => e.currentSrc)).toContain(plate);
    const box = async () => {
      const b = (await img.boundingBox())!;
      return [b.x, b.y, b.width, b.height].map(Math.round);
    };
    expect(await box()).toEqual([0, 0, w, h]);
    await seed(page, { episode: 'ep1', scene: 7 });
    await page.reload();
    await page.getByRole('button', { name: '讀取存檔' }).click();
    await expect(page.locator('.title-screen .slots').first()).toBeVisible();
    expect(await box()).toEqual([0, 0, w, h]);
  });

test('圖還沒到時是純黑底，按鈕照樣能按', async ({ page }) => {
  let go = () => {};
  const held = new Promise<void>((r) => (go = r));
  await page.route(/court-0023/, async (r) => {
    await held;
    await r.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: '新遊戲' })).toBeEnabled();
  await expect(page.locator('.title-plate img')).toBeHidden();
  go();
  await expect(page.locator('.title-plate img')).toBeVisible();
});

for (const [w, h] of [
  [844, 390],
  [667, 375],
] as const)
  test(`橫放 ${w}×${h}：四個字整個在畫面裡，載入失敗的說明看得到`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await seed(page, { episode: 'ep1', scene: 7 });
    await page.route(/assets\/ep1-[^/]*\.js/, (r) => r.abort());
    await page.reload();
    const h1 = async () => (await page.locator('.title-screen h1').boundingBox())!;
    const fits = async () => {
      const b = await h1();
      expect(b.y).toBeGreaterThanOrEqual(16);
      expect(b.y + b.height).toBeLessThanOrEqual(h - 16);
    };
    await fits();
    expect((await page.locator('.title-foot').boundingBox())!.x).toBeLessThan((await h1()).x);
    await page.getByRole('button', { name: /^繼續/ }).first().click();
    await expect(page.locator('.title-note')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await fits();
  });

// 標題固定深色：系統是淺色時，主要按鈕照樣是紙底、其他按鈕是墨底。
for (const colorScheme of ['light', 'dark'] as const)
  test(`系統是 ${colorScheme}：新遊戲紙底，其他按鈕墨底`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const look = (name: string) =>
      page.getByRole('button', { name }).evaluate((e) => {
        const c = getComputedStyle(e);
        return [c.backgroundColor, c.color];
      });
    const [ink, paper] = ['rgb(20, 26, 42)', 'rgb(236, 226, 207)'];
    expect(await look('新遊戲')).toEqual([paper, ink]);
    expect(await look('讀取存檔')).toEqual([ink, paper]);
    expect(await look('製作群')).toEqual([ink, paper]);
  });
