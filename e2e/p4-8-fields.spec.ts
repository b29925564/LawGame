import { expect, test, type Page } from '@playwright/test';
import { answerTwist, startDepo } from './desk';
import { deskState, resume, seed } from './seed';

// #234 的三個欄位（劇本與內容 PR #234、content/slates/2026-10-09-p4-8-items.md）：
// 監獄來電畫面、證詞錄取錄影的出處、答辯庭當晚的地點場記。
async function load(page: Page, scene: number, desk?: Record<string, unknown>) {
  await page.goto('/');
  await seed(page, { episode: 'ep1', scene, scenes: desk ? { investigate: desk } : {} });
  await page.reload();
  await resume(page);
}

test('尾聲的監獄來電：全黑裡一支手機，台詞走字幕，通話時間走到 00:47 停住，暗掉再進片尾', async ({
  page,
}) => {
  await load(page, 45);
  // 硬切全黑：手機亮起來以前，畫面上沒有字幕也沒有按鈕。
  await expect(page.locator('main.call-screen')).toBeAttached();
  await expect(page.locator('main.call-screen > *')).toHaveCount(0);
  const screen = page.locator('main.call-screen');
  const phone = screen.getByRole('region', { name: '來電' });
  await expect(phone).toContainText('州立監獄');
  await expect(phone).toContainText('受刑人付費電話');
  // 還在響：沒有通話時間；接起來才開始走。
  await expect(phone).toContainText('來電');
  await expect(screen.locator('.call-dur')).toHaveCount(0);
  await expect(screen.locator('.call-slate')).toHaveText(/盧卡斯的公寓\s*23:52/);
  // 手機高約畫面六成，字幕在它下面，不疊在一起。
  const box = (await phone.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.height / view.height).toBeGreaterThan(0.5);
  expect(box.height / view.height).toBeLessThan(0.65);
  expect((await screen.locator('.sub-card').boundingBox())!.y).toBeGreaterThan(box.y + box.height);
  // 逐字稿收在「筆錄」裡；父親沒有臉，只寫名字（v101 第二道關卡：黑方塊看起來像圖沒載入）。
  await expect(screen.locator('.transcript')).toBeHidden();
  await expect(screen.locator('.call-phone img, .call-mug')).toHaveCount(0);
  const next = screen.getByRole('button', { name: '繼續', exact: true });
  await expect(next).not.toHaveClass(/primary/);
  // 一路按到最後一句：通話時間走到 00:47 停住。
  const over = screen.getByText('通話結束');
  for (let i = 0; i < 20 && !(await over.isVisible()); i++) await next.click();
  await expect(over).toBeVisible();
  await expect(screen.locator('.call-dur')).toHaveText('00:47');
  await screen.getByRole('button', { name: '筆錄' }).click();
  const father = screen
    .locator('.speech')
    .filter({ has: page.locator('.who', { hasText: '父親' }) });
  await expect(father.first()).toBeVisible();
  await expect(father.locator('.portrait')).toHaveCount(0);
  await screen.getByRole('button', { name: '收起筆錄' }).click();
  // 掛斷：手機暗掉，剩全黑，再進片尾。
  for (let i = 0; i < 5 && (await phone.isVisible()); i++) await next.click();
  await expect(page.locator('main.call-screen > *')).toHaveCount(0);
  await expect(page.locator('.act-title')).toHaveText('待續');
});

test('證詞錄取：錄影的出處小字寫 Bates 和時間碼', async ({ page }) => {
  await load(page, 11);
  await startDepo(page);
  const src = page.locator('.video-source');
  await expect(src).toHaveText(/證詞錄取錄影\s*WH-V-000412\s*00:47:12;08/);
  // 中文字不小於 14px。
  const px = await page
    .locator('.video-source')
    .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(px).toBeGreaterThanOrEqual(14);
});

test('我出庭答辯：左下一行場記，走廊、週二 19:00', async ({ page }) => {
  const desk = deskState({
    motions: {
      'm-chat': { basis: null, support: [], request: null, ruling: 'granted', twist: null },
    },
  });
  await load(page, 7, desk);
  await answerTwist(page, /^我出庭答辯。$/);
  // 走廊有底圖，逐句演：手機一句拆成兩張字幕，先看到前半句。
  await expect(page.locator('.sub-card')).toContainText('答辯庭只開了二十分鐘');
  await expect(page.locator('.place-slate')).toContainText('惠特洛克・海爾　走廊　週二 19:00');
  // 同一張走廊底圖，人換成海爾，不能還是惠特洛克。
  await expect(page.locator('.scene-plate')).toHaveAttribute('data-plate', 'corr-1900-hale');
  await expect(page.locator('.scene-plate [data-standee="hale"]')).toBeVisible();
  // 選「撤回傳票」沒有地點：沒有場記。
});
