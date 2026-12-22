/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * v100 第二道關卡（f12d8aa）設計師裁定的回歸：
 * G6 父親的頭像格整格遮蔽；G9 錄取問第一題前框裡是證人、問了不跳版；G11 陪審團選定頁不必捲到底找「繼續」。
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
  await page
    .getByRole('button', { name: /^繼續（/ })
    .first()
    .click();
}

test('父親來電：遮蔽的頭像格和盧卡斯的頭像一樣大', async ({ page }) => {
  await open(page, 45);
  const mug = page.locator('.call-mug').first();
  const lucas = page.locator('.call-screen .portrait').first();
  const next = page.getByRole('button', { name: '繼續', exact: true });
  for (let i = 0; i < 8 && !((await mug.count()) && (await lucas.count())); i++) {
    await next.click();
    await page.waitForTimeout(500);
  }
  const [a, b] = [(await mug.boundingBox())!, (await lucas.boundingBox())!];
  expect(a.width).toBeCloseTo(b.width, 0);
  expect(a.height).toBeCloseTo(b.height, 0);
});

test('證詞錄取：問第一題前框裡是證人，問了以後下面不跳', async ({ page }) => {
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
  await page.getByRole('button', { name: '開庭' }).click();
  await expect(page.locator('.jury-final-list > li')).toHaveCount(12);
  await expect(page.locator('.court-cam')).toBeInViewport();
  await expect(page.getByRole('button', { name: '繼續', exact: true })).toBeInViewport({
    ratio: 1,
  });
  if (desktop) await expect(page.locator('.jury-final-list > li').last()).toBeInViewport();
});
