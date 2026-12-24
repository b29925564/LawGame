import { expect, test, type Page } from '@playwright/test';
import { resume, seed } from './seed';

/** v102 設計審查開的兩項（#690、#691）：桌面上的下一步不用自己找。 */
async function desk(page: Page, scene: number, cards: string[] = []) {
  await page.goto('/');
  await seed(
    page,
    { episode: 'ep1', scene, cards },
    { settings: { voAuto: false }, clear: true, items: { 'rd.dev.intro': '0' } },
  );
  await page.reload();
  await resume(page);
  const root = page.locator('.shell');
  await expect(async () => {
    const skip = page.locator('.vo-hit, .place-beat, .sub-actions button.primary');
    if (!(await root.isVisible())) await skip.first().click({ timeout: 500 });
    await expect(root).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 30_000 });
}

for (const [width, height] of [
  [1366, 768],
  [1440, 900],
  [1920, 1080],
])
  test(`證據板放好兩張卡，關係和「連起來」就在畫面裡（${width}×${height}）`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop');
    await page.setViewportSize({ width, height });
    await desk(page, 7, ['watch-listed', 'heart-rate', 'chat-audit', 'watch-photo']);
    await page.getByRole('button', { name: /^證據板/ }).click();
    for (const name of ['財物清單：智慧手錶', '沃斯手錶的心率紀錄'])
      await page.locator('section.links button').filter({ hasText: name }).first().click();
    const inside = (selector: string) =>
      page.evaluate((s) => {
        const e = [...document.querySelectorAll(s)].at(-1)!.getBoundingClientRect();
        const box = document.querySelector('.shell-body')!.getBoundingClientRect();
        // 下緣 24 是淡出區。
        return e.top >= box.top && e.bottom <= box.bottom - 20;
      }, selector);
    await expect.poll(() => inside('.bench-foot button')).toBe(true);
    await expect.poll(() => inside('.bench-ops button')).toBe(true);
  });

test('第三幕沒有郵件：桌面一打開是有新文件的卷宗', async ({ page }) => {
  await desk(page, 10);
  await expect(page.locator('.shell-tabs .apps [aria-current="true"]')).toContainText('卷宗');
});
