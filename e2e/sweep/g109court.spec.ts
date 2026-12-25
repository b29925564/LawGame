/// <reference lib="dom" />
/**
 * v106：出示論點四種（拿對、拿錯、還沒鋪陳就出示、被異議），逐格記鏡頭、字幕、耐心、陪審團；
 * 還有出示到一半重整。輸出 /tmp/g/court/。
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from '../desk';
import { resume } from '../seed';
import { audit } from './g107audit';

const dir = '/tmp/g/court';
mkdirSync(dir, { recursive: true });
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
async function boot(p: Page, lang: string) {
  await p.addInitScript(
    ([s, l]) => {
      if (sessionStorage.getItem('s')) return;
      sessionStorage.setItem('s', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-lang', l);
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: K }), lang] as const,
  );
  await p.goto('/');
  await resume(p);
  await enterCourt(p);
  const claim = p.locator('article.claim');
  const pass = p.getByRole('button', { name: /^(不異議|No objection|Let it pass)$/ });
  for (let i = 0; i < 160 && !(await claim.isVisible()); i++) {
    if (await pass.isVisible()) await pass.press('Enter').catch(() => {});
    else
      await p
        .locator('button.primary:visible:not(.locked)')
        .first()
        .press('Enter', { timeout: 800 })
        .catch(() => {});
    await p.waitForTimeout(200);
  }
  await expect(claim).toBeVisible();
}
/** 從現在起每格記：鏡頭、正在說的字幕、卡、耐心、陪審團人數；相同的併成一段，附停留毫秒。 */
const watch = (p: Page) =>
  p.evaluate(() => {
    const seen: { k: string; t: number }[] = [];
    Object.assign(window, { seen });
    const tick = () => {
      const subs = [...document.querySelectorAll<HTMLElement>('.cam-sub')]
        .filter((e) => {
          const c = getComputedStyle(e);
          return c.visibility === 'visible' && +c.opacity > 0.5;
        })
        .map((e) => e.innerText.replace(/\s+/g, ' ').trim())
        .join(' ／ ');
      const k = [
        document.querySelector('.court-cam')?.getAttribute('data-shot'),
        document.querySelector('.present-card') ? '卡' : '',
        document.querySelector('.patience')?.getAttribute('aria-label') ?? '',
        subs,
      ].join('|');
      if (seen.at(-1)?.k !== k) seen.push({ k, t: performance.now() });
      requestAnimationFrame(tick);
    };
    tick();
  });
const report = (p: Page) =>
  p.evaluate(() => {
    const s = (window as unknown as { seen: { k: string; t: number }[] }).seen;
    return s.map((x, i) => `${Math.round((s[i + 1]?.t ?? performance.now()) - x.t)}ms ${x.k}`);
  });
const court = (p: Page) =>
  p.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scenes['court-kowalski'];
  });
const step = (p: Page, i: number) => p.locator('.steps > li').nth(i).locator('button').first();
const show = (p: Page, a: string) =>
  p.locator('.steps button.pick', { hasText: new RegExp(`(論點|Argument) ${a}`) }).first();
/** 真的點（不是鍵盤），點之前捲到看得見。 */
async function tap(p: Page, b: ReturnType<Page['locator']>) {
  await b.scrollIntoViewIfNeeded();
  await b.click();
  await p.waitForTimeout(500);
  await expect(p.locator('.finish > .locked')).toHaveCount(0, { timeout: 30_000 });
  await p.waitForTimeout(1100);
}
const CASES: Record<string, { ask: number[]; arg: string }> = {
  拿對: { ask: [0, 1], arg: 'A' },
  拿錯: { ask: [0, 1], arg: 'B' },
  沒鋪陳: { ask: [0], arg: 'A' },
  全沒問: { ask: [], arg: 'A' },
};
for (const lang of ['zh', 'en'])
  for (const [kind, { ask, arg }] of Object.entries(CASES))
    test(`出示 ${kind} ${lang}`, async ({ page: p }, info) => {
      test.setTimeout(150_000);
      const tag = `${info.project.name}-${kind}-${lang}`;
      const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${tag} ${s}\n`);
      p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
      await boot(p, lang);
      for (const i of ask) await tap(p, step(p, i));
      const b = show(p, arg);
      await b.scrollIntoViewIfNeeded();
      await watch(p);
      await b.click();
      for (let i = 1; i <= 6; i++) {
        await p.waitForTimeout(1000);
        await p.screenshot({ path: `${dir}/${tag}-${i}s.png` });
      }
      await expect(p.locator('.finish > .locked')).toHaveCount(0, { timeout: 30_000 });
      for (const s of await report(p)) say(s);
      say(`查=${JSON.stringify(await p.evaluate(audit))}`);
      const log = await court(p);
      say(
        `筆錄：${log.log
          .slice(-4)
          .map((l: { who: string; text: string }) => `${l.who}：${l.text}`)
          .join(' ｜ ')}`,
      );
    });
test('出示到一半重整', async ({ page: p }, info) => {
  test.setTimeout(150_000);
  const tag = `${info.project.name}-重整`;
  const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${tag} ${s}\n`);
  p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
  await boot(p, 'zh');
  for (const i of [0, 1]) await tap(p, step(p, i));
  await show(p, 'A').click();
  await p.waitForTimeout(700);
  await p.reload();
  await resume(p);
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${dir}/${tag}.png` });
  const st = await court(p);
  say(`耐心 ${st.patience}，證詞 ${JSON.stringify(st.claims)}`);
  say(
    `筆錄：${st.log
      .slice(-4)
      .map((l: { text: string }) => l.text)
      .join(' ｜ ')}`,
  );
  await expect(p.locator('article.claim')).toBeVisible();
  // 再出示一次，走得下去。
  await tap(p, show(p, 'A'));
  say(`再出示：${JSON.stringify((await court(p)).claims)}`);
});
