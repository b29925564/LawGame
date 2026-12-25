import { expect, test } from '@playwright/test';
import { sitDown } from './desk';
import { deskState, resume, seed } from './seed';

/** 按下去之後，回應要在眼前（Issue 737，v105 第一次玩的報告）。 */
for (const [w, h] of [
  [1440, 900],
  [1920, 1080],
] as const)
  test(`協商 ${w}×${h}：按「離席」，確認鈕接在它正上方`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await seed(page, { episode: 'ep1', scene: 12, cards: ['arg-a', 'arg-b'] }, { lang: 'zh-TW' });
    await page.reload();
    await resume(page);
    await sitDown(page);
    const leave = page.getByRole('button', { name: '離席', exact: true });
    await leave.click();
    const go = page.getByRole('button', { name: '離席，上法庭' });
    await expect(go).toBeInViewport();
    const a = (await go.boundingBox())!;
    const b = (await leave.boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    expect(b.y - (a.y + a.height)).toBeLessThan(60);
    if (process.env.SHOT) await page.screenshot({ path: `/tmp/lv-${w}.png` });
  });

test('卷宗：圈完第一句，下面的句子不往上跳', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await seed(
    page,
    {
      episode: 'ep1',
      scene: 7,
      cards: [],
      scenes: { investigate: deskState({ confirmed: [], found: [] }) },
    },
    { lang: 'zh-TW' },
  );
  await page.reload();
  await resume(page);
  await page.locator('.shell-tabs').getByRole('button', { name: /^卷宗/ }).click();
  await page.getByRole('button', { name: /逮捕報告/ }).click();
  const teach = page.locator('.desk-teach');
  await expect(teach).toBeVisible();
  const lines = page.locator('.doc button[aria-pressed]');
  const last = lines.last();
  const before = (await last.boundingBox())!.y;
  // 圈到真的抄成卡片的那一句為止：教學是那時候算做過的。
  const n = await lines.count();
  for (let i = 0; i < n && !(await page.locator('.doc [data-made]').count()); i++)
    await lines.nth(i).click();
  await expect(page.locator('.doc [data-made]')).toHaveCount(1);
  await expect(teach).toBeVisible();
  expect(Math.abs((await last.boundingBox())!.y - before)).toBeLessThan(30);
  // 離開這一頁再回來，教過的就收掉。
  await page.locator('.shell-tabs').getByRole('button', { name: /^郵件/ }).click();
  await page.locator('.shell-tabs').getByRole('button', { name: /^卷宗/ }).click();
  await expect(page.locator('.doc, .list')).toBeVisible();
  await expect(teach).toHaveCount(0);
});
