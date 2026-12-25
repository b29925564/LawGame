/// <reference lib="dom" />
/**
 * v106：每一種判決結局逐句演到帳目，中途重整再回來，第二次有「略過」。每句拍一張。輸出 /tmp/g/verdict/。
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { resume } from '../seed';
import { audit } from './g107audit';

const dir = '/tmp/g/verdict';
mkdirSync(dir, { recursive: true });
const H = JSON.parse(readFileSync('e2e/fixtures/hung-jury.json', 'utf8')).ep1;
const N = Array.from({ length: 12 }, (_, i) => i);
/** 評議結果改成指定的那一種：心證也一起改，姿勢和票數才對得上。 */
const save = (verdict: string, picked?: string[], theory = 'doubt') => {
  const p = structuredClone(H);
  const c = p.scenes.closing;
  c.verdict = verdict;
  if (picked) c.picked = picked;
  p.scenes.theory = { chosen: theory, skipped: false };
  if (verdict !== '陪審團僵局') {
    const v = verdict === '有罪' ? 92 : 8;
    for (const j of [c.jury, c.spoken, ...c.rounds.map((r: { jury: object }) => r.jury)])
      Object.keys(j).forEach((k, i) => (j[k] = v + (N[i] % 3)));
    const votes =
      verdict === '有罪' ? '表決：12 票有罪，0 票無罪。' : '表決：0 票有罪，12 票無罪。';
    c.rounds = [{ ...c.rounds[2], moves: ['大家的立場一致。', votes] }];
  }
  return p;
};
const KINDS: Record<string, object> = {
  無罪: save('無罪'),
  有罪: save('有罪'),
  僵局: save('陪審團僵局'),
  放棄重審: save('陪審團僵局', ['arg-a', 'arg-b', 'arg-d']),
  無罪蘇菲: save('無罪', undefined, 'sophie'),
};
const scene = (p: Page) => p.locator('[data-report="verdict"]');
const nextBtn = (p: Page) => scene(p).locator('.sub-actions > button.next');
const ledger = (p: Page) => p.locator('.vdict[data-stage="done"]');
/** 從結辯演出、法官席、裁決書走到宣判第一句。 */
async function toScene(p: Page) {
  for (let i = 0; i < 80 && !(await nextBtn(p).isVisible()); i++) {
    if (await ledger(p).isVisible()) return;
    if (await p.locator('.closing-speech').isVisible()) await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
  }
  await expect(nextBtn(p)).toBeVisible();
}
for (const lang of ['zh', 'en'])
  for (const [kind, progress] of Object.entries(KINDS))
    test(`${kind} ${lang}`, async ({ page: p }, info) => {
      test.setTimeout(150_000);
      if (process.env.W)
        await p.setViewportSize({ width: +process.env.W, height: +process.env.H! });
      const tag = `${info.project.name}${process.env.W ?? ''}-${kind}-${lang}`;
      const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${tag} ${s}\n`);
      p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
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
      await toScene(p);
      const one = async (i: number, shoot: boolean) => {
        await p.waitForTimeout(shoot ? 1100 : 400);
        const card = (await scene(p).locator('.sub-card').innerText()).replace(/\s+/g, ' ');
        const s = await p.evaluate(() => ({
          cam: document.querySelector('.court-plate')?.getAttribute('data-cam') ?? '沒有法庭',
          dark: !!document.querySelector('.court-dark'),
          plate: document.querySelector('.scene-plate')?.getAttribute('data-plate') ?? '',
        }));
        if (shoot) {
          say(
            `${i} [${s.dark ? '黑' : s.plate || s.cam}] ${card} 查=${JSON.stringify(await p.evaluate(audit))}`,
          );
          await p.screenshot({ path: `${dir}/${tag}-${String(i).padStart(2, '0')}.png` });
        }
        return card;
      };
      const skip = p.locator('.vstage-skip');
      expect(await skip.count(), '第一次看不該有略過').toBe(0);
      const first = [await one(0, true)];
      await nextBtn(p).click();
      first.push(await one(1, false));
      // 演到一半重整。
      await p.reload();
      await resume(p);
      await p.waitForTimeout(1500);
      say(
        `重整後在：${await p.evaluate(() => document.querySelector('main')?.className + '|' + (document.querySelector('main')?.getAttribute('data-report') ?? '') + '|' + (document.querySelector('.closing-speech') ? '結辯演出' : ''))}`,
      );
      await toScene(p);
      expect(await skip.count(), '沒演完不該有略過').toBe(0);
      const seen: string[] = [];
      for (let i = 0; i < 20; i++) {
        seen.push(await one(i, true));
        await nextBtn(p).click();
        await p.waitForTimeout(500);
        if (!(await nextBtn(p).isVisible())) break;
      }
      expect(seen.slice(0, 2)).toEqual(first);
      expect(new Set(seen).size).toBe(seen.length);
      await expect(ledger(p)).toBeVisible({ timeout: 20_000 });
      await p.waitForTimeout(900);
      say(
        `帳目：${(await ledger(p).innerText()).replace(/\s+/g, ' ').slice(0, 260)} 查=${JSON.stringify(await p.evaluate(audit))}`,
      );
      await p.screenshot({ path: `${dir}/${tag}-帳目.png` });
      // 在帳目頁重整：回得來，這次有略過。
      await p.reload();
      await resume(p);
      await toScene(p);
      if (await ledger(p).isVisible()) say('帳目頁重整後直接回帳目');
      else {
        await expect(skip).toBeVisible();
        await skip.click();
        await expect(ledger(p)).toBeVisible({ timeout: 20_000 });
      }
      const at = JSON.parse((await p.evaluate(() => localStorage.getItem('lawgame-ep-auto')))!)
        .progress.scene;
      let now = at;
      for (let i = 0; i < 12 && now === at; i++) {
        await p
          .locator('main button.primary:visible, main button.next:visible')
          .last()
          .click({ timeout: 1500 })
          .catch(() => {});
        await p.waitForTimeout(600);
        now = JSON.parse((await p.evaluate(() => localStorage.getItem('lawgame-ep-auto')))!)
          .progress.scene;
      }
      say(`離開帳目：場 ${at} → ${now}`);
      expect(now).not.toBe(at);
    });
