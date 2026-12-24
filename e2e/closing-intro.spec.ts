import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { resume, seed } from './seed';

/** 結辯進場：法官、海爾、盧卡斯逐句講完，才出現論點和基調（Issue #738）。挑到一半讀檔回來不重演。 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
).ep1;

test('結辯先演完台詞才出現選擇；挑過論點再讀檔，直接回到選擇', async ({ page }) => {
  const p = structuredClone(save);
  delete p.scenes.closing;
  await page.goto('/');
  await seed(page, p, { clear: true, items: { 'rd.dev.intro': '0' } });
  await page.reload();
  await resume(page);
  const sub = page.locator('.sub-card');
  const args = page.locator('.closing-args');
  const said: string[] = [];
  for (let i = 0; i < 20 && !(await args.isVisible()); i++) {
    said.push(await sub.innerText());
    await expect(page.getByRole('button', { name: '訴求基調' })).toHaveCount(0);
    await page.locator('.sub-actions > button.next').click();
    await page.waitForTimeout(100);
  }
  expect(said.join('')).toMatch(/超越合理懷疑[\s\S]*最有力的，留到最後[\s\S]*另一種可能/);
  await page.getByRole('button', { name: '訴求基調' }).click();
  await expect(page.locator('.closing-tones .pick-name')).toHaveCount(3);
  await page.locator('.closing-tones .pick-name').first().click();
  await page.reload();
  await resume(page);
  await expect(args).toBeVisible();
});
