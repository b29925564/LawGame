import { expect, test } from '@playwright/test';
import { printRules } from './printRules';
import { enter, SCENES } from './scan/scenes';

// 每一種畫面進場時都守兩頁規則：沒有黃、黑條有字、不能按的有原因、沒有鎖頭（規則內容在 printRules.ts）。
for (const [ep, scene, name, step, seed] of SCENES)
  test(`兩頁規則：${ep} ${name}`, async ({ page }) => {
    await enter(page, ep, scene, step, seed);
    expect(await printRules(page)).toEqual([]);
  });

test('手機點過的按鈕，影子回到網點，不停在滑鼠那一款', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', '只有手機專案是觸控');
  await page.goto('/');
  const load = page.getByRole('button', { name: '讀取存檔' });
  const before = await load.evaluate((e) => getComputedStyle(e).borderImageSource);
  await load.tap();
  await expect(load).toBeVisible();
  await expect.poll(() => load.evaluate((e) => getComputedStyle(e).borderImageSource)).toBe(before);
});
