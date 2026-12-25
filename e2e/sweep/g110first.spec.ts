/// <reference lib="dom" />
/**
 * v106 補驗（PR 852）：盧卡斯說話時「證詞 2」「詰問完畢」按不動、是淡的；證人一開口，真的點一下就算數。
 * 四種時間點：盧卡斯說話中、證人剛開口、證人答到一半、都說完。輸出 /tmp/g/first/。
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from '../desk';
import { resume } from '../seed';

const dir = '/tmp/g/first';
mkdirSync(dir, { recursive: true });
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
const progress = { ...K, flags: ['prelim-watch'] };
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
    [JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress }), lang] as const,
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
const court = (p: Page) =>
  p.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scenes['court-kowalski'];
  });
for (const lang of ['zh', 'en'])
  for (const what of ['證詞2', '詰問完畢'])
    for (const when of ['剛開口', '答到一半', '說完'])
      test(`${what} ${when} ${lang}`, async ({ page: p }, info) => {
        test.setTimeout(120_000);
        const tag = `${info.project.name}-${what}-${when}-${lang}`;
        const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${tag} ${s}\n`);
        p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
        await boot(p, lang);
        for (const i of [0, 1]) {
          const b = p.locator('.steps > li').nth(i).locator('button').first();
          await b.scrollIntoViewIfNeeded();
          await b.click();
          await p.waitForTimeout(1600);
          await expect(p.locator('.finish > .locked')).toHaveCount(0, { timeout: 30_000 });
        }
        const tab2 = p.locator('.apps button').nth(1);
        const done = p.locator('.finish > button.wide');
        const btn = what === '證詞2' ? tab2 : done;
        const show = p.locator('.steps button.pick', { hasText: /(論點|Argument) A/ }).first();
        await show.scrollIntoViewIfNeeded();
        await show.click();
        const cam = p.locator('.court-cam');
        await expect(cam).toHaveAttribute('data-shot', 'defense');
        await p.waitForTimeout(700);
        // 盧卡斯說話中：淡、按不動。直接在座標上點。
        const box = (await btn.boundingBox())!;
        const faint = await btn.evaluate((e) => {
          let o = 1;
          for (let n: Element | null = e; n; n = n.parentElement) o *= +getComputedStyle(n).opacity;
          return o;
        });
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        if (info.project.name === 'mobile') await p.touchscreen.tap(x, y);
        else await p.mouse.click(x, y);
        await p.waitForTimeout(200);
        // 桌機的鏡頭鋪滿全畫面：按不動的鈕會穿到鏡頭上，等於「點鏡頭把盧卡斯那句說完」。鈕本身沒有反應。
        const after = await cam.getAttribute('data-shot');
        if (info.project.name === 'mobile') expect(after).toBe('defense');
        await p.screenshot({ path: `${dir}/${tag}-1.png` });
        expect(faint).toBeLessThan(0.5);
        expect(await tab2.getAttribute('aria-current')).not.toBe('true');
        await expect(p.locator('.finish-ask')).toHaveCount(0);
        await expect(cam).toHaveAttribute('data-shot', 'witness', { timeout: 15_000 });
        const wait = { 剛開口: 300, 答到一半: 1800, 說完: 9000 }[when]!;
        await p.waitForTimeout(wait);
        const b2 = (await btn.boundingBox())!;
        const x2 = b2.x + b2.width / 2;
        const y2 = b2.y + b2.height / 2;
        if (info.project.name === 'mobile') await p.touchscreen.tap(x2, y2);
        else await p.mouse.click(x2, y2);
        await p.waitForTimeout(500);
        await p.screenshot({ path: `${dir}/${tag}-2.png` });
        say(`淡=${faint.toFixed(2)} 位移=${Math.round(y2 - y)} 按了以後鏡頭=${after}`);
        if (what === '證詞2') {
          await expect(tab2).toHaveAttribute('aria-current', 'true');
          // 換過去以後，第二項證詞第一下也問得到。
          const n = (await court(p)).log.length;
          const q = p.locator('.steps > li').first().locator('button').first();
          await q.scrollIntoViewIfNeeded();
          await q.click();
          await p.waitForTimeout(800);
          expect((await court(p)).log.length).toBeGreaterThan(n);
        } else {
          await expect(p.locator('.finish-ask')).toBeVisible();
          await p.locator('.finish-ask button').first().click();
          await p.waitForTimeout(1500);
          await p.screenshot({ path: `${dir}/${tag}-3.png` });
          await expect(p.locator('article.claim')).toHaveCount(0);
        }
        const st = await court(p);
        say(`耐心 ${st.patience} 證詞 ${JSON.stringify(st.claims)}`);
        expect(JSON.stringify(st.claims)).toContain('impeached');
      });
