/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * 手機法庭的筆錄抽屜不擋異議（設計師 v100 裁定 G4）：異議窗一出現抽屜自動收起；
 * 窗開著時再打開，抽屜只蓋鏡頭那一格，每一顆異議鈕都露出、按得到。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

for (const [width, height] of [
  [390, 844],
  [412, 915],
] as const)
  test(`筆錄抽屜不蓋異議面板（${width}×${height}）`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', '手機版面');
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
    const drawer = page.locator('.record.drawer');
    await page.locator('.rec-toggle').click();
    await expect(drawer).toBeVisible();
    await page.getByRole('button', { name: '聽下一個問題' }).click();
    const panel = page.locator('section.objection');
    await expect(panel).toBeVisible();
    await expect(drawer).toBeHidden();
    await page.locator('.rec-toggle').click();
    await expect(drawer).toBeVisible();
    const [d, p] = [(await drawer.boundingBox())!, (await panel.boundingBox())!];
    expect(d.height).toBeGreaterThan(100);
    expect(d.y + d.height).toBeLessThanOrEqual(p.y);
    for (const b of await panel.getByRole('button').all()) await b.click({ trial: true });
  });
