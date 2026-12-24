/// <reference lib="dom" />
import { test } from '@playwright/test';
import { readFileSync, appendFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
for (const scene of [11, 12, 14, 16, 17, 23])
  test(`hang ${scene}`, async ({ page: p }, info) => {
    test.setTimeout(60_000);
    let n = 0;
    await p.addInitScript(
      (x) => {
        localStorage.setItem('rd.dev.intro', '0');
        localStorage.setItem('lawgame-ep-auto', x);
      },
      JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: { ...K, scene, step: 0 } }),
    );
    await p.route(/\/assets\/scenes-[^/]+\.js$/, async (r) => {
      n++;
      await new Promise((d) => setTimeout(d, 1000));
      await r.abort().catch(() => {});
    });
    await p.goto('/');
    await p.getByRole('button', { name: /^繼續（/ }).click();
    const out: string[] = [];
    for (const s of [3, 6, 10, 15]) {
      await p.waitForTimeout((s - (out.length ? [3, 6, 10, 15][out.length - 1]! : 0)) * 1000);
      out.push(
        `${s}s ${(await p.getByText('畫面沒能載入').isVisible()) ? '回標題' : (await p.locator('.scene-wait').count()) ? '載入中' : '其他'} 請求${n}`,
      );
    }
    appendFileSync('/tmp/g/hang.txt', `${info.project.name} ${scene}: ${out.join(' | ')}\n`);
    if (scene === 11) await p.screenshot({ path: '/tmp/g/shots/hang11.png' });
  });
test('all js blocked', async ({ page: p }, info) => {
  await p.addInitScript(() => localStorage.setItem('rd.dev.intro', '0'));
  let on = false;
  await p.route(
    /\/assets\/(Play|ep1|scenes|Dossier|ui|engine|Court|SlotList|Shell|Timeline)[^/]*\.js$/,
    (r) => (on ? r.abort() : r.continue()),
  );
  on = true;
  await p.goto('/');
  for (let i = 0; i < 2; i++) {
    await p.getByRole('button', { name: '新遊戲' }).click();
    await p.waitForTimeout(3000);
    appendFileSync(
      '/tmp/g/hang.txt',
      `${info.project.name} 全斷新遊戲 第${i + 1}次: 訊息=${await p.getByText('畫面沒能載入').isVisible()} 內文=${(await p.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 160)}\n`,
    );
  }
});
