import { expect, test, type Page } from '@playwright/test';
import { seed } from './seed';

/** 劇本沒下載到（斷線）時，標題要說一聲，不能按了沒反應（Issue #687）。 */
const note = (page: Page) => page.locator('.title-note');

test('劇本載不到：「新遊戲」當場說明，給「重新載入」；網路恢復後進得去', async ({ page }) => {
  await page.route(/assets\/ep1-[^/]*\.js/, (r) => r.abort());
  await page.goto('/');
  await expect(note(page)).toHaveCount(0);
  await page.getByRole('button', { name: '新遊戲' }).click();
  await expect(note(page)).toContainText('請確認網路連線');
  await page.unroute(/assets\/ep1-[^/]*\.js/);
  await note(page).getByRole('button', { name: '重新載入' }).click();
  await expect(note(page)).toHaveCount(0);
  await page.getByRole('button', { name: '新遊戲' }).click();
  await expect(page.locator('.title-screen')).toHaveCount(0);
});

test('劇本載不到：「繼續」也說明，存檔還在', async ({ page }) => {
  await page.goto('/');
  await seed(page, { episode: 'ep1', scene: 7 });
  await page.route(/assets\/ep1-[^/]*\.js/, (r) => r.abort());
  await page.reload();
  const go = page.getByRole('button', { name: /^繼續/ }).first();
  await go.click();
  await expect(note(page)).toContainText('請確認網路連線');
  await expect(go).toBeVisible();
});

test('第 2 集的劇本載不到：集尾卡按「繼續第 2 集」回標題說明', async ({ page }) => {
  await page.route(/assets\/ep2-[^/]*\.js/, (r) => r.abort());
  await page.goto('/');
  await seed(page, { episode: 'ep1', scene: 46 });
  await page.reload();
  await page.getByRole('button', { name: /^繼續/ }).first().click();
  await page.getByRole('button', { name: /第 2 集/ }).click({ timeout: 20_000 });
  await expect(note(page)).toContainText('請確認網路連線');
  await expect(page.getByRole('button', { name: /^繼續/ }).first()).toBeVisible();
});
