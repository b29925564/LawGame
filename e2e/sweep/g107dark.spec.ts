/** v104：手機場景頁（會見、協商、準備證人、選陪審團、開場、結辯、判決）各尺寸走一遍：深色、按鈕按得到。輸出 /tmp/g/dark/。 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { test, type Page } from '@playwright/test';
import { enterCourt, sitDown, startClosing, startOpening, toPrep } from '../desk';
import { audit } from './g107audit';
const H = JSON.parse(readFileSync('e2e/fixtures/hung-jury.json', 'utf8')).ep1;
const dir = '/tmp/g/dark';
mkdirSync(dir, { recursive: true });
const at = (scene: number, drop?: string) => {
  const scenes: Record<string, unknown> = {
    ...H.scenes,
    theory: { chosen: 'doubt', skipped: false },
  };
  if (drop) delete scenes[drop];
  return { ...H, scene, step: 0, scenes };
};
const SIZES = [
  [320, 568],
  [360, 640],
  [390, 844],
  [844, 390],
  [640, 360],
] as const;
for (const lang of (process.env.LANGS ?? 'zh').split(','))
  for (const [w, h] of SIZES) {
    const boot = async (p: Page, prog: unknown) => {
      await p.setViewportSize({ width: w, height: h });
      await p.emulateMedia({ colorScheme: 'light' });
      p.on('pageerror', (e) =>
        appendFileSync(`${dir}/log.txt`, `${w}x${h} 頁面錯誤 ${e.message}\n`),
      );
      await p.addInitScript(
        ([s, l]) => {
          localStorage.setItem('rd.dev.intro', '0');
          localStorage.setItem('lawgame-lang', l);
          if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
        },
        [JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: prog }), lang] as const,
      );
      await p.goto('/');
      await p.getByRole('button', { name: /^(繼續（|Continue)/ }).click();
      await p
        .locator('.place-beat')
        .click({ timeout: 2500 })
        .catch(() => {});
    };
    const snap = async (p: Page, tag: string) => {
      await p.waitForTimeout(900);
      await p.screenshot({ path: `${dir}/${lang}-${w}x${h}-${tag}.png` });
      appendFileSync(
        `${dir}/log.txt`,
        `${lang} ${w}x${h} ${tag} ${JSON.stringify(await p.evaluate(audit))}\n`,
      );
    };
    const press = (p: Page, sel: string, n = 0) => p.locator(sel).nth(n).click({ timeout: 4000 });
    const T = (name: string, f: (p: Page) => Promise<void>) =>
      test(`g107 ${lang} ${w}x${h} ${name}`, async ({ page }) => {
        test.setTimeout(120_000);
        await f(page);
      });
    T('會見', async (p) => {
      await boot(p, at(4, 'meet-ethan'));
      await snap(p, '1會見');
      for (let i = 0; i < 3; i++) {
        await press(p, '#iv-panel button:enabled');
        await snap(p, `1會見-問${i + 1}`);
      }
    });
    T('協商', async (p) => {
      await boot(p, at(12, 'plea-morrow'));
      await sitDown(p);
      await snap(p, '2協商');
      await press(p, '.shell-body button:enabled');
      await snap(p, '2協商-動一次');
    });
    T('準備', async (p) => {
      await boot(p, at(24, 'defense-brooks-ep1'));
      await toPrep(p);
      await snap(p, '3準備');
      await p.getByRole('radio').nth(1).click();
      await snap(p, '3準備-選');
      await press(p, '.shell-foot button.commit, .shell-foot button.primary');
      await snap(p, '3直接詰問');
    });
    T('陪審團', async (p) => {
      await boot(p, at(16, 'voir-dire'));
      await enterCourt(p);
      await snap(p, '4選陪審團');
      await press(p, 'ul.cands .cand-li button', 1);
      await snap(p, '4選陪審團-候選人');
      await p.locator('.acts button:enabled:visible').first().click({ timeout: 4000 });
      await snap(p, '4選陪審團-提問');
      await p
        .getByRole('button', { name: /^(關閉|Close)$/ })
        .last()
        .click();
      await p.locator('.sheet-back').waitFor({ state: 'detached', timeout: 4000 });
      await press(p, '.shell-foot button.commit');
      await snap(p, '4選陪審團-入座');
    });
    T('名單', async (p) => {
      await boot(p, at(16));
      await enterCourt(p);
      await snap(p, '4名單');
    });
    T('開場', async (p) => {
      await boot(p, at(17, 'opening'));
      await startOpening(p);
      await snap(p, '5開場');
      await press(p, '.shell-body button:enabled:visible');
      await snap(p, '5開場-許一個');
    });
    T('結辯', async (p) => {
      await boot(p, at(28, 'closing'));
      await snap(p, '6結辯-開頭');
      await startClosing(p);
      await snap(p, '6結辯');
      await p
        .getByRole('button', { name: /(論點|Argument)$/ })
        .first()
        .click();
      for (const k of [0, 1, 2]) await press(p, 'main .pick-name', k);
      await snap(p, '6結辯-選三個');
      await p.getByRole('button', { name: /^(✓\s*)?(訴求基調|Tone|Appeal)/ }).click();
      await press(p, 'main .pick-name:visible');
      await snap(p, '6結辯-基調');
    });
    T('判決', async (p) => {
      await boot(p, at(28));
      await p.locator('.vdict').waitFor({ timeout: 20_000 });
      await p.waitForTimeout(6000);
      await snap(p, '7判決');
      await p
        .locator('.vdict summary')
        .first()
        .click({ timeout: 3000 })
        .catch(() => {});
      await snap(p, '7判決-帳目');
    });
  }
