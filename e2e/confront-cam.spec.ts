/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from './desk';
import { resume } from './seed';

/**
 * 出示成立的那一拍（Issue #354，設計師裁定 i354-scene-looks/designer-rulings.md）：
 * 證人席從鋪陳走到對質，停到證人的話出完再停一拍，這段時間輸入鎖住；手機打開插入鏡頭。
 * 出示不成立（鎖定只拿到弱的說法）時鏡頭不演對質。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

/** 讀檔進柯瓦斯基的庭。 */
async function openCourt(page: Page) {
  await page.addInitScript(
    ([s]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: save.ep1 })] as const,
  );
  await page.goto('/');
  await resume(page);
  await enterCourt(page);
}

/** 聽完主詰問、開始交互詰問。 */
async function toCross(page: Page) {
  await openCourt(page);
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  for (let i = 0; i < 12 && !(await cross.isVisible()); i++) {
    await page.locator('button.primary.wide:not(.locked)').first().click();
    const pass = page.getByRole('button', { name: '不異議' });
    await pass.waitFor({ timeout: 3000 }).catch(() => {});
    if (await pass.isVisible()) await pass.click();
  }
  await cross.click();
}

/**
 * 證人席的狀態：有日光的時段換狀態底圖；柯瓦斯基這場在第一天上午（沒有直射日光），
 * 狀態改用較緊的構圖（設計師 #3 裁定 t2），鏡頭框上記著目前的狀態與構圖。
 */
const witnessPlate = (page: Page, state: string) =>
  page.locator(`.cam-frame[data-wstate="${state}"][data-wframe="tight"]`);

for (const strong of [true, false])
  test(`出示${strong ? '成立：鏡頭演對質、輸入鎖住、演完換下一項' : '不成立：鏡頭不演對質'}`, async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    const phone = info.project.name !== 'desktop';
    await toCross(page);
    const claim = page.locator('article.claim');
    await claim
      .getByRole('button', { name: strong ? /「所有」是指所有/ : /你們大概都查過了吧/ })
      .click();
    await claim.getByRole('button', { name: /智慧手錶會同步手機的通知/ }).click();
    if (!phone) await expect(witnessPlate(page, 'build').first()).toBeAttached();
    await claim.getByRole('button', { name: /出示 論點 A/ }).click();
    const panel = page.locator('section.panel:has(article.claim)');
    if (!strong) {
      // 不成立：照舊用筆錄的回饋，鏡頭不換到對質、輸入不鎖。
      // 筆錄收在抽屜裡（手機 v99、桌機全螢幕版型）：字在 DOM 上就好。
      const said = page.locator('.record').getByText('手錶那種東西');
      await expect(said).toBeAttached();
      await page.waitForTimeout(1500);
      await expect(witnessPlate(page, 'confront')).toHaveCount(0);
      await expect(panel).not.toHaveAttribute('inert', '');
      return;
    }
    // 對質那一拍：證人席是對質的底圖，交互詰問那一欄鎖住；手機的鏡頭常駐在頂端（插入鏡頭退役，v99）。
    await expect(panel).toHaveAttribute('inert', '');
    if (phone) await expect(page.locator('.cam-tap .court-cam')).toBeVisible();
    await expect(witnessPlate(page, 'confront').first()).toBeAttached();
    const line = page.locator('.record').getByText('那則通知……我沒有看過');
    await expect(line).toBeAttached();
    // 證人那句的字幕整句播完（同一批後面的旁白不收字幕），停格撐到最後一張播出來之後（設計師 i354-confront）。
    const subOn = (text: string) =>
      page.evaluate(
        (text) =>
          [...document.querySelectorAll('.cam-sub')].some(
            (e) =>
              (e.textContent ?? '').includes(text) &&
              Number(getComputedStyle(e).opacity) > 0.9 &&
              getComputedStyle(e).visibility === 'visible',
          ),
        text,
      );
    // 同一批接在後面的旁白（「……陪審團記得。」）等停格結束才印進筆錄，不在證人話說完前替這一拍下結論。
    const notePrinted = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.record .rec-row .rec-tx')].some(
          (e) =>
            (e.textContent ?? '').includes('陪審團記') &&
            Number(getComputedStyle(e).opacity) > 0.05,
        ),
      );
    for (const text of ['我沒有看過。', '所以我們沒有再往下查。']) {
      await expect.poll(() => subOn(text), { timeout: 8000, intervals: [50] }).toBe(true);
      await expect(panel).toHaveAttribute('inert', '');
      expect(await notePrinted(), `「${text}」播出時旁白已經印出來`).toBe(false);
    }
    // 演完：鬆開輸入，換回下一項證詞的狀態（這一場只有一項證詞，留在原處）；手機鏡頭照舊在。
    await expect(panel).not.toHaveAttribute('inert', '', { timeout: 8000 });
    await expect.poll(notePrinted, { timeout: 3000 }).toBe(true);
    await expect(witnessPlate(page, 'confront')).toHaveCount(0, { timeout: 3000 });
    if (phone) await expect(page.locator('.cam-tap .court-cam')).toBeVisible();
  });

// 對質停格時往左看筆錄：這一批跨到新的一頁時，新頁要等第一行字印出來才翻，
// 在那之前停在上一頁（證人那句在第 2 頁底），框裡任何時候都至少有一行字（設計師 i354-confront ②）。
test('出示成立：筆錄不翻到還沒有字的空白頁', async ({ page }, info) => {
  test.skip(
    info.project.name !== 'desktop',
    '手機的筆錄收在抽屜裡，對質那一拍看的是鏡頭字幕（v99）',
  );
  test.setTimeout(90_000);
  await toCross(page);
  const claim = page.locator('article.claim');
  await claim.getByRole('button', { name: /「所有」是指所有/ }).click();
  await claim.getByRole('button', { name: /智慧手錶會同步手機的通知/ }).click();
  await page.waitForTimeout(1500);
  // 每一格都量：空白只閃一、兩格，隔幾十毫秒抽一次多半抽不到（#784）。按下去之前就開始量。
  const watched = page.evaluate(
    () =>
      new Promise<{ empty: number[]; flips: number }>((done) => {
        const empty: number[] = [];
        let flips = 0;
        let t0 = 0;
        let flippedAt = 0;
        const box = document.querySelector('.record .rec-scroll')!;
        let was = box.scrollTop;
        document.addEventListener('click', () => (t0 = performance.now()), {
          once: true,
          capture: true,
        });
        const look = () => {
          const now = performance.now();
          if (Math.abs(box.scrollTop - was) > 2) flips++;
          was = box.scrollTop;
          const r = box.getBoundingClientRect();
          const printed = [...box.querySelectorAll('.rec-row .rec-tx')].some((e) => {
            const b = e.getBoundingClientRect();
            return (
              (e.textContent ?? '').trim() &&
              b.bottom > r.top + 2 &&
              b.top < r.bottom - 2 &&
              Number(getComputedStyle(e).opacity) > 0.05
            );
          });
          if (!printed) empty.push(Math.round(now - t0));
          // 翻頁後再看一秒；一直沒翻就在十秒停下來，由下面的 flips 擋。
          if (flips && !flippedAt) flippedAt = now;
          if (t0 && (flippedAt ? now - flippedAt > 1000 : now - t0 > 10_000))
            done({ empty, flips });
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
  );
  await claim.getByRole('button', { name: /出示 論點 A/ }).click();
  const { empty, flips } = await watched;
  expect(flips, '這段時間筆錄有翻頁，才量得到').toBeGreaterThan(0);
  expect(empty, '筆錄框裡沒有任何印出來的字（毫秒）').toEqual([]);
});

/** 離開再回來：重新整理，從標題按「繼續」回到同一庭。 */
async function leaveAndResume(page: Page) {
  await page.waitForTimeout(600);
  await page.reload();
  await resume(page);
}

// 讀檔後的第一個動作就是那一拍：筆錄上已經有的話不算新的一批，新的第一批要照演、演完放開（Issue #588）。
test('讀檔後直接出示成立：照樣演對質，演完放開', async ({ page }) => {
  test.setTimeout(90_000);
  await toCross(page);
  const claim = page.locator('article.claim');
  await claim.getByRole('button', { name: /「所有」是指所有/ }).click();
  await claim.getByRole('button', { name: /智慧手錶會同步手機的通知/ }).click();
  await leaveAndResume(page);
  await claim.getByRole('button', { name: /出示 論點 A/ }).click();
  const panel = page.locator('section.panel:has(article.claim)');
  await expect(panel).toHaveAttribute('inert', '');
  await expect(witnessPlate(page, 'confront').first()).toBeAttached();
  await expect(panel).not.toHaveAttribute('inert', '', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: '詰問完畢' })).toBeEnabled();
});

test('讀檔後直接異議：照樣切到法官席，演完放開', async ({ page }) => {
  test.setTimeout(90_000);
  await openCourt(page);
  await page.locator('button.primary.wide:not(.locked)').first().click();
  const reasons = page.locator('section.objection .row button');
  await expect(reasons.first()).toBeVisible();
  await leaveAndResume(page);
  await reasons.first().click();
  await expect(page.locator('.cam-frame[data-shot="bench"]').first()).toBeAttached({
    timeout: 8000,
  });
  await expect(page.locator('button.primary.wide:not(.locked)').first()).toBeVisible({
    timeout: 20_000,
  });
});
