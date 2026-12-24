import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { resume } from './seed';
import { enterCourt } from './desk';

/**
 * 法庭異議窗放得下（v93，體驗評測 g2-ce2218f、g2-681548c）：
 * - 理由按鈕的字不超出格子，中間那一區不橫向溢出（1100 英文 150% 原本四欄每格 78px，Speculation 要 113px）。
 * - 標題列的「生效中」不被擠成一兩個字寬的窄條（1100 英文 150% 原本 25px 寬）。
 * - 窗開著時陪審團還在畫面裡，不和異議窗重疊（字級 130–150% 原本推出 48–189px）。
 * - 「要異議嗎？」不斷在詞中；320 寬「不異議」不超出窗、頁面不橫向捲。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: unknown };

async function openCourt(
  page: Page,
  width: number,
  height: number,
  scale: number,
  lang: string,
  settings: Record<string, unknown> = {},
) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(
    ([s, l, sc, more]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-ep-auto', s);
      if (l === 'en') localStorage.setItem('lawgame-lang', 'en');
      localStorage.setItem(
        'lawgame-settings',
        JSON.stringify({ state: { textScale: sc, ...JSON.parse(more) }, version: 1 }),
      );
    },
    [
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: save.ep1 }),
      lang,
      scale,
      JSON.stringify(settings),
    ] as const,
  );
  await page.goto('/');
  await resume(page);
  await enterCourt(page);
  await page.waitForTimeout(1200);
}

async function openObjection(page: Page) {
  await page.locator('button.primary.wide:not(.locked)').first().click();
  await expect(page.locator('section.objection .row button').first()).toBeVisible();
  await page.waitForTimeout(2000);
}

for (const [width, height, scale, lang] of [
  [1100, 860, 1.5, 'en'],
  [1100, 860, 1.3, 'en'],
  [1100, 860, 1.5, 'zh'],
  [1100, 860, 1, 'en'],
  [1366, 860, 1, 'en'],
  [1366, 860, 1.5, 'en'],
  [1530, 860, 1, 'en'],
  [1530, 860, 1.5, 'en'],
  [1280, 860, 1.5, 'en'],
  [1280, 860, 1.5, 'zh'],
  [1100, 800, 1.5, 'en'],
  [1100, 800, 1.3, 'en'],
  [1100, 800, 1.5, 'zh'],
  [1280, 800, 1, 'en'],
  [1280, 800, 1, 'zh'],
  [1280, 800, 1.3, 'en'],
  [1280, 800, 1.5, 'en'],
  [1280, 800, 1.5, 'zh'],
  [1366, 768, 1, 'en'],
  [1366, 768, 1.5, 'en'],
  [360, 740, 1.5, 'zh'],
  [320, 640, 1.5, 'zh'],
  [320, 640, 1.5, 'en'],
] as [number, number, number, string][]) {
  test(`異議窗放得下（${width}×${height}・${scale * 100}%・${lang}）`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '桌機版面');
    await openCourt(page, width, height, scale, lang);
    const closed = await page.evaluate(() => {
      const body = document.querySelector('.stage-dock, .shell-body') as HTMLElement;
      return body.scrollWidth - body.clientWidth;
    });
    expect(closed, '中欄橫向可捲').toBeLessThanOrEqual(0);

    await openObjection(page);
    const m = await page.evaluate(() => {
      const bad: string[] = [];
      for (const b of document.querySelectorAll('section.objection button')) {
        const e = b as HTMLElement;
        if (e.scrollWidth > e.clientWidth + 0.5)
          bad.push(`${e.textContent} ${e.scrollWidth}>${e.clientWidth}`);
      }
      const body = document.querySelector('.stage-dock, .shell-body') as HTMLElement;
      const win = document.querySelector('section.objection')!.getBoundingClientRect();
      const ev = document.querySelector('.evidence-tab')!.getBoundingClientRect();
      const head = document.querySelector('.objection .in-effect.head') as HTMLElement | null;
      const fs = parseFloat(
        getComputedStyle(document.querySelector('section.objection')!).fontSize,
      );
      const jury = document.querySelector('.jurybox')!.getBoundingClientRect();
      const doc = document.scrollingElement!;
      return {
        bad,
        scroll: body.scrollWidth - body.clientWidth,
        head: head && head.offsetWidth ? +(head.offsetWidth / fs).toFixed(1) : null,
        juryOver: Math.round(jury.bottom - innerHeight),
        gaps: [win.left - jury.right, ev.left - win.right, innerHeight - win.bottom, win.top],
        docScroll: doc.scrollHeight - doc.clientHeight,
        docWide: doc.scrollWidth - doc.clientWidth,
        collapsed: document.querySelector('.jurybox')!.classList.contains('collapsed'),
        titleLines: (() => {
          const h2 = document.querySelector('section.objection h2') as HTMLElement;
          return Math.round(h2.offsetHeight / parseFloat(getComputedStyle(h2).lineHeight));
        })(),
        passOut: (() => {
          const sec = document.querySelector('section.objection')!.getBoundingClientRect();
          const p = document.querySelector('section.objection .pass')!.getBoundingClientRect();
          return Math.round(p.right - sec.right);
        })(),
      };
    });
    expect(m.bad, '按鈕字被切').toEqual([]);
    expect(m.scroll).toBeLessThanOrEqual(0);
    // 標題列夾著「生效中」時至少要 6em 寬（原本 1100 英文 150% 只剩 1.1em，一行一兩個字）。
    if (m.head !== null) expect(m.head, '「生效中」被擠成窄條').toBeGreaterThanOrEqual(6);
    // 桌機：陪審團整個在畫面裡（頁面就算多出幾 px 能捲，也捲不到被推出去的那段）。
    if (width >= 1024) {
      expect(m.juryOver, '陪審團被推出畫面').toBeLessThanOrEqual(0);
      expect(Math.min(...m.gaps), `異議窗壓到旁邊：${m.gaps}`).toBeGreaterThanOrEqual(0);
    }
    // 主詰問的左欄只有陪審團：1180 以上不收。
    if (width >= 1180) expect(m.collapsed, '陪審團被誤收').toBe(false);
    // 「要異議嗎？」一行，不斷在詞中（「要異／議嗎？」）；放不下時是「不異議」換到下一行。
    expect(m.titleLines, '標題斷行').toBe(1);
    expect(m.docWide, '頁面橫向可捲').toBeLessThanOrEqual(0);
    expect(m.passOut, '「不異議」超出窗').toBeLessThanOrEqual(0);
  });
}

/**
 * 收成刻痕條之後點開看臉（體驗評測 g2-8592d60）：展開的陪審團要整個在畫面裡，不能看得到卻捲不到；
 * 往上長、不出左欄，不碰中間的異議窗；Escape 和「陪審團 ▾」都收得起來，焦點回到刻痕條。
 * 桌機主詰問只有 1024–1179 寬會收（左欄放不下六張 56 寬的臉），其他寬度整片都在。
 */
for (const [width, height, scale, lang] of [
  [1100, 860, 1.5, 'en'],
  [1100, 860, 1.5, 'zh'],
  [1100, 720, 1.5, 'en'],
  [1024, 768, 1, 'zh'],
  [1024, 768, 1.3, 'en'],
  [320, 640, 1.5, 'en'],
  [320, 640, 1, 'zh'],
] as [number, number, number, string][]) {
  test(`點開看臉的陪審團整個在畫面裡（${width}×${height}・${scale * 100}%・${lang}）`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', '桌機版面');
    await openCourt(page, width, height, scale, lang);
    await openObjection(page);
    const strip = page.locator('.jb-strip');
    await expect(strip, '陪審團收成刻痕條').toBeVisible();
    const before = await page.locator('section.objection').boundingBox();
    await strip.click();
    await expect(page.locator('.jurybox .jb-grid')).toBeVisible();
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const box = document.querySelector('.jurybox')!;
      const jb = box.getBoundingClientRect();
      const col = document.querySelector('.stage-left')?.getBoundingClientRect() ?? jb;
      const doc = document.scrollingElement!;
      return {
        side: Math.round(Math.max(col.left - jb.left, jb.right - col.right)),
        spill: Math.round(
          Math.max(
            ...[...box.querySelectorAll('.jb-grid, .jb-grid > *, .jb-head')].map(
              (e) => e.getBoundingClientRect().right - jb.right,
            ),
          ),
        ),
        titleLines: (() => {
          const h = box.querySelector('.jb-head h2') as HTMLElement;
          return Math.round(h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight));
        })(),
        top: Math.round(jb.top),
        over: Math.round(jb.bottom - innerHeight),
        bg: getComputedStyle(box).backgroundColor,
        docWide: doc.scrollWidth - doc.clientWidth,
      };
    });
    expect(m.docWide, '頁面橫向可捲').toBeLessThanOrEqual(0);
    if (width < 1024) return;
    expect(m.over, '展開的陪審團超出下緣').toBeLessThanOrEqual(0);
    expect(m.top, '展開的陪審團超出上緣').toBeGreaterThanOrEqual(0);
    expect(m.side, '浮層超出左欄').toBeLessThanOrEqual(1);
    expect(m.spill, '臉凸出浮層').toBeLessThanOrEqual(0);
    expect(m.titleLines, '「陪審團 ▾」斷行').toBe(1);
    expect(m.bg, '浮層透明').not.toMatch(/^rgba/);
    // 異議窗不被擠動，理由按得到。
    expect(await page.locator('section.objection').boundingBox()).toEqual(before);
    await page.locator('section.objection .row button').first().click({ trial: true });

    // Escape 收起，焦點回到「點開看臉」；再點開，按「陪審團 ▾」收起，焦點一樣回來。
    await page.keyboard.press('Escape');
    await expect(strip, 'Escape 後焦點沒回到刻痕條').toBeFocused();
    await strip.click();
    const fold = page.locator('.jurybox.popped .jb-head button');
    await expect(fold).toBeFocused();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await fold.click();
    await expect(strip).toBeFocused();
    await expect(strip).toHaveAttribute('aria-expanded', 'false');

    // 視窗拉寬、放得下了：回到一般的整片面板；縮回去照樣收成刻痕條，整個在畫面裡。
    await page.setViewportSize({ width: 1366, height });
    await expect(page.locator('.jurybox:not(.popped):not(.collapsed) .jb-grid')).toBeVisible();
    await page.setViewportSize({ width, height });
    await expect(strip).toBeInViewport({ ratio: 1 });
  });
}

/** 筆錄抽屜打開時，最新一行要在紙上看得到（設計師 gate 2 第三輪第 1 項 A；2560×1440 介面放大後捲動也要對）。 */
for (const [width, height, scale, lang] of [
  [1280, 800, 1.5, 'en'],
  [1366, 768, 1.5, 'zh'],
  [2560, 1440, 1, 'zh'],
] as [number, number, number, string][]) {
  test(`打開筆錄看得到最新一句（${width}×${height}・${scale * 100}%・${lang}）`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', '桌機版面');
    test.setTimeout(120_000);
    await openCourt(page, width, height, scale, lang);
    const rows = () => page.locator('.record .rec-row[data-row]').count();
    // 一路「不異議」聽下去，寫到第 20 行以後、異議窗開著的那一刻停下。
    for (let i = 0; i < 16; i++) {
      const obj = page.locator('section.objection:not([data-off]) .row button').first();
      if (await obj.isVisible()) {
        if ((await rows()) >= 20) break;
        await page.locator('section.objection .pass').click();
      } else {
        await page.locator('button.primary.wide:not(.locked)').first().click();
      }
      await page.waitForTimeout(2500);
    }
    expect(await rows(), '筆錄還沒寫到第 20 行').toBeGreaterThanOrEqual(20);
    await page.locator('.rec-toggle').click();
    await page.waitForTimeout(400);
    const hits = await page.evaluate(() => {
      const all = [...document.querySelectorAll('.record .rec-row[data-row]')];
      const last = all.reduce((a, b) =>
        Number(b.getAttribute('data-row')) > Number(a.getAttribute('data-row')) ? b : a,
      );
      const r = last.getBoundingClientRect();
      return [r.top + 1, r.top + r.height / 2, r.bottom - 1].map((y) =>
        [0.1, 0.5, 0.9].every(
          (f) => !!document.elementFromPoint(r.left + r.width * f, y)?.closest('.record'),
        ),
      );
    });
    expect(hits, '最新一行沒露出來').toEqual([true, true, true]);
  });
}

/**
 * 手機從刻痕條點開陪審團，「陪審團 ▾」一行（體驗評測 g2-466083b）：
 * 原本 320 寬中文 150% 斷成「陪審／團 ▾」，英文 100／150%「▾」單獨掉到下一行。
 * 「顯示數值」開著時後面的摘要可以換行，但不撐出框。
 */
for (const [scale, lang, numbers] of [
  [1.5, 'zh', false],
  [1.5, 'zh', true],
  [1, 'en', false],
  [1, 'en', true],
  [1.5, 'en', false],
  [1.5, 'en', true],
] as [number, string, boolean][]) {
  test(`手機點開的「陪審團 ▾」一行（320×640・${scale * 100}%・${lang}・${numbers ? '顯示數值' : '不顯示數值'}）`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', '固定 320 寬');
    await openCourt(page, 320, 640, scale, lang, { showNumbers: numbers });
    const strip = page.locator('.jb-strip');
    await strip.scrollIntoViewIfNeeded();
    await strip.click();
    const fold = page.locator('.jurybox .jb-head h2 > button');
    await expect(fold).toBeVisible();
    const m = await page.evaluate(() => {
      const b = document.querySelector('.jurybox .jb-head h2 > button') as HTMLElement;
      const r = document.createRange();
      // 箭頭在手機是右上角的細箭頭（絕對定位），只量字。
      r.selectNodeContents(b.firstChild!);
      const tops = new Set([...r.getClientRects()].map((x) => Math.round(x.top)));
      const lh = parseFloat(getComputedStyle(b).lineHeight);
      const cs = getComputedStyle(b);
      const inner = b.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const box = document.querySelector('.jurybox')!.getBoundingClientRect();
      const head = [...document.querySelectorAll('.jurybox .jb-head, .jurybox .jb-head > *')].map(
        (e) => e.getBoundingClientRect().right - box.right,
      );
      const doc = document.scrollingElement!;
      return {
        lines: tops.size,
        rows: Math.round(inner / lh),
        spill: Math.round(Math.max(...head)),
        docWide: doc.scrollWidth - doc.clientWidth,
      };
    });
    if (process.env.SHOTS)
      await page.locator('.jurybox').screenshot({
        path: `${process.env.SHOTS}/r5-jury320-${scale * 100}-${lang}-${numbers ? 'num' : 'plain'}.png`,
      });
    expect(m.lines, '「陪審團 ▾」斷行').toBe(1);
    expect(m.rows, '按鈕高度不是一行').toBe(1);
    expect(m.spill, '標題列撐出框').toBeLessThanOrEqual(0);
    expect(m.docWide, '頁面橫向可捲').toBeLessThanOrEqual(0);
  });
}

/**
 * 陪審團工具組（圖例＋「顯示數值」）的對齊（設計師 #315 複查）：被擠到標題下面時每一列都靠左，中英一致；
 * 原本英文 150% 在工具組裡自己換成兩列、兩列都靠右貼框。桌機和標題同一列時照舊靠右，右緣貼標題列右緣。
 */
for (const [width, height, scale, lang, numbers] of [
  [320, 640, 1.5, 'en', false],
  [320, 640, 1.5, 'en', true],
  [320, 640, 1.5, 'zh', true],
  [1440, 900, 1, 'zh', false],
  [1440, 900, 1, 'en', false],
  [1100, 860, 1.5, 'en', false],
] as [number, number, number, string, boolean][]) {
  test(`陪審團工具組對齊（${width}×${height}・${scale * 100}%・${lang}・${numbers ? '顯示數值' : '不顯示數值'}）`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', '固定寬度');
    await openCourt(page, width, height, scale, lang, { showNumbers: numbers });
    const strip = page.locator('.jb-strip');
    if (await strip.isVisible()) {
      await strip.scrollIntoViewIfNeeded();
      await strip.click();
    }
    await expect(page.locator('.jurybox .jb-tools')).toBeVisible();
    const m = await page.evaluate(() => {
      const head = document.querySelector('.jurybox .jb-head')!.getBoundingClientRect();
      const h2 = document.querySelector('.jurybox .jb-head h2')!.getBoundingClientRect();
      const tools = document.querySelector('.jurybox .jb-tools')!;
      // 手機的工具組直接排進標題列（display: contents，Issue #739）：「顯示數值」和標題同一列時靠右、
      // 讓開右上角的箭頭；其他每一列照樣靠左。
      const flat = getComputedStyle(tools).display === 'contents';
      const t = flat ? head : tools.getBoundingClientRect();
      const all = [...tools.children].map((e) => e.getBoundingClientRect());
      const beside = flat ? all.filter((k) => k.top < h2.bottom - 0.5) : [];
      const kids = all.filter((k) => !beside.includes(k));
      // 工具組每一列最左邊那個的左緣
      const rows = new Map<number, number>();
      for (const k of kids) {
        const y = Math.round(k.top);
        rows.set(y, Math.min(rows.get(y) ?? Infinity, k.left));
      }
      return {
        below: flat || t.top >= h2.bottom - 0.5,
        beside: beside.map((k) => Math.round(head.right - k.right)),
        rowLefts: [...rows.values()].map((l) => Math.round(l - t.left)),
        right: Math.round(head.right - Math.max(...kids.map((k) => k.right))),
      };
    });
    expect(m.beside, '和標題同一列時沒有靠右讓開箭頭').toEqual(m.beside.map(() => 22));
    if (m.below)
      expect(m.rowLefts, '工具組換到標題下面時沒有靠左').toEqual(m.rowLefts.map(() => 0));
    else expect(m.right, '工具組和標題同一列時沒有靠右').toBeLessThanOrEqual(1);
  });
}

/** 陪審團浮層和遊戲選單同時開著：Esc 一次只關最上面那一層（選單），第二次才收陪審團（設計師 v93 第二道關卡裁定三-6）。 */
test('陪審團浮層和選單都開著：Esc 一次關一層', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌機版面');
  await openCourt(page, 1100, 800, 1.5, 'en');
  await openObjection(page);
  await page.locator('.jb-strip').click();
  await expect(page.locator('.jurybox .jb-grid')).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute('aria-modal', 'true');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.jurybox .jb-grid'), '第一次 Esc 連陪審團也收了').toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.jb-strip')).toBeVisible();
});
