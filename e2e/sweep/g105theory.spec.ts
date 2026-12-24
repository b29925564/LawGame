/** 選定案件理論後的畫面（Issue 689）。 */
import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
test('theory', async ({ page: p }, info) => {
  const cards = K.cards.filter((c: string) => !/arg-[hdi]$/.test(c));
  await p.addInitScript(
    (s) => {
      localStorage.setItem('rd.dev.intro', '0');
      if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
    },
    JSON.stringify({
      version: 5,
      savedAt: 1,
      label: 'x',
      progress: { ...K, cards, scene: 14, step: 0, scenes: {} },
    }),
  );
  await p.goto('/');
  await p.getByRole('button', { name: /^繼續（/ }).click();
  const go = p.getByRole('button', { name: /以這個理論開庭/ });
  for (
    let i = 0;
    i < 40 && !(await p.locator('button.theory-card', { hasText: '合理懷疑' }).count());
    i++
  ) {
    await p.mouse.click(200, 300);
    await p
      .getByRole('button', { name: /^(繼續|選擇案件理論)$/ })
      .click({ timeout: 300 })
      .catch(() => {});
    await p.waitForTimeout(500);
  }
  await p.locator('button.theory-card', { hasText: '合理懷疑' }).first().click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `/tmp/g/th-${info.project.name}-0.png` });
  await go.click({ timeout: 5000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `/tmp/g/th-${info.project.name}-1.png` });
});
