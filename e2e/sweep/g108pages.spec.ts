/// <reference lib="dom" />
/**
 * v105：時間線頁、手機證據板（放 A、放 B、拿掉、換卡）、父親來電、盧卡斯頭像的表情。
 * 每一步拍圖，查蓋住、橫捲、字被切。輸出 /tmp/g/pages/。
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { deskState, resume } from '../seed';
import { audit } from './g107audit';

const dir = '/tmp/g/pages';
mkdirSync(dir, { recursive: true });
const load = (n: string) => JSON.parse(readFileSync(`e2e/fixtures/${n}.json`, 'utf8'));
const H = load('hung-jury').ep1;
const K = load('court-kowalski').ep1;
const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${s}\n`);

async function boot(p: Page, progress: unknown, lang: string, tag: string) {
  p.on('pageerror', (e) => say(`${tag} 頁面錯誤 ${e.message}`));
  await p.addInitScript(
    ([s, l]) => {
      if (sessionStorage.getItem('s')) return;
      sessionStorage.setItem('s', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-lang', l);
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }), lang] as const,
  );
  await p.goto('/');
  await resume(p);
  await beat(p);
}
async function beat(p: Page) {
  const b = p.locator('.place-beat');
  await p.waitForTimeout(500);
  if (await b.count()) await b.click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(300);
}
const base = (over: object) => ({
  episode: 'ep1',
  step: 0,
  choices: {},
  flags: [],
  ethics: [],
  cards: [],
  scenes: {},
  ...over,
});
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
  'heart-rate',
];
const PHONES = [
  [320, 568],
  [360, 640],
  [390, 844],
  [412, 839],
  [844, 390],
  [640, 360],
] as const;
const board = (p: Page) =>
  p.getByRole('button', { name: /^(證據板|Board|Evidence board)/ }).first();

for (const lang of ['zh', 'en']) {
  const lines = (w: number, h: number, tag: string, p: Page) => async () => {
    await p.setViewportSize({ width: w, height: h });
    await boot(
      p,
      base({
        scene: 7,
        cards: CARDS,
        // 舊版手動排過、還排錯的存檔。
        scenes: { investigate: deskState({ timeline: ['access-partial', 'ride-receipt'] }) },
      }),
      lang,
      tag,
    );
    await board(p).click();
    const entry = p.locator('.timeline-entry');
    say(`${tag} 入口：${(await entry.innerText()).replace(/\s+/g, ' ')}`);
    await entry.click();
    const panel = p.locator('.timeline-panel');
    await p.waitForTimeout(700);
    await p.screenshot({ path: `${dir}/${tag}-1.png` });
    say(`${tag} 列：${(await panel.locator('time').allInnerTexts()).join(' ｜ ')}`);
    say(`${tag} 查=${JSON.stringify(await p.evaluate(audit))}`);
    await panel.locator('li').last().scrollIntoViewIfNeeded();
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${dir}/${tag}-2.png` });
    const covered = await panel
      .locator('li')
      .last()
      .evaluate((e) => {
        e.scrollIntoView({ block: 'end' });
        const r = e.getBoundingClientRect();
        const t = document.elementFromPoint(r.x + 30, r.bottom - 6);
        return t && e.contains(t) ? '' : `${t?.tagName}.${String(t?.className).slice(0, 30)}`;
      });
    if (covered) say(`${tag} 最後一列捲到底後被「${covered}」蓋住`);
    // 重整：回得來，順序還在。
    await p.reload();
    await resume(p);
    await beat(p);
    await board(p).click();
    await entry.click();
    await expect(panel.locator('li')).not.toHaveCount(0);
    const back = p.getByRole('button', { name: /^← / }).first();
    if (await back.isVisible()) await back.click();
    else await p.locator('.q-item:not(.timeline-entry)').first().click();
    await p.waitForTimeout(500);
    say(`${tag} 離開後還在時間線=${await panel.isVisible()}`);
    await p.screenshot({ path: `${dir}/${tag}-3.png` });
  };
  test(`時間線 ${lang}`, async ({ page: p }, info) => {
    test.setTimeout(120_000);
    const s = p.viewportSize()!;
    await lines(s.width, s.height, `${info.project.name}-時間線-${lang}`, p)();
  });
  for (const [w, h] of PHONES) {
    test(`時間線 ${lang} ${w}x${h}`, async ({ page: p }, info) => {
      test.skip(info.project.name !== 'mobile');
      test.setTimeout(120_000);
      await lines(w, h, `時間線-${lang}-${w}x${h}`, p)();
    });
    test(`證據板 ${lang} ${w}x${h}`, async ({ page: p }, info) => {
      test.skip(info.project.name !== 'mobile');
      test.setTimeout(150_000);
      const tag = `板-${lang}-${w}x${h}`;
      await p.setViewportSize({ width: w, height: h });
      await boot(
        p,
        base({ scene: 7, cards: CARDS, scenes: { investigate: deskState() } }),
        lang,
        tag,
      );
      await board(p).click();
      const q = p.locator('.q-item:not(.done):not(.timeline-entry)').first();
      if (await q.isVisible()) await q.click();
      await expect(p.locator('.cork')).toBeVisible();
      await p.waitForTimeout(900);
      const rack = p.locator('.cork-rack:not(.marks) .cork-card');
      const filled = p.locator('.cork-focus.filled');
      let n = 0;
      let last: { y: number; rack: number } | null = null;
      const snap = async (what: string) => {
        await p.waitForTimeout(1300);
        const m = await p.evaluate(() => {
          const out: string[] = [];
          // 卡名截斷：文字比框大，或結尾是刪節號。
          for (const e of document.querySelectorAll<HTMLElement>(
            '.cork-card .cork-rack-line, .cork-focus.filled :is(b, strong, .cork-doc-name)',
          )) {
            if (e.closest('.cork-measure,[inert]') || !e.offsetWidth) continue;
            const t = e.innerText.trim();
            const c = e.closest('.cork-card, .cork-focus')!.getBoundingClientRect();
            const r = document.createRange();
            r.selectNodeContents(e);
            const b = r.getBoundingClientRect();
            if (/…$/.test(t)) out.push(`刪節「${t}」`);
            if (b.right > c.right + 1 || b.left < c.left - 1 || b.bottom > c.bottom + 1)
              out.push(`字出卡「${t.slice(0, 20)}」`);
          }
          const rack = document.querySelector('.cork-rack:not(.marks)');
          return {
            y: Math.round(scrollY),
            rack: Math.round(rack?.getBoundingClientRect().top ?? -1),
            names: [...document.querySelectorAll<HTMLElement>('.cork-rack:not(.marks) .cork-card')]
              .map((e) => e.innerText.replace(/\s+/g, ' ').trim())
              .join('／'),
            out,
          };
        });
        const jump = last ? ` 捲動 ${last.y}→${m.y} 牌架 ${last.rack}→${m.rack}` : '';
        last = m;
        say(
          `${tag} ${what}${jump}${m.out.length ? ` 字=${m.out.join('；')}` : ''} 查=${JSON.stringify(await p.evaluate(audit))}`,
        );
        if (what === '空') say(`${tag} 牌架：${m.names}`);
        await p.screenshot({ path: `${dir}/${tag}-${++n}${what}.png` });
      };
      await snap('空');
      await rack.first().tap();
      await expect(filled).toHaveCount(1);
      await snap('放A');
      await rack.nth(1).tap();
      await expect(filled).toHaveCount(2);
      await snap('放B');
      await filled.last().locator('.cork-pick').tap();
      await expect(filled).toHaveCount(1);
      await snap('拿掉B');
      await rack.nth(2).tap();
      await expect(filled).toHaveCount(2);
      await snap('換卡');
      const dots = p.locator('.cork-dots button');
      for (let k = 1; k < (await dots.count()); k++) {
        await dots.nth(k).tap();
        await snap(`第${k + 1}頁`);
      }
      await p
        .getByRole('radio', { name: /^(支持|Supports)/ })
        .first()
        .tap();
      await p.getByRole('button', { name: /^(連起來|Connect|Link)/ }).tap();
      await snap('連起來');
    });
  }

  const call = async (p: Page, tag: string) => {
    await boot(p, { ...H, scene: 47, step: 0 }, lang, tag);
    let prev = '';
    let n = 0;
    for (let i = 0; i < 60 && n < 20; i++) {
      await p.waitForTimeout(500);
      const info = p.locator('.call-info');
      const at = await p.evaluate(
        () => JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scene,
      );
      const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ').trim();
      if (t.replace(/\d\d:\d\d/g, '') !== prev) {
        prev = t.replace(/\d\d:\d\d/g, '');
        await p.waitForTimeout(700);
        const over = await p.evaluate(() => {
          const a = document.querySelector('.call-info')?.getBoundingClientRect();
          if (!a) return [];
          const out: string[] = [];
          if (a.left < 0 || a.right > innerWidth || a.top < 0) out.push('來電資訊出畫面');
          for (const s of ['.sub-card', '.menu-toggle', '.slate']) {
            const b = document.querySelector(s)?.getBoundingClientRect();
            if (
              b?.width &&
              a.right > b.left &&
              a.left < b.right &&
              a.bottom > b.top &&
              a.top < b.bottom
            )
              out.push(`壓到 ${s}`);
          }
          return out;
        });
        say(
          `${tag} ${n} [${at}] ${(await info.count()) ? `來電「${(await info.innerText()).replace(/\s+/g, ' ')}」` : ''} ${t.slice(0, 120)} 查=${JSON.stringify([...over, ...(await p.evaluate(audit))])}`,
        );
        await p.screenshot({ path: `${dir}/${tag}-${String(n++).padStart(2, '0')}.png` });
      }
      if (at > 47) break;
      const next = p.locator(
        'main button.primary:visible, .sub-actions > .next, .cine-next:visible',
      );
      const vo = p.locator('.vo-hit');
      if (await vo.count())
        await vo
          .first()
          .click()
          .catch(() => {});
      else if (await next.count())
        await next
          .first()
          .click({ timeout: 1500 })
          .catch(() => {});
    }
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `${dir}/${tag}-end.png` });
    say(`${tag} 到 ${(await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 80)}`);
    expect(
      await p.evaluate(() => JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scene),
    ).toBeGreaterThan(47);
  };
  test(`來電 ${lang}`, async ({ page: p }, info) => {
    test.setTimeout(120_000);
    await call(p, `${info.project.name}-來電-${lang}`);
  });
  for (const [w, h] of [
    [320, 568],
    [844, 390],
  ] as const)
    test(`來電 ${lang} ${w}x${h}`, async ({ page: p }, info) => {
      test.skip(info.project.name !== 'mobile');
      test.setTimeout(120_000);
      await p.setViewportSize({ width: w, height: h });
      await call(p, `來電-${lang}-${w}x${h}`);
    });
}

/** 筆錄抽屜裡盧卡斯每一句的頭像：圖檔、比例、大小。 */
const faces = (p: Page) =>
  p.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.speech[data-self]')].map((s) => {
      const i = s.querySelector('img');
      const r = i?.getBoundingClientRect();
      return `${
        /lucas\/(\w+)|(\w+)-(?:144|512)/
          .exec(i?.currentSrc ?? '')
          ?.slice(1)
          .filter(Boolean)[0] ?? '無圖'
      } ${Math.round(r?.width ?? 0)}x${Math.round(r?.height ?? 0)}${i && !i.naturalWidth ? ' 沒載入' : ''}「${s.innerText.replace(/\s+/g, ' ').slice(0, 26)}」`;
    }),
  );
for (const [scene, pick] of [
  [3, 0],
  [3, 1],
  [3, 2],
  [5, 0],
  [13, 0],
  [19, 0],
  [29, 0],
  [42, 1],
  [47, 0],
])
  test(`頭像 ${scene}-${pick}`, async ({ page: p }, info) => {
    test.setTimeout(120_000);
    const tag = `${info.project.name}-頭像-${scene}-${pick}`;
    const src = scene < 10 ? { ...K, scenes: {} } : H;
    await boot(p, { ...src, scene, step: 0 }, 'zh', tag);
    const seen = new Set<string>();
    for (let i = 0; i < 70; i++) {
      await p.waitForTimeout(350);
      const at = await p.evaluate(
        () => JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scene,
      );
      if (at !== scene) break;
      const open = p.getByRole('button', { name: '筆錄', exact: true });
      if (i % 4 === 3 && (await open.isVisible())) {
        await open.click();
        await p.waitForTimeout(500);
        const f = await faces(p);
        const fresh = f.filter((x) => !seen.has(x));
        fresh.forEach((x) => seen.add(x));
        if (fresh.some((x) => !x.startsWith('plain')))
          await p.screenshot({ path: `${dir}/${tag}-${i}.png` });
        await p.keyboard.press('Escape');
        await p.waitForTimeout(400);
      }
      for (const x of await faces(p)) seen.add(x);
      const opt = p.locator('main .choices button:visible');
      const next = p.locator(
        'main button.primary:visible, .sub-actions > .next, .cine-next:visible',
      );
      const vo = p.locator('.vo-hit');
      if (await vo.count())
        await vo
          .first()
          .click()
          .catch(() => {});
      else if (await opt.count())
        await opt
          .nth(Math.min(pick, (await opt.count()) - 1))
          .click({ timeout: 1500 })
          .catch(() => {});
      else
        await next
          .first()
          .click({ timeout: 1500 })
          .catch(() => {});
    }
    for (const x of seen) say(`${tag} ${x}`);
  });
