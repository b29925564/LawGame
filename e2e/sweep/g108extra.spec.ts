/// <reference lib="dom" />
/**
 * v105：手機深色頁（調查桌面各分頁、警方照片、案情會議、錄取）、照片放大、狀紙手寫證物、冷開場 150% 字級。
 * 輸出 /tmp/g/extra/。
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startDepo } from '../desk';
import { deskState, resume } from '../seed';
import { audit } from './g107audit';
import { fileMotion } from './motion';

const dir = '/tmp/g/extra';
mkdirSync(dir, { recursive: true });
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${s}\n`);
const SIZES = [
  [320, 568],
  [390, 844],
  [844, 390],
  [0, 0],
] as const;
const drop = (id: string, scene: number) => {
  const scenes = { ...K.scenes };
  delete scenes[id];
  return { ...K, scene, step: 0, scenes };
};
for (const lang of ['zh', 'en'])
  for (const [w, h] of SIZES) {
    const T = (name: string, f: (p: Page, snap: (k: string) => Promise<void>) => Promise<void>) =>
      test(`${name} ${lang} ${w || '桌機'}`, async ({ page: p }, info) => {
        test.skip((info.project.name === 'desktop') !== !w);
        test.setTimeout(120_000);
        if (w) await p.setViewportSize({ width: w, height: h });
        await p.emulateMedia({ colorScheme: 'light' });
        const tag = `${name}-${lang}-${w || '桌機'}`;
        p.on('pageerror', (e) => say(`${tag} 頁面錯誤 ${e.message}`));
        let n = 0;
        await f(p, async (k) => {
          await p.waitForTimeout(800);
          await p.screenshot({ path: `${dir}/${tag}-${++n}${k}.png` });
          say(`${tag} ${k} ${JSON.stringify(await p.evaluate(audit))}`);
        });
      });
    const boot = async (p: Page, progress: unknown, scale = 1) => {
      await p.addInitScript(
        ([s, l, k]) => {
          if (sessionStorage.getItem('s')) return;
          sessionStorage.setItem('s', '1');
          localStorage.clear();
          localStorage.setItem('rd.dev.intro', '0');
          localStorage.setItem('lawgame-lang', l);
          localStorage.setItem(
            'lawgame-settings',
            JSON.stringify({ state: { textScale: Number(k) }, version: 1 }),
          );
          localStorage.setItem('lawgame-ep-auto', s);
        },
        [
          JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
          lang,
          String(scale),
        ] as const,
      );
      await p.goto('/');
      await resume(p);
      await p.waitForTimeout(500);
      const b = p.locator('.place-beat');
      if (await b.count()) await b.click({ timeout: 3000 }).catch(() => {});
    };
    T('照片', async (p, snap) => {
      await boot(p, { ...drop('investigate', 5), step: 13 });
      const cont = p.locator('.scene.plated .sub-actions .primary');
      const list = p.locator('.photo-sheet, .scene-photo').first();
      for (let i = 0; i < 6 && !(await list.isVisible()); i++) {
        await cont.click({ timeout: 2000 }).catch(() => {});
        await p.waitForTimeout(400);
      }
      await snap('照片頁');
      const zoom = p.getByRole('button', { name: /^(放大檢視|Enlarge|Zoom|View larger)/ });
      const total = await zoom.count();
      for (let i = 0; i < total; i++) {
        await zoom.nth(i).scrollIntoViewIfNeeded();
        await zoom.nth(i).click();
        await expect(p.getByRole('dialog')).toBeVisible();
        await p.waitForTimeout(500);
        const m = await p.evaluate(() => {
          const r = document.querySelector('.zoom .photolog-print')!.getBoundingClientRect();
          return `照片 ${Math.round(r.width)}x${Math.round(r.height)} 左 ${Math.round(r.left)} 上 ${Math.round(r.top)} 畫面 ${innerWidth}x${innerHeight}`;
        });
        say(`照片-${lang}-${w} 第 ${i + 1} 張 ${m}`);
        await snap(`放大${i + 1}`);
        await p
          .getByRole('dialog')
          .getByRole('button', { name: /^(關閉|Close)/ })
          .first()
          .click();
        await expect(p.getByRole('dialog')).toHaveCount(0);
      }
    });
    T('桌面', async (p, snap) => {
      await boot(p, { ...K, scene: 7, step: 0, flags: [], scenes: { investigate: deskState() } });
      await snap('進場');
      const tabs = p.getByRole('tab').or(p.locator('.desk-tabs button, nav button'));
      const names = [...new Set((await tabs.allInnerTexts()).map((x) => x.replace(/\s+\d*$/, '')))];
      for (const x of names.filter(Boolean)) {
        const b = tabs.filter({ hasText: x }).first();
        if (!(await b.isVisible())) continue;
        await b.click({ timeout: 2000 }).catch(() => say(`${lang}-${w} 分頁「${x}」點不到`));
        await snap(x.replace(/\W+/g, (m) => (/[a-z]/i.test(m) ? m : '')) || x);
      }
    });
    T('狀紙', async (p, snap) => {
      await boot(p, {
        ...K,
        scene: 7,
        step: 0,
        flags: [],
        scenes: { investigate: deskState({ confirmed: ['q2a'] }) },
      });
      await p
        .getByRole('button', { name: /^(法院系統|Court system|Court)/ })
        .first()
        .click();
      await snap('空');
      if (lang === 'zh') {
        await fileMotion(p, '核發傳票給手錶廠商', '相關性', /手錶/).catch((e) =>
          say(`狀紙 ${w} ${String(e).slice(0, 160)}`),
        );
        await snap('送出');
      } else {
        for (const g of await p.locator('article.plead button:enabled').all())
          await g.click({ timeout: 800 }).catch(() => {});
        await snap('填');
      }
    });
    T('會議', async (p, snap) => {
      await boot(p, drop('theory', 14));
      await snap('進場');
      const b = p.locator('main button:visible:enabled');
      await b
        .first()
        .click({ timeout: 2000 })
        .catch(() => {});
      await snap('選');
    });
    T('錄取', async (p, snap) => {
      await boot(p, drop('depo-rachel', 11));
      await snap('進場');
      await startDepo(p);
      await snap('開始');
      await p
        .locator('main button:visible:enabled')
        .first()
        .click({ timeout: 2000 })
        .catch(() => {});
      await snap('問一題');
    });
    T('冷開場150', async (p, snap) => {
      await boot(p, { ...drop('meet-ethan', 0), scenes: {}, cards: [], flags: [] }, 1.5);
      let last = '';
      for (let i = 0, n = 0; i < 60 && n < 16; i++) {
        await p.waitForTimeout(500);
        const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
        if (t !== last) {
          last = t;
          if (/22:49|10:49|22:33|10:33|袖口|sleeve|cuff/i.test(t)) {
            n++;
            await snap(`步${i}`);
            say(`冷開場-${lang}-${w} ${t.slice(0, 110)}`);
          }
        }
        const at = await p.evaluate(
          () => JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scene,
        );
        if (at > 0) break;
        const b = p.locator(
          'main button:visible:enabled, .sub-actions > .next, .cine-next:visible, .vo-hit',
        );
        await b
          .last()
          .click({ timeout: 800 })
          .catch(() => p.mouse.click(150, 150));
      }
    });
  }
