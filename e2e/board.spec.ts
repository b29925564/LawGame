/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// 連錯（設計師 P1-8a）：不抖、不用紅。線沒釘住、鬆脫淡出，兩張卡退回原位；說明是盧卡斯的鉛筆字。
const CARDS = ['watch-listed', 'heart-rate', 'chat-audit', 'watch-photo'];
async function board(page: Page, reduced?: boolean) {
  await page.goto('/');
  await page.evaluate(
    ([cards, reduced]) => {
      localStorage.setItem(
        'lawgame-ep-auto',
        JSON.stringify({
          version: 5,
          savedAt: Date.now(),
          label: 'x',
          progress: {
            episode: 'ep1',
            scene: 7,
            step: 0,
            choices: {},
            cards,
            flags: [],
            ethics: [],
            scenes: {},
          },
        }),
      );
      if (reduced) localStorage.setItem('rd.a11y.reducedmotion', '1');
    },
    [CARDS, reduced] as const,
  );
  await page.reload();
  await page.getByRole('button', { name: /^繼續/ }).first().click();
  await page
    .getByRole('button', { name: /^證據板/ })
    .first()
    .click();
  // 手機版先看疑問清單，點第一題才看到連線台。
  const first = page.getByRole('button', { name: /^01 / });
  if (await first.isVisible()) await first.click();
  const links = page.locator('section.links');
  for (const name of ['財物清單', '心率紀錄']) {
    const side = page.locator('.card.mini').filter({ hasText: name }).first();
    if (await side.isVisible()) await side.locator('.mini-btn').click();
    else {
      await links
        .getByRole('button', {
          name: /點板上的卡|Tap a card on the board|^放到 [AB]$|^Place in [AB]$/,
        })
        .first()
        .click();
      await page.locator('.card-sheet button').filter({ hasText: name }).first().click();
    }
  }
  await expect(page.locator('.cork-focus.filled')).toHaveCount(2);
  await links.getByRole('radio', { name: /^支持/ }).click();
  return links;
}

for (const reduced of [false, true])
  test(`連錯：線沒釘住，兩張卡回原位，說明用鉛筆寫${reduced ? '（減少動態）' : ''}`, async ({
    page,
  }) => {
    const links = await board(page, reduced);
    const hours = page.locator('.hours');
    const before = Number(/\d+/.exec((await hours.getAttribute('aria-label')) ?? '')?.[0]);
    await links.getByRole('button', { name: '連起來' }).click();
    // 原因寫在「連起來」同一列的便條上：便條紙、鉛筆字，兩個主題同一色。
    const note = links.locator('.bench-foot .board-note');
    await expect(note).toContainText('白花了 1 工時');
    await expect(note).toHaveCSS('font-family', /LXGW WenKai TC/);
    await expect(note).toHaveCSS('color', 'rgb(52, 64, 79)');
    // 工時留在原地換成新值，不閃紅。
    await expect(hours).toHaveAttribute('aria-label', new RegExp(`剩餘工時 ${before - 1} `));
    await expect(hours.locator('.swap-old')).toHaveCount(0);
    await expect(hours.locator('.swap')).toHaveText(String(before - 1));
    // 卡回原位、連線台清空；沒有任何東西在抖。
    await expect(page.locator('.cork-focus.filled')).toHaveCount(0);
    await expect(page.locator('.cork.missing')).toHaveCount(0);
    await expect(links.getByRole('button', { name: '連起來' })).toBeDisabled();
    await expect(page.locator('.shake, .shake-rel')).toHaveCount(0);
    await expect(note).toBeVisible();
  });

// 「放大」和 A／B（設計師 P2-6 r5）：貼在卡片上緣，一半在卡外、一半壓在白邊上；不進照片、不蓋圖釘。中英文都要放得下。
// 驗收「照片的影像範圍內沒有任何介面元件」：關係結也算，選最長的關係（說明機會／Shows opportunity）量。
// 小手機和窄桌機也量：卡窄的時候「放大」往卡角靠；桌機板子窄於 600px 改用手機板面。
for (const lang of ['zh', 'en'] as const)
  test(`光圈標記不壓照片、小籤不蓋圖釘（${lang}）`, async ({ page, isMobile }) => {
    await openBoard(
      page,
      lang,
      ['watch-listed', 'watch-photo'],
      [/驗屍照片|Autopsy photo/, /財物清單|Property inventory/],
    );
    await expect(page.locator('.cork-focus.filled .cork-print')).toHaveCount(2);
    await expect(page.locator('.cork .cork-zoom')).toHaveCount(2);
    if (!isMobile) {
      await page
        .locator('section.links')
        .getByRole('radio', { name: /^(說明機會|Shows opportunity)/ })
        .click();
      await expect(page.locator('.cork-knot')).toHaveText(/說明機會|Shows opportunity/);
    }
    await eachWidth(page, isMobile, async (width) =>
      expect(await markerProblems(page), `${width}px`).toEqual([]),
    );
  });

// 光圈裡的比對卡是玩家拉進來要讀的（設計師 P2-6 r6 第 2 條）：每一種寬度都沒有被截斷的行，卡跟著內容長高。
// 心率紀錄那張的最後一句「再無讀數。」原本在手機上被淡出。
for (const lang of ['zh', 'en'] as const)
  test(`比對卡的字全部放完（${lang}）`, async ({ page, isMobile }) => {
    await openBoard(
      page,
      lang,
      ['heart-rate', 'watch-photo', 'access-partial'],
      [/驗屍照片|Autopsy photo/, /心率紀錄|heart-rate/i],
    );
    const text = page.locator('.cork-focus.filled :is(.cork-doc-text, .cork-hand)');
    await expect(text.first()).toBeVisible();
    await eachWidth(page, isMobile, async (width) => {
      const cut = await text.evaluateAll((els) =>
        els
          .filter((e) => e.scrollHeight > e.clientHeight + 1)
          .map((e) => e.textContent?.slice(0, 20)),
      );
      expect(cut, `${width}px`).toEqual([]);
    });
  });

// 邊緣的卡不被板子切到（第一道關卡 N1）：英文卡名三行、板子矮的時候，內文少放幾行，還放不下才往上挪。
// 修之前 1440／1366 的最下排超出板子下緣 2–52px。
for (const lang of ['zh', 'en'] as const)
  test(`邊緣的卡不超出板子（${lang}）`, async ({ page, isMobile }) => {
    await openBoard(
      page,
      lang,
      [
        'ethan-accused',
        'ethan-ride',
        'ethan-message',
        'ethan-flee',
        'ethan-report',
        'ethan-trophy',
        'indictment',
        'watch-listed',
        'access-full',
        'blood-report',
      ],
      [/完整門禁|Full badge/, /起訴書|Indictment/],
    );
    await eachWidth(page, isMobile, async (width) => {
      const out = await page.evaluate(() => {
        const board = document.querySelector<HTMLElement>('.cork')!;
        const b = board.getBoundingClientRect();
        const s = getComputedStyle(board);
        const top = b.top + parseFloat(s.borderTopWidth);
        const left = b.left + parseFloat(s.borderLeftWidth);
        const inner = { t: top, b: top + board.clientHeight, l: left, r: left + board.clientWidth };
        return [...board.querySelectorAll<HTMLElement>('.cork-card')]
          .map((e) => ({ e, r: e.getBoundingClientRect() }))
          .filter(
            ({ r }) =>
              r.top < inner.t - 1 ||
              r.bottom > inner.b + 1 ||
              r.left < inner.l - 1 ||
              r.right > inner.r + 1,
          )
          .map(({ e }) => e.innerText.slice(0, 20));
      });
      expect(out, `${width}px`).toEqual([]);
      // 卡片標題整組不拆（「伊森的說法：」）也不能把字擠出卡邊（設計師 #246 r8）。
      const wide = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.cork-card :is(b, .cork-doc-name)')]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.innerText),
      );
      expect(wide, `${width}px`).toEqual([]);
    });
  });

/** 存一個第 7 場的檔、打開證據板，把兩張卡放上光圈（手機先點第一題）。 */
async function openBoard(page: Page, lang: 'zh' | 'en', cards: string[], picks: RegExp[]) {
  await page.goto('/');
  await page.evaluate(
    ([lang, cards]) => {
      localStorage.setItem(
        'lawgame-ep-auto',
        JSON.stringify({
          version: 5,
          savedAt: Date.now(),
          label: 'x',
          progress: {
            episode: 'ep1',
            scene: 7,
            step: 0,
            choices: {},
            cards,
            flags: [],
            ethics: [],
            scenes: {},
          },
        }),
      );
      if (lang === 'en') localStorage.setItem('lawgame-lang', 'en');
    },
    [lang, cards] as const,
  );
  await page.reload();
  await page
    .getByRole('button', { name: /^(繼續|Continue)/ })
    .first()
    .click();
  await page
    .getByRole('button', { name: /^(證據板|Board)/ })
    .first()
    .click();
  const first = page.getByRole('button', { name: /^01 / });
  if (await first.isVisible()) await first.click();
  for (const name of picks) {
    const side = page.locator('.card.mini').filter({ hasText: name }).first();
    if (await side.isVisible()) await side.locator('.mini-btn').click();
    else {
      await page
        .getByRole('button', {
          name: /點板上的卡|Tap a card on the board|^放到 [AB]$|^Place in [AB]$/,
        })
        .first()
        .click();
      await page.locator('.card-sheet button').filter({ hasText: name }).first().click();
    }
  }
  await expect(page.locator('.cork-focus.filled')).toHaveCount(2);
}

/**
 * 手機量 412／360／320，桌機量 1440／1366／1280／1024；每換一次寬度，等版面穩定再量。
 * 穩定 ＝ 沒有在跑的轉場，而且卡、標記、照片的框連續幾個畫格都不動：換寬度後板子量測、重排、再起轉場是一連串的，
 * 只看「這一刻沒有在跑的轉場」會在負載下落在下一段轉場開始之前，量到轉場中途的位置。
 */
async function eachWidth(page: Page, isMobile: boolean, check: (width: number) => Promise<void>) {
  const height = page.viewportSize()!.height;
  for (const width of isMobile ? [412, 360, 320] : [1440, 1366, 1280, 1024]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      const w = window as unknown as { __sig?: string; __still?: number };
      delete w.__sig;
      w.__still = 0;
    });
    await page.waitForFunction(
      () => {
        const running = document
          .getAnimations()
          .some(
            (a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity,
          );
        if (running) return false;
        const sig = [
          ...document.querySelectorAll(
            '.cork-focus, .cork-print, .cork .cork-tag, .cork .cork-zoom, .cork .cork-knot',
          ),
        ]
          .map((e) => {
            const r = e.getBoundingClientRect();
            return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 10)).join(',');
          })
          .join(';');
        const w = window as unknown as { __sig?: string; __still?: number };
        w.__still = sig === w.__sig ? (w.__still ?? 0) + 1 : 0;
        w.__sig = sig;
        return (w.__still ?? 0) >= 8;
      },
      undefined,
      { polling: 'raf' },
    );
    await check(width);
  }
}

async function markerProblems(page: Page) {
  return page.evaluate(() => {
    type P = [number, number];
    // 卡片歪了又放大：用實際的變形算照片四角和圖釘中心（畫面座標）。
    const map = (e: HTMLElement, el: HTMLElement, pts: P[]) => {
      const cs = getComputedStyle(e);
      const m = new DOMMatrix(cs.transform === 'none' ? undefined : cs.transform);
      const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
      let x = 0;
      let y = 0;
      for (let n: HTMLElement | null = el; n && n !== e; n = n.offsetParent as HTMLElement | null) {
        x += n.offsetLeft;
        y += n.offsetTop;
      }
      const box = e.getBoundingClientRect();
      // 變形後的框和沒變形時的框，左上角差多少：用原點反推。
      const at = (px: number, py: number) => m.transformPoint(new DOMPoint(px - ox, py - oy));
      const corners = [
        at(0, 0),
        at(e.offsetWidth, 0),
        at(e.offsetWidth, e.offsetHeight),
        at(0, e.offsetHeight),
      ];
      const dx = box.left - Math.min(...corners.map((p) => p.x));
      const dy = box.top - Math.min(...corners.map((p) => p.y));
      return pts.map(([px, py]) => {
        const q = at(x + px, y + py);
        return [dx + q.x, dy + q.y] as P;
      });
    };
    // 兩個凸多邊形有沒有重疊（分離軸）。
    const overlap = (a: P[], b: P[]) => {
      for (const poly of [a, b])
        for (let i = 0; i < poly.length; i++) {
          const [x1, y1] = poly[i];
          const [x2, y2] = poly[(i + 1) % poly.length];
          const pa = a.map(([x, y]) => x * (y1 - y2) + y * (x2 - x1));
          const pb = b.map(([x, y]) => x * (y1 - y2) + y * (x2 - x1));
          if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa))
            return false;
        }
      return true;
    };
    const out: string[] = [];
    const markers = Array.from(
      document.querySelectorAll<HTMLElement>('.cork .cork-tag, .cork .cork-zoom, .cork .cork-knot'),
    ).map((t) => ({ name: t.textContent, r: t.getBoundingClientRect() }));
    for (const card of Array.from(document.querySelectorAll<HTMLElement>('.cork-focus.filled'))) {
      const print = card.querySelector<HTMLElement>('.cork-print')!;
      const pick = card.querySelector<HTMLElement>('.cork-pick')!;
      const photo = map(card, print, [
        [0, 0],
        [print.offsetWidth, 0],
        [print.offsetWidth, print.offsetHeight],
        [0, print.offsetHeight],
      ]);
      const pin = getComputedStyle(pick, '::before');
      const [pc] = map(card, pick, [
        [pick.offsetWidth / 2, parseFloat(pin.top) + parseFloat(pin.height) / 2],
      ]);
      const pr =
        (parseFloat(pin.width) / 2) * (card.getBoundingClientRect().width / card.offsetWidth);
      for (const { name, r } of markers) {
        const rect: P[] = [
          [r.left, r.top],
          [r.right, r.top],
          [r.right, r.bottom],
          [r.left, r.bottom],
        ];
        if (overlap(rect, photo)) out.push(`${name} is over a photo`);
        // 圖釘：圓和標記的矩形不能相交。
        const nx = Math.max(r.left, Math.min(pc[0], r.right));
        const ny = Math.max(r.top, Math.min(pc[1], r.bottom));
        if (Math.hypot(nx - pc[0], ny - pc[1]) < pr) out.push(`${name} covers a pin`);
      }
    }
    return out;
  });
}
