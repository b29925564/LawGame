/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

/**
 * 第 1 集真的演完以後出現集尾卡「第 1 集・待續」（關卡 v99：自動點擊一路按「繼續」進了第 2 集，沒確認到結尾卡）。
 * 從最後一場（尾聲的電話）讀檔，用真實點擊把電話演完：集尾卡要出現，停在卡上，
 * 不會自己切進第 2 集；要按「繼續第 2 集」才走。
 */
test('第 1 集演完：出現「第 1 集・待續」集尾卡，按了才進第 2 集', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    localStorage.setItem(
      'lawgame-ep-auto',
      JSON.stringify({
        version: 5,
        savedAt: Date.now(),
        label: 'x',
        // 44 = epilogue-call（第 1 集最後一場戲；後面只剩集尾卡 slice-end）。
        progress: {
          episode: 'ep1',
          scene: 44,
          step: 0,
          choices: {},
          cards: [],
          flags: [],
          ethics: [],
          scenes: {},
        },
      }),
    );
  });
  await page.goto('/');
  await page
    .getByRole('button', { name: /^繼續（/ })
    .first()
    .click();
  // 電話這一場：一路按「繼續」演完，直到集尾卡出現。
  const card = page.locator('.act-title');
  for (let i = 0; i < 40 && !(await card.isVisible()); i++) {
    const more = page.getByRole('button', { name: '繼續', exact: true });
    const primary = page.locator('button.primary:visible');
    if (await more.isVisible()) await more.click();
    else if (await primary.count()) await primary.last().click();
    else await page.mouse.click(200, 400);
    await page.waitForTimeout(250);
  }
  await expect(card).toHaveText('待續');
  await expect(page.locator('.act-kick')).toHaveText(/第\s*1\s*集/);
  // 停在卡上：過了進場和停留時間也不會自己切走。
  await page.waitForTimeout(4000);
  await expect(card).toHaveText('待續');
  const go = page.getByRole('button', { name: /第 2 集/ });
  await expect(go).toBeVisible();
  await go.click();
  await expect(card).toHaveCount(0, { timeout: 10_000 });
});
