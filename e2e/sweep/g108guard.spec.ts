/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from '../desk';
import { resume } from '../seed';

/**
 * v102 第二道關卡的擋件：連點「開始交互詰問」跳過整場、鎖定之後同一點變成「出示論點」、
 * 點開的陪審團面板蓋住第一個問題。
 */
const save = JSON.parse(
  readFileSync(new URL('../fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: { scene: number } };

async function toLast(page: Page) {
  await page.addInitScript(
    (s) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', s);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: save.ep1 }),
  );
  await page.goto('/');
  await resume(page);
  await enterCourt(page);
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  for (let i = 0; i < 20 && !(await cross.isVisible()); i++) {
    await page.locator('button.primary.wide:not(.locked)').first().click();
    const pass = page.getByRole('button', { name: '不異議' });
    await pass.waitFor({ timeout: 3000 }).catch(() => {});
    if (await pass.isVisible()) await pass.click();
  }
  await expect(cross).toBeEnabled();
  return cross;
}
const questions = (page: Page) => page.locator('article.claim .steps > li').first();

test('在「開始交互詰問」的位置連點，不會跳過整場詰問', async ({ page }) => {
  test.setTimeout(90_000);
  const b = (await (await toLast(page)).boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  for (let i = 0; i < 7; i++) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(300);
  }
  await expect(questions(page)).toBeVisible();
  await expect(page.locator('.recess-stats')).toHaveCount(0);
});

test('「詰問完畢」：還有證詞沒對質先問一聲，同一個位置再按是繼續', async ({ page }) => {
  test.setTimeout(90_000);
  await (await toLast(page)).click();
  const foot = page.locator('.finish > button');
  const at = (await foot.boundingBox())!;
  await foot.click();
  const sure = page.getByRole('button', { name: '確定結束詰問' });
  await expect(sure).toBeInViewport({ ratio: 1 });
  await expect(foot).toHaveText('繼續詰問');
  expect(await foot.boundingBox()).toEqual(at);
  await foot.click();
  await expect(sure).toHaveCount(0);
  await expect(questions(page)).toBeVisible();
  await foot.click();
  await sure.click();
  await expect(page.locator('.recess-stats')).toBeVisible();
});

test('鎖定之後同一點補上來的「出示」：手沒動的第一下不算，停一秒再按才算', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', '滑鼠連按');
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await (await toLast(page)).click();
  const steps = page.locator('article.claim .steps > li');
  const pick = steps.nth(2).locator('.pick').first();
  await steps.nth(0).locator('button').first().click();
  await expect(steps.nth(0)).toHaveClass('done');
  // 問第二題，再按第二題原來那一點：出示的卡片補上來了。
  const b = (await steps.nth(1).locator('button').boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height - 6];
  await page.mouse.click(x, y);
  await expect(steps.nth(1)).toHaveClass('done');
  const p = (await pick.boundingBox())!;
  expect(y).toBeGreaterThan(p.y);
  expect(y).toBeLessThan(p.y + p.height);
  // 等前一題的問答寫完，筆錄不再變長。
  const said = () =>
    page
      .locator('.record')
      .first()
      .evaluate((e) => e.textContent ?? '');
  let before = '';
  await expect(async () => {
    before = await said();
    await page.waitForTimeout(1200);
    expect(await said()).toBe(before);
  }).toPass({ timeout: 30_000 });
  await page.mouse.click(x, y);
  await page.waitForTimeout(1200);
  expect(await said()).toBe(before);
  await page.mouse.click(x, y);
  await expect.poll(said, { timeout: 15_000 }).not.toBe(before);
});

for (const [w, h] of [
  [320, 568],
  [390, 844],
  [412, 839],
])
  test(`g108 出示 ${w} 捲動之後，碰巧落在上一下的位置，第一下就算`, async ({ page }, info) => {
    test.skip(false, '觸控捲動');
    test.skip(info.project.name !== 'mobile');
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await (await toLast(page)).tap();
    const steps = page.locator('article.claim .steps > li');
    await steps.nth(0).locator('button').first().tap();
    await expect(steps.nth(0)).toHaveClass('done');
    const setup = steps.nth(1).locator('button');
    await setup.scrollIntoViewIfNeeded();
    // 320 寬時「鋪陳」會自己捲到「鎖定」那一點：一秒內再按不算（防連點，Issue #594），所以等過一秒。
    await page.waitForTimeout(1200);
    const b = (await setup.boundingBox())!;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await page.touchscreen.tap(x, y);
    await expect(steps.nth(1)).toHaveClass('done');
    await expect(page.locator('.finish > .locked')).toHaveCount(0);
    await page.waitForTimeout(1200);
    // 手指捲到「出示」停在剛才那一點。
    const pick = steps.nth(2).locator('.pick').nth(1);
    const cdp = await page.context().newCDPSession(page);
    for (let i = 0; i < 4; i++) {
      const p = (await pick.boundingBox())!;
      const off = p.y + p.height / 2 - y;
      if (Math.abs(off) < p.height / 4) break;
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }],
        });
      await touch('touchStart');
      for (let k = 1; k <= 10; k++) await touch('touchMove', (-off * k) / 10);
      await page.waitForTimeout(150);
      await touch('touchEnd');
      await page.waitForTimeout(200);
    }
    const p = (await pick.boundingBox())!;
    expect(y).toBeGreaterThan(p.y);
    expect(y).toBeLessThan(p.y + p.height);
    const said = () =>
      page
        .locator('.record')
        .first()
        .evaluate((e) => e.textContent ?? '');
    const before = await said();
    await page.touchscreen.tap(x, y);
    await expect.poll(said, { timeout: 5_000 }).not.toBe(before);
  });

test('手機：陪審團面板點外面就收起，進交互詰問也收起，不蓋住問題', async ({ page }, info) => {
  test.skip(false, '手機版面');
  test.setTimeout(90_000);
  const cross = await toLast(page);
  await page.locator('.jb-strip').click();
  await expect(page.locator('.jurybox.popped')).toBeVisible();
  await cross.click();
  await expect(page.locator('.jurybox.popped')).toHaveCount(0);
  await page.locator('.jb-strip').click();
  await expect(page.locator('.jurybox.popped')).toBeVisible();
  // 面板蓋在鏡頭上（Issue #739）：點外面＝點留在下面的法官耐心。
  await page.locator('.patience').click();
  await expect(page.locator('.jurybox.popped')).toHaveCount(0);
  await expect(questions(page).locator('button').first()).toBeInViewport();
});
