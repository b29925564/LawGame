import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** 桌機法庭全螢幕版型（設計師 steam-1080p/court/spec.md）：面板不蓋人、字幕停在操作區上面、筆錄與證據收放。 */
const court = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;

test.skip(({ isMobile }) => !!isMobile, '手機版面不變');

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(
    (s) => {
      if (sessionStorage.getItem('s')) return;
      sessionStorage.setItem('s', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-ep-auto', s);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: court }),
  );
  await page.goto('/');
  await page
    .getByRole('button', { name: /^繼續（/ })
    .first()
    .click();
  await page.getByRole('button', { name: /^(開庭|傳喚證人)$/ }).click();
  await expect(page.locator('.court-cam.full')).toHaveAttribute('data-shot', 'witness', {
    timeout: 15000,
  });
}

const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;

for (const [w, h] of [
  [1920, 1080],
  [1366, 768],
  [1280, 800],
  [2560, 1080],
] as const)
  test(`${w}×${h}：鏡頭鋪滿、面板不蓋頭、異議窗開著時檢方的問題一直在`, async ({ page }) => {
    await open(page, w, h);
    expect(await box(page, '.stage .cam-frame')).toEqual({ x: 0, y: 0, width: w, height: h });

    await page.getByRole('button', { name: '聽下一個問題' }).click();
    await expect(page.locator('section.objection:not([data-off])')).toBeVisible();
    const sub = page.locator('.cam-sub[data-last]');
    await expect(sub).toContainText('莫羅');
    // 比最長的字幕讀秒久：問題不能自己收掉（限時異議的硬性條件）。
    await page.waitForTimeout(7000);
    await expect(sub).toBeVisible();
    await expect(sub).toHaveCSS('opacity', '1');

    const s = (await sub.boundingBox())!;
    const dock = await box(page, '.stage-dock');
    expect(dock.y - (s.y + s.height)).toBeGreaterThanOrEqual(15);
    expect(dock.y + dock.height).toBeLessThanOrEqual(h);

    // 頭（立牌頂往下四成）上沒有任何面板。
    const st = await box(page, '.cam-stage[data-cam="witness"] .cam-pose[data-on] .cam-standee');
    const head = { x: st.x, y: st.y, r: st.x + st.width, b: st.y + st.height * 0.4 };
    for (const sel of ['.stage-dock', '.stage .jurybox', '.stage .evidence-tab']) {
      const p = await box(page, sel);
      const hit = p.x < head.r && p.x + p.width > head.x && p.y < head.b && p.y + p.height > head.y;
      expect(hit, sel).toBe(false);
    }
    const jury = await box(page, '.stage .jurybox');
    expect(jury.x + jury.width).toBeLessThanOrEqual(dock.x);
    const ev = await box(page, '.stage .evidence-tab');
    expect(dock.x + dock.width).toBeLessThanOrEqual(ev.x);
  });

test('筆錄：按鈕打開，Esc 收起；證據：收起時按鈕寫張數，打開後可以關', async ({ page }) => {
  await open(page, 1920, 1080);
  const record = page.locator('.record.drawer');
  const toggle = page.getByRole('button', { name: '筆錄', exact: true });
  await expect(record).toBeHidden();
  await toggle.click();
  await expect(record).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(record).toBeHidden();

  const ev = page.getByRole('button', { name: /^證據 \d+$/ });
  await ev.click();
  const side = page.getByRole('region', { name: '證據抽屜' });
  await expect(side).toBeVisible();
  await side.getByRole('button', { name: '關閉' }).click();
  await expect(side).toBeHidden();
  await expect(ev).toBeVisible();
});

test('異議：切到法官席時操作區收起，裁定字幕離下緣 64', async ({ page }) => {
  await open(page, 1920, 1080);
  await page.getByRole('button', { name: '聽下一個問題' }).click();
  await page.locator('section.objection:not([data-off]) .row button').first().click();
  await expect(page.locator('.court-cam.full')).toHaveAttribute('data-shot', 'bench');
  await expect(page.locator('.stage')).toHaveAttribute('data-cut', 'bench');
  await expect(page.locator('.stage-dock')).toHaveCSS('opacity', '0');
  const ruling = await box(page, '.cam-sub[data-judge]');
  expect(Math.round(1080 - ruling.y - ruling.height)).toBe(64);
});

test('2560×1440：介面和字幕照視窗放大，和 1920×1080 同一個比例', async ({ page }) => {
  const measure = () =>
    page.evaluate(() => {
      const h = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const sub = document.querySelector('.cam-sub[data-last]')!;
      return [
        h('.stage-dock').width,
        h('.stage-dock').top,
        h('.jurybox').width,
        h('.jurybox').top,
        h('.evidence-tab').left,
        h('.game-menu').left,
        h('.stage-top > .patience').left,
        parseFloat(getComputedStyle(sub).fontSize),
        sub.getBoundingClientRect().bottom,
      ].map((v) => v / innerHeight);
    });
  await open(page, 1920, 1080);
  await page.getByRole('button', { name: '聽下一個問題' }).click();
  await expect(page.locator('section.objection:not([data-off])')).toBeVisible();
  await page.waitForTimeout(500);
  const small = await measure();
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.waitForTimeout(500);
  const big = await measure();
  big.forEach((v, i) => expect(Math.abs(v - small[i]), `第 ${i} 項`).toBeLessThan(0.003));
});
