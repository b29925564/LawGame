/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { deskState, resume, seed } from './seed';

// v100 第二道關卡 G7、G8、G13：手機證據板的字讀得到、一屏放得下、同一條規則不講三次。
const CARDS = [
  'ethan-accused',
  'ethan-ride',
  'ethan-message',
  'indictment',
  'watch-listed',
  'access-partial',
  'sophie-home',
  'ride-receipt',
  'watch-notice',
  'car-statement',
  'watch-photo',
];
const HINT_LINK = '把兩張卡連起來，發現會出現在下面。';
const HINT_ANSWER = '先連線，得到發現';

async function open(page: Page, lang: string, more: object = {}) {
  await page.goto('/');
  await seed(
    page,
    {
      episode: 'ep1',
      scene: 7,
      cards: CARDS,
      scenes: {
        investigate: {
          hours: 20,
          timeline: [],
          spent: 4,
          marked: [],
          readDocs: [],
          jobs: [],
          mail: [],
          openMail: [],
          link: { cards: [], relation: null },
          found: [],
          badLinks: 0,
          linkNote: null,
          attempts: {},
          confirmed: [],
          submissions: 0,
          wrong: 0,
          report: [],
          feedback: {},
          motions: {},
          flags: [],
          wrapped: false,
          ...(more as object),
        },
      },
    },
    { lang },
  );
  await page.reload();
  await resume(page);
  const beat = page.locator('.place-beat');
  await page.waitForTimeout(300);
  if (await beat.count()) await beat.click();
  await page
    .getByRole('button', { name: /^(證據板|Board)/ })
    .first()
    .click();
  const q = page.locator('.q-item:not(.done):not(.timeline-entry)').first();
  await expect(q).toBeVisible();
  await q.click();
  await expect(page.locator('.cork')).toBeVisible();
  await page.waitForTimeout(700);
}

/** 從牌架放兩張卡，等捲動停下來。 */
async function placeTwo(page: Page) {
  const rack = page.locator('.cork-rack:not(.marks) .cork-card');
  await rack.first().click();
  await expect(page.locator('.cork-focus.filled')).toHaveCount(1);
  await page.waitForTimeout(600);
  await rack.first().click();
  await expect(page.locator('.cork-focus.filled')).toHaveCount(2);
  await page.waitForTimeout(1200);
}

/**
 * 卡上每一段字合成以後（吊燈 multiply、暖光）的對比：同一個畫面拍兩張，
 * 一張把字變透明（量紙），一張把字的框塗成字色（量墨），同一點相除。
 */
async function contrasts(page: Page) {
  const boxes = await page.evaluate(() => {
    const css = document.createElement('style');
    css.id = 'probe';
    css.textContent =
      '.cork-strings,.cork-tag,.cork-zoom,.cork-rack.marks{visibility:hidden!important}' +
      '.cork *{transition:none!important;animation:none!important}' +
      '[data-ink]{color:transparent!important}[data-ink] *{color:transparent!important}';
    const els = [
      ...document.querySelectorAll<HTMLElement>(
        ':is(.cork-rack:not(.marks), .cork-focus.filled) :is(.cork-doc-name, .cork-index-head b, .cork-index-head span, .cork-hand, .cork-doc-text, .cork-strip b)',
      ),
    ].filter((e) => e.textContent?.trim() && !e.closest('.cork-measure'));
    const out = els.map((e) => {
      const r = e.getBoundingClientRect();
      e.dataset.ink = getComputedStyle(e).color;
      return {
        text: e.textContent!.trim().slice(0, 12),
        pts: [0.05, 0.3, 0.6, 0.95].flatMap((x) =>
          [0.25, 0.5, 0.7].map((y) => [r.left + r.width * x, r.top + r.height * y]),
        ),
      };
    });
    document.head.append(css);
    return out;
  });
  const read = async () => {
    const png = (await page.screenshot({ scale: 'css' })).toString('base64');
    return page.evaluate(
      async ([png, boxes]) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0);
        const lin = (v: number) => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return boxes.map((b) =>
          b.pts.map(([x, y]) => {
            if (x < 1 || y < 1 || x > c.width - 2 || y > c.height - 2) return null;
            const d = g.getImageData(Math.round(x), Math.round(y), 1, 1).data;
            return 0.2126 * lin(d[0]) + 0.7152 * lin(d[1]) + 0.0722 * lin(d[2]);
          }),
        );
      },
      [png, boxes] as const,
    );
  };
  const paper = await read();
  await page.evaluate(() => {
    for (const e of document.querySelectorAll<HTMLElement>('[data-ink]'))
      e.style.setProperty('background', e.dataset.ink!, 'important');
  });
  const ink = await read();
  return boxes.map((b, i) => ({
    text: b.text,
    min: Math.min(
      ...paper[i].map((p, k) => {
        const q = ink[i][k];
        return p === null || q === null ? Infinity : (p + 0.05) / (q + 0.05);
      }),
    ),
  }));
}

for (const [w, h] of [
  [390, 844],
  [412, 839],
])
  test(`手機 ${w}×${h}：放好兩張卡，牌架、A／B、關係、「連起來」在同一屏，卡上的字 ≥ 4.5:1`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, 'zh-TW');
    // 還沒有發現：答案只有一列。
    const bar = page.locator('.answer-bar');
    expect((await bar.boundingBox())!.height, '答案列收成一列').toBeLessThanOrEqual(60);
    await expect(bar).toContainText('答案');
    await expect(bar.locator('.tries i')).toHaveCount(3);
    await expect(bar.locator('button')).toHaveCount(0);

    await placeTwo(page);
    const m = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return {
        head: r('.wb-head').bottom,
        bar: r('.answer-bar').top,
        rack: r('.cork-rack:not(.marks)').top,
        foot: r('.bench-ops .bench-foot').bottom,
      };
    });
    expect(m.rack, '牌架在題目列下面').toBeGreaterThanOrEqual(m.head);
    expect(m.foot, '「連起來」在答案列上面').toBeLessThanOrEqual(m.bar);

    const all = await contrasts(page);
    expect(all.length).toBeGreaterThan(5);
    for (const x of all) expect(x.min, `「${x.text}」的對比`).toBeGreaterThanOrEqual(4.5);
  });

test('手機：答案空著時只有一列；放進發現才展開成槽位和「提交」，剛點的便條不被蓋住（Issue #695）', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'zh-TW', { found: ['l-called'] });
  const bar = page.locator('.answer-bar');
  expect((await bar.boundingBox())!.height, '答案空著').toBeLessThanOrEqual(60);
  await expect(bar).toContainText('點一條發現放到這裡');
  const note = page.locator('.found-list .found').first();
  await note.click();
  await expect(bar.locator('.slot-card.filled')).toHaveCount(1);
  await expect(bar.getByRole('button', { name: /^提交/ })).toBeVisible();
  await expect
    .poll(async () => {
      const n = (await note.boundingBox())!;
      return (await bar.boundingBox())!.y - (n.y + n.height);
    })
    .toBeGreaterThanOrEqual(-1);
});

test('手機：連起來以後，新發現整張在答案列上面，文字不截（Issue #593、#695）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'zh-TW');
  const slots = page.locator('button.cork-empty');
  for (const name of ['手錶通知紀錄', '叫車收據']) {
    await slots.first().click();
    await page.locator('.card-sheet button').filter({ hasText: name }).first().click();
    await page.waitForTimeout(600);
  }
  await page.getByRole('radio', { name: /^支持/ }).click();
  // 線拉直：不蓋到右卡的卡名和時間。
  const over = await page.evaluate(() => {
    const line = document.querySelector('.cork-string path')!.getBoundingClientRect();
    const b = document.querySelectorAll('.cork-focus.filled')[1];
    const r = document.createRange();
    r.selectNodeContents(b.querySelector('b, strong')!);
    return line.bottom - r.getBoundingClientRect().top;
  });
  expect(over, '線的最低點壓到卡名').toBeLessThanOrEqual(2);
  await page.getByRole('button', { name: '連起來' }).click();
  const note = page.locator('.found-list .found').first();
  await expect(note).toBeVisible();
  const bar = page.locator('.answer-bar');
  await expect
    .poll(async () => {
      const n = (await note.boundingBox())!;
      const top = (await page.locator('.wb-head').boundingBox())!;
      return Math.min((await bar.boundingBox())!.y - (n.y + n.height), n.y - (top.y + top.height));
    })
    .toBeGreaterThanOrEqual(-1);
  const text = note.locator('.found-text');
  expect(await text.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
});

for (const [w, h] of [
  [390, 844],
  [1440, 900],
])
  test(`${w}：羅根那句在畫面上時，連線規則不再用提示講第二次`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, 'zh-TW');
    await expect(page.locator('.desk-teach')).toContainText('兩張卡連得起來才是發現');
    await expect(page.getByText(HINT_LINK)).toHaveCount(0);
    await expect(page.getByText(HINT_ANSWER)).toHaveCount(0);
  });

test('手機：第三幕唯一一題確認後，那一頁和時間線都有「結束調查」，答案列疊在它上面（Issue #593）', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await seed(page, {
    episode: 'ep1',
    scene: 10,
    cards: ['arrest-report', 'no-warning', 'car-statement', 'arg-miranda'],
    scenes: {
      pretrial: deskState({
        hours: 5,
        found: ['l-no-warning'],
        attempts: { 'q-miranda': { cards: ['l-no-warning'] } },
        confirmed: ['q-miranda'],
      }),
    },
  });
  await page.reload();
  await resume(page);
  const beat = page.locator('.place-beat');
  await page.waitForTimeout(300);
  if (await beat.count()) await beat.click();
  await page
    .getByRole('button', { name: /^證據板/ })
    .first()
    .click();
  const end = page.getByRole('button', { name: '結束調查' });
  await page.locator('.q-item:not(.timeline-entry)').first().click();
  await expect(end).toBeInViewport({ ratio: 1 });
  const bar = (await page.locator('.answer-bar').boundingBox())!;
  expect(bar.y + bar.height, '答案列在底列上面').toBeLessThanOrEqual(
    (await page.locator('.shell-foot').boundingBox())!.y + 1,
  );
  await page.getByRole('button', { name: '← 全部疑問' }).click();
  await page.locator('.timeline-entry').click();
  await expect(end).toBeInViewport({ ratio: 1 });
});
