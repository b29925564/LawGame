import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// 片頭 40 秒預設會播（title-intro.spec.ts 測）；這裡關掉片頭。
test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('rd.dev.intro', '0')));

/** 在頁面載入前塞一個自動存檔。 */
const seed = (page: Page, file: object) =>
  page.addInitScript(
    (raw) => localStorage.setItem('lawgame-ep-auto', raw),
    JSON.stringify({ version: 5, savedAt: 1, label: '第 1 集・測試', ...file }),
  );
const base = { episode: 'ep1', scene: 0, step: 0, choices: {}, cards: [], flags: [], ethics: [] };

test('壞掉的自動存檔：標題照常顯示，不出現「繼續」，但說一聲讀不出來', async ({ page }) => {
  await seed(page, { progress: { ...base, cards: null, choices: null, scenes: {} } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '新遊戲' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^繼續（/ })).toHaveCount(0);
  // 但要說一聲，讀檔清單上那一格寫「讀不出來」，不是「空」（Issue #364）。
  await expect(
    page.getByRole('status').filter({ hasText: '自動存檔讀不出來，沒辦法從上次的地方繼續。' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '讀取存檔', exact: true }).click();
  const slot = page.getByRole('button', { name: '讀取自動存檔', exact: true });
  await expect(slot).toBeDisabled();
  await expect(slot).toContainText('讀不出來');
  await expect(page.getByRole('button', { name: '讀取存檔 1', exact: true })).toContainText('空');
});

test('讀進來的進度讓畫面出錯時回到標題，不白屏，存檔還在', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // 欄位的型別都對，但認罪協商那一場的對話全是 null：讀檔只檢查到欄位這一層，畫面一畫就丟錯。
  // （狀態是空物件的存檔，現在讀檔時會補成起始狀態，不再出錯。）
  await seed(page, {
    sceneId: 'plea-morrow',
    progress: { ...base, scenes: { 'plea-morrow': { log: Array(20).fill(null) } } },
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^繼續（/ }).click();
  // 標題說一行為什麼回來（Issue #364）。先等這一行：按下去之後標題會多留一下（遊戲本體延遲載入），
  // 只看標題還在的話，會在出錯之前就往下走（#652）。
  await expect(
    page.getByRole('status').filter({ hasText: '剛才的畫面出了錯，已回到標題' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '新遊戲' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^繼續（/ })).toBeVisible();
  expect(errors.length).toBeGreaterThan(0);
});

// 法庭那一場的進度（場景程式延遲載入，Issue #388）。
const court = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

test('場景程式下載失敗：回標題說是載入失敗；網路恢復後重新載入、按「繼續」就進得去', async ({
  page,
}) => {
  await page.addInitScript(
    (raw) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('lawgame-ep-auto', raw);
    },
    JSON.stringify({ version: 5, savedAt: 1, label: '第 1 集・測試', progress: court.ep1 }),
  );
  const chunk = /\/assets\/scenes-[^/]+\.js$/;
  // 等一秒才失敗：等待畫面已經出來了，錯誤還是要送得到標題（Issue #660）。
  await page.route(chunk, async (route) => {
    await new Promise((done) => setTimeout(done, 1000));
    await route.abort();
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^繼續（/ }).click();
  await expect(
    page.getByRole('status').filter({ hasText: '畫面沒能載入，已回到標題。請確認網路連線' }),
  ).toBeVisible();
  // 等手上那幾個延遲失敗跑完再往下：背景預載會再下載一次，只用 unroute 的話，
  // 那一個請求先被放行，一秒後的 abort() 就丟「Route is already handled」。
  await page.unrouteAll({ behavior: 'wait' });
  // 等新的一頁載好：舊頁的標題也有「繼續」，沒等的話會點到馬上要消失的那一顆。
  const loaded = page.waitForEvent('load');
  await page.getByRole('button', { name: '重新載入' }).click();
  await loaded;
  // 重新載入後說明不再出現，存檔還在。
  await expect(page.getByRole('button', { name: /^繼續（/ })).toBeVisible();
  await expect(page.getByText('畫面沒能載入')).toHaveCount(0);
  await page.getByRole('button', { name: /^繼續（/ }).click();
  await expect(page.getByRole('button', { name: '新遊戲' })).toHaveCount(0);
  await expect(
    page
      .getByRole('button', { name: /^(開庭|傳喚證人)$/ })
      .or(page.locator('.court-cam'))
      .first(),
  ).toBeVisible();
});

test('壞掉的自動存檔在第一次被覆寫前另存備份（#363）', async ({ page }) => {
  await page.addInitScript(() => {
    // 只在第一次載入時塞壞檔，之後不再蓋回去。
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('lawgame-ep-auto', '{壞掉');
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: '新遊戲' }).click();
  // 只有第 1 集能選時「新遊戲」直接開始（#452）；第 2 集也列出來時才有清單。
  const ep1 = page.getByRole('button', { name: /^第 1 集/ });
  if (await ep1.isVisible()) await ep1.click();
  await page.getByRole('button', { name: '繼續' }).click();
  await page.getByRole('button', { name: '繼續' }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const keys = await page.evaluate(() => ({
    bad: localStorage.getItem('lawgame-ep-auto-bad'),
    auto: localStorage.getItem('lawgame-ep-auto'),
  }));
  expect(keys.bad).toBe('{壞掉');
  expect(JSON.parse(keys.auto!).progress.episode).toBe('ep1');
});
