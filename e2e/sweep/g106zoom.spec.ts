/// <reference lib="dom" />
/** 桌機邊緣卡放大：驗屍報告的內文、蘇菲說法的卡名（v103 補驗），順便量內文有沒有超出卡。 */
import { mkdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { test } from '@playwright/test';
import { deskState, resume, seed } from '../seed';
const { scenes } = parse(readFileSync('src/content/ep1.yaml', 'utf8'));
const scene = scenes.findIndex((s: { id: string }) => s.id === 'investigate');
const ids = scenes[scene].cards.map((c: { id: string }) => c.id);
mkdirSync('/tmp/g/z6', { recursive: true });
test.use({ deviceScaleFactor: 2 });
for (const [w, h] of [
  [1366, 768],
  [1440, 900],
  [1530, 860],
  [1920, 1080],
] as const)
  test(`g106 放大 ${w}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    for (const i of [10, 15]) {
      await page.goto('/');
      const cards = [...new Set(['indictment', ...ids.slice(i, i + 5)])];
      await seed(
        page,
        {
          episode: 'ep1',
          scene,
          cards,
          scenes: {
            investigate: deskState({ confirmed: [], link: { cards: [], relation: null } }),
          },
        },
        { lang: 'zh-TW', items: { 'rd.dev.intro': '0' } },
      );
      await page.reload();
      await resume(page);
      await page.waitForTimeout(500);
      if (await page.locator('.place-beat').count()) await page.locator('.place-beat').click();
      await page
        .getByRole('button', { name: /^證據板/ })
        .first()
        .click();
      await page.locator('.q-item:not(.timeline-entry)').first().click();
      await page.waitForTimeout(1200);
      for (const c of await page.locator('.cork-card:not(.rack)').all()) {
        const t = (await c.locator('b').textContent())!;
        if (!/驗屍報告|我直接回家/.test(t)) continue;
        await c.screenshot({ path: `/tmp/g/z6/${w}-${i}.png` });
        console.log(
          w,
          await c.evaluate((e) => {
            const s = e.querySelector<HTMLElement>(':scope > span:is(.cork-doc-text, .cork-hand)'),
              b = e.querySelector<HTMLElement>('b')!;
            const range = document.createRange();
            range.selectNodeContents(b);
            return JSON.stringify({
              txt: e.innerText,
              card: [e.clientWidth, e.scrollWidth, e.clientHeight, e.scrollHeight],
              b: [b.clientWidth, b.scrollWidth],
              nameW: range.getBoundingClientRect().width,
              body: s && [
                s.clientHeight,
                s.scrollHeight,
                s.clientWidth,
                s.scrollWidth,
                getComputedStyle(s).display,
              ],
            });
          }),
        );
      }
    }
  });
