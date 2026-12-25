/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { deskState, resume, seed } from './seed';
import { enter } from './scan/scenes';

// v106 第一次玩和第一道關卡回報的小地方（Issue 823、850、853）。
const CARDS = ['ethan-ride', 'watch-listed', 'ethan-message', 'watch-photo', 'access-partial'];

async function desk(page: Page, over: Record<string, unknown>, lang?: string, scene = 7) {
  await page.goto('/');
  await seed(
    page,
    { episode: 'ep1', scene, cards: CARDS, scenes: { investigate: deskState(over) } },
    lang ? { lang } : {},
  );
  await page.reload();
  await resume(page);
  const beat = page.locator('.place-beat');
  await page.waitForTimeout(300);
  if (await beat.count()) await beat.click();
}

test('委託頁：還沒委託的排前面', async ({ page }) => {
  await desk(page, { jobs: ['job-ride'] });
  await page.getByRole('button', { name: /^委託/ }).first().click();
  const jobs = page.locator('.job');
  await expect(jobs.last()).toContainText('叫車公司');
  await expect(jobs.last().getByRole('button', { name: /^委託/ })).toHaveCount(0);
  await expect(jobs.first().getByRole('button', { name: /^委託/ })).toBeVisible();
});

test('英文、橫放手機：放大照片的攝影單位不跑出紙', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', '自己設視窗，只跑一次');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  await seed(page, { episode: 'ep1', scene: 5, step: 15 }, { lang: 'en' });
  await page.reload();
  await resume(page);
  await page
    .getByRole('button', { name: /^Zoom: / })
    .first()
    .click();
  const over = await page.locator('.zoom .photolog').evaluate((e) => {
    const right = e.getBoundingClientRect().right;
    const r = document.createRange();
    r.selectNodeContents(e.querySelector('.who-role')!);
    return r.getBoundingClientRect().right - right;
  });
  expect(over).toBeLessThanOrEqual(0);
});

test('英文 320 寬：聲請狀的「請求」清單整句看得到', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', '自己設視窗，只跑一次');
  await page.setViewportSize({ width: 320, height: 568 });
  await desk(page, { confirmed: ['q2a'], submissions: 1 }, 'en');
  await page.getByRole('button', { name: /^More/ }).click();
  await page.locator('.apps-menu button', { hasText: /Court/ }).click();
  await page.locator('article.plead .blank').first().click();
  const options = page.locator('.sheet-options [role=option]');
  await expect(options.first()).toBeVisible();
  const cut = await options.evaluateAll((els) =>
    els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
  );
  expect(cut).toEqual([]);
});

test('陪審團速寫：成形時字跟著卡片出來，不會先看到空白卡', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '只跑一次');
  // 記下畫布每次寫字的時間，和成形那 0.9 秒的起訖比。
  await page.addInitScript(() => {
    const w = window as unknown as { wrote: number[] };
    w.wrote = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...a) {
      w.wrote.push(performance.now());
      return fill.apply(this, a);
    };
  });
  await enter(page, 'ep2', 10, 0, 'board2');
  await page.getByRole('button', { name: '陪審團知道的案情' }).click();
  const form = () =>
    page.evaluate(() => {
      const m = performance.getEntriesByName('jury-sketch-form')[0];
      const w = (window as unknown as { wrote: number[] }).wrote;
      return m && { half: w.some((x) => x > m.startTime && x < m.startTime + m.duration / 2) };
    });
  await expect.poll(form, { timeout: 15_000 }).toEqual({ half: true });
});
