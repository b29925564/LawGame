/// <reference lib="dom" />
/** 每一場在 1366、1920 寬、2560 寬進場：主要按鈕有沒有被蓋住、選單／筆錄／證據能不能開關。 */
import { test } from '@playwright/test';
import { readFileSync, appendFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
test.use({ deviceScaleFactor: 1 });
const SC = [0, 2, 4, 7, 8, 10, 11, 12, 14, 16, 17, 18, 19, 21, 22, 28, 29, 42, 47, 48];
for (const [w, h] of [
  [1366, 768],
  [1920, 1080],
  [1440, 900],
] as const)
  for (const scene of SC)
    test(`wide ${w} ${scene}`, async ({ page: p }) => {
      test.setTimeout(60_000);
      await p.setViewportSize({ width: w, height: h });
      const err: string[] = [];
      p.on('pageerror', (e) => err.push(e.message.slice(0, 100)));
      await p.addInitScript(
        (x) => {
          localStorage.setItem('rd.dev.intro', '0');
          localStorage.setItem('lawgame-ep-auto', x);
        },
        JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: { ...K, scene, step: 0 } }),
      );
      await p.goto('/');
      await p.getByRole('button', { name: /^繼續（/ }).click();
      await p.waitForTimeout(3500);
      const audit = () =>
        p.evaluate(() => {
          const out: string[] = [];
          if (document.documentElement.scrollWidth > innerWidth + 1)
            out.push(`橫捲 ${document.documentElement.scrollWidth}`);
          for (const b of document.querySelectorAll<HTMLElement>('button,summary,[role=tab]')) {
            const r = b.getBoundingClientRect();
            const x = r.left + r.width / 2,
              y = r.top + r.height / 2;
            if (
              !r.width ||
              getComputedStyle(b).visibility === 'hidden' ||
              y < 0 ||
              y > innerHeight ||
              x < 0 ||
              x > innerWidth
            )
              continue;
            if (b.closest('[inert]') || (b as HTMLButtonElement).disabled) continue;
            let clip = false;
            for (let a = b.parentElement; a; a = a.parentElement) {
              const c = getComputedStyle(a);
              if (c.overflowY !== 'visible' || c.overflowX !== 'visible') {
                const q = a.getBoundingClientRect();
                if (y > q.bottom || y < q.top || x > q.right || x < q.left) clip = true;
              }
            }
            if (clip) continue;
            const t = document.elementFromPoint(x, y);
            if (t && !b.contains(t) && !t.contains(b))
              out.push(
                `「${b.innerText.trim().slice(0, 12) || b.ariaLabel}」被 ${t.tagName}.${String(t.className).slice(0, 30)} 蓋住`,
              );
          }
          return out.slice(0, 5);
        });
      const res: string[] = [`進場 ${JSON.stringify(await audit())}`];
      await p.screenshot({ path: `/tmp/g/shots/w-${w}-${scene}-0.png` });
      for (let i = 0; i < 4; i++) {
        await p
          .locator('.vo-hit')
          .or(
            p.getByRole('button', { name: /^(開庭|傳喚證人|開始錄取|坐下|不異議|開始陳述|繼續)$/ }),
          )
          .or(p.locator('button.primary:visible:not(.locked)'))
          .first()
          .click({ timeout: 900 })
          .catch(() => {});
        await p.waitForTimeout(700);
      }
      res.push(`四步 ${JSON.stringify(await audit())}`);
      await p.screenshot({ path: `/tmp/g/shots/w-${w}-${scene}-1.png` });
      for (const n of [/^筆錄$/, /^證據/, /^選單$/]) {
        const b = p.getByRole('button', { name: n }).first();
        if (!(await b.isVisible())) continue;
        const ok = await b.click({ timeout: 1500 }).then(
          () => true,
          () => false,
        );
        await p.waitForTimeout(400);
        const a = ok ? await audit() : ['按不到'];
        await p.keyboard.press('Escape');
        await p.waitForTimeout(400);
        const left = await p.locator('dialog[open]:visible,[aria-modal=true]:visible').count();
        if (a.length || left) res.push(`${n.source} ${JSON.stringify(a)} Esc後還開著=${left}`);
      }
      appendFileSync(
        '/tmp/g/wide.txt',
        `${w} 場${scene} ${res.join(' ; ')} 錯=${JSON.stringify(err)}\n`,
      );
    });
