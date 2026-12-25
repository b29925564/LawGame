import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt, sitDown, startClosing, startDepo, startOpening, toPrep } from './desk';
import { deskState, resume } from './seed';

/**
 * 手機的場景頁（Issue #733，設計師 #4 spec-dark-form）：淺色主題下選陪審團、名單、開場陳述、結辯選論點、會見、協商、錄取、準備證人照樣是深色；
 * 畫面在最上面左右滿版，內容不疊在畫面上，主按鈕在底列滿寬、收不回的不是黃的。
 */
type Progress = { scenes: Record<string, unknown> } & Record<string, unknown>;
const { ep1: hung } = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as { ep1: Progress };
const at = (scene: number, drop?: string): Progress => {
  const scenes: Record<string, unknown> = {
    ...hung.scenes,
    theory: { chosen: 'doubt', skipped: false },
  };
  if (drop) delete scenes[drop];
  return { ...hung, scene, step: 0, scenes };
};

async function open(page: Page, progress: Progress) {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(
    (save) => {
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', save);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
  );
  await page.goto('/');
  await resume(page);
}

const PAGES = [
  ['選陪審團', at(16, 'voir-dire'), enterCourt, '就用這 12 位'],
  ['陪審團已選定', at(16), enterCourt, '繼續'],
  ['開場陳述', at(17, 'opening'), startOpening, '不許任何承諾'],
  ['結辯選論點', at(28, 'closing'), startClosing, '開始結辯'],
  ['會見', at(4, 'meet-ethan'), undefined, '還有關鍵的事沒問'],
  ['認罪協商', at(12, 'plea-morrow'), sitDown, '離席'],
  ['錄取', at(11, 'depo-rachel'), startDepo, '結束錄取'],
  ['準備證人', at(24, 'defense-brooks-ep1'), toPrep, '就這樣準備'],
] as const;
/** 收得回、也不是往下走的按鈕：會見還沒問完、協商的「離席」（按了才出現定案列）、錄取隨時能停。 */
const PLAIN = ['還有關鍵的事沒問', '離席', '結束錄取'];

for (const [w, h] of [
  [390, 844],
  [320, 568],
  [844, 390],
] as const)
  for (const [name, progress, enter, button] of PAGES)
    test(`${name}：深色、畫面在上、按鈕在底（${w}）`, async ({ page }, info) => {
      test.skip(info.project.name !== 'chromium', '自己設視窗，只跑一次');
      await page.setViewportSize({ width: w, height: h });
      await open(page, progress);
      await page
        .locator('.place-beat')
        .click({ timeout: name === '會見' ? 5000 : 1 })
        .catch(() => {});
      await enter?.(page);
      const plate = page.locator('.shell-plate');
      await expect(plate).toBeVisible();
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme),
      ).toBe('dark');
      const pic = (await plate.boundingBox())!;
      const body = (await page.locator('.shell-body').boundingBox())!;
      const act = page.locator('.shell-foot > button').filter({ hasText: button });
      const btn = (await act.boundingBox())!;
      expect([pic.x, pic.y]).toEqual([0, 0]);
      if (w < h) {
        expect(pic.width).toBe(w);
        // 開場陳述直拿時陪審席鋪滿整頁，借據貼在按鈕上方（設計師 PR 827）。
        if (name === '開場陳述') expect(pic.height).toBe(h);
        else expect(body.y).toBeGreaterThanOrEqual(pic.y + pic.height);
      } else {
        expect(pic.height).toBe(h);
        expect(body.x).toBeGreaterThanOrEqual(pic.width);
      }
      // 橫向有筆錄的頁（會見、協商）整頁一起捲，按鈕黏在底。
      if (w < h || !(await page.locator('.shell-tabs > .transcript').count()))
        expect(btn.y).toBeGreaterThanOrEqual(body.y + body.height);
      expect(btn.y + btn.height).toBeLessThanOrEqual(h);
      // 眉標一行，不疊到選單鈕。
      const eb = (await page.locator('.shell-head .eyebrow').boundingBox())!;
      expect(eb.height).toBeLessThanOrEqual(40);
      // 收不回的那一下是定案鈕，黃色只給往下走。
      if (!PLAIN.includes(button))
        await expect(act).toHaveClass(button === '繼續' ? /primary/ : /commit/);
      else
        expect(await act.evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe(
          'rgb(255, 208, 63)',
        );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0);
    });

for (const [w, h] of [
  [320, 568],
  [844, 390],
] as const)
  test(`會見問完一題，回答的第一句整句看得到（${w}）`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', '自己設視窗，只跑一次');
    await page.setViewportSize({ width: w, height: h });
    await open(page, at(4, 'meet-ethan'));
    await page
      .locator('.place-beat')
      .click({ timeout: 5000 })
      .catch(() => {});
    const lines = page.locator('.transcript > *');
    const before = await lines.count();
    await page.locator('#iv-panel button').first().click();
    await expect.poll(() => lines.count()).toBeGreaterThan(before);
    await expect
      .poll(() =>
        page.evaluate((before) => {
          const box = document.querySelector('.transcript')!.getBoundingClientRect();
          const a = [...document.querySelectorAll('.transcript > *')]
            .slice(before)
            .find((x) => !x.matches('[data-self]'))!
            .getBoundingClientRect();
          return a.top >= box.top - 0.5 && a.bottom <= box.bottom + 0.5;
        }, before),
      )
      .toBe(true);
  });

test('桌機的遴選名單也是深色：三個分頁都在、席位卡不互相疊（1100）', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', '自己設視窗，只跑一次');
  await page.setViewportSize({ width: 1100, height: 900 });
  await open(page, at(16, 'voir-dire'));
  await enterCourt(page);
  await expect(page.locator('.vd-screen')).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
    'dark',
  );
  await expect(page.locator('.cand-list nav button:visible')).toHaveCount(3);
  const cards = await page
    .locator('.seats:not(.back) .silcard')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]));
  expect(cards).toHaveLength(6);
  for (let i = 1; i < cards.length; i++) expect(cards[i][0]).toBeGreaterThan(cards[i - 1][1]);
});

// Issue 767：劇情畫面中間的調查桌面、警方照片、調查結束那幾句，手機也是深色，不忽然跳成淺灰頁。
for (const [name, progress, sel] of [
  ['調查桌面', at(7, 'investigate'), ".shell[data-screen='desk']"],
  ['警方照片', { ...at(5), step: 14 }, '.photo-page'],
  [
    '案情會議',
    { ...at(7), scenes: { ...at(7).scenes, investigate: deskState({ wrapped: true }) } },
    '[data-report]',
  ],
] as const)
  test(`手機：${name}是深色`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', '自己設視窗，只跑一次');
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, progress);
    await expect(page.locator(sel).first()).toBeAttached({ timeout: 15_000 });
    // 有底圖的那一頁畫面鋪滿；沒有的整頁固定深色。
    const dark = await page.evaluate(
      () =>
        !!document.querySelector('.scene-plate') ||
        getComputedStyle(document.documentElement).colorScheme === 'dark',
    );
    expect(dark).toBe(true);
  });
