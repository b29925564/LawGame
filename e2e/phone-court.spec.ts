/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from './desk';
import { resume } from './seed';

/**
 * 直式手機的主詰問與我方直接詰問（Issue #593）：鏡頭從頂列鋪到底列、左右滿版，下半不留一塊黑；
 * 異議窗開關時鏡頭不動；字幕不蓋住證人的臉；能問的題目排在不能問的前面。
 */
const load = (f: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${f}.json`, import.meta.url), 'utf8')).ep1;

async function open(page: Page, progress: unknown, lang = 'zh') {
  test.skip(test.info().project.name !== 'chromium', '手機版面');
  await page.addInitScript(
    ([s, lang]) => {
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-lang', lang);
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }), lang] as const,
  );
  await page.goto('/');
  await resume(page);
}

const layout = (page: Page) =>
  page.evaluate(() => {
    const r = (q: string) => document.querySelector(q)!.getBoundingClientRect();
    const cam = r('.cam-tap');
    const head = r('.cam-stage[data-cam="witness"] .cam-pose[data-on] .cam-standee');
    const subs = [...document.querySelectorAll('.cam-sub')].map(
      (e) => e.getBoundingClientRect().top,
    );
    return {
      cam: [cam.left, cam.top, cam.width, cam.height].map(Math.round),
      gap: Math.round(r('.shell-foot').top - cam.bottom),
      chin: head.top + head.height * 0.45,
      sub: Math.min(...subs),
    };
  });

test.describe('直式手機法庭', () => {
  for (const [width, height] of [
    [390, 844],
    [320, 568],
  ] as const)
    test(`主詰問：鏡頭鋪滿、異議窗開著也不動，字幕不蓋臉（${width}）`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, load('court-kowalski'));
      await enterCourt(page);
      const before = await layout(page);
      expect(before.cam[0]).toBe(0);
      expect(before.cam[2]).toBe(width);
      expect(before.gap).toBeLessThanOrEqual(10);
      await page.getByRole('button', { name: '聽下一個問題' }).click();
      await expect(page.locator('section.objection')).toBeVisible();
      await expect(page.locator('.cam-sub').first()).toBeAttached();
      await expect
        .poll(async () => {
          const l = await layout(page);
          return { cam: l.cam, clear: l.sub >= l.chin - 1 };
        })
        .toEqual({ cam: before.cam, clear: true });
    });

  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [320, 568],
  ] as const)
    for (const lang of ['zh', 'en'] as const)
      test(`法官裁定：畫面鋪滿，字幕在桌緣以下，兩行也放得下（${width}・${lang}）`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await open(page, load('court-kowalski'), lang);
        await enterCourt(page);
        await page.getByRole('button', { name: /^(聽下一個問題|Hear the next question)$/ }).click();
        await page.locator('section.objection:not([data-off]) .row button').nth(1).click();
        await page.locator('.cam-frame[data-shot="bench"]').waitFor();
        const sub = page.locator('.cam-sub', { hasText: /^(法官|Judge)/ }).last();
        await expect(sub).toBeVisible();
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => {
          const r = (q: string) => document.querySelector(q)!.getBoundingClientRect();
          const st = r('.cam-stage[data-cam="bench"]');
          const frame = r('.cam-tap .cam-frame');
          const stand = r('.cam-stage[data-cam="bench"] .cam-standee');
          return {
            desk: st.top + st.height * 0.665,
            words: st.top + st.height * 0.405,
            head: stand.top + stand.height * (70 / 500),
            top: frame.top,
            bottom: frame.bottom,
            lamp: st.left + st.width * 0.694 - frame.right,
            panel: r('.cam-stage[data-cam="bench"] .cam-panel').bottom,
          };
        });
        const b = (await sub.boundingBox())!;
        if (process.env.SHOTS)
          await page.screenshot({ path: `${process.env.SHOTS}/ruling-${width}-${lang}.png` });
        expect(b.y).toBeGreaterThanOrEqual(m.desk);
        // 兩行的卡約 82px 高，下緣不動。
        expect(b.y + b.height - 82).toBeGreaterThanOrEqual(m.desk);
        expect(Math.min(m.words, m.head)).toBeGreaterThanOrEqual(m.top + 8);
        // 桌燈不能只露出一角。
        expect(m.lamp).toBeGreaterThanOrEqual(0);
        expect(m.panel).toBeGreaterThan(m.top + (m.bottom - m.top) * 0.8);
      });

  test('我方直接詰問：鏡頭鋪滿，能問的題目排前面', async ({ page }) => {
    const p = load('hung-jury');
    const scenes = Object.fromEntries(
      Object.entries(p.scenes as object).filter(([k]) => !/defense|closing/.test(k)),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, { ...p, scene: 23, scenes });
    const prep = page.getByRole('button', { name: /準備.*出庭/ });
    while (!(await prep.isVisible())) await page.getByRole('button', { name: '繼續' }).click();
    await prep.click();
    await page.getByRole('radio').nth(1).click();
    await page.getByRole('button', { name: /就這樣準備/ }).click();
    const asks = page.locator('.shell-body .stack button');
    await expect(asks.first()).toBeVisible();
    const off = await asks.evaluateAll((l) => l.map((b) => (b as HTMLButtonElement).disabled));
    expect(off).toContain(true);
    expect(off).toEqual([...off].sort((a, b) => Number(a) - Number(b)));
    expect((await layout(page)).gap).toBeLessThanOrEqual(10);

    // 檢方反問留在證人席、一句一句演，演完才到筆錄那頁（#694）；那頁固定深色，「繼續」釘在底部。
    await page.getByRole('button', { name: /警方有沒有請您參考手錶/ }).click();
    await page.getByRole('button', { name: '問完了' }).click();
    await expect(page.locator('.court-plate')).toHaveAttribute('data-cam', 'witness');
    await expect(page.locator('.sub-card')).toContainText('莫羅檢察官');
    const recess = page.locator('.recess-page');
    await expect(recess).toHaveCount(0);
    const next = page.getByRole('button', { name: '繼續', exact: true });
    for (let i = 0; i < 8 && !(await recess.count()); i++) await next.click();
    await expect(recess).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
      'dark',
    );
    const btn = (await next.boundingBox())!;
    expect(btn.y + btn.height).toBeLessThanOrEqual(844);
    expect(btn.y + btn.height).toBeGreaterThan(844 - 60);
  });
});
