/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { throughVerdict } from './desk';

/** 宣判之後逐句演（Issue #596）：每一句在哪裡說，畫面就在哪裡。存檔是引擎跑出來的僵局。 */
const seeds = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as { ep1: { scenes: { closing: { picked: string[] } } } };
// 論點 A、B 都講過：檢方放棄重審那個結局，莫羅（電話）、伊森、盧卡斯三個人都說話。
seeds.ep1.scenes.closing.picked = ['arg-a', 'arg-b', 'arg-d'];

for (const lang of ['zh', 'en'] as const)
  test(`檢方放棄重審：法庭、三天後的辦公室、三十一樓，最後是帳目（${lang}）`, async ({ page }) => {
    await page.addInitScript(
      ([save, lang]) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.clear();
        localStorage.setItem('lawgame-ep-auto', save);
        if (lang === 'en') localStorage.setItem('lawgame-lang', 'en');
      },
      [JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: seeds.ep1 }), lang],
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: lang === 'en' ? /^Continue/ : /^繼續（/ })
      .first()
      .click();
    await page.getByRole('button', { name: lang === 'en' ? 'Skip' : '略過' }).press('Escape');
    const main = page.locator('[data-report="verdict"]');
    const sub = main.locator('.sub-card');
    const until = async (text: string) => {
      for (let i = 0; i < 12 && !(await sub.innerText()).includes(text); i++)
        await main.locator('.sub-actions > button.next').click();
      await expect(sub).toContainText(text);
    };
    const court = page.locator('.court-plate');
    await expect(sub).toBeVisible({ timeout: 30_000 });
    await expect(court).toHaveAttribute('data-cam', 'jury');
    await until(lang === 'en' ? 'mistrial' : '審判無效');
    await expect(court).toHaveAttribute('data-cam', 'bench');
    // 三天後那幾句在盧卡斯的辦公室，不是法庭也不是黑底。
    await until(lang === 'en' ? 'Three days later' : '三天後');
    await expect(court).toHaveCount(0);
    await expect(page.locator('.scene-plate[data-plate="lucas-office-letter"]')).toBeVisible();
    await until(lang === 'en' ? 'Rachel Adler' : '瑞秋・艾德勒');
    await expect(page.locator('.court-dark')).toBeVisible();
    await throughVerdict(page);
    // 桌機（1440×900）不用捲就按得到「繼續」。
    if (page.viewportSize()!.width >= 1100)
      await expect(page.locator('.delib .go')).toBeInViewport({ ratio: 1 });
    if (process.env.SHOT) {
      await page.waitForTimeout(400);
      await page.screenshot({
        path: `${process.env.SHOT}epilogue-${lang}-${page.viewportSize()!.width}.png`,
      });
    }
  });
