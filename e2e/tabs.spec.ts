/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { resume } from './seed';
import { fontsReady } from './fonts';

// 分頁列放不下（第一道關卡 N2）：手機英文第 2 集審前，原本最右邊只露出「Dis」，看不出還有一格。
// 現在一列、不換行、不半露：放不下的收進「更多」。列上的順序不跟著選的那頁變（設計師 r8），
// 選了選單裡的一頁，「更多」那一格就寫那一頁的名字。
async function pretrial(page: Page, lang: 'zh' | 'en') {
  await page.goto('/');
  await page.evaluate((lang) => {
    localStorage.setItem(
      'lawgame-ep-auto',
      JSON.stringify({
        version: 5,
        savedAt: Date.now(),
        label: 'x',
        progress: {
          episode: 'ep2',
          scene: 10,
          step: 0,
          choices: {},
          cards: [],
          flags: [],
          ethics: [],
          scenes: {},
        },
      }),
    );
    if (lang === 'en') localStorage.setItem('lawgame-lang', 'en');
  }, lang);
  await page.reload();
  await resume(page);
  return page.getByRole('navigation', { name: /應用程式|Apps/ });
}

/** 列上每一格都整格在分頁列裡面。 */
const cut = (page: Page) =>
  page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('nav.apps')!;
    const n = nav.getBoundingClientRect();
    return [...nav.querySelectorAll<HTMLElement>(':scope > button:not(.measure)')]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return r.left < n.left - 1 || r.right > n.right + 1;
      })
      .map((b) => b.innerText);
  });

for (const [lang, width] of [
  ['en', 412],
  ['zh', 360],
] as const)
  test(`分頁列放不下就收進「更多」，不半露（${lang} ${width}px）`, async ({ page, isMobile }) => {
    test.skip(!isMobile, '手機才放不下');
    await page.setViewportSize({ width, height: 800 });
    const nav = await pretrial(page, lang);
    const more = nav.getByRole('button', { name: /^(更多|More)/ });
    await expect(more).toBeVisible();
    // 字型載完分頁會變寬（Shell 會重量）：先等字型載完，再量列和「更多」的寬，不然量到載入中途的樣子（CI 偶爾 91px 的差）。
    const fontsLaidOut = async () => {
      await fontsReady(page);
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
    };
    await fontsLaidOut();
    expect(await cut(page)).toEqual([]);
    const row = () => nav.locator(':scope > button[data-key]').allInnerTexts();
    // 字型載完 Shell 會作廢量過的寬、攤開重量（loadingdone → 下一次 render）：機器忙的時候這一輪會晚於上面兩個 rAF，
    // 量到重量前的列（第一道關卡 a26de2b：3 workers 下差一格）。隔 300ms 連續兩次讀到一樣的列，才當作排好了。
    let before = await row();
    await expect
      .poll(async () => {
        await page.waitForTimeout(300);
        const now = await row();
        const same = now.join('|') === before.join('|');
        before = now;
        return same;
      })
      .toBe(true);
    const slot = await more.evaluate((b) => b.getBoundingClientRect().width);
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await nav.getByRole('button', { name: /^(開示|Discovery)/ }).click();
    // 選了收起來的那格：「更多」那一格寫它的名字、畫底線，列上其他分頁不動，這一格也不變寬。
    await expect(more).toHaveAttribute('aria-current', 'true');
    await expect(more).toHaveText(/^(開示|Discovery)/);
    await expect(more).toHaveAccessibleName(/^(更多：開示|More: Discovery)/);
    await expect(nav.locator('.apps-menu')).toHaveCount(0);
    await expect.poll(row).toEqual(before);
    await fontsLaidOut();
    await expect
      .poll(() => more.evaluate((b) => Math.round(b.getBoundingClientRect().width)))
      .toBe(Math.round(slot));
    expect(await cut(page)).toEqual([]);
    // 選回列上的分頁，「更多」又寫回「更多」。
    await nav.locator(':scope > button[data-key]').first().click();
    await expect(more).toHaveText(/^(更多|More)/);
    await expect.poll(row).toEqual(before);
    // Esc 收起選單，焦點回到「更多」。
    await more.click();
    await page.keyboard.press('Escape');
    await expect(nav.locator('.apps-menu')).toHaveCount(0);
    await expect(more).toBeFocused();
  });

test('放得下的時候沒有「更多」', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const nav = await pretrial(page, 'en');
  await expect(nav.getByRole('button', { name: /^More/ })).toHaveCount(0);
  await expect(nav.getByRole('button', { name: /^Discovery/ })).toBeVisible();
});

// 「證據板」是玩家最常回去的一頁：每種寬度都留在列上，不收進「更多」（設計師 #246 r9）。
for (const lang of ['zh', 'en'] as const)
  test(`最窄 320px 也看得到「證據板」（${lang}）`, async ({ page, isMobile }) => {
    test.skip(!isMobile, '手機才放不下');
    await page.setViewportSize({ width: 320, height: 800 });
    const nav = await pretrial(page, lang);
    // 網路字型（Noto Sans TC 的粗體子集）載完分頁會重量一次：等字型都到了再看。
    await fontsReady(page);
    await page.waitForTimeout(300);
    // 失敗時把每一格的寬印出來（CI 的字型和本機可能差幾 px）。
    const widths = await nav.evaluate(
      (n) =>
        [...n.querySelectorAll<HTMLElement>(':scope > button:not(.measure)')]
          .map(
            (b) =>
              `${b.innerText.replace(/\s+/g, ' ')}=${b.getBoundingClientRect().width.toFixed(1)}`,
          )
          .join(' | ') + ` / ${n.clientWidth}`,
    );
    await expect(
      nav.locator(':scope > button[data-key]', { hasText: /^(證據板|Board)$/ }),
      widths,
    ).toBeVisible();
    expect(await cut(page)).toEqual([]);
    const tall = await nav
      .locator(':scope > button:not(.measure)')
      .evaluateAll((els) => Math.min(...els.map((e) => e.getBoundingClientRect().height)));
    expect(tall, '可以點的高度').toBeGreaterThanOrEqual(44);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/t-${lang}.png` });
  });

test('換分頁時離開的那格底線立刻收掉，不在線上留一個點（#453）', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌機 1440 回報');
  await page.setViewportSize({ width: 1440, height: 900 });
  const nav = await pretrial(page, 'zh');
  const tabs = nav.locator(':scope > button:not(.measure)');
  const [a, b] = [tabs.nth(0), tabs.nth(1)];
  await a.click();
  await b.click();
  // 轉場中拿到的是當下的值：離開的那格不能還在縮。
  expect(await a.evaluate((el) => getComputedStyle(el, '::after').scale)).toBe('0 1');
});
