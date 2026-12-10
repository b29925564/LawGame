import type { Page } from '@playwright/test';

/**
 * 有底圖的字幕模式（ReportPlate.tsx）：一句一句按「繼續」，最後一句才出現收尾那顆鈕。
 * 沒有底圖的頁面，收尾的鈕一開始就在。
 */
export async function throughSubs(page: Page, name: RegExp) {
  const done = page.getByRole('button', { name });
  const plate = page.locator('main.plated[data-report]');
  // 「繼續」和最後的「坐下／回到桌面」是同一顆 button.next，只是字換了。只按寫著「繼續」的那顆，
  // 不然 React 剛把字換成「坐下」時按下去，就直接坐下了，後面再找「坐下」永遠找不到（#510 #516 #523）。
  const next = plate.locator('.sub-actions > button.next', { hasText: /^(繼續|Continue)$/ });
  // 一句可能要按兩下（第一下只是把打字跑完），CI 忙的時候打字慢：不數次數，看時間。
  const until = Date.now() + 60_000;
  let clicked = false;
  while (Date.now() < until) {
    if (await done.isVisible().catch(() => false)) return done.click();
    // 仍可能在換字的那一瞬間按到：字幕板已經收掉，就是已經按到「坐下」了。
    if (clicked && !(await plate.count())) return;
    if (await next.isVisible().catch(() => false)) {
      await next.click({ timeout: 2000 }).catch(() => {});
      clicked = true;
    } else await page.waitForTimeout(150);
  }
  await done.click({ timeout: 5000 });
}

/** 回報頁回到桌面（委託回報有底圖時逐句演）。 */
export const backToDesk = (page: Page) => throughSubs(page, /^(回到桌面|Back to desk)$/);

/** 談判開場「坐下」（開場有底圖時逐句演）。 */
export const sitDown = (page: Page) => throughSubs(page, /^(坐下|Sit down)$/);
