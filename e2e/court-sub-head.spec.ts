import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * 字幕框不壓說話的人的頭（設計師 #3 U1、court-cams-system §6）：法官的話在法官席不壓法官的頭，
 * 證人席上的話不壓證人的頭。存檔停在柯瓦斯基主詰問開頭，兩輪異議（駁回、成立）都要演到法官席。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

/** 畫面上看得見的每張字幕，和當下那個機位立牌的頭（立牌頂往下 40%）有沒有交集。 */
function hits(page: Page) {
  return page.evaluate(() => {
    const st = document.querySelector('.cam-stage[data-on]');
    const sd =
      st?.querySelector('.cam-pose[data-on] .cam-standee') ?? st?.querySelector('.cam-standee');
    if (!st || !sd) return [];
    const r = sd.getBoundingClientRect();
    const head = { l: r.left, r: r.right, t: r.top, b: r.top + r.height * 0.4 };
    const cam = st.getAttribute('data-cam');
    return [...document.querySelectorAll<HTMLElement>('.cam-sub')]
      .filter(
        (e) => +getComputedStyle(e).opacity > 0.5 && getComputedStyle(e).visibility !== 'hidden',
      )
      .filter((e) => (cam === 'bench') === (e.querySelector('.who')?.textContent === '法官'))
      .filter((e) => {
        const b = e.getBoundingClientRect();
        return b.left < head.r && b.right > head.l && b.top < head.b && b.bottom > head.t;
      })
      .map((e) => `${cam}：${e.textContent}`);
  });
}

for (const [width, height] of [
  [1366, 768],
  [1440, 900],
  [390, 844],
] as const)
  test(`字幕不壓說話的人的頭（${width}×${height}）`, async ({ page }, info) => {
    test.skip(
      info.project.name !== (width < 768 ? 'chromium' : 'desktop'),
      '桌機量桌機寬、手機量手機寬',
    );
    await page.setViewportSize({ width, height });
    await page.addInitScript(
      (s) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.clear();
        localStorage.setItem('lawgame-ep-auto', s);
      },
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: save.ep1 }),
    );
    await page.goto('/');
    await page
      .getByRole('button', { name: /^繼續（/ })
      .first()
      .click();
    await page.getByRole('button', { name: /^(開庭|傳喚證人)$/ }).click();
    const next = page.getByRole('button', { name: '聽下一個問題' });
    const reason = page.locator('section.objection .row button').first();
    const bad = new Set<string>();
    let bench = 0;
    const watch = async (ms: number) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        for (const h of await hits(page)) bad.add(h);
        if (await page.locator('.cam-stage[data-on][data-cam="bench"]').count()) bench++;
        await page.waitForTimeout(100);
      }
    };
    await watch(2000);
    for (let round = 0; round < 2; round++) {
      await next.click();
      await expect(reason).toBeVisible();
      await reason.click();
      await watch(4500);
      await expect(next).toBeVisible();
    }
    expect(bench, '有演到法官席').toBeGreaterThan(0);
    expect([...bad]).toEqual([]);
  });
