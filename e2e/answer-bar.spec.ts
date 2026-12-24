/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { deskState, resume, seed } from './seed';

// 手機的答案列釘在底部：鍵盤焦點移到發現便條時不能被它蓋住（介面與操作待辦 2，設計師 #246 r9）。
const desk = deskState({ jobs: ['job-ride', 'job-sophie'], found: ['l-watch', 'l-called'] });
async function open(page: Page) {
  await page.goto('/');
  await seed(page, {
    episode: 'ep1',
    scene: 7,
    cards: ['watch-listed', 'heart-rate', 'chat-audit', 'watch-photo', 'access-partial'],
    scenes: { investigate: desk },
  });
  await page.reload();
  await resume(page);
  await page
    .getByRole('button', { name: /^證據板/ })
    .first()
    .click();
  const first = page.getByRole('button', { name: /^01 / });
  if (await first.isVisible()) await first.click();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(800);
}

test('手機：焦點移到發現便條，便條整張停在答案列上方', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const notes = page.locator('.found-list .found');
  await notes.first().focus();
  await page.waitForTimeout(400);
  const gap = await page.evaluate(() => {
    const bar = document.querySelector('.answer-bar')!.getBoundingClientRect();
    const on = document.activeElement!.getBoundingClientRect();
    return Math.round(bar.top - on.bottom);
  });
  expect(gap).toBeGreaterThanOrEqual(0);
  const pad = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollPaddingBottom,
  );
  expect(parseInt(pad)).toBeGreaterThan(40);
});
