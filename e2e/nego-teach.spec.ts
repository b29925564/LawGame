/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { sitDown } from './desk';
import { resume } from './seed';
import { fontsReady } from './fonts';

/**
 * 攤牌會洩底（企劃書 6.8，評測 v97 第 6 點）：第 1 集認罪協商第一次打開「攤牌」分頁，
 * 盧卡斯心裡講一句「開庭那天她就多備好一套說法」；亮過一張之後就不再出現，回標題重進也不再出現。
 */
async function open(page: Page, fresh: boolean) {
  await page.goto('/');
  await page.evaluate((fresh) => {
    if (fresh) localStorage.clear();
    localStorage.setItem('lawgame-lang', 'zh');
    localStorage.setItem(
      'lawgame-ep-auto',
      JSON.stringify({
        version: 5,
        savedAt: Date.now(),
        label: 'x',
        progress: {
          episode: 'ep1',
          scene: 12,
          step: 0,
          choices: {},
          cards: ['arg-a', 'arg-b', 'arg-d'],
          flags: [],
          ethics: [],
          scenes: {},
        },
      }),
    );
  }, fresh);
  await page.reload();
  await resume(page);
  await sitDown(page);
  await page.getByRole('button', { name: '攤牌', exact: true }).click();
  await fontsReady(page);
}

const LINE = '開庭那天她就多備好一套說法。';

test('攤牌分頁第一次打開有教學，亮過一張就不再出現', async ({ page }, info) => {
  await open(page, true);
  // 盧卡斯心裡的話只在分頁裡出現一次，不再先蓋滿整個畫面講一遍（#597、#698）。
  await expect(page.locator('.vo')).toHaveCount(0);
  const teach = page.locator('.reveal .desk-teach');
  await expect(teach).toContainText(LINE);
  await page.screenshot({ path: info.outputPath('nego-teach.png') });
  // 換分頁再回來，還沒亮過就還在。
  await page.getByRole('button', { name: '虛張聲勢', exact: true }).click();
  await page.getByRole('button', { name: '攤牌', exact: true }).click();
  await expect(teach).toBeVisible();
  await page.getByRole('button', { name: /^亮出/ }).first().click();
  await expect(teach).toHaveCount(0);
  // 重新從存檔進來（設定還在）：不再出現。
  await open(page, false);
  await expect(page.locator('.reveal')).toBeVisible();
  await expect(page.locator('.reveal .desk-teach')).toHaveCount(0);
});
