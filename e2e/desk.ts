import type { Page } from '@playwright/test';

/**
 * 回報頁回到桌面。委託回報有底圖時是字幕模式（ReportPlate.tsx）：一句一句按「繼續」，最後一句才有「回到桌面」。
 * 沒有底圖的回報、法院系統的回報，「回到桌面」一開始就在。
 */
export async function backToDesk(page: Page) {
  const back = page.getByRole('button', { name: /^(回到桌面|Back to desk)$/ });
  const next = page.locator('main.plated[data-report] .sub-actions > button.next');
  for (let i = 0; i < 40; i++) {
    if (await back.isVisible().catch(() => false)) return back.click();
    if (await next.isVisible().catch(() => false)) await next.click();
    else await page.waitForTimeout(150);
  }
  await back.click();
}
