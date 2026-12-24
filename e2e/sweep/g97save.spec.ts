import { expect, test } from '@playwright/test';

test('G97 關分頁再開（同瀏覽器）：繼續保留進度、可往下走', async ({ context }) => {
  const p1 = await context.newPage();
  await p1.addInitScript(() => { if (!sessionStorage.getItem('x')) { localStorage.setItem('rd.dev.intro', '0'); sessionStorage.setItem('x', '1'); } });
  await p1.goto('/');
  await p1.getByRole('button', { name: '新遊戲' }).click();
  await p1.getByRole('button', { name: /^第 1 集/ }).click({ timeout: 3000 }).catch(() => {});
  await p1.getByRole('button', { name: '繼續' }).click();
  await p1.getByRole('button', { name: '繼續' }).click();
  await p1.getByRole('button', { name: /^聊天 葛蘭特・沃斯/ }).click();
  await p1.getByRole('button', { name: '好。' }).click();
  await p1.getByRole('button', { name: '繼續' }).click();
  await expect(p1.getByRole('button', { name: '叫車' })).toBeVisible();
  await p1.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await p1.close();
  const p2 = await context.newPage();
  await p2.addInitScript(() => localStorage.setItem('rd.dev.intro', '0'));
  await p2.goto('/');
  await p2.getByRole('button', { name: /^繼續（/ }).click();
  await expect(p2.getByRole('button', { name: '叫車' })).toBeVisible();
  await p2.getByRole('button', { name: '叫車' }).click();
  await expect(p2.getByRole('button', { name: '叫車' })).toHaveCount(0);
});

test('G97 讀檔：選單存檔→回標題→讀檔後繼續可玩', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rd.dev.intro', '0'));
  await page.goto('/');
  await page.getByRole('button', { name: '新遊戲' }).click();
  await page.getByRole('button', { name: /^第 1 集/ }).click({ timeout: 3000 }).catch(() => {});
  await page.getByRole('button', { name: '繼續' }).click();
  await page.getByRole('button', { name: '繼續' }).click();
  await page.getByRole('button', { name: '選單' }).click();
  await page.getByRole('button', { name: '回標題' }).click();
  await page.reload();
  await page.getByRole('button', { name: /^繼續（/ }).click();
  await expect(page.getByRole('button', { name: /聊天 葛蘭特・沃斯|繼續/ }).first()).toBeVisible();
});
