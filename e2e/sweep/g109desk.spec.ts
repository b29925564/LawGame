/// <reference lib="dom" />
/**
 * v106 桌面：被駁回的聲請原樣再送、改一項再送；上一版（BASEOLD）桌面存檔接著玩；郵件切換、第三幕舊信；
 * 協商離席；圈卷宗連點；標題各尺寸；公車亭兩格手機訊息。輸出 /tmp/g/desk9/。
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { backToDesk, sitDown } from '../desk';
import { deskState, resume } from '../seed';
import { audit } from './g107audit';
import { fileMotion, ruling } from './motion';
import { delegate, hours, readFact, solve } from './playx';

const OLD = process.env.BASEOLD ?? 'http://localhost:4174';
const dir = '/tmp/g/desk9';
mkdirSync(dir, { recursive: true });
const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${s}\n`);
const base = (over: object) => ({
  episode: 'ep1',
  step: 0,
  choices: {},
  flags: [],
  ethics: [],
  cards: [],
  scenes: {},
  ...over,
});
const wrap = (progress: object) =>
  JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress });
async function boot(p: Page, raw: string, tag: string, lang = 'zh', root = '') {
  p.on('pageerror', (e) => say(`${tag} 頁面錯誤 ${e.message}`));
  await p.addInitScript(
    ([s, l]) => {
      if (sessionStorage.getItem('s')) return;
      sessionStorage.setItem('s', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-lang', l);
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [raw, lang] as const,
  );
  await p.goto(`${root}/`);
  await resume(p);
  await beat(p);
}
async function beat(p: Page) {
  await p.waitForTimeout(500);
  const b = p.locator('.place-beat');
  if (await b.count()) await b.click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(400);
}
const auto = (p: Page) =>
  p.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return localStorage.getItem('lawgame-ep-auto')!;
  });
const nav = (p: Page, n: RegExp) =>
  p.locator('.shell-tabs').getByRole('button', { name: n }).click();
const look = async (p: Page, tag: string) => {
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${dir}/${tag}.png` });
  say(`${tag} 查=${JSON.stringify(await p.evaluate(audit))}`);
};
const START = ['ethan-accused', 'ethan-ride', 'ethan-message', 'indictment'];
/** 真的查到論點 A，手上有一張可以聲請的狀紙。 */
async function toMotion(p: Page) {
  await readFact(p, /看守所財物清單/, [/智慧手錶 1 支/]);
  await delegate(p, /智慧手錶/);
  await nav(p, /^證據板/);
  await solve(p, '伊森說是沃斯叫他上去的', ['手錶通知紀錄', /伊森的說法：訊息被收回/], /支持/, 1);
  await readFact(p, /驗屍報告/, [/死亡時間推估/, /錶帶完好/]);
  await delegate(p, /蘇菲，問沃斯/);
  await nav(p, /^證據板/);
  await solve(
    p,
    '沃斯的手錶死後還戴在身上',
    ['驗屍照片：死者的手錶', '蘇菲陳述：他每天盯著健康 App'],
    /支持/,
    2,
  );
  await nav(p, /^法院系統/);
}
const deny = async (p: Page, tag: string) => {
  await fileMotion(p, '核發傳票給手錶廠商', '營業秘密', /手錶能縮小死亡時間/);
  say(`${tag} 第一次裁定：${await ruling(p)}，工時 ${await hours(p).catch(() => -1)}`);
  await backToDesk(p).catch(() => {});
  if (!(await p.locator('article.plead').isVisible())) await nav(p, /^法院系統/);
};
/** 駁回後：原樣不能再送、不扣工時；改一項可以送。 */
async function again(p: Page, tag: string) {
  const send = p.locator('article.plead').first().getByRole('button', { name: /遞狀/ }).first();
  const h = await hours(p);
  await look(p, `${tag}-駁回後`);
  const off = (await send.isDisabled()) || (await send.getAttribute('aria-disabled')) === 'true';
  say(`${tag} 原樣的遞狀鈕：${await send.innerText()} 按不下去=${off}`);
  await send.click({ force: true, timeout: 2000 }).catch(() => {});
  await p.waitForTimeout(800);
  say(`${tag} 硬按之後工時 ${h}→${await hours(p)}`);
  return h;
}
test('聲請駁回後原樣再送、改一項再送', async ({ page: p }, info) => {
  test.setTimeout(150_000);
  const tag = `${info.project.name}-聲請`;
  await boot(p, wrap(base({ scene: 7, cards: START })), tag);
  await toMotion(p);
  await deny(p, tag);
  const h = await again(p, tag);
  expect(await hours(p)).toBe(h);
  await p.reload();
  await resume(p);
  await beat(p);
  await nav(p, /^法院系統/);
  expect(await again(p, `${tag}-重整`)).toBe(h);
  await fileMotion(p, '核發傳票給手錶廠商', '相關性', /手錶能縮小死亡時間/);
  await p.waitForTimeout(800);
  await look(p, `${tag}-改了再送`);
  await expect(p.getByText(/22:24，心率歸零。|23 分鐘/).first()).toBeVisible();
  await backToDesk(p);
  say(`${tag} 准了之後工時 ${await hours(p)}`);
  await nav(p, /^卷宗/);
  await look(p, `${tag}-登錄表`);
});
test('上一版桌面存檔接著玩', async ({ page: p, browser }, info) => {
  test.setTimeout(200_000);
  const tag = `${info.project.name}-舊桌面`;
  await boot(p, wrap(base({ scene: 7, cards: START })), tag, 'zh', OLD);
  await toMotion(p);
  await deny(p, `${tag}（舊版）`);
  const raw = await auto(p);
  const was = JSON.parse(raw).progress.scenes.investigate;
  const c = await browser.newContext({ ...info.project.use, baseURL: undefined });
  const q = await c.newPage();
  await boot(q, raw, tag, 'zh', String(info.project.use.baseURL ?? 'http://localhost:4173'));
  expect(await hours(q)).toBe(was.hours);
  for (const t of ['郵件', '卷宗', '證據板', '委託', '法院系統']) {
    await nav(q, new RegExp(`^${t}`));
    await look(q, `${tag}-${t}`);
  }
  // 舊存檔沒記駁回過哪一張：第一次還送得出去也不算壞，但不能卡住。
  await fileMotion(q, '核發傳票給手錶廠商', '相關性', /手錶能縮小死亡時間/);
  await expect(q.getByText(/22:24，心率歸零。|23 分鐘/).first()).toBeVisible();
  await backToDesk(q);
  await nav(q, /^證據板/);
  await solve(q, '驗屍只給了一個範圍', [/驗屍報告$/, '沃斯手錶的心率紀錄'], /縮小範圍/, 3);
  const now = JSON.parse(await auto(q)).progress.scenes.investigate;
  say(
    `${tag} 確認的疑問 ${was.confirmed.length}→${now.confirmed.length}，工時 ${was.hours}→${now.hours}`,
  );
  await c.close();
});
const MAILS = {
  investigate: deskState({
    confirmed: ['q1'],
    mail: ['mail-morrow', 'mail-blood', 'mail-devon'],
    openMail: ['mail-morrow'],
  }),
};
for (const lang of ['zh', 'en'])
  test(`郵件切換 ${lang}`, async ({ page: p }, info) => {
    const tag = `${info.project.name}-郵件-${lang}`;
    await p.goto('/');
    await p.evaluate(() => sessionStorage.clear());
    await boot(p, wrap(base({ scene: 7, cards: START, scenes: MAILS })), tag, lang);
    await nav(p, /^(郵件|Mail)/);
    await look(p, `${tag}-0`);
    const rows = p.locator('.mail-app .row-item');
    const titles: string[] = [];
    for (let i = 0; i < (await rows.count()); i++) {
      await rows.nth(i).click();
      await p.waitForTimeout(400);
      titles.push(await p.locator('.doc h2').first().innerText());
      if (i === 1) await look(p, `${tag}-信`);
      const back = p.getByRole('button', { name: /^← / }).first();
      if (info.project.name === 'mobile' && (await back.isVisible())) await back.click();
    }
    say(`${tag} 信：${titles.join('／')}`);
    expect(new Set(titles).size).toBe(3);
  });
test('協商離席', async ({ page: p }, info) => {
  test.setTimeout(120_000);
  const tag = `${info.project.name}-離席`;
  await boot(p, wrap(base({ scene: 12, cards: [...START, 'arg-a'] })), tag);
  await sitDown(p);
  await p.getByRole('button', { name: '離席' }).click();
  await look(p, `${tag}-確認`);
  const go = p.locator('.commit-bar button.commit');
  await expect(go).toBeInViewport({ ratio: 1 });
  await go.click();
  await expect(p.getByText('那就法庭見').filter({ visible: true }).first()).toBeVisible();
  await look(p, `${tag}-離席後`);
});
for (const lang of ['zh', 'en'])
  test(`標題與公車亭 ${lang}`, async ({ page: p }, info) => {
    test.setTimeout(150_000);
    const sizes: [number, number][] =
      info.project.name === 'desktop'
        ? [
            [1530, 860],
            [1366, 768],
            [1920, 1080],
          ]
        : [
            [390, 844],
            [320, 568],
            [844, 390],
            [360, 740],
          ];
    for (const [w, h] of sizes) {
      await p.setViewportSize({ width: w, height: h });
      const tag = `標題-${lang}-${w}`;
      await p.goto('/');
      await p.evaluate(
        ([l, s]) => {
          localStorage.clear();
          sessionStorage.clear();
          localStorage.setItem('rd.dev.intro', '0');
          localStorage.setItem('lawgame-lang', l);
          localStorage.setItem('lawgame-ep-auto', s);
        },
        [lang, wrap(base({ scene: 7, cards: START }))] as const,
      );
      await p.reload();
      await p.waitForTimeout(1500);
      await look(p, tag);
      await p.getByRole('button', { name: /^(讀取存檔|Load)/ }).click();
      await look(p, `${tag}-讀檔`);
    }
    for (const [w, h] of sizes) {
      await p.setViewportSize({ width: w, height: h });
      await p.goto('/');
      await p.evaluate((l) => {
        localStorage.clear();
        localStorage.setItem('rd.dev.intro', '0');
        localStorage.setItem('lawgame-lang', l);
      }, lang);
      await p.reload();
      await p.getByRole('button', { name: /^(新遊戲|New game)/ }).click();
      const ep = p.getByRole('button', { name: /^(第 1 集|Episode 1)/ });
      if (await ep.isVisible()) await ep.click();
      let n = 0;
      let last = '';
      for (let i = 0; i < 70 && n < 8; i++) {
        await p.waitForTimeout(350);
        const t = await p.evaluate(() => document.querySelector('main')?.innerText ?? '');
        if (/23:14|公車亭|bus/i.test(t) && t !== last) {
          await p.waitForTimeout(900);
          await p.screenshot({ path: `${dir}/公車亭-${lang}-${w}-${++n}.png` });
          say(`公車亭 ${lang} ${w} ${n}：${t.replace(/\s+/g, ' ').slice(0, 220)}`);
        }
        last = t;
        await p
          .locator('main button:visible, .vo-hit')
          .last()
          .click({ timeout: 900 })
          .catch(() => {});
        if (JSON.parse((await auto(p)) ?? '{}').progress?.scene > 1) break;
      }
    }
  });
