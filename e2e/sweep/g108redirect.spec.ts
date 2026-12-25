/// <reference lib="dom" />
/**
 * v105：檢方再主詰問逐句演（瑞秋、柯瓦斯基，有卡、沒卡、緘默權），每句拍圖和查重疊；
 * 演到一半重整；用 v104（BASE104）打到詰問中、詰問結束、休庭的存檔接著玩。輸出 /tmp/g/redirect/。
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { endCross, enterCourt } from '../desk';
import { resume } from '../seed';

const OLD = process.env.BASE104 ?? 'http://localhost:4174';
const dir = '/tmp/g/redirect';
mkdirSync(dir, { recursive: true });
const load = (n: string) => JSON.parse(readFileSync(`e2e/fixtures/${n}.json`, 'utf8')).ep1;
type Opt = { exposed: string[]; without?: string[]; theory?: string };

const rachel = ({ exposed, without = [], theory = 'doubt' }: Opt) => {
  const p = structuredClone(load('court-kowalski'));
  const court = structuredClone(load('hung-jury').scenes['court-rachel']);
  court.claims['rc-2250'].lock = 'strong';
  court.claims['rc-meeting'].lock = 'strong';
  p.scene = 22;
  p.step = 0;
  p.cards = [...p.cards, 'meeting-name'].filter((c) => !without.includes(c));
  p.scenes['plea-morrow'].exposed = exposed;
  // 陪審員要跟瑞秋那場的心證同一批，不然缺人的心證會變成壞檔。
  p.scenes['voir-dire'] = structuredClone(load('hung-jury').scenes['voir-dire']);
  p.scenes.theory = { chosen: theory, skipped: false };
  const log = [{ who: '法官', text: '辯方可以詰問瑞秋・艾德勒。' }];
  p.scenes['court-rachel'] = { ...court, stage: 'cross', i: 7, log };
  return p;
};
const kowalski = ({ exposed, without = [] }: Opt) => {
  const p = structuredClone(load('court-kowalski'));
  p.scene = 18;
  p.step = 0;
  p.flags = [...p.flags, 'prelim-watch', 'prelim-access'];
  p.cards = p.cards.filter((c: string) => !without.includes(c));
  p.scenes['plea-morrow'].exposed = exposed;
  return p;
};
async function boot(p: Page, raw: string, lang: string, base = '') {
  await p.addInitScript(
    ([s, l]) => {
      if (sessionStorage.getItem('s')) return;
      sessionStorage.setItem('s', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-lang', l);
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [raw, lang] as const,
  );
  await p.goto(`${base}/`);
  await resume(p);
}
const wrap = (progress: unknown) =>
  JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress });
const auto = (p: Page) =>
  p.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return localStorage.getItem('lawgame-ep-auto')!;
  });
const tab = (p: Page, n: number) =>
  p.getByRole('button', { name: new RegExp(`(證詞|Testimony|Claim|Statement) ${n}$`) });
const next = (p: Page) => p.locator('.sub-actions > .next');
const recess = (p: Page) => p.locator('.recess-page');

/** 從開場、直接詰問走到交互詰問。 */
async function toCross(p: Page) {
  const claim = p.locator('article.claim');
  if (await claim.isVisible()) return;
  await enterCourt(p);
  const go = p.getByRole('button', { name: /^(開始交互詰問|Begin cross.*)$/ });
  const pass = p.getByRole('button', { name: /^(不異議|No objection|Let it pass)$/ });
  for (let i = 0; i < 160 && !(await claim.isVisible()); i++) {
    if (await go.isVisible()) await go.press('Enter').catch(() => {});
    else if (await pass.isVisible()) await pass.press('Enter').catch(() => {});
    else
      await p
        .locator('button.primary:visible:not(.locked)')
        .first()
        .press('Enter', { timeout: 800 })
        .catch(() => {});
    await p.waitForTimeout(250);
  }
  await expect(claim).toBeVisible();
}
async function confront(p: Page, n: number, arg: string) {
  await tab(p, n).press('Enter');
  const steps = p.locator('.steps > li');
  for (const i of [0, 1]) {
    await expect(steps.nth(2)).toBeVisible();
    const ask = steps.nth(i).locator('button').first();
    if (await ask.count()) {
      await ask.press('Enter');
      await expect(steps.nth(i)).toHaveClass('done');
    }
    await expect(p.locator('.finish > .locked')).toHaveCount(0, { timeout: 20_000 });
  }
  await steps
    .nth(2)
    .locator('button.pick', { hasText: new RegExp(`(論點|Argument) ${arg}`) })
    .press('Enter');
  await expect(
    tab(p, n)
      .locator('.tick')
      .or(p.getByRole('heading', { name: /詰問結束|Cross.*(over|ended|complete)/ }))
      // v104 三項都問完會直接演到緘默權。
      .or(p.getByRole('button', { name: /^休庭$/ }))
      .first(),
  ).toBeVisible({ timeout: 20_000 });
  await expect(p.locator('.finish > .locked')).toHaveCount(0, { timeout: 20_000 });
}
/** 卡、字幕、人頭有沒有疊；繼續按不按得到；字幕有沒有出畫面。 */
const look = (p: Page) =>
  p.evaluate(() => {
    const out: string[] = [];
    const box = (s: string) => document.querySelector(s)?.getBoundingClientRect();
    const c = box('.redirect-card');
    const s = box('.sub-card');
    const b = document.querySelector<HTMLElement>('.sub-actions > .next');
    if (c && s && c.bottom > s.top + 1 && c.right > s.left && c.left < s.right)
      out.push('卡壓字幕');
    if (c && (c.top < 0 || c.left < 0 || c.right > innerWidth)) out.push('卡出畫面');
    if (s && (s.top < 0 || s.bottom > innerHeight + 1)) out.push('字幕出畫面');
    if (b) {
      const r = b.getBoundingClientRect();
      const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!t || !b.contains(t)) out.push('繼續按不到');
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('橫捲');
    const img = document.querySelector<HTMLImageElement>('.redirect-card img');
    if (img && !img.naturalWidth) out.push('卡圖沒載入');
    return out;
  });
async function play(p: Page, tag: string, say: (s: string) => void, stopAt = 99) {
  const seen: string[] = [];
  for (let i = 0; i < 24; i++) {
    await p.waitForTimeout(700);
    if (await recess(p).isVisible()) break;
    if (!(await next(p).isVisible())) {
      await p.waitForTimeout(300);
      continue;
    }
    const cam = await p.locator('.court-plate').first().getAttribute('data-cam');
    const t = (await p.locator('.sub-card').innerText()).replace(/\s+/g, ' ').slice(0, 90);
    const card = await p.locator('.redirect-card').count();
    seen.push(t);
    say(
      `${i} [${cam}]${card ? `[卡 ${await p.locator('.redirect-card').innerText()}]` : ''} ${t} 查=${JSON.stringify(await look(p))} 鈕=${await next(p).innerText()}`,
    );
    await p.screenshot({ path: `${dir}/${tag}-${String(i).padStart(2, '0')}.png` });
    if (i === stopAt) return seen;
    await next(p).click();
  }
  await expect(recess(p)).toBeVisible({ timeout: 10_000 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${dir}/${tag}-recess.png` });
  expect(new Set(seen).size, '有句子演了兩次').toBe(seen.length);
  return seen;
}
const KINDS: Record<string, { who: string; opt: Opt; ask: [number, string][]; fifth?: boolean }> = {
  瑞秋有卡沒卡: {
    who: 'r',
    opt: { exposed: ['arg-b', 'arg-c'], without: ['watch-photo'] },
    ask: [
      [2, 'C'],
      [1, 'B'],
    ],
  },
  瑞秋緘默: {
    who: 'r',
    opt: { exposed: ['arg-b', 'arg-d'], theory: 'rachel' },
    ask: [
      [1, 'B'],
      [2, 'C'],
      [3, 'D'],
    ],
    fifth: true,
  },
  柯瓦斯基有卡沒卡: {
    who: 'k',
    opt: { exposed: ['arg-a', 'arg-b', 'arg-d'], without: ['watch-photo'] },
    ask: [
      [1, 'A'],
      [2, 'B'],
      [3, 'D'],
    ],
  },
};
const start = async (p: Page, k: string, lang: string, base = '') => {
  const { who, opt } = KINDS[k];
  await boot(p, wrap(who === 'r' ? rachel(opt) : kowalski(opt)), lang, base);
  await toCross(p);
};
const leave = async (p: Page, fifth?: boolean) => {
  await p.waitForTimeout(1200);
  const end = p.getByRole('heading', { name: /詰問結束/ });
  if (fifth || (await end.isVisible())) await p.locator('button.next').first().click();
  else await endCross(p);
};
for (const k of Object.keys(KINDS)) {
  for (const lang of ['zh', 'en'])
    test(`演 ${k} ${lang}`, async ({ page: p }, info) => {
      test.setTimeout(150_000);
      const tag = `${info.project.name}-${k}-${lang}`;
      const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${tag} ${s}\n`);
      p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
      await start(p, k, 'zh');
      for (const [n, a] of KINDS[k].ask) await confront(p, n, a);
      if (lang === 'en' && KINDS[k].fifth) {
        // 緘默權這種停在「詰問結束」：在那裡就換語言會直接到休庭頁，所以改在選單外切不了，只看讀回來是什麼。
        await auto(p);
        await p.evaluate(() => localStorage.setItem('lawgame-lang', 'en'));
        await p.reload();
        await resume(p);
        await p.waitForTimeout(1500);
        const r = await recess(p).isVisible();
        say(
          `停在詰問結束時重整：休庭頁=${r} 有緘默權=${/incriminat/i.test(await p.locator('main').innerText())}`,
        );
        await p.screenshot({ path: `${dir}/${tag}-reload-at-end.png` });
        return;
      }
      if (lang === 'en') {
        // 詰問用中文按，演的時候換英文：存檔重讀後從同一個地方演。
        await auto(p);
        await p.evaluate(() => localStorage.setItem('lawgame-lang', 'en'));
        await p.reload();
        await resume(p);
        await p.waitForTimeout(1500);
        const done = p.getByRole('button', {
          name: /^(Finish cross|End cross|Done with cross|Cross complete|No further questions)/i,
        });
        if (await done.first().isVisible()) await done.first().click();
        else await p.locator('button.next, .finish button').first().click();
        await p.waitForTimeout(500);
        const sure = p.locator('.finish button', { hasText: /sure|confirm|end/i });
        if (!(await next(p).isVisible()) && (await sure.count())) await sure.last().click();
      } else await leave(p, KINDS[k].fifth);
      await play(p, tag, say);
    });
  test(`中斷 ${k}`, async ({ page: p }, info) => {
    test.setTimeout(200_000);
    const tag = `${info.project.name}-中斷-${k}`;
    const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${tag} ${s}\n`);
    p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
    await start(p, k, 'zh');
    for (const [n, a] of KINDS[k].ask) await confront(p, n, a);
    await leave(p, KINDS[k].fifth);
    await play(p, tag, say, 2);
    const at = JSON.parse(await auto(p)).progress.scene;
    await p.reload();
    await resume(p);
    await p.waitForTimeout(1500);
    say(
      `重整後：休庭頁=${await recess(p).isVisible()} 再主詰問還在演=${await next(p).isVisible()} ${(await p.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 200)}`,
    );
    await p.screenshot({ path: `${dir}/${tag}-after.png` });
    for (let i = 0; i < 40; i++) {
      if (JSON.parse(await auto(p)).progress.scene > at) break;
      await p
        .locator('button.next:visible, button.primary:visible')
        .first()
        .click({ timeout: 1500 })
        .catch(() => {});
      await p.waitForTimeout(500);
    }
    const now = JSON.parse(await auto(p)).progress.scene;
    say(`離開休庭：場 ${at} → ${now}`);
    expect(now).toBeGreaterThan(at);
  });
  test(`v104 存檔 ${k}`, async ({ page: p, browser }, info) => {
    test.setTimeout(400_000);
    const tag = `${info.project.name}-舊檔-${k}`;
    const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${tag} ${s}\n`);
    const { ask, fifth } = KINDS[k];
    await start(p, k, 'zh', OLD);
    const saves: [string, string][] = [];
    await confront(p, ...ask[0]);
    saves.push(['詰問中', await auto(p)]);
    for (const a of ask.slice(1)) await confront(p, ...a);
    saves.push(['都問完', await auto(p)]);
    await leave(p, fifth);
    await p.waitForTimeout(1500);
    saves.push(['休庭', await auto(p)]);
    for (const [name, raw] of saves) {
      const c = await browser.newContext({ ...info.project.use, baseURL: undefined });
      const q = await c.newPage();
      q.on('pageerror', (e) => say(`${name} 頁面錯誤 ${e.message}`));
      await boot(q, raw, 'zh', String(info.project.use.baseURL ?? 'http://localhost:4173'));
      await q.waitForTimeout(1500);
      const at = JSON.parse(raw).progress.scene;
      const st = Object.values(JSON.parse(raw).progress.scenes).at(-1) as { stage?: string };
      say(
        `${name}（${st.stage}）讀進來：${(await q.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 110)}`,
      );
      await q.screenshot({ path: `${dir}/${tag}-${name}.png` });
      if (name === '詰問中') for (const a of ask.slice(1)) await confront(q, ...a);
      if (!(await recess(q).isVisible())) {
        await leave(q, fifth);
        await play(q, `${tag}-${name}`, say);
      }
      let now = at;
      for (let i = 0; i < 40 && now === at; i++) {
        await q
          .locator('button.next:visible, button.primary:visible')
          .first()
          .click({ timeout: 1500 })
          .catch(() => {});
        await q.waitForTimeout(500);
        now = JSON.parse(await auto(q)).progress.scene;
      }
      say(`${name} 接著玩：場 ${at} → ${now}`);
      expect(now).toBeGreaterThan(at);
      await c.close();
    }
  });
}
