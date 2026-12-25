import { expect, test } from '@playwright/test';
import { deskState, resume, seed } from './seed';

test('時間線：有時間的卡自己照先後就位，舊存檔排過的順序不影響（Issue 736）', async ({ page }) => {
  await page.goto('/');
  await seed(
    page,
    {
      episode: 'ep1',
      scene: 7,
      cards: ['ride-receipt', 'heart-rate', 'ethan-accused'],
      scenes: {
        investigate: deskState({
          marked: ['access-partial', 'sophie-home', 'car-statement'],
          // 舊版手動排的，而且排錯。
          timeline: ['access-partial', 'ride-receipt'],
        }),
      },
    },
    { lang: 'zh' },
  );
  await page.reload();
  await resume(page);
  const beat = page.locator('.place-beat');
  await page.waitForTimeout(300);
  if (await beat.count()) await beat.click();
  await page
    .getByRole('button', { name: /^證據板/ })
    .first()
    .click();
  await page.locator('.timeline-entry').click();
  const panel = page.locator('.timeline-panel');
  await expect(panel.locator('time')).toHaveText([
    '週五 16:30',
    '週五 19:02',
    '週五 22:24',
    '週五 22:34',
    '週五 22:47',
    '週五 23:01',
    '週日 14:20',
  ]);
  await expect(panel.locator('.gap-mark')).toContainText('3 分鐘');
  const mark = await panel.locator('.gap-mark').boundingBox();
  const row = await panel.locator('.timeline').boundingBox();
  expect(mark!.x + mark!.width, '間距那條線拉到右緣').toBeCloseTo(row!.x + row!.width, 0);
  // 心率和門禁那條線是論點 B 的答案：還沒確認就不能先亮。
  await expect(panel.locator('li.sync, .sync-link')).toHaveCount(0);
  // 拿來讀的一頁：沒有要放、要排的東西。
  await expect(panel.getByRole('button')).toHaveCount(0);
});
