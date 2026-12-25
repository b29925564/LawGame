/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt, startOpening } from './desk';
import { resume } from './seed';

/**
 * 桌機：陪審團名單、許承諾、休庭小結、裁定單鋪滿畫面，不是置中的窄欄；惠特洛克在走廊要你撤回傳票
 * （設計師 steam-1080p/rest/spec.md「第一道關卡 v102 列出的置中畫面」）。
 */
type Progress = { cards: string[]; scenes: Record<string, Record<string, unknown>> };
const read = (name: string) =>
  (
    JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')) as {
      ep1: Progress;
    }
  ).ep1;
const hung = read('hung-jury');
const kowalski = read('court-kowalski');

async function open(page: Page, scene: number, base: Progress, scenes: Progress['scenes']) {
  await page.addInitScript(
    (save) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-ep-auto', save);
    },
    JSON.stringify({
      version: 5,
      savedAt: Date.now(),
      label: 'x',
      progress: { ...base, scene, step: 0, scenes: { ...base.scenes, ...scenes } },
    }),
  );
  await page.goto('/');
  await resume(page);
}
const desktopOnly = (name: string) => test.skip(name !== 'desktop', '全螢幕版型只在桌機');
const theory = { theory: { chosen: 'doubt', skipped: false } };

for (const [w, h] of [
  [1366, 768],
  [1920, 1080],
] as const) {
  test(`陪審團名單：陪審席鋪滿，名單在下緣 6 欄 2 列（${w}）`, async ({ page }, info) => {
    desktopOnly(info.project.name);
    await page.setViewportSize({ width: w, height: h });
    await open(page, 16, hung, {});
    await enterCourt(page);
    const rows = page.locator('.jury-final-list > li');
    await expect(rows).toHaveCount(12);
    const m = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    expect(new Set(m.map(Math.round)).size).toBe(2);
    const cam = (await page.locator('.stage-cam').boundingBox())!;
    expect([cam.width, cam.height]).toEqual([w, h]);
    // 面板上緣不高於畫面 68%：所有人的頭都露出來。
    expect((await page.locator('.jury-final').boundingBox())!.y / h).toBeGreaterThanOrEqual(0.68);
  });

  test(`許承諾：借據在下緣，交出去以後只留許下的（${w}）`, async ({ page }, info) => {
    desktopOnly(info.project.name);
    await page.setViewportSize({ width: w, height: h });
    // 兩個承諾各靠一個論點，手上都要有（Issue 820）。
    await open(page, 17, { ...hung, cards: [...hung.cards, 'arg-b'] }, theory);
    await startOpening(page);
    const ious = page.locator('.iou-pick');
    await expect(ious).toHaveCount(2);
    expect((await page.locator('.opening-dock').boundingBox())!.y / h).toBeGreaterThanOrEqual(0.68);
    await ious.nth(1).click();
    await page.getByRole('button', { name: '許下 1 個承諾' }).click();
    await expect(ious).toHaveCount(1);
    await expect(ious).toHaveCSS('opacity', '1');
    await expect(ious).toContainText('02');
    await expect(page.getByRole('button', { name: '繼續', exact: true })).toBeInViewport({
      ratio: 1,
    });
  });
}

test('休庭小結：筆錄、數字、陪審團由左到右三欄，一屏放得下', async ({ page }, info) => {
  desktopOnly(info.project.name);
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, 22, hung, {
    ...theory,
    'court-rachel': { ...hung.scenes['court-rachel'], stage: 'done' },
  });
  await enterCourt(page);
  const x = async (sel: string) => (await page.locator(`.recess-page > ${sel}`).boundingBox())!;
  await expect(page.locator('.recess-page > .recess-stats')).toBeVisible();
  const [lines, stats, jury] = [await x('.record'), await x('.recess-stats'), await x('.jurybox')];
  expect(stats.x).toBeGreaterThan(lines.x + lines.width);
  expect(jury.x).toBeGreaterThan(stats.x + stats.width);
  expect(jury.x + jury.width).toBeLessThanOrEqual(1366);
  // 高度用滿：筆錄紙印滿 25 行、和陪審團（3 欄 4 列）撐到同一條線，按鈕在它們下面。
  const paper = await x('.record');
  const next = await x('.next');
  expect(Math.abs(paper.y + paper.height - (jury.y + jury.height))).toBeLessThan(2);
  expect(next.y).toBeGreaterThanOrEqual(paper.y + paper.height);
  expect(next.y - (paper.y + paper.height)).toBeLessThan(40);
  await expect(page.locator('.rec-row[data-no="25"]').last()).toBeAttached();
  const tops = await page
    .locator('.jb-cell')
    .evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
  expect(tops).toBe(4);
  await expect(page.getByRole('button', { name: '繼續', exact: true })).toBeInViewport({
    ratio: 1,
  });
});

test('撤回傳票：先看裁定單，再到走廊一句一句講完才出兩個選項', async ({ page }) => {
  const inv = kowalski.scenes.investigate;
  const motions = inv.motions as Record<string, object>;
  const desk = (report: unknown[]) => ({
    ...inv,
    wrapped: false,
    hours: 5,
    report,
    motions: { ...motions, 'm-chat': { ...motions['m-chat'], ruling: 'granted', twist: null } },
  });
  await open(page, 7, kowalski, {
    investigate: desk([
      {
        who: '旁白',
        text: '傳票核發。當天下午，卡爾德物流委任另一家事務所聲請撤銷。',
        mood: '平',
        thought: false,
      },
    ]),
  });
  await expect(page.locator('.ruling-wrap')).toBeVisible();
  await page.getByRole('button', { name: '回到桌面' }).click();
  const hall = page.locator('main.plated[data-report="investigate-twist"]');
  await expect(hall).toBeVisible();
  const withdraw = page.getByRole('button', { name: '撤回傳票。' });
  await expect(withdraw).toHaveCount(0);
  for (let i = 0; i < 12 && !(await withdraw.isVisible()); i++) {
    await hall.getByRole('button', { name: '繼續', exact: true }).click();
    await page.waitForTimeout(1100);
  }
  // 選了不能反悔：兩個選項都不是主按鈕（黃）。
  await expect(hall.locator('.choices button')).toHaveCount(2);
  await expect(hall.locator('.choices button.primary')).toHaveCount(0);
  await withdraw.click();
  await expect(page.locator('main.plated[data-report="investigate-twist-reply"]')).toContainText(
    '這件事我記著',
  );
});
