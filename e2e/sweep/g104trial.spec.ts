/// <reference lib="dom" />
/**
 * 整場庭審亂按到集尾：第一天到判決、尾聲。每種畫面拍一張，查按鈕被蓋、橫捲、卡住；REL=1 時每 25 步重新整理一次。
 * SEEDS=1,2 選亂數種子。結果寫 /tmp/g/trial.txt。
 */
import { test, type Page } from '@playwright/test';
import { appendFileSync, readFileSync, mkdirSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
const EP2 = {
  episode: 'ep2',
  choices: {},
  flags: [],
  ethics: [],
  scenes: {},
  cards: ['arg-a', 'arg-b', 'arg-c', 'arg-d', 'pharmacy', 'app-log'],
};
const audit = (p: Page) =>
  p.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('橫捲');
    for (const b of document.querySelectorAll<HTMLElement>(
      'button.primary, .steps button, .objections button, main ul.stack li button',
    )) {
      const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2,
        y = r.top + r.height / 2;
      if (!r.width || y < 0 || y > innerHeight || x < 0 || x > innerWidth) continue;
      if (
        b.closest('[inert]') ||
        (b as HTMLButtonElement).disabled ||
        getComputedStyle(b).visibility === 'hidden'
      )
        continue;
      let clip = false;
      for (let a = b.parentElement; a; a = a.parentElement) {
        const c = getComputedStyle(a);
        if (c.overflowY !== 'visible') {
          const q = a.getBoundingClientRect();
          if (y > q.bottom || y < q.top) clip = true;
        }
      }
      if (clip) continue;
      const t = document.elementFromPoint(x, y);
      if (t && !b.contains(t) && !t.contains(b))
        out.push(
          `「${b.innerText.trim().slice(0, 14)}」被 ${t.tagName}.${String(t.className).slice(0, 30)} 蓋住`,
        );
    }
    return out.slice(0, 4);
  });
const cont = async (p: Page) => {
  await p.getByRole('button', { name: /^繼續（/ }).click();
  await p.waitForTimeout(900);
};
for (const ep of ['ep1', 'ep2'] as const)
  for (const sd of (process.env.SEEDS ?? '1,2').split(',').map(Number))
    test(`trial ${ep} ${sd}`, async ({ page: p }, info) => {
      test.setTimeout(420_000);
      if (process.env.W)
        await p.setViewportSize({ width: +process.env.W, height: +(process.env.H ?? 844) });
      const tag = `${info.project.name}${process.env.W ?? ''}-${ep}-${sd}${process.env.REL ? 'r' : ''}`;
      const dir = `/tmp/g/trial/${tag}`;
      mkdirSync(dir, { recursive: true });
      const say = (s: string) => appendFileSync('/tmp/g/trial.txt', `${tag} ${s}\n`);
      let r = sd * 7919;
      const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
      p.on('pageerror', (e) => say(`頁面錯誤 ${e.message.slice(0, 150)}`));
      const prog = ep === 'ep1' ? { ...K, scene: 18, step: 0 } : { ...EP2, scene: 16, step: 0 };
      await p.addInitScript(
        (s) => {
          localStorage.setItem('rd.dev.intro', '0');
          if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
        },
        JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: prog }),
      );
      await p.goto('/');
      await cont(p);
      const seen = new Set<string>(),
        bad = new Set<string>();
      let last = '',
        same = 0,
        n = 0,
        sc = -1;
      for (let i = 0; i < 900; i++) {
        const s = await p.evaluate(() => ({
          m:
            (document.querySelector('main')?.className ?? '') +
            '|' +
            (document.querySelector('main')?.getAttribute('data-screen') ?? '') +
            '|' +
            (document.querySelector('main')?.getAttribute('data-court') ?? ''),
          w: !!document.querySelector('.objections'),
          b: [...document.querySelectorAll<HTMLElement>('button.primary')]
            .filter((x) => x.offsetWidth)
            .map((x) => x.innerText.trim().slice(0, 10))
            .join(','),
          sc: JSON.parse(localStorage.getItem('lawgame-ep-auto') ?? '{}').progress?.scene as number,
          t: document.body.innerText.length + document.body.innerText.slice(-300),
        }));
        if (s.sc !== sc) {
          say(`第 ${i} 步 → 場 ${s.sc}`);
          sc = s.sc;
        }
        const sig = `${s.m}|${s.b}|${s.w}`;
        if (!seen.has(sig) && seen.size < 90) {
          seen.add(sig);
          await p.waitForTimeout(700);
          await p.screenshot({ path: `${dir}/${String(++n).padStart(2, '0')}-s${s.sc}.png` });
        }
        for (const a of await audit(p))
          if (!bad.has(a)) {
            bad.add(a);
            say(`場${s.sc} ${a}（${s.m}）`);
            await p.screenshot({ path: `${dir}/bad${bad.size}.png` });
          }
        same = s.t === last ? same + 1 : 0;
        last = s.t;
        if (same === 60) {
          say(`卡住：場${s.sc} ${s.m} 按鈕=${s.b}`);
          await p.screenshot({ path: `${dir}/stuck.png` });
          break;
        }
        if (await p.locator('.act-actions').isVisible()) {
          say(`集尾卡，共 ${i} 步，畫面 ${seen.size} 種`);
          break;
        }
        // 結辯那一場重整會從結辯演出重放（v106 宣判變長），25 步演不完：到了那場只重整一次。
        const late = s.sc === (ep === 'ep1' ? 28 : 21);
        if (process.env.REL && i % 25 === 24 && !(late && seen.has('late'))) {
          if (late) seen.add('late');
          await p.reload();
          await cont(p);
          continue;
        }
        const click = (l: ReturnType<Page['locator']>) => l.click({ timeout: 900 }).catch(() => {});
        const has = (l: ReturnType<Page['locator']>) => l.first().isVisible();
        const vo = p.locator('.vo-hit'),
          pass = p.getByRole('button', { name: '不異議' }),
          prep = p.locator('.prep-card');
        const sure = p.getByRole('button', { name: '確定結束詰問' });
        const step = p.locator('article.claim .steps button:enabled'),
          ask = p.locator('main ul.stack li button:enabled');
        const tabs = p.locator('nav[aria-label="證詞"] button');
        const picks = p.locator(
          'main .pick:enabled, main button.choice:enabled, main .choices button:enabled',
        );
        const give = p.getByRole('button', { name: '開始結辯' });
        if (await has(give)) {
          await click(p.getByRole('button', { name: /論點$/ }).first());
          const args = p.locator('main .pick-name').filter({ hasText: /^論點/ });
          for (let k = 0; k < Math.min(3, await args.count()); k++) await click(args.nth(k));
          await click(p.getByRole('button', { name: '訴求基調' }));
          await click(
            p
              .locator('main .pick-name')
              .filter({ hasText: /邏輯|程序正義/ })
              .first(),
          );
          await click(give);
          await p.waitForTimeout(800);
        } else if (await has(vo)) await click(vo.first());
        else if (await has(pass)) {
          const obj = p.locator('.objections button:enabled');
          if (rnd() < 0.3 && (await obj.count()))
            await click(obj.nth(Math.floor(rnd() * (await obj.count()))));
          else await click(pass);
        } else if (await has(prep)) {
          await click(prep.nth(Math.floor(rnd() * (await prep.count()))));
          await p.waitForTimeout(300);
          await click(p.getByRole('button', { name: /^(就這樣準備|直接傳喚)$/ }));
          await p.waitForTimeout(900);
        } else if (await has(sure)) await click(sure);
        else if ((await has(step)) && rnd() < 0.85) {
          if (rnd() < 0.15 && (await tabs.count()) > 1)
            await click(tabs.nth(Math.floor(rnd() * (await tabs.count()))));
          await click(step.nth(Math.floor(rnd() * (await step.count()))));
          await p.waitForTimeout(500);
        } else if ((await has(ask)) && rnd() < 0.8) {
          await click(ask.nth(Math.floor(rnd() * (await ask.count()))));
          await p.waitForTimeout(400);
        } else if ((await has(picks)) && rnd() < 0.6) {
          await click(picks.nth(Math.floor(rnd() * (await picks.count()))));
          const tone = p.getByRole('button', { name: '訴求基調' });
          if (await has(tone)) await click(tone);
        } else {
          const go = p.locator('button.primary:visible:enabled:not(.locked)');
          if (await go.count()) await click(go.first());
          // v106：還有證詞沒問完時「詰問完畢」不是黃的。
          else if (await has(p.getByRole('button', { name: '詰問完畢' })))
            await click(p.getByRole('button', { name: '詰問完畢' }).first());
          else
            await click(
              p
                .locator('main button:visible:enabled')
                .filter({ hasNotText: /筆錄|選單|證據|略過/ })
                .last(),
            );
        }
        await p.waitForTimeout(180);
      }
    });
