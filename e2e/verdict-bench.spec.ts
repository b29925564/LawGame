import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { throughVerdict } from './desk';

/**
 * 判決頁開頭的法官席那一格（設計師 11-06）：
 * 窗光跟著結果走（兩集各三組時刻）；每一層都解碼好才硬切進來，停 max(--dur-turn, 1.5 秒)，切黑 --dur-cut-black 再到裁決書；
 * 場記寫房間和時刻、沒有黃；略過連同四拍一起跳；減少動態照樣出這一格。
 * 存檔用 hung-jury.json（引擎跑出來的僵局），其餘結果只改 closing.verdict：這一格只看結果。
 */
const seeds = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as Record<'ep1' | 'ep2', { scenes: { closing: { verdict: string } } }>;

const CASES = [
  { ep: 'ep1', verdict: '無罪', slot: 'verdict-e1-1640', time: '16:40' },
  { ep: 'ep1', verdict: '有罪', slot: 'verdict-e1-164845', time: '16:48' },
  { ep: 'ep1', verdict: '陪審團僵局', slot: 'verdict-e1-1701', time: '17:01' },
  { ep: 'ep2', verdict: '無責', slot: 'verdict-e2-1610', time: '16:10' },
  { ep: 'ep2', verdict: '有責', slot: 'verdict-e2-1640', time: '16:40' },
  { ep: 'ep2', verdict: '陪審團僵局', slot: 'verdict-e2-1734', time: '17:34' },
] as const;
const ROOM = {
  zh: { ep1: '第三法庭', ep2: '第五法庭' },
  en: { ep1: 'Courtroom 3', ep2: 'Courtroom 5' },
} as const;

async function open(page: Page, ep: 'ep1' | 'ep2', verdict: string, lang: 'zh' | 'en') {
  const progress = structuredClone(seeds[ep]);
  progress.scenes.closing.verdict = verdict;
  await page.addInitScript(
    ([save, lang]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-ep-auto', save);
      if (lang === 'en') localStorage.setItem('lawgame-lang', 'en');
      // 記下這一格每一段開始的時間：等圖（wait）、停（hold）、切黑（black）、裁決書（form）。
      const marks: Record<string, number> = {};
      (window as unknown as { __bench: typeof marks }).__bench = marks;
      new MutationObserver(() => {
        const b = document.querySelector('.vbench');
        const ph = b?.getAttribute('data-phase');
        if (ph && !(ph in marks)) marks[ph] = performance.now();
        if (!b && marks.black && !marks.form && document.querySelector('.vdict'))
          marks.form = performance.now();
      }).observe(document, { subtree: true, childList: true, attributes: true });
    },
    [JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }), lang] as const,
  );
  await page.goto('/');
  await page
    .getByRole('button', { name: lang === 'en' ? /^Continue/ : /^繼續（/ })
    .first()
    .click();
}

const plateSrc = (page: Page) =>
  page.locator('.vbench .cam-stage[data-cam="bench"][data-on] .cam-plate img').first();

for (const c of CASES)
  test(`判決法官席：${c.ep} ${c.verdict} 用 ${c.slot}`, async ({ page }, info) => {
    await open(page, c.ep, c.verdict, 'zh');
    const bench = page.locator('.vbench');
    await expect(bench).toHaveAttribute('data-slot', c.slot);
    await expect(bench).toHaveAttribute('data-phase', 'hold');
    await expect(plateSrc(page)).toHaveAttribute('src', new RegExp(`bench-${c.slot}-p5[-.]`));
    // 場記和定場場記同一個版型（短槓＋地點），寫房間和時刻；短槓是 --cine-muted，不是黃。
    const slate = page.locator('.vbench-slate');
    await expect(slate).toHaveText(`${ROOM.zh[c.ep]}\u3000${c.time}`);
    const bar = await slate.evaluate((el) => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--cine-muted)';
      el.append(probe);
      const muted = getComputedStyle(probe).color;
      probe.remove();
      const b = getComputedStyle(el, '::before');
      return {
        content: b.content,
        bg: b.backgroundColor,
        muted,
        anim: getComputedStyle(el).animationName,
      };
    });
    expect(bar.content).toBe('""');
    expect(bar.bg).toBe(bar.muted);
    expect(bar.anim).toBe('none');
    if (process.env.SHOTS) {
      const dir = '/mnt/project-files/qa/court-ui/2026-11-06-verdict-bench';
      await page.screenshot({ path: `${dir}/${info.project.name}-${c.slot}-zh.png` });
    }
    // 停夠 1.5 秒，切黑一格，才是裁決書（四拍從這裡才開始）。
    await expect(page.locator('.vdict')).toHaveAttribute('data-stage', 'form');
    const m = await page.evaluate(
      () => (window as unknown as { __bench: Record<string, number> }).__bench,
    );
    expect(m.black - m.hold).toBeGreaterThanOrEqual(1500 - 20);
    expect(m.form - m.black).toBeGreaterThanOrEqual(83 - 20);
  });

test('判決法官席：英文介面讀 -en 的底圖，場記寫英文房間名和時刻', async ({ page }, info) => {
  await open(page, 'ep1', '有罪', 'en');
  await expect(page.locator('.vbench')).toHaveAttribute('data-phase', 'hold');
  await expect(plateSrc(page)).toHaveAttribute('src', /bench-verdict-e1-164845-p5-en[-.]/);
  await expect(page.locator('.vbench-slate')).toHaveText(`${ROOM.en.ep1} 16:48`);
  if (process.env.SHOTS)
    await page.screenshot({
      path: `/mnt/project-files/qa/court-ui/2026-11-06-verdict-bench/${info.project.name}-verdict-e1-164845-en.png`,
    });
});

test('判決法官席：等圖時是純黑，圖好了才切進來', async ({ page }) => {
  // 底圖晚到：這段時間只有黑，不出場記、不出立牌。
  // 檔名有建置雜湊（bench-verdict-e2-1610-p5-DN8kYs8_.webp）：以前寫成 p5\.webp 從來沒攔到，
  // 這個測試只是剛好在解碼的那幾十毫秒看到 wait；場景改成延遲載入後就看不到了（#404 CI）。
  await page.route(/bench-verdict-e2-1610-p5-[\w-]{8}\.webp$/, async (r) => {
    await new Promise((f) => setTimeout(f, 1200));
    await r.continue();
  });
  await open(page, 'ep2', '無責', 'zh');
  const bench = page.locator('.vbench');
  await expect(bench).toHaveAttribute('data-phase', 'wait');
  await expect(page.locator('.vbench .cam-frame')).toHaveAttribute('data-shot', 'black');
  await expect(page.locator('.vbench-slate')).toHaveCount(0);
  await expect(bench).toHaveAttribute('data-phase', 'hold', { timeout: 10_000 });
  await expect(page.locator('.vbench .cam-frame')).toHaveAttribute('data-shot', 'bench');
});

test('判決法官席：按略過，這一格連同四拍一起跳到陪審長宣判', async ({ page }) => {
  await open(page, 'ep1', '無罪', 'zh');
  await expect(page.locator('.vbench')).toHaveAttribute('data-phase', 'hold');
  await page.getByRole('button', { name: '略過' }).press('Escape');
  await expect(page.locator('.vbench')).toHaveCount(0);
  await expect(page.locator('.vdict')).toHaveCount(0);
  await throughVerdict(page);
  await expect(page.locator('.vdict')).toHaveAttribute('data-stage', 'done');
  await expect(page.getByRole('heading', { name: /無罪/ })).toBeVisible();
});

test('判決法官席：減少動態照樣出這一格，之後直接是陪審長宣判', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'ep2', '有責', 'zh');
  await expect(page.locator('.vbench')).toHaveAttribute('data-phase', 'hold');
  if (process.env.SHOTS)
    await page.screenshot({
      path: `/mnt/project-files/qa/court-ui/2026-11-06-verdict-bench/${info.project.name}-verdict-e2-1640-reduced.png`,
    });
  await throughVerdict(page);
  await expect(page.locator('.vdict')).toHaveAttribute('data-stage', 'done');
});

/** 1920 寬原圖上的位置（bench.json 的立牌框左緣、牆上那行字的右緣）。 */
const JUDGE_LEFT = 487;
const WORDS_RIGHT = 1213;

for (const [w, h] of [
  [412, 915],
  [360, 740],
  [320, 568],
] as const)
  test(`判決法官席：手機 ${w} 寬鋪滿螢幕，法官和牆上的字整個在框裡`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', '手機版面');
    await page.setViewportSize({ width: w, height: h });
    await open(page, 'ep1', '有罪', 'zh');
    await expect(page.locator('.vbench')).toHaveAttribute('data-phase', 'hold');
    const m = await page.evaluate(() => {
      const f = document.querySelector('.vbench .cam-frame')!.getBoundingClientRect();
      const st = document.querySelector('.vbench .cam-stage[data-cam="bench"]')!;
      const r = st.getBoundingClientRect();
      const s = r.width / 1920;
      return {
        s,
        frame: [f.left, f.top, f.right, f.bottom],
        left: (f.left - r.left) / s,
        right: (f.right - r.left) / s,
        wall: st.querySelector('.cam-wall')!.getBoundingClientRect().top,
        tubes: r.top + r.height * 0.225,
        wallEnd: st.querySelector('.cam-wall')!.getBoundingClientRect().bottom,
        panel: st.querySelector('.cam-panel')!.getBoundingClientRect().bottom,
        desk: r.top + r.height * 0.665,
      };
    });
    // 鏡頭就是整個螢幕，不是中間一條。
    for (const [k, v] of [0, 0, w, h].entries()) expect(Math.abs(m.frame[k] - v)).toBeLessThan(1);
    expect((JUDGE_LEFT - m.left) * m.s).toBeGreaterThanOrEqual(3);
    expect((m.right - WORDS_RIGHT) * m.s).toBeGreaterThanOrEqual(5);
    // 上緣接了牆、蓋過會切到一半的燈管；桌緣在畫面中段；下面接到畫面八成以下。
    expect(m.wall).toBeLessThanOrEqual(0.5);
    expect(m.wallEnd).toBeGreaterThanOrEqual(m.tubes);
    expect(m.desk).toBeGreaterThan(h * 0.5);
    expect(m.desk).toBeLessThan(h * 0.65);
    expect(m.panel).toBeGreaterThan(h * 0.8);
  });
