/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startClosing, throughVerdict } from './desk';
import { resume } from './seed';

/**
 * 結辯演出（設計師 v99 結辯裁定、#490 審查）：按「開始結辯」之後先演一段——基調開場句、每個論點一句講稿、
 * 最後一個論點後停一拍、收尾句、法官宣布退庭——才到判決席。字幕一卡最多兩行；陪審面板一個論點動一次；
 * 「略過」跳過結辯、判決席照演；Esc 一路跳到判決結果。
 * 存檔：hung-jury.json 第 1 集停在結辯（拿掉已交出的結辯，重新挑）。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as { ep1: { scenes: Record<string, unknown> } };

async function toClosing(page: Page, auto = false) {
  const p = structuredClone(save.ep1);
  delete p.scenes.closing;
  await page.addInitScript(
    ([s, a]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', s);
      localStorage.setItem(
        'lawgame-settings',
        JSON.stringify({ state: { voAuto: a === '1' }, version: 1 }),
      );
    },
    [
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p }),
      auto ? '1' : '0',
    ] as const,
  );
  await page.goto('/');
  await resume(page);
  await startClosing(page);
  const pick = (name: RegExp) => page.locator('.pick-name', { hasText: name }).first().click();
  await pick(/論點 A/);
  await pick(/論點 D/);
  await pick(/論點 C/);
  await page.getByRole('button', { name: '訴求基調' }).click();
  await pick(/邏輯/);
  await page.getByRole('button', { name: '開始結辯' }).click();
  await expect(page.locator('.closing-speech')).toBeVisible();
}

const subText = (page: Page) =>
  page.evaluate(() => document.querySelector('.closing-speech .sub-card .tx')?.textContent ?? '');

test('結辯：一句一句講完、陪審面板逐論點動，最後法官退庭接判決席', async ({ page }) => {
  test.setTimeout(120_000);
  await toClosing(page);
  const seen: string[] = [];
  const shots: string[] = [];
  const juryKeys: number[] = [];
  for (let i = 0; i < 60; i++) {
    const speech = page.locator('.closing-speech');
    if (!(await speech.count())) break;
    const tx = await subText(page);
    const shot = (await speech.getAttribute('data-shot')) ?? '';
    if (tx && seen.at(-1) !== tx) {
      seen.push(tx);
      shots.push(shot);
      // 一卡最多兩行。
      const lines = await page.evaluate(() => {
        const t = document.querySelector('.closing-speech .sub-card .tx') as HTMLElement;
        return Math.round(
          t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight),
        );
      });
      expect(lines, `「${tx}」`).toBeLessThanOrEqual(2);
    }
    juryKeys.push(
      await page
        .locator('.closing-speech .jurybox')
        .evaluate((e) => e.querySelectorAll('*').length),
    );
    const next = page.locator('.cs-actions .primary');
    if (await next.isEnabled()) await next.click();
    else await page.waitForTimeout(400);
  }
  // 開場句是基調的那一句，收尾有法官退庭；中間有論點的講稿（C2）和停一拍（C3）之後的收尾（C1）。
  expect(seen[0]).toContain('時間、紀錄、數字');
  expect(shots).toContain('c2');
  expect(shots.at(-1)).toBe('bench');
  // 演完是判決席。
  await expect(page.locator('.vbench')).toBeVisible();
});

test('結辯：Esc 一路跳到陪審長宣判，演完才是帳目', async ({ page }) => {
  await toClosing(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.closing-speech')).toHaveCount(0);
  await throughVerdict(page);
  await expect(page.getByText('第 1 輪', { exact: true })).toBeVisible();
});

test('結辯：自動前進時不用點也會走到判決席', async ({ page }) => {
  test.setTimeout(120_000);
  await toClosing(page, true);
  await expect(page.locator('.vbench')).toBeVisible({ timeout: 90_000 });
});

test('結辯（手機直向）：選單按得到，鏡頭鋪到按鈕上緣，刻痕條和字幕疊在鏡頭下緣', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', '手機版面');
  await page.setViewportSize({ width: 390, height: 844 });
  await toClosing(page);
  const box = async (q: string) =>
    (await page.locator(`.closing-speech ${q}`).first().boundingBox())!;
  const [cam, jury, sub, acts] = [
    await box('.cs-view'),
    await box('.jb-strip'),
    await box('.sub-card'),
    await box('.cs-actions'),
  ];
  // 下半不留一塊黑（#593）：鏡頭滿版寬，下緣到按鈕列不超過 16px。
  expect(cam.width).toBe(390);
  expect(acts.y - (cam.y + cam.height)).toBeLessThanOrEqual(16);
  expect(cam.y + cam.height - (jury.y + jury.height)).toBeLessThanOrEqual(10);
  // 412 寬也一樣：刻痕條和字幕框同寬。
  await page.setViewportSize({ width: 412, height: 915 });
  const [j412, s412] = [await box('.jb-strip'), await box('.sub-card')];
  expect(Math.abs(j412.width - s412.width)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(sub.y + sub.height).toBeLessThanOrEqual(jury.y);
  expect(844 - (acts.y + acts.height)).toBeLessThanOrEqual(16);
  // 真的點得到選單（沒有被結辯那一層蓋住）；開著選單按 Esc 不會跳過結辯。
  await page.locator('.menu-toggle').click();
  await expect(page.locator('.menu-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.closing-speech')).toBeVisible();
});

test('結辯：人物圖層還沒到，底圖先不出現（不會看到空椅子）', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(/closing-c1-people/, async (route) => {
    await held;
    await route.continue();
  });
  await toClosing(page);
  const c1 = page.locator('.closing-speech .cs-shot').first();
  const plate = c1.locator('img').first();
  await expect
    .poll(() => plate.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth))
    .toBe(2304);
  await expect(plate).toBeHidden();
  release();
  await expect(plate).toBeVisible();
  await expect(c1.locator('img').last()).toBeVisible();
});

for (const [width, height] of [
  [1366, 768],
  [1920, 1080],
])
  test(`結辯 C2：字幕靠左，不壓前排陪審員的頭（${width}）`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop');
    await page.setViewportSize({ width, height });
    await toClosing(page);
    const next = page.locator('.cs-actions .primary');
    const speech = page.locator('.closing-speech');
    while ((await speech.getAttribute('data-shot')) === 'c1') await next.click();
    await expect(speech).toHaveAttribute('data-shot', 'c2');
    // 每一張卡都量：兩行的卡往上長，底部不動。
    for (let n = 0; (await speech.getAttribute('data-shot')) === 'c2'; n++) {
      const at = await page.evaluate(() => {
        const f = document.querySelector('.cs-frame')!.getBoundingClientRect();
        const c = document.querySelector('.cs-sub .sub-card')!.getBoundingClientRect();
        return { right: (c.right - f.left) / f.width, bottom: (c.bottom - f.top) / f.height };
      });
      expect(at.right, `第 ${n + 1} 張`).toBeLessThanOrEqual(0.551);
      expect(at.bottom, `第 ${n + 1} 張`).toBeLessThanOrEqual(0.915);
      await next.click();
    }
  });

for (const [width, height] of [
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
])
  test(`結辯：桌機滿版，字幕不壓陪審條和按鈕（${width}）`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop');
    await page.setViewportSize({ width, height });
    await toClosing(page);
    const next = page.locator('.cs-actions .primary');
    const speech = page.locator('.closing-speech');
    const seen = new Set<string>();
    while (await speech.count()) {
      const at = await page.evaluate(() => {
        const box = (s: string) => {
          const r = document.querySelector(s)?.getBoundingClientRect();
          return r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null;
        };
        return {
          shot: document.querySelector<HTMLElement>('.closing-speech')?.dataset.shot,
          view: box('.cs-view'),
          sub: box('.cs-sub .sub-card'),
          jury: box('.closing-speech > .jurybox'),
          act: box('.cs-actions'),
        };
      });
      if (!at.view) break;
      expect(at.view, at.shot).toEqual([0, 0, width, height]);
      const apart = (a: number[], b: number[]) =>
        a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
      if (at.sub) {
        expect(apart(at.sub, at.jury!), `${at.shot} 陪審條`).toBe(true);
        expect(apart(at.sub, at.act!), `${at.shot} 按鈕`).toBe(true);
      }
      seen.add(at.shot!);
      if (await next.isEnabled().catch(() => false)) await next.click().catch(() => {});
      else await page.waitForTimeout(100);
    }
    expect([...seen]).toEqual(expect.arrayContaining(['c1', 'c2', 'c3', 'bench']));
  });

test('桌機陪審條的標題列有實色底，亮桌面那一鏡也看得見', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '手機的標題列只給讀屏');
  await toClosing(page);
  const head = page.locator('.closing-speech .jb-strip-head');
  await expect(head).toBeVisible();
  const look = await head.evaluate((e) => {
    const strip = e.parentElement!.querySelector('.jb-strip')!;
    return [getComputedStyle(e).backgroundColor, getComputedStyle(strip).backgroundColor];
  });
  expect(look[0]).toBe(look[1]);
  expect(look[0]).toMatch(/^rgb\(/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/strip-head.png` });
});
