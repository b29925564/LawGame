import type { Page } from '@playwright/test';

/**
 * 有底圖的字幕模式（ReportPlate.tsx）：一句一句按「繼續」，最後一句才出現收尾那顆鈕。
 * 沒有底圖的頁面，收尾的鈕一開始就在。
 */
export async function throughSubs(page: Page, name: RegExp, already?: RegExp) {
  const done = page.getByRole('button', { name });
  const there = already ? page.getByRole('button', { name: already }).first() : null;
  const next = page.locator('main.plated[data-report] .sub-actions > button.next');
  for (let i = 0; i < 40; i++) {
    if (await done.isVisible().catch(() => false)) return done.click();
    // 沒有開場（已經在那個畫面上）：什麼都不用按。
    if (there && (await there.isVisible().catch(() => false))) return;
    if (await next.isVisible().catch(() => false)) await next.click();
    else await page.waitForTimeout(150);
  }
  await done.click();
}

/** 回報頁回到桌面（委託回報有底圖時逐句演）。 */
export const backToDesk = (page: Page) => throughSubs(page, /^(回到桌面|Back to desk)$/);

/** 談判開場「坐下」（開場有底圖時逐句演）。 */
export const sitDown = (page: Page) =>
  throughSubs(page, /^(坐下|Sit down)$/, /^(攤牌|對方開的條件|Lay it out|Their terms)$/);

/** 錄取開場「開始錄取」（桌機的開場有底圖，逐句演）。 */
export const startDepo = (page: Page) => throughSubs(page, /^(開始錄取|Begin deposition)$/);
