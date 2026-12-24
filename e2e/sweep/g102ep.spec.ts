/// <reference lib="dom" />
import { test } from '@playwright/test';
import { readFileSync, appendFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
for (const [n, scene, ep] of [
  ['繼續', 18, 'ep1'],
  ['進第二集', 46, 'ep2'],
] as const)
  test(`ep ${n}`, async ({ page: p }, info) => {
    await p.addInitScript(
      (x) => {
        localStorage.setItem('rd.dev.intro', '0');
        localStorage.setItem('lawgame-ep-auto', x);
      },
      JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: { ...K, scene, step: 0 } }),
    );
    const re = new RegExp(`/assets/${ep}-[^/]+\\.js$`);
    await p.route(re, (r) => r.abort());
    await p.goto('/');
    const say = async (k: string) => {
      appendFileSync(
        '/tmp/g/ep.txt',
        `${info.project.name} ${n} ${k}: ${(await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 220)}\n`,
      );
      await p.screenshot({ path: `/tmp/g/shots/ep-${n}-${k}.png` });
    };
    await p.getByRole('button', { name: /^繼續（/ }).click();
    await p.waitForTimeout(2500);
    await say('按繼續後');
    if (ep === 'ep2') {
      await p.waitForTimeout(6000);
      await say('集尾卡');
      const b = p.getByRole('button', { name: /第 2 集|下一集|繼續/ }).first();
      await b.click({ timeout: 2000 }).catch(() => {});
      await p.waitForTimeout(2500);
      await say('按下一集後');
      await p.unroute(re);
      await b.click({ timeout: 2000 }).catch(() => {});
      await p.waitForTimeout(2500);
      await say('恢復再按');
    } else {
      await p.unroute(re);
      await p
        .getByRole('button', { name: /^繼續（/ })
        .click({ timeout: 2000 })
        .catch(() => {});
      await p.waitForTimeout(2500);
      await say('恢復再按');
    }
  });
