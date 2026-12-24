/// <reference lib="dom" />
/** v102 補驗：立牌與判決帳目的截圖。 */
import { test, type Page } from '@playwright/test';
import { readFileSync, appendFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
const H = JSON.parse(readFileSync('e2e/fixtures/hung-jury.json', 'utf8')).ep1;
const go = async (p: Page, progress: object) => {
  await p.addInitScript(
    (s) => {
      localStorage.setItem('rd.dev.intro', '0');
      if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
    },
    JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress }),
  );
  await p.goto('/');
  await p.getByRole('button', { name: /^繼續（/ }).click();
  await p.waitForTimeout(2500);
};
const next = (p: Page) =>
  p
    .locator('.vo-hit')
    .or(p.getByRole('button', { name: /^(開庭|傳喚證人|繼續)$/ }))
    .first()
    .click({ timeout: 900 })
    .catch(() => {});
for (const [name, scene] of [
  ['sophie', 20],
  ['brooks', 23],
  ['priya', 24],
] as const)
  test(`see ${name}`, async ({ page: p }, info) => {
    test.setTimeout(100_000);
    const shot = (k: string) =>
      p.screenshot({ path: `/tmp/g/shots/see-${info.project.name}-${name}-${k}.png` });
    await go(p, {
      ...K,
      scenes: {
        ...K.scenes,
        'court-kowalski': H.scenes['court-kowalski'] ?? H.scenes['court-rachel'],
      },
      scene,
      step: 0,
    });
    if (name === 'sophie') {
      for (let i = 0; i < 40 && !(await p.getByText('死者的執行助理').isVisible()); i++) {
        await next(p);
        await p.waitForTimeout(500);
      }
      await p.waitForTimeout(3500);
      return void (await shot('stand'));
    }
    await shot('hall');
    const prep = p.getByRole('button', { name: /^準備.+出庭$/ });
    for (let i = 0; i < 40 && !(await prep.isVisible()); i++) {
      await next(p);
      await p.waitForTimeout(300);
      if (i === 2) await shot('hall2');
    }
    await prep.click();
    await p.waitForTimeout(700);
    await shot('prep');
    await p.locator('.prep-card').nth(1).click();
    await p.getByRole('button', { name: '就這樣準備' }).click();
    await p.waitForTimeout(3000);
    await shot('stand');
  });
for (const [part, set] of [
  ['1', ['impeached', 'none', 'none']],
  ['2', ['impeached', 'softened', 'none']],
  ['3', ['impeached', 'impeached', 'impeached']],
  ['0', ['none', 'none', 'none']],
] as const)
  test(`ledger ${part}`, async ({ page: p }, info) => {
    const h = structuredClone(H);
    const c = h.scenes['court-rachel'];
    c.directEnd = Object.fromEntries(Object.keys(c.jury).map((j) => [j, 96]));
    Object.keys(c.claims).forEach(
      (k, i) => (c.claims[k] = { lock: 'strong', setup: true, result: set[i] ?? 'none' }),
    );
    await go(p, h);
    await p
      .getByRole('button', { name: /^略過/ })
      .first()
      .click()
      .catch(() => {});
    await p.waitForTimeout(1500);
    await p.locator('details.ledger summary').click();
    const t = (await p.locator('main.vdict').innerText())
      .split('\n')
      .filter((l) => /瑞秋|主要原因|傷到|幫到/.test(l));
    appendFileSync(
      '/tmp/g/led.txt',
      `${info.project.name} 句=${Object.keys(c.claims).length} ${set.join(',')}：${t.join(' / ')}\n`,
    );
    await p.screenshot({ path: `/tmp/g/shots/see-${info.project.name}-led${part}.png` });
  });
