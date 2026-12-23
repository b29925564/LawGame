/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

/**
 * 標題畫面與片頭的聲音。CI 的 Chromium 不會解 AAC，所以解碼換成一段等長的無聲，
 * 只驗什麼時候、從第幾秒開始放、什麼時候停；音檔本身的內容在混音時檢查。
 */
declare global {
  interface Window {
    heard: { at: number; secs: number; stopped: boolean }[];
  }
}
const listen = (page: Page) =>
  page.addInitScript(() => {
    window.heard = [];
    AudioContext.prototype.decodeAudioData = function () {
      return Promise.resolve(this.createBuffer(1, 39.6 * 8000, 8000));
    };
    const { start, stop } = AudioBufferSourceNode.prototype;
    const log = new WeakMap<AudioBufferSourceNode, { stopped: boolean }>();
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0) {
      const h = { at: offset, secs: this.buffer?.duration ?? 0, stopped: false };
      if (h.secs > 30 && !this.loop) window.heard.push(h);
      log.set(this, h);
      start.call(this, when, offset);
    };
    AudioBufferSourceNode.prototype.stop = function (when = 0) {
      const h = log.get(this);
      if (h) h.stopped = true;
      stop.call(this, when);
    };
  });
const audioRequests = (page: Page) => {
  const urls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('.m4a')) urls.push(r.url());
  });
  return urls;
};

test('標題畫面：玩家碰過才下載聲音，之後有環境音', async ({ page }) => {
  const urls = audioRequests(page);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(urls).toEqual([]);
  await page.locator('.title-screen h1').click();
  await expect.poll(() => urls.filter((u) => u.includes('amb_title')).length).toBe(1);
});

test('第一下就按新遊戲：不下載標題的環境音', async ({ page }) => {
  const urls = audioRequests(page);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: '新遊戲' }).click();
  await page.locator('.title-screen').waitFor({ state: 'detached' });
  await page.waitForTimeout(800);
  expect(urls.filter((u) => u.includes('amb_title'))).toEqual([]);
});

/** 讀檔進片頭。時鐘停住，只靠快轉走。 */
async function intro(page: Page, seen = false) {
  await listen(page);
  await page.clock.install({ time: 1_800_000_000_000 });
  await page.clock.pauseAt(1_800_000_001_000);
  await page.goto('/');
  await page.evaluate((seen) => {
    localStorage.setItem('rd.dev.intro', '1');
    localStorage.setItem(
      'lawgame-settings',
      JSON.stringify({ state: { introSeen: seen ? { ep1: true } : {} }, version: 1 }),
    );
    const progress = {
      episode: 'ep1',
      scene: 1,
      step: 0,
      choices: {},
      cards: [],
      flags: [],
      ethics: [],
      scenes: {},
    };
    localStorage.setItem(
      'lawgame-ep-auto',
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
    );
  }, seen);
  await page.reload();
  await page.getByRole('button', { name: /^繼續/ }).first().click();
  await page.locator('.ti-paper svg').waitFor();
  await expect.poll(() => heard(page)).toMatchObject([{ at: 0, stopped: false }]);
}
const heard = (page: Page) => page.evaluate(() => window.heard);

test('片頭：音軌從 0 秒開始，選單打開就停，關掉從同一個時間點接著放', async ({ page }, info) => {
  const urls = audioRequests(page);
  await intro(page);
  const want = info.project.name === 'desktop' ? 'intro_desktop' : 'intro_phone';
  expect(
    new Set(urls.filter((u) => /intro_/.test(u)).map((u) => /intro_[a-z]+/.exec(u)![0])),
  ).toEqual(new Set([want]));
  await page.clock.runFor(3000);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await heard(page))[0].stopped).toBe(true);
  await page.clock.runFor(5000);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await heard(page)).length).toBe(2);
  const [, again] = await heard(page);
  expect(again.stopped).toBe(false);
  expect(Math.abs(again.at - 3)).toBeLessThan(0.1);
});

test('片頭：跳過就淡掉', async ({ page }) => {
  await intro(page, true);
  await page.getByRole('button', { name: '跳過' }).click();
  await page.locator('.title-intro').waitFor({ state: 'detached' });
  expect((await heard(page)).at(-1)!.stopped).toBe(true);
});

test('片頭演到最後一格：聲音對著畫面，尾音不切', async ({ page }) => {
  await intro(page);
  for (const [shot, secs] of [
    ['blind', 10],
    ['court', 7],
    ['witness', 6],
    ['lucas', 6],
    ['mark', 5],
  ] as const) {
    await page.clock.runFor(secs * 1000);
    await expect(page.locator('.title-intro')).toHaveAttribute('data-shot', shot);
  }
  // 時鐘是快轉的，聲音每換一個鏡頭就重新對一次。
  await expect.poll(async () => Math.abs((await heard(page)).at(-1)!.at - 34)).toBeLessThan(0.1);
  await page.clock.runFor(4000);
  await page.locator('.title-intro').waitFor({ state: 'detached' });
  expect((await heard(page)).at(-1)!.stopped).toBe(false);
});
