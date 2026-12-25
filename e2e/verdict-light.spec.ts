import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { throughVerdict } from './desk';
import { resume } from './seed';

/**
 * 淺色主題下判決不白閃（第二道關卡 11-06）：法官席 → 切黑 → 裁決書 → 切黑 → 筆錄……都是鏡頭段，
 * 設定集說淺色主題的鏡頭層仍然是夜。整頁照深色解，到結論頁也是（設計師 #4 12-24，11-06「結論頁回淺色」作廢）：整段不閃。
 * 選單鈕在鏡頭段是深色那款（第二道關卡「黑底鏡頭層上的選單鈕」）；到結論頁前先切黑 --dur-cut-black，和離開冷開場同一套（設計師 11-06）。
 */
const seeds = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as Record<'ep1' | 'ep2', { scenes: { closing: { verdict: string } } }>;

/** 整頁的平均亮度（0–255）：截圖交給瀏覽器解碼再算。 */
async function luma(page: Page) {
  const png = (await page.screenshot()).toString('base64');
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return s / (d.length / 4);
  }, png);
}

/** 選單鈕的底色和字色亮度（0–255）。 */
async function menu(page: Page) {
  return page.locator('.menu-toggle').evaluate((b) => {
    const y = (c: string) => {
      const [r, g, bl] = c.match(/[\d.]+/g)!.map(Number);
      return 0.299 * r + 0.587 * g + 0.114 * bl;
    };
    const cs = getComputedStyle(b);
    return { bg: y(cs.backgroundColor), ink: y(cs.color) };
  });
}

for (const [ep, verdict] of [
  ['ep1', '有罪'],
  ['ep2', '有責'],
] as const)
  test(`淺色主題：${ep} 判決從法官席到結論頁都是暗的`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    const progress = structuredClone(seeds[ep]);
    progress.scenes.closing.verdict = verdict;
    await page.addInitScript(
      (save) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.clear();
        localStorage.setItem('lawgame-ep-auto', save);
      },
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
    );
    await page.goto('/');
    await resume(page);

    const night = async (k: string) => {
      // 每一拍都是夜：平均亮度遠低於淺色頁（淺色頁約 232；裁決書在深色桌面上約 34／手機 61）。
      expect(await luma(page), k).toBeLessThan(96);
      const m = await menu(page);
      expect(m.bg, `${k} 選單鈕底`).toBeLessThan(60);
      expect(m.ink, `${k} 選單鈕字`).toBeGreaterThan(160);
    };
    await expect(page.locator('.vbench')).toHaveAttribute('data-phase', 'hold');
    await night('bench');
    await expect(page.locator('.vbench')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator('.vdict')).toHaveAttribute('data-stage', 'form');
    await night('form');
    await expect(page.locator('.vstage[data-phase="record"]')).toBeVisible({ timeout: 10_000 });
    await night('record');
    await expect(page.locator('.vstage[data-phase="light"]')).toBeVisible({ timeout: 10_000 });
    await night('light');

    // 窗光之後先切黑一格（--dur-cut-black）才是宣判那一段；最後的結論頁也固定深色，只有裁決書是紙（設計師 #4 12-24）。
    const seen = await page.evaluate(
      () =>
        new Promise<{ end: number; done: number }>((ok) => {
          const v = document.querySelector('.vdict')!;
          const t: Record<string, number> = {};
          new MutationObserver(() => {
            const s = v.getAttribute('data-stage')!;
            if (!(s in t)) t[s] = performance.now();
            if (s === 'done') ok({ end: t.end ?? NaN, done: t.done });
          }).observe(v, { attributes: true });
        }),
    );
    expect(seen.done - seen.end).toBeGreaterThanOrEqual(83 - 20);
    await night('宣判');
    await throughVerdict(page);
    await night('done');
  });

/**
 * 判決窗光 ④ 的 3D 機位（Issue #354）：第一集三種結果都播算好的圖，最後停在各自的落點那一格，圖都解碼好；
 * 第二集（#433）也有自己的算圖：桌機放 16:9 全幅（設計師 12-09 裁定），手機照第一集裁 1.24。
 */
for (const [ep, verdict, last] of [
  ['ep1', '無罪', 'vl-e1-1640'],
  ['ep1', '有罪', 'vl-e1-g10'],
  ['ep1', '陪審團僵局', 'vl-e1-h10'],
  ['ep2', '無責', 'vl-e2-1610'],
  ['ep2', '有責', 'vl-e2-g10'],
  ['ep2', '陪審團僵局', 'vl-e2-h10'],
] as const)
  test(`判決窗光：${ep} ${verdict}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const progress = structuredClone(seeds[ep]);
    progress.scenes.closing.verdict = verdict;
    await page.addInitScript(
      (save) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.clear();
        localStorage.setItem('lawgame-ep-auto', save);
      },
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
    );
    await page.goto('/');
    await resume(page);
    await expect(page.locator('.vstage[data-phase="light"]')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.vs-tbd')).toHaveCount(0);
    const on = page.locator(`.vs-frame img[data-on][src*="${last}"]`);
    await expect(on).toBeVisible({ timeout: 5_000 });
    expect(await on.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1920);
    await expect(page.locator('.vs-frame img[data-on]')).toHaveCount(1);
    if (ep === 'ep2' && (page.viewportSize()?.width ?? 0) >= 768) {
      // 桌機第二集是 16:9 全幅、不裁切：框的比例就是圖的比例（走道落點在 2.39 的框外）。
      const box = (await page.locator('.vs-frame').boundingBox())!;
      expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
      // 「略過」不壓小地圖：上下或左右至少隔 8px（設計師 12-09）。
      const m = (await page.locator('.vs-map').boundingBox())!;
      const k = (await page.locator('.vstage-skip').boundingBox())!;
      expect(Math.max(k.y - (m.y + m.height), k.x - (m.x + m.width))).toBeGreaterThanOrEqual(8);
    }
  });

test('宣判那一段的字幕一句一張，連著兩個短句也不併（Issue 790，設計師）', async ({ page }) => {
  const progress = structuredClone(seeds.ep1);
  progress.scenes.closing.verdict = '陪審團僵局';
  await page.addInitScript(
    (save) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-ep-auto', save);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
  );
  await page.goto('/');
  await resume(page);
  const seen = await throughVerdict(page);
  const first = seen.findIndex((s) => s.includes('下個月見，葛雷律師。'));
  expect(first, seen.join('｜')).toBeGreaterThanOrEqual(0);
  expect(seen[first]).not.toContain('我會帶更好的證人來。');
  expect(seen[first + 1]).toContain('我會帶更好的證人來。');
});
