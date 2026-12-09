import type { Page } from '@playwright/test';

/**
 * 有底圖的字幕模式（ReportPlate.tsx）：一句一句按「繼續」，最後一句才出現收尾那顆鈕。
 * 沒有底圖的頁面，收尾的鈕一開始就在。
 */
export async function throughSubs(page: Page, name: RegExp) {
  const done = page.getByRole('button', { name });
  const next = page.locator('main.plated[data-report] .sub-actions > button.next');
  for (let i = 0; i < 40; i++) {
    if (await done.isVisible().catch(() => false)) return done.click();
    if (await next.isVisible().catch(() => false)) await next.click();
    else await page.waitForTimeout(150);
  }
  await done.click();
}

/** 回報頁回到桌面（委託回報有底圖時逐句演）。 */
export const backToDesk = (page: Page) => throughSubs(page, /^(回到桌面|Back to desk)$/);

/** 談判開場「坐下」（開場有底圖時逐句演）。 */
export const sitDown = (page: Page) => throughSubs(page, /^(坐下|Sit down)$/);
