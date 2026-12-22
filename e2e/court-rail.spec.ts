/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * 桌機法庭 1024–1535（設計師 v100 裁定 G14）：證據欄收成右緣直條，點開蓋在右側；鏡頭最寬 640，
 * 鏡頭和陪審列離視窗下緣至少 16px。1536 以上證據欄照舊常駐。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

for (const [width, height] of [
  [1366, 768],
  [1440, 900],
  [1536, 864],
] as const)
  test(`證據欄直條（${width}×${height}）`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '桌機版面');
    await page.setViewportSize({ width, height });
    await page.addInitScript(
      (s) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.clear();
        localStorage.setItem('lawgame-ep-auto', s);
      },
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: save.ep1 }),
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: /^繼續（/ })
      .first()
      .click();
    await page.getByRole('button', { name: /^(開庭|傳喚證人)$/ }).click();
    await expect(page.getByRole('button', { name: '聽下一個問題' })).toBeVisible();
    const rail = page.locator('.evidence-tab');
    if (width >= 1536) {
      await expect(page.locator('.sheet.side')).toBeVisible();
      await expect(rail).toHaveCount(0);
      const strip = (await page.locator('.court-cam.strip').boundingBox())!;
      expect(strip.y + strip.height).toBeLessThanOrEqual(height - 16);
      return;
    }
    const cam = (await page.locator('.court-cam.strip').boundingBox())!;
    expect(cam.width).toBeGreaterThanOrEqual(580);
    expect(cam.width).toBeLessThanOrEqual(641);
    // 陪審團整片放得下，不收成刻痕條。
    await expect(page.locator('.jb-strip')).toHaveCount(0);
    const jury = (await page.locator('.jb-grid').boundingBox())!;
    for (const b of [cam, jury]) expect(b.y + b.height).toBeLessThanOrEqual(height - 16);
    await rail.click();
    const sheet = (await page.getByRole('dialog', { name: '證據抽屜' }).boundingBox())!;
    expect(sheet.x).toBeGreaterThan(width / 2);
    await page.keyboard.press('Escape');
    await expect(rail).toBeFocused();
  });
