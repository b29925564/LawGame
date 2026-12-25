/// <reference lib="dom" />
/** 結辯到集尾卡：每換一個畫面拍一張，順便在裁決前重新整理一次。 */
import { test } from '@playwright/test';
import { cardIn } from './playx';
import { startClosing } from '../desk';
import { readFileSync, appendFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/hung-jury.json', 'utf8')).ep1;
delete K.scenes.closing;
test('end', async ({ page: p }, info) => {
  test.setTimeout(110_000);
  const err: string[] = [];
  p.on('pageerror', (e) => err.push(e.message.slice(0, 100)));
  await p.addInitScript(
    (x) => {
      localStorage.setItem('rd.dev.intro', '0');
      if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', x);
    },
    JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: K }),
  );
  await p.goto('/');
  const cont = () => p.getByRole('button', { name: /^繼續（/ }).click();
  await cont();
  await p.waitForTimeout(800);
  await startClosing(p);
  await p.waitForTimeout(500);
  for (const a of [/論點 A/, /論點 D/, /論點 C/])
    await p
      .getByRole('button', { name: a })
      .first()
      .click({ timeout: 2000 })
      .catch(() => {});
  await p
    .getByRole('tab', { name: '訴求基調' })
    .or(p.getByRole('button', { name: '訴求基調' }))
    .first()
    .click({ timeout: 2000 })
    .catch(() => {});
  await cardIn(p, /邏輯/).click();
  await p.screenshot({ path: `/tmp/g/shots/end-${info.project.name}-00.png` });
  await p
    .getByRole('button', { name: '開始結辯' })
    .click({ timeout: 3000 })
    .catch(() => {});
  await p.waitForTimeout(6000);
  await p.screenshot({ path: `/tmp/g/shots/end-${info.project.name}-00b.png` });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(3000);
  const seen: string[] = [];
  let re = false,
    n = 0;
  for (let i = 0; i < 90; i++) {
    const sc = await p.evaluate(
      () => JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scene,
    );
    const key = `${sc}/${(await p.locator('h1,h2').allInnerTexts()).join('・').slice(0, 30)}/${await p.evaluate(() => document.querySelector('main')?.className + '|' + (document.querySelector('main')?.getAttribute('data-screen') ?? ''))}`;
    if (!seen.includes(key)) {
      seen.push(key);
      await p.waitForTimeout(700);
      await p.screenshot({
        path: `/tmp/g/shots/end-${info.project.name}-${String(++n).padStart(2, '0')}.png`,
      });
    }
    if (!re && n >= 4) {
      re = true;
      await p.reload();
      await cont();
      await p.waitForTimeout(1200);
    }
    if (await p.getByRole('button', { name: '繼續第 2 集' }).isVisible()) {
      seen.push('集尾卡');
      break;
    }
    await p
      .locator('.vo-hit')
      .or(
        p.locator(
          'main button:visible:not([disabled]):not(:text-is("筆錄")):not(:text-is("回標題"))',
        ),
      )
      .last()
      .click({ timeout: 600 })
      .catch(() => {});
    await p.waitForTimeout(250);
  }
  appendFileSync(
    '/tmp/g/end.txt',
    `${info.project.name} ${seen.join('\n   ')}\n 錯=${JSON.stringify(err)}\n`,
  );
});
