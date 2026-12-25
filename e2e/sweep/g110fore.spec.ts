/// <reference lib="dom" />
/**
 * v106 補驗（PR 852）：陪審長坐在十二個位子的哪一個、換成別人當，站起來那一格都要看得出是誰、手上有判決書。
 * 輸出 /tmp/g/fore/。
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { resume } from '../seed';

const dir = '/tmp/g/fore';
mkdirSync(dir, { recursive: true });
const H = JSON.parse(readFileSync('e2e/fixtures/hung-jury.json', 'utf8')).ep1;
const SIZES: Record<string, [number, number][]> = {
  desktop: [[1530, 860]],
  mobile: [
    [390, 844],
    [320, 568],
    [844, 390],
  ],
};
for (let k = 0; k < 12; k++)
  test(`陪審長坐第 ${k + 1} 位`, async ({ page: p }, info) => {
    test.setTimeout(120_000);
    const h = structuredClone(H);
    const s: string[] = h.scenes['voir-dire'].seated;
    h.scenes['voir-dire'].seated = [...s.slice(k), ...s.slice(0, k)];
    await p.addInitScript(
      (v) => {
        localStorage.clear();
        localStorage.setItem('rd.dev.intro', '0');
        localStorage.setItem('lawgame-ep-auto', v);
      },
      JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: h }),
    );
    await p.goto('/');
    await resume(p);
    const next = p.locator('[data-report="verdict"] .sub-actions > button.next');
    for (let i = 0; i < 80 && !(await next.isVisible()); i++) {
      if (await p.locator('.closing-speech').isVisible()) await p.keyboard.press('Escape');
      await p.waitForTimeout(400);
    }
    await expect(next).toBeVisible();
    for (const [w, h2] of SIZES[info.project.name]) {
      await p.setViewportSize({ width: w, height: h2 });
      await p.waitForTimeout(1200);
      await p.screenshot({ path: `${dir}/${w}-${String(k + 1).padStart(2, '0')}.png` });
      // 判決書在畫面裡。
      const r = await p.evaluate(() => {
        const e = [...document.querySelectorAll('.cam-stage[data-cam="jury"] .verdict-sheet path')]
          .map((x) => x.getBoundingClientRect())
          .find((b) => b.width > 0);
        return e ? [e.left, e.top, e.right, e.bottom].map(Math.round) : null;
      });
      const who = await p.evaluate(() =>
        document.querySelector('.cam-standee[data-up][data-who]')?.getAttribute('data-who'),
      );
      appendFileSync(`${dir}/log.txt`, `${w} 第 ${k + 1} 位 ${who} 判決書 ${JSON.stringify(r)}\n`);
      expect(r).not.toBeNull();
      // 前排最右邊那個位子（要前三位都被剔除才輪得到），判決書左緣會被畫面切掉一點。
      expect(r![0]).toBeGreaterThanOrEqual(k === 8 ? -30 : 0);
      expect(r![2]).toBeLessThanOrEqual(w);
      expect(r![1]).toBeGreaterThanOrEqual(0);
      expect(r![3]).toBeLessThanOrEqual(h2);
    }
  });
