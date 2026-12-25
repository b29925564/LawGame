import { expect, test } from '@playwright/test';
import { deskState, resume, seed } from './seed';

/** 放大檢視在小螢幕上整張看得到、「關閉」不斷行；說明框不蓋聲請狀（Issue 816、823）。 */
async function court(page: import('@playwright/test').Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/');
  await seed(
    page,
    {
      episode: 'ep1',
      scene: 7,
      cards: ['watch-photo', 'office-print', 'ethan-ride'],
      scenes: { investigate: deskState({ confirmed: ['q1'], found: [] }) },
    },
    { lang: 'zh-TW' },
  );
  await page.reload();
  await resume(page);
}

for (const [w, h] of [
  [844, 390],
  [320, 640],
] as const)
  test(`放大照片 ${w}×${h}：整張看得到，紀錄列在框裡，「關閉」一行`, async ({ page }) => {
    await court(page, w, h);
    await page
      .getByRole('button', { name: /^法院系統/ })
      .first()
      .click();
    const drawer = page.getByRole('button', { name: /^證據 \d/ });
    if (await drawer.isVisible()) await drawer.click();
    const card = page.locator('.card.mini').filter({ hasText: '驗屍照片' }).first();
    await card.locator('.mini-btn').click();
    await card.getByRole('button', { name: '放大', exact: true }).click();
    const zoom = page.locator('dialog.zoom');
    await expect(zoom).toBeVisible();
    await page.waitForTimeout(500);
    if (process.env.SHOT) await page.screenshot({ path: `/tmp/zm-${w}.png` });
    const after = (await zoom.locator('.photolog-print').boundingBox())!;
    // 橫放：整張照片一眼看完，至少佔畫面六成高。
    expect(after.y + after.height).toBeLessThanOrEqual(h);
    if (w > h) expect(after.height).toBeGreaterThan(h * 0.6);
    const strip = (await zoom.locator('.photolog-strip').boundingBox())!;
    expect(strip.y + strip.height).toBeLessThanOrEqual(h);
    const lines = await zoom
      .getByRole('button', { name: '關閉' })
      .evaluate((b) => new Set([...b.getClientRects()].map((r) => Math.round(r.y))).size);
    expect(lines).toBe(1);
    expect((await zoom.getByRole('button', { name: '關閉' }).boundingBox())!.height).toBeLessThan(
      48,
    );
  });

test('法院系統：游標停在卡片上，不浮出蓋住聲請狀的說明', async ({ page }) => {
  await court(page, 1440, 900);
  await page
    .getByRole('button', { name: /^法院系統/ })
    .first()
    .click();
  await page.locator('.card.mini').first().hover();
  await page.waitForTimeout(300);
  await expect(page.locator('.mini-full')).toHaveCount(0);
  await page
    .getByRole('button', { name: /^證據板/ })
    .first()
    .click();
});
