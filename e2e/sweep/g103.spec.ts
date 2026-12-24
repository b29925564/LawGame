/// <reference lib="dom" />
/** v102 擋件補驗（5bde6df）：詰問完畢、同點連按、陪審團面板。結果寫 /tmp/g/103.txt。 */
import { test, type Page } from '@playwright/test';
import { appendFileSync, readFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
const st = (p: Page) =>
  p.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    const g = JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress;
    const c = g.scenes['court-kowalski'] ?? {};
    return {
      scene: g.scene,
      stage: c.stage,
      patience: c.patience,
      n: c.log?.length,
      claims: JSON.stringify(c.claims),
    };
  });
async function toLast(p: Page) {
  await p.addInitScript(
    (s) => {
      if (sessionStorage.getItem('s')) return;
      sessionStorage.setItem('s', '1');
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', s);
    },
    JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: { ...K, scene: 18, step: 0 } }),
  );
  await p.goto('/');
  await p.getByRole('button', { name: /^繼續（/ }).click();
  const cross = p.getByRole('button', { name: '開始交互詰問' }),
    pass = p.getByRole('button', { name: '不異議' });
  for (let i = 0; i < 100 && !(await cross.isVisible()); i++) {
    if (await pass.isVisible()) await pass.click({ timeout: 2000 }).catch(() => {});
    else
      await p
        .getByRole('button', { name: /^(開庭|傳喚證人)$/ })
        .or(p.locator('button.primary:visible:not(.locked)'))
        .first()
        .click({ timeout: 1000 })
        .catch(() => {});
    await p.waitForTimeout(250);
  }
  return cross;
}
const at = async (p: Page, x: number, y: number, touch: boolean) =>
  touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
const mid = async (l: any) => {
  const b = (await l.boundingBox())!;
  return [b.x + b.width / 2, b.y + b.height / 2] as const;
};
const T = (
  n: string,
  fn: (
    p: Page,
    say: (s: string) => void,
    touch: boolean,
    shot: (k: string) => Promise<unknown>,
  ) => Promise<void>,
) =>
  test(n, async ({ page }, info) => {
    test.setTimeout(110_000);
    const err: string[] = [];
    page.on('pageerror', (e) => err.push(e.message));
    const m = info.project.name;
    const say = (s: string) => appendFileSync('/tmp/g/103.txt', `${m} ${n}：${s}\n`);
    await fn(page, say, m === 'mobile', (k) =>
      page.screenshot({ path: `/tmp/g/shots/103-${m}-${k}.png` }),
    );
    say(`錯誤=${err.length}`);
  });
for (const gap of [120, 400, 1300])
  T(`連點${gap}`, async (p, say, touch) => {
    const [x, y] = await mid(await toLast(p));
    for (let i = 0; i < 12; i++) {
      await at(p, x, y, touch);
      await p.waitForTimeout(gap);
    }
    const s = await st(p);
    say(
      `12 下後 stage=${s.stage} 耐心=${s.patience} 休庭頁=${await p.locator('.recess-stats').count()}`,
    );
  });
T('完畢流程', async (p, say, touch, shot) => {
  await (await toLast(p)).click();
  await p.waitForTimeout(800);
  const foot = p.locator('.finish > button');
  await foot.click();
  await p.waitForTimeout(300);
  await shot('ask');
  say(
    `問：${(await p.locator('.finish-ask').innerText()).replace(/\s+/g, ' ')}／底鈕=${await foot.innerText()}`,
  );
  await p.getByRole('button', { name: '選單' }).click();
  await p.waitForTimeout(400);
  await shot('ask-menu');
  await p.keyboard.press('Escape');
  await p.reload();
  await p.getByRole('button', { name: /^繼續（/ }).click();
  await p.waitForTimeout(1500);
  say(`重整後 詢問=${await p.locator('.finish-ask').count()} 底鈕=${await foot.innerText()}`);
  const q = p.locator('article.claim .steps > li').first().locator('button').first();
  await foot.click();
  await q.click();
  await p.waitForTimeout(600);
  say(`改問問題後 詢問=${await p.locator('.finish-ask').count()} stage=${(await st(p)).stage}`);
  await p.waitForTimeout(4000);
  await foot.click();
  await p.getByRole('button', { name: '確定結束詰問' }).click();
  await p.waitForTimeout(1500);
  say(`確定後 休庭頁=${await p.locator('.recess-stats').count()}`);
  await p.getByRole('button', { name: '繼續', exact: true }).first().click();
  await p.waitForTimeout(1500);
  say(`往下 scene=${(await st(p)).scene}`);
});
T('全部對質完', async (p, say) => {
  await (await toLast(p)).click();
  for (let i = 0; i < 4; i++) {
    const o = p.locator('article.claim .steps > li:not(.done) button.wide');
    if (!(await o.count())) break;
    await o.first().click();
    await p.waitForTimeout(2500);
  }
  await p
    .locator('article.claim .pick-name')
    .filter({ hasText: /論點 A/ })
    .first()
    .click();
  await p.waitForTimeout(11000);
  const s = await st(p);
  await p
    .locator('.finish > button')
    .click({ timeout: 5000 })
    .catch(() => {});
  await p.waitForTimeout(1200);
  say(
    `claims=${s.claims} 按一下 詢問=${await p.locator('.finish-ask').count()} 休庭頁=${await p.locator('.recess-stats').count()}`,
  );
});
for (const F of [0.25, 0.9])
  for (const [gap, n] of [
    [150, 14],
    [700, 10],
    [1300, 2],
    [3000, 2],
  ] as const)
    T(`鎖定後同點連按${gap}ms-${F}`, async (p, say, touch) => {
      await (await toLast(p)).click();
      await p.waitForTimeout(1500);
      await p.locator('article.claim .steps > li').nth(0).locator('button').first().click();
      await p.waitForTimeout(4500);
      for (const k of [1]) {
        const li = p.locator('article.claim .steps > li').nth(k);
        const b = li.locator('button').first();
        await b.scrollIntoViewIfNeeded();
        const bb = (await b.boundingBox())!;
        const [x, y] = [bb.x + bb.width / 2, bb.y + bb.height * F];
        const a = await st(p);
        for (let i = 0; i < n; i++) {
          await at(p, x, y, touch);
          await p.waitForTimeout(gap);
        }
        const z = await st(p);
        const hit = await p.evaluate(
          ([x, y]) =>
            (
              document.elementFromPoint(x!, y!)?.closest('button') as HTMLElement | null
            )?.innerText.slice(0, 20),
          [x, y],
        );
        say(
          `第${k + 1}題 ${n} 下 耐心 ${a.patience}→${z.patience} 筆錄 ${a.n}→${z.n} 游標下=${hit}`,
        );
        await p.waitForTimeout(5000);
      }
    });
T('陪審團面板', async (p, say, touch, shot) => {
  if (!touch) return say('桌機略');
  const cross = await toLast(p);
  const pop = p.locator('.jurybox.popped'),
    strip = p.locator('.jb-strip');
  const lock = p.locator('article.claim .steps > li').first().locator('button').first();
  await strip.tap();
  say(`直接詰問點開=${await pop.count()}`);
  await shot('jury-direct');
  await cross.tap();
  await p.waitForTimeout(700);
  say(`進交互詰問後開著=${await pop.count()}`);
  await shot('jury-cross');
  const free = () =>
    lock.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!e && b.contains(e);
    });
  say(`鎖定按得到=${await free()}`);
  await strip.tap();
  await p.waitForTimeout(300);
  await shot('jury-open');
  await p.getByRole('button', { name: '選單' }).tap();
  await p.waitForTimeout(500);
  await shot('jury-menu');
  say(`開選單後面板=${await pop.count()} 選單可見=${await p.locator('.game-menu').isVisible()}`);
  const tab = p.getByRole('tab', { name: '選項' });
  await tab.tap();
  await p.waitForTimeout(300);
  say(
    `點選單裡的選項後 選單=${await p.locator('.game-menu').isVisible()} 面板=${await pop.count()}`,
  );
  await p.getByRole('button', { name: '選單' }).tap();
  await p.waitForTimeout(500);
  say(`關選單後 分頁還在=${await tab.isVisible()} 面板=${await pop.count()}`);
  if (!(await pop.count())) await strip.tap();
  // v104 起面板蓋在鏡頭上，下面的題目留著；用面板自己的「陪審團」鈕收起。
  say(`面板開著時 鎖定按得到=${await free()}`);
  await pop.getByRole('button', { name: /陪審團/ }).tap();
  await p.waitForTimeout(300);
  say(`收起後面板=${await pop.count()} 鎖定按得到=${await free()}`);
  await strip.tap();
  await p.getByRole('button', { name: /^證據/ }).tap();
  await p.waitForTimeout(600);
  await shot('jury-evid');
  say(`開證據後面板=${await pop.count()}`);
});
