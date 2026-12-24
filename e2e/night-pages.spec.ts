import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt, startOpening } from './desk';
import { resume } from './seed';

/**
 * 手機的場景頁（Issue #733，設計師 #4 spec-dark-form）：淺色主題下選陪審團、名單、開場陳述、結辯選論點照樣是深色；
 * 畫面在最上面左右滿版，內容不疊在畫面上，主按鈕在底列滿寬、收不回的不是黃的。
 */
type Progress = { scenes: Record<string, unknown> } & Record<string, unknown>;
const { ep1: hung } = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as { ep1: Progress };
const at = (scene: number, drop?: string): Progress => {
  const scenes: Record<string, unknown> = {
    ...hung.scenes,
    theory: { chosen: 'doubt', skipped: false },
  };
  if (drop) delete scenes[drop];
  return { ...hung, scene, step: 0, scenes };
};

async function open(page: Page, progress: Progress) {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(
    (save) => {
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', save);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
  );
  await page.goto('/');
  await resume(page);
}

const PAGES = [
  ['選陪審團', at(16, 'voir-dire'), enterCourt, '就用這 12 位'],
  ['陪審團已選定', at(16), enterCourt, '繼續'],
  ['開場陳述', at(17, 'opening'), startOpening, '不許任何承諾'],
  ['結辯選論點', at(28, 'closing'), undefined, '開始結辯'],
] as const;

for (const [w, h] of [
  [390, 844],
  [320, 568],
  [844, 390],
] as const)
  for (const [name, progress, enter, button] of PAGES)
    test(`${name}：深色、畫面在上、按鈕在底（${w}）`, async ({ page }, info) => {
      test.skip(info.project.name !== 'chromium', '自己設視窗，只跑一次');
      await page.setViewportSize({ width: w, height: h });
      await open(page, progress);
      await enter?.(page);
      const plate = page.locator('.shell-plate');
      await expect(plate).toBeVisible();
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme),
      ).toBe('dark');
      const pic = (await plate.boundingBox())!;
      const body = (await page.locator('.shell-body').boundingBox())!;
      const act = page.locator('.shell-foot > button').filter({ hasText: button });
      const btn = (await act.boundingBox())!;
      expect([pic.x, pic.y]).toEqual([0, 0]);
      if (w < h) {
        expect(pic.width).toBe(w);
        expect(body.y).toBeGreaterThanOrEqual(pic.y + pic.height);
      } else {
        expect(pic.height).toBe(h);
        expect(body.x).toBeGreaterThanOrEqual(pic.width);
      }
      expect(btn.y).toBeGreaterThanOrEqual(body.y + body.height);
      expect(btn.y + btn.height).toBeLessThanOrEqual(h);
      // 眉標一行，不疊到選單鈕。
      const eb = (await page.locator('.shell-head .eyebrow').boundingBox())!;
      expect(eb.height).toBeLessThanOrEqual(40);
      // 收不回的那一下是定案鈕，黃色只給往下走。
      await expect(act).toHaveClass(button === '繼續' ? /primary/ : /commit/);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
    });
