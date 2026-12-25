/// <reference lib="dom" />
/**
 * v106：第三幕看得到第二幕的信、圈卷宗連點兩句頁面不跳、手機錄取那一頁（320、橫放）。輸出 /tmp/g/more9/。
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startDepo } from '../desk';
import { deskState, resume, seed } from '../seed';
import { audit } from './g107audit';

const dir = '/tmp/g/more9';
mkdirSync(dir, { recursive: true });
const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${s}\n`);
const H = JSON.parse(readFileSync('e2e/fixtures/hung-jury.json', 'utf8')).ep1;
const START = ['ethan-accused', 'ethan-ride', 'ethan-message', 'indictment'];
async function open(p: Page, at: Parameters<typeof seed>[1], lang: string, tag: string) {
  p.on('pageerror', (e) => say(`${tag} 頁面錯誤 ${e.message}`));
  await p.goto('/');
  await seed(p, at, { lang, clear: true, items: { 'rd.dev.intro': '0' } });
  await p.reload();
  await resume(p);
  await p.waitForTimeout(500);
  const b = p.locator('.place-beat');
  if (await b.count()) await b.click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(400);
}
const look = async (p: Page, tag: string) => {
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${dir}/${tag}.png` });
  say(`${tag} 查=${JSON.stringify(await p.evaluate(audit))}`);
};
for (const lang of ['zh', 'en'])
  test(`第三幕的舊信 ${lang}`, async ({ page: p }, info) => {
    const tag = `${info.project.name}-第三幕信-${lang}`;
    const scenes = {
      investigate: deskState({
        confirmed: ['q1'],
        mail: ['mail-morrow', 'mail-blood', 'mail-devon'],
        openMail: ['mail-morrow'],
      }),
    };
    await open(p, { episode: 'ep1', scene: 10, cards: START, scenes }, lang, tag);
    await p
      .locator('.shell-tabs')
      .getByRole('button', { name: /^(郵件|Mail)/ })
      .click();
    const rows = p.locator('.mail-app .row-item');
    await expect(rows).toHaveCount(3);
    const titles: string[] = [];
    for (let i = 0; i < 3; i++) {
      await rows.nth(i).click();
      await p.waitForTimeout(400);
      titles.push(await p.locator('.doc h2').first().innerText());
      if (i === 1) await look(p, tag);
      const back = p.getByRole('button', { name: /^← / }).first();
      if (await back.isVisible()) await back.click();
    }
    say(`${tag}：${titles.join('／')}`);
    expect(new Set(titles).size).toBe(3);
  });
test('圈卷宗連點兩句', async ({ page: p }, info) => {
  const tag = `${info.project.name}-圈卷宗`;
  await open(p, { episode: 'ep1', scene: 7, cards: START }, 'zh', tag);
  await p.locator('.shell-tabs').getByRole('button', { name: /^卷宗/ }).click();
  await p.getByRole('button', { name: /警方報告與附件/ }).click();
  await p.waitForTimeout(600);
  const a = p.getByRole('button', { name: /稱下班後直接回家/ });
  const b = p.getByRole('button', { name: /另有一組員工證於 23:26/ });
  const y = (l: typeof a) => l.evaluate((e) => Math.round(e.getBoundingClientRect().y));
  for (const [first, second, k] of [
    [a, b, '甲乙'],
    [b, a, '乙甲'],
  ] as const) {
    if (k === '乙甲') continue;
    await second.scrollIntoViewIfNeeded();
    const y0 = await y(second);
    const seenBoth = await first.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return r.top > 0 && r.bottom < innerHeight;
    });
    say(`${tag} ${k} 兩句同時看得到=${seenBoth}`);
    await first.click();
    const y1 = await y(second);
    await p.waitForTimeout(120);
    const y2 = await y(second);
    await second.click();
    await p.waitForTimeout(900);
    say(`${tag} 第二句的位置 ${y0}→${y1}→${y2}→${await y(second)}`);
    if (seenBoth) expect(Math.abs(y2 - y0)).toBeLessThan(3);
  }
  await look(p, tag);
  const marked = await p.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scenes.investigate.marked;
  });
  say(`${tag} 記下 ${JSON.stringify(marked)}`);
  expect(marked.length).toBe(2);
});
for (const lang of ['zh', 'en'])
  for (const [w, h] of [
    [320, 568],
    [360, 640],
    [844, 390],
  ] as const)
    test(`錄取 ${lang} ${w}`, async ({ page: p }, info) => {
      test.skip(info.project.name !== 'mobile');
      const tag = `錄取-${lang}-${w}`;
      await p.setViewportSize({ width: w, height: h });
      const scenes = { ...H.scenes };
      delete scenes['depo-rachel'];
      await open(p, { ...H, scene: 11, step: 0, scenes }, lang, tag);
      await startDepo(p);
      await look(p, `${tag}-1`);
      const cards = p.getByText(/^(你手上的牌|Your cards)$/);
      if (!(await cards.isVisible())) await p.getByRole('button', { name: /^(更多|More)/ }).click();
      await cards.last().click();
      await p.getByRole('button', { name: /沃斯那支手錶|The health data/ }).click();
      await p.waitForTimeout(900);
      await look(p, `${tag}-2`);
    });
