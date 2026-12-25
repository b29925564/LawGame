/// <reference lib="dom" />
/**
 * v106：只解疑問 01 就收工，一路打到判決（理論、開場陳述、結辯都要有內容），第三幕一題都不答。
 * 前半照步驟真的查，協商之後亂按到集尾。每種畫面拍一張。結果寫 /tmp/g/thin/log.txt。
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startDepo, sitDown, throughSubs } from '../desk';
import { delegate, hours, next, readFact, solve, until } from './playx';

const root = '/tmp/g/thin';
mkdirSync(root, { recursive: true });
const auto = (p: Page) =>
  p.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress;
  });

test('只解疑問 01 打到集尾', async ({ page: p }, info) => {
  test.setTimeout(600_000);
  const tag = info.project.name;
  let n = 0;
  const say = (s: string) => appendFileSync(`${root}/log.txt`, `${tag} ${s}\n`);
  const shot = async (name: string) => {
    await p.waitForTimeout(700);
    await p.screenshot({ path: `${root}/${tag}-${String(++n).padStart(2, '0')}-${name}.png` });
  };
  const text = async () => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
  await p.addInitScript(() => {
    if (localStorage.getItem('lawgame-ep-auto')) return;
    localStorage.setItem('rd.dev.intro', '0');
    localStorage.setItem(
      'lawgame-ep-auto',
      JSON.stringify({
        version: 5,
        savedAt: 1,
        label: 'x',
        progress: {
          episode: 'ep1',
          scene: 7,
          step: 0,
          choices: {},
          flags: [],
          ethics: [],
          scenes: {},
          cards: ['ethan-accused', 'ethan-ride', 'ethan-message', 'indictment'],
        },
      }),
    );
  });
  await p.goto('/');
  await p.getByRole('button', { name: /^繼續（/ }).click();
  await p.waitForTimeout(600);
  await until(p, p.getByRole('button', { name: /^卷宗( \d+)?$/ }));
  await readFact(p, /看守所財物清單/, [/智慧手錶 1 支/]);
  await delegate(p, /智慧手錶/);
  await p.getByRole('button', { name: '證據板' }).click();
  await solve(p, '伊森說是沃斯叫他上去的', ['手錶通知紀錄', /伊森的說法：訊息被收回/], /支持/, 1);
  const wrap = async (kind: string) => {
    const back = p.getByRole('button', { name: '← 全部疑問' });
    if (await back.isVisible()) await back.click();
    await p.getByRole('button', { name: '結束調查' }).click();
    await p.waitForTimeout(500);
    await p.getByRole('button', { name: /確定結束/ }).click();
    const stay = p.getByRole('button', { name: '再查下去' });
    for (let i = 0; i < 10 && !(await stay.isVisible()); i++) {
      await p
        .locator('.sub-actions > .next')
        .click({ timeout: 2000 })
        .catch(() => {});
      await p.waitForTimeout(500);
    }
    await expect(stay).toBeVisible();
    await shot(`${kind}-海爾問`);
  };
  const h = await hours(p);
  await wrap('二幕');
  await p.getByRole('button', { name: '再查下去' }).click();
  await p.waitForTimeout(500);
  say(`第二幕按再查下去：工時 ${h}→${await hours(p)}`);
  expect(await hours(p)).toBe(h);
  await wrap('二幕再');
  await p.reload();
  await p.getByRole('button', { name: /^繼續（/ }).click();
  await p.waitForTimeout(1200);
  say(`在海爾那兩個選項重整：${(await text()).slice(0, 120)}`);
  if (!(await p.getByRole('button', { name: '就到這裡' }).isVisible())) await wrap('重整後');
  await throughSubs(p, /^出席預審$/, undefined, /^就到這裡$/);
  const ask = p.getByText('只問一題。讓他把哪句話說死？');
  await until(p, ask, 40);
  await ask.locator('xpath=..').getByRole('button').first().click();
  await until(p, p.getByRole('button', { name: /^卷宗( \d+)?$/ }), 80);
  await wrap('三幕');
  await p.getByRole('button', { name: '就到這裡' }).click();
  await until(
    p,
    p
      .locator('main[data-screen="deposition"], main.deposition')
      .or(p.getByRole('button', { name: /^(開始錄取|開始)/ })),
    12,
  ).catch(() => {});
  say(`第三幕收工後場 ${(await auto(p)).scene}`);
  await startDepo(p);
  await p.getByRole('button', { name: /妳說妳聽見隔壁有人倒地/ }).click();
  await p.getByRole('button', { name: '結束錄取' }).click();
  await next(p);
  await sitDown(p);
  await shot('協商');
  await p.getByRole('button', { name: '建議撐下去' }).click();
  await p.getByRole('button', { name: '離席' }).click();
  await p.waitForTimeout(400);
  const c = p.locator('.commit-bar button.commit');
  if (await c.isVisible()) await c.click();
  await p.waitForTimeout(800);

  // 之後亂按：每種畫面拍一張，理論、開場、結辯把字記下來。
  const seen = new Set<string>();
  let last = '';
  let same = 0;
  let sc = -1;
  const click = (l: ReturnType<Page['locator']>) =>
    l
      .first()
      .click({ timeout: 900 })
      .catch(() => {});
  for (let i = 0; i < 900; i++) {
    const s = await p.evaluate(() => ({
      m: `${document.querySelector('main')?.className}|${document.querySelector('main')?.getAttribute('data-screen')}|${document.querySelector('main')?.getAttribute('data-report')}`,
      sc: JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scene as number,
      t: document.body.innerText,
      b: [...document.querySelectorAll<HTMLElement>('button.primary')]
        .filter((x) => x.offsetWidth)
        .map((x) => x.innerText.trim().slice(0, 10))
        .join(),
    }));
    if (s.sc !== sc) say(`第 ${i} 步 → 場 ${(sc = s.sc)}`);
    const sig = `${s.sc}|${s.m}|${s.b}`;
    if (!seen.has(sig) && seen.size < 90) {
      seen.add(sig);
      await shot(`s${s.sc}`);
      if ([14, 17, 28].includes(s.sc)) say(`場${s.sc}：${(await text()).slice(0, 700)}`);
    }
    same = s.t === last ? same + 1 : 0;
    last = s.t;
    if (same === 60) {
      await shot('卡住');
      throw new Error(`卡住 場${s.sc} ${s.m} ${s.b}`);
    }
    if (await p.locator('.act-actions').isVisible()) {
      say(`集尾卡，共 ${i} 步`);
      return;
    }
    const has = (l: ReturnType<Page['locator']>) => l.first().isVisible();
    const btn = (x: RegExp) => p.getByRole('button', { name: x });
    const doubt = p.locator('button.theory-card', { hasText: '合理懷疑' });
    const promise = p.locator('main button', { hasText: /你們會/ });
    const step = p.locator('article.claim .steps button:enabled');
    if (await has(btn(/^開始結辯$/))) {
      const args = p.locator('main .pick-name').filter({ hasText: /^論點/ });
      say(`結辯論點 ${await args.count()}：${(await args.allInnerTexts()).join('／')}`);
      await click(args);
      await click(btn(/^訴求基調$/));
      await click(p.locator('main .pick-name').filter({ hasText: /邏輯|程序正義/ }));
      await shot('結辯選好');
      await click(btn(/^開始結辯$/));
      await p.waitForTimeout(1000);
    } else if ((await has(doubt)) && (await doubt.isEnabled())) {
      const cards = p.locator('button.theory-card');
      for (const card of await cards.all())
        say(
          `理論 ${(await card.isEnabled()) ? '可' : '鎖'} ${(await card.innerText()).replace(/\s+/g, ' ').slice(0, 160)}`,
        );
      await click(doubt);
      await click(btn(/^以這個理論開庭$/));
    } else if (
      (await has(promise)) &&
      (await promise.first().getAttribute('aria-pressed')) !== 'true' &&
      !seen.has('promise')
    ) {
      seen.add('promise');
      say(`承諾：${(await promise.allInnerTexts()).join('／')}`);
      await click(promise);
      await shot('承諾');
    } else if (await has(p.locator('.vo-hit'))) await click(p.locator('.vo-hit'));
    else if (await has(btn(/^不異議$/))) await click(btn(/^不異議$/));
    else if (await has(p.locator('.prep-card'))) {
      await click(p.locator('.prep-card'));
      await click(btn(/^(就這樣準備|直接傳喚)$/));
      await p.waitForTimeout(600);
    } else if (await has(btn(/^確定結束詰問$/))) await click(btn(/^確定結束詰問$/));
    else if ((await has(step)) && same < 3 && i % 4 !== 3) {
      await click(step);
      await p.waitForTimeout(500);
    } else {
      const go = p.locator('button.primary:visible:enabled:not(.locked)');
      if (await go.count()) await click(go);
      // v106：還有證詞沒問完時「詰問完畢」不是黃的。
      else if (await has(btn(/^詰問完畢$/))) await click(btn(/^詰問完畢$/));
      else
        await click(
          p
            .locator('main button:visible:enabled')
            .filter({ hasNotText: /筆錄|選單|證據|略過/ })
            .last(),
        );
    }
    await p.waitForTimeout(200);
  }
  throw new Error('900 步還沒到集尾');
});
