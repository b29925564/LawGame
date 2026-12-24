/// <reference lib="dom" />
/** 桌機證據板邊緣卡：每張卡的卡名、內文有沒有橫向超出（v103 補驗）。結果印在終端機。 */
import { mkdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { test } from '@playwright/test';
import { deskState, resume, seed } from '../seed';
mkdirSync('/tmp/g/w6', { recursive: true });
test.use({ deviceScaleFactor: 2 });
type Desk = {
  type: string;
  id: string;
  cards: { id: string }[];
  questions: { id: string; unlock?: string[] }[];
};
for (const [w, h] of [
  [1366, 768],
  [1440, 900],
  [1530, 860],
  [1920, 1080],
] as const)
  for (const lang of ['zh-TW', 'en'])
    for (const ep of ['ep1', 'ep2'] as const)
      test(`g106 橫向 ${w} ${lang} ${ep}`, async ({ page }) => {
        test.setTimeout(240_000);
        await page.setViewportSize({ width: w, height: h });
        const { scenes } = parse(readFileSync(`src/content/${ep}.yaml`, 'utf8')) as {
          scenes: Desk[];
        };
        const scene = scenes.findIndex((s) => s.id === 'investigate');
        const s = scenes[scene];
        const key = s.questions.map((q) => q.unlock ?? []).sort((a, b) => a.length - b.length)[0];
        const ids = s.cards.map((c) => c.id),
          all = s.questions.map((q) => q.id);
        const batches: [string[], string[]][] = [];
        for (let i = 0; i < ids.length; i += 3)
          batches.push([[...new Set([...key, ...ids.slice(i, i + 3)])], []]);
        for (let i = 0; i < all.length; i += 3) batches.push([key, all.slice(i, i + 3)]);
        const bad = new Set<string>();
        for (const [cards, confirmed] of batches) {
          await page.goto('/');
          await seed(
            page,
            {
              episode: ep,
              scene,
              cards,
              scenes: { [s.id]: deskState({ confirmed, link: { cards: [], relation: null } }) },
            },
            { lang, items: { 'rd.dev.intro': '0' } },
          );
          await page.reload();
          await resume(page);
          await page.waitForTimeout(400);
          if (await page.locator('.place-beat').count()) await page.locator('.place-beat').click();
          await page
            .getByRole('button', { name: /^(證據板|Board)/ })
            .first()
            .click();
          await page.locator('.q-item:not(.timeline-entry)').first().click();
          await page.waitForTimeout(700);
          await page
            .locator('.cork')
            .screenshot({
              path: `/tmp/g/w6/${w}-${lang}-${ep}-${String(batches.indexOf(batches.find((x) => x[0] === cards && x[1] === confirmed)!)).padStart(2, '0')}.png`,
            });
          for (const v of await page.locator('.cork-card:not(.rack)').evaluateAll((els) =>
            els.flatMap((e) => {
              const b = e.querySelector<HTMLElement>('b')!;
              const s = e.querySelector<HTMLElement>(
                ':scope > span:is(.cork-doc-text, .cork-hand)',
              );
              const out: string[] = [];
              if (e.scrollWidth > e.clientWidth + 1)
                out.push(`卡名超出卡 ${e.scrollWidth - e.clientWidth}px：${b.textContent}`);
              if (s && s.clientWidth && s.scrollWidth > s.clientWidth + 1)
                out.push(`內文被切 ${s.scrollWidth - s.clientWidth}px：${b.textContent}`);
              return out;
            }),
          ))
            bad.add(v);
        }
        console.log(`@@ ${w} ${lang} ${ep}：${[...bad].join('；') || '沒有'}`);
      });
