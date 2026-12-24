/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/** 判決後的對話：頭像同一個框（40×50）、名字和話的左緣同一條線（Issue #699）。存檔是引擎跑出來的僵局。 */
const seeds = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as { ep1: { scenes: { closing: { picked: string[] } } } };
// 論點 A、B 都講過：檢方放棄重審那個結局，莫羅（電話）、伊森、盧卡斯三個人都說話。
seeds.ep1.scenes.closing.picked = ['arg-a', 'arg-b', 'arg-d'];

for (const lang of ['zh', 'en'] as const)
  test(`判決後的對話：頭像一樣大、字的左緣對齊（${lang}）`, async ({ page }) => {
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
    const rows = page.locator('.epi .msg:has(> .silcard)');
    await expect(rows.first()).toBeVisible();
    const m = await rows.evaluateAll((els) =>
      els.map((e) => {
        const f = e.querySelector('.silcard')!.getBoundingClientRect();
        return {
          w: Math.round(f.width),
          h: Math.round(f.height),
          text: Math.round(e.querySelector('small')!.getBoundingClientRect().left),
        };
      }),
    );
    expect(m.length).toBe(3);
    expect(new Set(m.map((x) => JSON.stringify(x))).size, JSON.stringify(m)).toBe(1);
    expect(m[0].h / m[0].w).toBeCloseTo(1.25, 1);
    // 桌機（1440×900）不用捲就按得到「繼續」。
    if (page.viewportSize()!.width >= 1100)
      await expect(page.locator('.delib .go')).toBeInViewport({ ratio: 1 });
    if (process.env.SHOT) {
      await rows.last().scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({
        path: `${process.env.SHOT}epilogue-${lang}-${page.viewportSize()!.width}.png`,
      });
    }
  });
