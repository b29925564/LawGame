/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { resume, seed } from './seed';

/** 盧卡斯的頭像（絹印灰狐狸）：圖鋪滿 4:5 格子，不變形、不露邊。 */
test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('rd.dev.intro', '0')));

/**
 * 第二集惠特洛克的辦公室（週一 09:00）盧卡斯第一句「妳要我替卡爾德辯護。」。
 * 原本用第一集大廳 08:00、再來是看守所會見室；兩場都接上底圖（#447）以後是字幕＋立牌、沒有台詞欄頭像。
 * 第一集剩下沒有底圖的對白場景都在 #447 的排程裡，所以改用第二集、不在 #447 範圍內的場景；這場接上底圖時要再換一場。
 */
async function open(page: Page, lang: 'zh' | 'en') {
  await page.goto('/');
  await seed(page, { episode: 'ep2', scene: 2, step: 3 }, { lang });
  await page.reload();
  await resume(page);
  // 定場以後才有台詞。
  const face = page.locator('.speech .portrait.art img').last();
  for (let i = 0; i < 4 && !(await face.isVisible()); i++) {
    const go = page.locator('button.primary:visible').first();
    if (await go.count()) await go.click();
    await page.waitForTimeout(400);
  }
  await expect(face).toBeVisible();
  await expect(face).toHaveJSProperty('complete', true);
  return face;
}

for (const lang of ['zh', 'en'] as const)
  test(`盧卡斯剛出場的對白頭像：鋪滿格子、不變形（${lang}）`, async ({ page }) => {
    const face = await open(page, lang);
    const m = await face.evaluate((img: HTMLImageElement) => {
      const box = img.parentElement!.getBoundingClientRect();
      const r = img.getBoundingClientRect();
      return {
        edges: [r.left - box.left, r.top - box.top, box.right - r.right, box.bottom - r.bottom],
        shown: r.width / r.height,
        natural: img.naturalWidth / img.naturalHeight,
      };
    });
    for (const gap of m.edges) expect(Math.abs(gap)).toBeLessThan(0.5);
    expect(Math.abs(m.shown - m.natural)).toBeLessThan(0.02);
  });

/**
 * #447 過渡期（設計師 11-27）：沒有底圖的對白場景不放盧卡斯大立繪（攝影棚半身照站在灰底上、下半身被切掉，像沒做完）。
 * 寬螢幕也一樣；他的臉照舊在台詞欄裡。正式解法是場景光影補底圖＋立牌。
 */
for (const [w, h] of [
  [1360, 768],
  [1440, 900],
  [1920, 1080],
] as const)
  test(`沒有底圖的對白：不放盧卡斯大立繪，臉在台詞欄（${w}×${h}）`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '寬螢幕才可能有');
    await page.setViewportSize({ width: w, height: h });
    await open(page, 'zh');
    await expect(page.locator('.scene.dialogue')).toBeVisible();
    await expect(page.locator('.scene.dialogue.plated')).toHaveCount(0);
    await expect(page.locator('.scene.dialogue .portrait.art').first()).toBeVisible();
    await expect(page.locator('.lucas-stage')).toHaveCount(0);
  });
