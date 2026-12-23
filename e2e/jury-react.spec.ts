import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * 陪審反應插一拍陪審席 B（court-cams-system §2；設計師 #3 裁定 1）：玩家放過的回答讓風向一次換邊 2 人以上，
 * 證人那句話播完切到 B 停 --dur-turn，再切回證人席。存檔停在柯瓦斯基主詰問開頭；
 * 全放過時第二題起每題都有 2 人以上換邊（juryInsert.ts 的實測）。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

async function open(page: Page) {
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
  const go = page.getByRole('button', { name: /^(開庭|傳喚證人)$/ });
  await go.or(page.locator('.court-cam')).first().waitFor();
  if (await go.isVisible()) await go.click();
}

test('放過的回答讓 2 人以上換邊：證人說完切陪審席一拍，再切回證人席', async ({ page }, info) => {
  await open(page);
  const on = (cam: string) => page.locator(`.court-cam .cam-stage[data-cam="${cam}"][data-on]`);
  const next = page.getByRole('button', { name: '聽下一個問題' });
  const pass = page.getByRole('button', { name: '不異議' });
  await expect(on('witness')).toBeVisible({ timeout: 15000 });
  // 第一題：換邊不到 2 人，不插。
  await next.click();
  await pass.click();
  await expect(next).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(4000);
  await expect(on('jury')).toHaveCount(0);
  // 桌機：證據欄和筆錄開著，切陪審席那一拍都收起，切回來照原樣，焦點還在（設計師 PR 602）。
  const wide = info.project.name === 'desktop';
  const side = page.locator('.stage-side');
  const find = side.getByRole('searchbox');
  if (wide) {
    await page.locator('.evidence-tab').click();
    await page.locator('.rec-toggle').click();
  }
  // 第二題：2 人換邊，證人說完插 B；B 裡 12 人，停一拍後回證人席。
  await next.click();
  await pass.click();
  if (wide) await find.focus();
  await expect(on('jury')).toBeVisible({ timeout: 15000 });
  if (wide) {
    await expect(side).toHaveCSS('opacity', '0');
    await expect(page.locator('.record.drawer')).toHaveCSS('opacity', '0');
  }
  await expect(
    on('jury').locator('.cam-layer').first().locator('.cam-standee[data-who]'),
  ).toHaveCount(12);
  // 插 B 那一拍不顯示字幕框（設計師 #3 #554：那句已經進了筆錄，不壓陪審員的頭）。
  await expect(page.locator('.court-cam .cam-subs')).toBeHidden();
  await expect(on('witness')).toBeVisible({ timeout: 5000 });
  await expect(on('jury')).toHaveCount(0);
  if (wide) {
    await expect(side).toHaveCSS('opacity', '1');
    await expect(page.locator('.record.drawer')).toHaveCSS('opacity', '1');
    await expect(find).toBeFocused();
  }
  await expect(page.locator('.court-cam .cam-subs')).not.toHaveCSS('visibility', 'hidden');
});
