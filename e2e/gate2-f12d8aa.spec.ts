/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from './desk';
import { resume } from './seed';

/**
 * v100 第二道關卡（f12d8aa）設計師裁定的回歸：
 * G9 錄取問第一題前框裡是證人、問了不跳版；G11 陪審團選定頁不必捲到底找「繼續」。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: { scene: number; scenes: Record<string, unknown> } };

async function open(page: Page, scene: number, drop: string[] = []) {
  const p = structuredClone(save.ep1);
  p.scene = scene;
  for (const d of drop) delete p.scenes[d];
  await page.addInitScript(
    ([s]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p })] as const,
  );
  await page.goto('/');
  await resume(page);
}

test('證詞錄取：問第一題前框裡是證人，問了以後下面不跳', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '桌機是全螢幕版型，看 plate-stage.spec.ts');
  await open(page, 11, ['depo-rachel']);
  const start = page.getByRole('button', { name: '開始錄取' });
  const next = page.getByRole('button', { name: '繼續', exact: true });
  await start.or(next).first().waitFor();
  while (!(await start.isVisible())) {
    await next.click();
    await page.waitForTimeout(500);
  }
  await start.click();
  const box = page.locator('.transcript');
  await expect(box).toContainText('瑞秋・艾德勒');
  await expect(box.locator('.portrait')).toBeVisible();
  const before = (await box.boundingBox())!.height;
  await page.locator('.shell-body ul.stack button').first().click();
  await expect(box.locator('.speech')).toHaveCount(2);
  expect((await box.boundingBox())!.height).toBeCloseTo(before, 0);
});

test('陪審團已選定：打開就看得到圖、名單和「繼續」', async ({ page }, info) => {
  const desktop = info.project.name === 'desktop';
  if (desktop) await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, 16);
  await enterCourt(page);
  await expect(page.locator('.jury-final-list > li')).toHaveCount(12);
  await expect(page.locator('.court-cam')).toBeInViewport();
  await expect(page.getByRole('button', { name: '繼續', exact: true })).toBeInViewport({
    ratio: 1,
  });
  if (!desktop) return;
  await expect(page.locator('.jury-final-list > li').last()).toBeInViewport();
  // 短的職業整組在同一行，不剩「檯」自己一行（Issue 823）。
  const split = await page
    .locator('.jury-final-list strong > .kw:last-child')
    .evaluateAll((els) =>
      els.filter((e) => e.getClientRects().length > 1).map((e) => e.textContent),
    );
  expect(split).toEqual([]);
});
