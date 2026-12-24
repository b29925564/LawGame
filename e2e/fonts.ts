import type { Page } from '@playwright/test';

/**
 * 等目前畫面要用的字型都載完。
 * 不要寫 `page.evaluate(() => document.fonts.ready)`：那個 promise 沒有人留著，剛好又有字型開始載、
 * 瀏覽器又在清記憶體時會被回收，Playwright 就報「Execution context was destroyed」（#712，
 * CI 上跑 1200 次出現 3 次，原始訊息是 Promise was collected）。這裡改成每一格看一次狀態。
 */
export async function fontsReady(page: Page) {
  await page.waitForFunction(() => {
    // 先排版，畫面上新出現的字才會開始載。
    void document.documentElement.offsetHeight;
    return document.fonts.status === 'loaded';
  });
}
