/// <reference lib="dom" />
/** 手機的法官鏡頭（v103 補驗）：預審走一遍、庭審裁定、等宣判，各寬度拍圖到 /tmp/g/b6/，並查字幕和按鈕有沒有互蓋。 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { test, type Page } from '@playwright/test';
import { enterCourt } from '../desk';
const load = (f: string, ep = 'ep1') =>
  JSON.parse(readFileSync(`e2e/fixtures/${f}.json`, 'utf8'))[ep];
const dir = '/tmp/g/b6';
mkdirSync(dir, { recursive: true });
const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${s}\n`);
async function open(p: Page, progress: unknown, w: number, h: number) {
  await p.setViewportSize({ width: w, height: h });
  p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
  await p.addInitScript(
    (s) => {
      localStorage.setItem('rd.dev.intro', '0');
      if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
    },
    JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress }),
  );
  await p.goto('/');
  await p.getByRole('button', { name: /^繼續（/ }).click();
}
/** 畫面上看得到的字幕、場記、按鈕兩兩有沒有重疊；法官席底圖上下有沒有蓋滿。 */
const audit = (p: Page) =>
  p.evaluate(() => {
    const q =
      '.cam-sub, .sub-card, .vbench-slate, .place-tag, button, section.objection, .shell-foot';
    const els = [...document.querySelectorAll<HTMLElement>(q)].filter((e) => {
      const r = e.getBoundingClientRect(),
        c = getComputedStyle(e);
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.bottom > 0 &&
        r.top < innerHeight &&
        c.visibility !== 'hidden' &&
        +c.opacity > 0.1
      );
    });
    const out: string[] = [];
    const nm = (e: HTMLElement) =>
      e.innerText.trim().replace(/\s+/g, ' ').slice(0, 16) || e.className;
    for (let i = 0; i < els.length; i++)
      for (let j = i + 1; j < els.length; j++) {
        const [a, b] = [els[i], els[j]];
        if (a.contains(b) || b.contains(a)) continue;
        const r = a.getBoundingClientRect(),
          s = b.getBoundingClientRect();
        const x = Math.min(r.right, s.right) - Math.max(r.left, s.left);
        const y = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top);
        if (x > 2 && y > 2) out.push(`${nm(a)}×${nm(b)}`);
      }
    return out;
  });
const SIZES = [
  [390, 844],
  [412, 839],
  [360, 640],
  [390, 664],
] as const;
for (const [w, h] of SIZES) {
  test(`g106 預審 ${w}x${h}`, async ({ page: p }) => {
    test.setTimeout(180_000);
    const K = load('court-kowalski');
    await open(p, { ...K, scene: 8, step: 0, scenes: {} }, w, h);
    let n = 0;
    let last = '';
    for (let i = 0; i < 45; i++) {
      await p.waitForTimeout(700);
      const bench = await p
        .locator('[data-cam="bench"][data-on], .court-plate[data-cam="bench"]')
        .count();
      const txt = (await p.locator('main').first().innerText()).replace(/\s+/g, ' ').slice(0, 90);
      if (bench && txt !== last) {
        last = txt;
        await p.screenshot({ path: `${dir}/pre-${w}x${h}-${n++}.png` });
        say(`預審 ${w}x${h} #${n - 1} ${txt} 重疊=${JSON.stringify(await audit(p))}`);
      }
      const next = p.getByRole('button', { name: '繼續', exact: true });
      if (await next.count())
        await next
          .first()
          .click({ timeout: 1500 })
          .catch(() => {});
      else if (await p.getByRole('button', { name: /詰問完畢|聽下一個/ }).count()) {
        await p.screenshot({ path: `${dir}/pre-${w}x${h}-cross.png` });
        break;
      } else await p.mouse.click(w / 2, h / 3);
    }
  });
  test(`g106 庭審裁定 ${w}x${h}`, async ({ page: p }) => {
    test.setTimeout(120_000);
    await open(p, load('court-kowalski'), w, h);
    await enterCourt(p);
    await p.getByRole('button', { name: '聽下一個問題' }).click();
    await p.locator('section.objection:not([data-off]) .row button').nth(1).click();
    await p.locator('.cam-frame[data-shot="bench"]').waitFor();
    for (let i = 0; i < 4; i++) {
      await p.waitForTimeout(i ? 900 : 350);
      await p.screenshot({ path: `${dir}/trial-${w}x${h}-${i}.png` });
      say(
        `庭審 ${w}x${h} #${i} 鏡頭=${await p.locator('.cam-frame').first().getAttribute('data-shot')} 重疊=${JSON.stringify(await audit(p))}`,
      );
    }
  });
  for (const [ep, verdict] of [
    ['ep1', '無罪'],
    ['ep1', '有罪'],
    ['ep1', '陪審團僵局'],
    ['ep2', '有責'],
  ] as const)
    test(`g106 宣判 ${ep} ${verdict} ${w}x${h}`, async ({ page: p }) => {
      const prog = load('hung-jury', ep);
      prog.scenes.closing.verdict = verdict;
      await open(p, prog, w, h);
      await p.locator('.vbench[data-phase="hold"]').waitFor();
      await p.waitForTimeout(250);
      await p.screenshot({ path: `${dir}/verdict-${w}x${h}-${ep}-${verdict}.png` });
      say(`宣判 ${w}x${h} ${ep} ${verdict} 重疊=${JSON.stringify(await audit(p))}`);
    });
}
