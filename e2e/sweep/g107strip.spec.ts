import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from '../desk';
import { resume } from '../seed';

/**
 * 陪審團刻痕條（Issue #731、#739）：手機收合時條上寫「陪審團」；打贏一句，被說動的人的臉在那一格露一下、
 * 刻度那幾格亮著；手機展開時蓋在鏡頭上，法官耐心和證詞分頁留著、下面的東西不動。
 */
const save = JSON.parse(
  readFileSync(new URL('../fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

async function toCross(page: Page) {
  await page.addInitScript(
    (s) => {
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
  for (let i = 0; i < 12 && !(await cross.isVisible()); i++) {
    await page.locator('button.primary.wide:not(.locked)').first().click();
    const pass = page.getByRole('button', { name: '不異議' });
    await pass.waitFor({ timeout: 3000 }).catch(() => {});
    if (await pass.isVisible()) await pass.click();
  }
  await cross.click();
  await expect(page.locator('article.claim')).toBeVisible();
}

const shot = (page: Page, n: string) =>
  process.env.SHOTS
    ? page.screenshot({ path: `${process.env.SHOTS}/strip-${n}.png` })
    : Promise.resolve();

for (const [w, h] of [
  [390, 844],
  [320, 568],
  [430, 932],
  [844, 390],
  [1440, 900],
] as const)
  test(`打贏一句：被說動的人在刻痕條那一格露臉（${w}）`, async ({ page }, info) => {
    test.skip(info.project.name !== (w < 1024 ? 'mobile' : 'desktop'), '自己設視窗，只跑一次');
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await toCross(page);
    const strip = page.locator('.jb-strip');
    const before = (await strip.boundingBox())!;
    expect(before.height).toBeGreaterThanOrEqual(44);
    if (w < 1024) await expect(strip.locator('.jb-cap')).toBeVisible();
    await shot(page, `${w}-1`);

    if (w < 1024) {
      const at = async (q: string) => (await page.locator(q).first().boundingBox())!;
      const pat = await at('.patience');
      const body = await at('.shell-body');
      const tabs = await at('.shell-tabs > nav');
      await strip.click();
      const box = page.locator('.jurybox.popped');
      for (const numbers of [false, true]) {
        if (numbers) await box.getByRole('checkbox').check();
        const b = (await box.boundingBox())!;
        // 直向在法官耐心上面，橫向在它左邊。
        if (w < h) expect(b.y + b.height).toBeLessThanOrEqual(pat.y + 1);
        else expect(b.x + b.width).toBeLessThanOrEqual(Math.min(pat.x, tabs.x, body.x) + 1);
        expect((await at('.shell-body')).y).toBeCloseTo(body.y, 0);
        expect((await at('.shell-tabs > nav')).y).toBeCloseTo(tabs.y, 0);
        // 選單鈕留著。
        const menu = await at('.menu-toggle');
        if (w < h) expect(b.y).toBeGreaterThanOrEqual(menu.y + menu.height);
        // 借據和筆錄那一排：整排留著，不然就整排蓋住。
        const iou = await at('.iou-chips');
        if (w < h) expect(b.y <= iou.y + 1 || b.y >= iou.y + iou.height).toBe(true);
        // 十二個人一次看完，不用捲（最窄的手機打開數值時才要）。
        if (!numbers || w > 320)
          expect(await box.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
        await shot(page, `${w}-open${numbers ? '-n' : ''}`);
      }
      await box.getByRole('checkbox').uncheck();
      await box.getByRole('button', { name: /陪審團/ }).click();
    }

    const claim = page.locator('article.claim');
    // 用鍵盤按：游標停在同一點、一秒內的第二下本來就不算（Issue #594）。
    for (const q of [/「所有」是指所有/, /智慧手錶會同步手機的通知/, /出示 論點 A/])
      await claim.getByRole('button', { name: q }).press('Enter');
    const peek = strip.locator('.jb-peek');
    await expect(peek.locator('.jf-face').first()).toBeVisible();
    await page.waitForTimeout(350);
    await shot(page, `${w}-2`);
    // 就在那一格裡，不變高、不蓋別的東西。
    expect((await strip.boundingBox())!.height).toBeCloseTo(before.height, 0);
    await expect(peek).toHaveCount(0, { timeout: 6000 });
    expect(await strip.locator('.jb-seg[data-swayed]').count()).toBeGreaterThan(0);
    await shot(page, `${w}-3`);
  });
