import { expect, test } from '@playwright/test';
import { deskState, resume, seed } from './seed';

/** 調查桌面坐落在盧卡斯的辦公室裡，前一幕的信留著（Issue 735）。 */
const played = {
  investigate: deskState({
    confirmed: ['q1'],
    found: [],
    mail: ['mail-morrow', 'mail-blood', 'mail-devon'],
    openMail: ['mail-morrow'],
  }),
};

for (const act of [2, 3] as const)
  test(`第 ${act} 幕的郵件頁：後面是辦公室，信一進來就攤開`, async ({ page, isMobile }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await seed(
      page,
      { episode: 'ep1', scene: act === 2 ? 7 : 10, cards: ['ethan-ride'], scenes: played },
      { lang: 'zh-TW' },
    );
    await page.reload();
    await resume(page);
    const tabs = page.locator('.shell-tabs');
    await tabs.getByRole('button', { name: /^郵件/ }).click();
    const room = page.locator('.desk-room img');
    await expect(room).toBeVisible();
    expect(await room.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    const list = page.locator('.mail-app .row-item');
    await expect(list).toHaveCount(3);
    const letter = page.locator('.doc h2');
    if (isMobile) {
      await expect(letter).toHaveCount(0);
      await list.last().click();
      await expect(letter).toHaveText('我把你可能還沒看的東西列一下');
      return;
    }
    // 第二幕攤開第一封未讀、第三幕攤開最新一封；攤開不算讀過，點了才算。
    await expect(letter).toHaveText(act === 2 ? '補充開示：血跡報告' : /我把你/);
    await expect(page.locator('.row-item.unread')).toHaveCount(act === 2 ? 2 : 0);
    if (act === 2) {
      await list.nth(1).click();
      await expect(page.locator('.row-item.unread')).toHaveCount(1);
    }
    // 卡少的時候，證據欄不是一整條到底。
    const side = (await page.locator('.sheet.side').boundingBox())!;
    expect(side.height).toBeLessThan(500);
  });
