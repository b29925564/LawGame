/// <reference lib="dom" />
/** v102 補驗：夜裡辦公室的盧卡斯。 */
import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
const F = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8'));
for (const [name, ep, scene] of [
  ['2130', 'ep1', 7],
  ['envelope', 'ep1', 40],
  ['2215', 'ep2', 6],
  ['2215b', 'ep2', 7],
] as const)
  test(`luc ${name}`, async ({ page: p }, info) => {
    const pr =
      ep === 'ep1'
        ? { ...F.ep1, scene, step: 0 }
        : {
            episode: 'ep2',
            choices: {},
            flags: [],
            ethics: [],
            scenes: {},
            cards: [],
            scene,
            step: 0,
          };
    await p.addInitScript(
      (s) => {
        localStorage.setItem('rd.dev.intro', '0');
        localStorage.setItem('lawgame-ep-auto', s);
      },
      JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress: pr }),
    );
    await p.goto('/');
    await p.getByRole('button', { name: /^繼續（/ }).click();
    await p.waitForTimeout(5500);
    for (let i = 0; i < 3; i++) {
      await p.screenshot({ path: `/tmp/g/shots/luc-${info.project.name}-${name}-${i}.png` });
      await p
        .getByRole('button', { name: '繼續', exact: true })
        .first()
        .click({ timeout: 1200 })
        .catch(() => {});
      await p.waitForTimeout(700);
    }
    console.log(
      name,
      await p.evaluate(() =>
        [...document.querySelectorAll('img')]
          .map((i) => i.currentSrc.split('/').pop())
          .join(' ')
          .slice(0, 300),
      ),
    );
  });
