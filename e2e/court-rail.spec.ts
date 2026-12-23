/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * 桌機法庭的證據欄（全螢幕版型）：主詰問先收成右下一顆帶張數的按鈕，點開是右欄，中間的操作區讓開；
 * 關掉回到按鈕。按下的那顆鈕會不見，焦點交給接手的那一顆。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

for (const [width, height] of [
  [1366, 768],
  [1440, 900],
  [1920, 1080],
] as const)
  test(`證據欄收放（${width}×${height}）`, async ({ page }, info) => {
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
    const tab = page.locator('.evidence-tab');
    const side = page.getByRole('region', { name: '證據抽屜' });
    const dock = page.locator('.stage-dock');
    const jury = page.locator('.jurybox');
    await expect(side).toHaveCount(0);
    // 陪審團整片放得下，不收成刻痕條；按鈕、操作區、陪審團底邊都離視窗下緣 24。
    await expect(page.locator('.jb-strip')).toHaveCount(0);
    for (const e of [tab, dock, jury]) {
      const b = (await e.boundingBox())!;
      expect(Math.round(b.y + b.height)).toBe(height - 24);
    }

    await tab.click();
    const shut = side.getByRole('button', { name: '關閉' });
    await expect(shut).toBeFocused();
    const col = (await side.boundingBox())!;
    expect(col.x).toBeGreaterThan(width / 2);
    expect(col.x + col.width).toBeLessThanOrEqual(width);
    const mid = (await dock.boundingBox())!;
    expect(mid.x + mid.width).toBeLessThanOrEqual(col.x);
    const left = (await jury.boundingBox())!;
    expect(left.x + left.width).toBeLessThanOrEqual(mid.x);
    await expect(page.getByRole('button', { name: '聽下一個問題' })).toBeInViewport({ ratio: 1 });

    await page.keyboard.press('Enter');
    await expect(side).toHaveCount(0);
    await expect(tab).toBeFocused();
  });
