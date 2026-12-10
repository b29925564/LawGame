/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * 沒有直射日光的時段（柯瓦斯基這場在第一天上午）：證人席只有 default 一張，鎖定／鋪陳／對質改用
 * 同機位較緊的構圖，硬切＋一刀黑（設計師 #3 裁定 t2）。換到鋪陳時：裁切框變小、長寬比不變、中間黑一格。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

test('第一天上午：證人席換狀態＝較緊的構圖，硬切一刀黑', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(
    ([s]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: save.ep1 })] as const,
  );
  await page.goto('/');
  await page
    .getByRole('button', { name: /^繼續（/ })
    .first()
    .click();
  await page.getByRole('button', { name: /^(開庭|傳喚證人)$/ }).click();
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  for (let i = 0; i < 12 && !(await cross.isVisible()); i++) {
    await page.locator('button.primary.wide:not(.locked)').first().click();
    const pass = page.getByRole('button', { name: '不異議' });
    await pass.waitFor({ timeout: 3000 }).catch(() => {});
    if (await pass.isVisible()) await pass.click();
  }
  await cross.click();
  const frame = page.locator('.cam-frame').first();
  const stage = page.locator('.cam-stage[data-cam="witness"]').first();
  const cw = () => stage.evaluate((e) => Number(getComputedStyle(e).getPropertyValue('--cw')));
  const ch = () => stage.evaluate((e) => Number(getComputedStyle(e).getPropertyValue('--ch')));
  await expect(frame).toHaveAttribute('data-shot', 'witness');
  // 沒日光的時段證人席只用 default 底圖。
  await expect(
    page.locator('.cam-stage[data-cam="witness"] .cam-plate img[src*="witness-build"]'),
  ).toHaveCount(0);
  const [w0, h0] = [await cw(), await ch()];
  // 開始看一刀黑：換狀態前就在頁面裡記下 data-shot 的每一次變化。
  await frame.evaluate((f) => {
    const w = window as unknown as { shots: string[] };
    w.shots = [];
    new MutationObserver(() => w.shots.push(f.getAttribute('data-shot') ?? '')).observe(f, {
      attributes: true,
      attributeFilter: ['data-shot'],
    });
  });
  const claim = page.locator('article.claim');
  await claim.getByRole('button', { name: /「所有」是指所有/ }).click();
  await claim.getByRole('button', { name: /智慧手錶會同步手機的通知/ }).click();
  await expect(frame).toHaveAttribute('data-wframe', 'tight');
  await expect(frame).toHaveAttribute('data-shot', 'witness');
  const [w1, h1] = [await cw(), await ch()];
  expect(w1).toBeLessThan(w0);
  expect(w1 / h1).toBeCloseTo(w0 / h0, 3);
  const shots = await page.evaluate(() => (window as unknown as { shots: string[] }).shots);
  expect(shots).toContain('black');
});
