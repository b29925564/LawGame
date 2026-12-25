import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startDepo } from './desk';
import { deskState, resume, seed } from './seed';

/** 手機：字不被切、不被壓（Issue 821，v105 第一次玩的報告）。 */
const SIZES = [
  [390, 844],
  [412, 839],
  [360, 740],
] as const;
const LANGS = ['zh-TW', 'en'] as const;

const { ep1: hung } = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as { ep1: { scenes: Record<string, unknown> } & Record<string, unknown> };

async function depo(page: Page, lang: string) {
  const scenes = { ...hung.scenes };
  delete scenes['depo-rachel'];
  await page.goto('/');
  await seed(page, { ...hung, episode: 'ep1', scene: 11, step: 0, scenes }, { lang });
  await page.reload();
  await resume(page);
  await startDepo(page);
}

for (const [w, h] of SIZES)
  for (const lang of LANGS)
    test(`錄取 ${w}×${h}：洩底的那行動作整行看得到，問題也都在（${lang}）`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await depo(page, lang);
      // 最窄的手機和英文：這一頁收在「更多」裡。
      const tab = page.getByText(/^(你手上的牌|Your cards)$/);
      if (!(await tab.isVisible()))
        await page.getByRole('button', { name: /^(更多|More)/ }).click();
      await tab.last().click();
      await page.getByRole('button', { name: /沃斯那支手錶|The health data/ }).click();
      const note = page.locator('.transcript > :last-child');
      await expect(note).toHaveText(/在筆記本上寫了一行字|in a notepad/);
      await page.waitForTimeout(900);
      if (process.env.SHOT) await page.screenshot({ path: `/tmp/pc-d-${w}-${lang}.png` });
      const gap = await page.evaluate(() => {
        const box = document.querySelector('.transcript')!.getBoundingClientRect();
        const last = document.querySelector('.transcript > :last-child')!.getBoundingClientRect();
        return box.bottom - last.bottom;
      });
      expect(gap, '最後一行在框裡').toBeGreaterThanOrEqual(0);
      const foot = (await page.locator('.shell-foot').boundingBox())!;
      const last = (await page.locator('.shell-body button.wide').last().boundingBox())!;
      if (lang === 'zh-TW') expect(last.y + last.height).toBeLessThanOrEqual(foot.y);
      expect(
        await page.locator('.shell-foot > .wide').evaluate((e) => getComputedStyle(e).textAlign),
      ).toBe('center');
    });

for (const [w, h] of SIZES)
  for (const lang of LANGS)
    test(`證據板 ${w}×${h}：關係那一句不被答案列蓋住，「放大」在自己的卡上（${lang}）`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/');
      await seed(
        page,
        {
          episode: 'ep1',
          scene: 7,
          cards: ['watch-photo', 'sophie-watch', 'watch-listed', 'ethan-ride'],
          scenes: { investigate: deskState({ confirmed: ['q1'], found: [] }) },
        },
        { lang },
      );
      await page.reload();
      await resume(page);
      const beat = page.locator('.place-beat');
      await page.waitForTimeout(300);
      if (await beat.count()) await beat.click();
      await page
        .getByRole('button', { name: /^(證據板|Board)/ })
        .first()
        .click();
      const q = page.locator('.q-item:not(.done):not(.timeline-entry)').first();
      if (await q.isVisible()) await q.click();
      const rack = page.locator('.cork-rack:not(.marks) .cork-card');
      await rack
        .filter({ has: page.locator('.cork-print') })
        .first()
        .click();
      await expect(page.locator('.cork-focus.filled')).toHaveCount(1);
      await expect(page.locator('.cork-focus.away')).toHaveCount(0);
      await rack.first().click();
      await expect(page.locator('.cork-focus.filled')).toHaveCount(2);
      await expect(page.locator('.cork-focus.away')).toHaveCount(0);
      await page.waitForTimeout(600);
      await page.locator('.relations.compact button').nth(1).click();
      await page.waitForTimeout(600);
      const r = await page.evaluate(() => {
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const card = document
          .querySelector('.cork-focus.filled .cork-print')!
          .closest('.cork-focus')!
          .getBoundingClientRect();
        const zoom = box('.cork-zoom');
        return {
          says: box('.relation-says').bottom,
          go: box('.bench-foot > button').bottom,
          bar: box('.answer-bar').top,
          inside: zoom.left >= card.left && zoom.right <= card.right + 1,
          low: Math.abs((zoom.top + zoom.bottom) / 2 - card.bottom) < 14,
        };
      });
      expect(r.says).toBeLessThanOrEqual(r.bar);
      expect(r.go).toBeLessThanOrEqual(r.bar);
      expect(r.inside, '「放大」左右在自己的卡裡').toBe(true);
      expect(r.low, '「放大」貼在卡的下緣').toBe(true);
      if (process.env.SHOT) await page.screenshot({ path: `/tmp/pc-b-${w}-${lang}.png` });
    });
