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
