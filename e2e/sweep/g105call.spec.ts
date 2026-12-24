/// <reference lib="dom" />
/** 父親來電（ep1 場 45）開場黑畫面多長：每 700ms 拍一張。 */
import { test } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
test('call', async ({ page: p }) => {
  mkdirSync('/tmp/g/call', { recursive: true });
  await p.addInitScript(
    (s) => {
      localStorage.setItem('rd.dev.intro', '0');
      if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
    },
    JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: { ...K, scene: 45, step: 0 } }),
  );
  await p.goto('/');
  await p.getByRole('button', { name: /^繼續（/ }).click();
  for (let i = 10; i < 22; i++) {
    await p.screenshot({ path: `/tmp/g/call/${i}.png` });
    await p.waitForTimeout(700);
  }
});
