/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from './desk';
import { resume } from './seed';

/**
 * 交互詰問「3 對質」清單（全螢幕版型，設計師 PR 602 裁定）：左欄放不下時整欄一起捲，還沒到底時下緣淡出，
 * 看得出下面還有；Tab 到框外的列，欄自己捲到整列露出。證據欄開著（≥1440 預設）時每列只寫名稱，收著時帶說明。
 * 洩漏的論點是名稱右側的狀態標籤「已洩漏・對方有準備」，螢幕報讀當說明念。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: { cards: string[]; scene: number; scenes: Record<string, { exposed?: string[] }> } };

/** 手上論點最多的一局（蘇菲的庭五張可出示），談判時攤過論點 A、C。 */
function maxArgs(scene: number) {
  const p = structuredClone(save.ep1);
  p.scene = scene;
  for (const c of ['arg-h', 'arg-i']) if (!p.cards.includes(c)) p.cards.push(c);
  p.scenes['plea-morrow'].exposed = ['arg-a', 'arg-c'];
  return p;
}

async function toCross(page: Page, scene: number) {
  await page.addInitScript(
    ([s]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: maxArgs(scene) }),
    ] as const,
  );
  await page.goto('/');
  await resume(page);
  await enterCourt(page);
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  for (let i = 0; i < 20 && !(await cross.isVisible()); i++) {
    await page.locator('button.primary.wide:not(.locked)').first().click();
    const pass = page.getByRole('button', { name: '不異議' });
    await pass.waitFor({ timeout: 3000 }).catch(() => {});
    if (await pass.isVisible()) await pass.click();
  }
  await cross.click();
}

async function toConfront(page: Page, scene: number) {
  await toCross(page, scene);
  const open = page.locator('article.claim .steps > li:not(.done) button.wide');
  for (let i = 0; i < 4 && (await open.count()); i++) await open.first().click();
  await expect(page.locator('article.claim .steps .pick')).toHaveCount(5);
}

/** 問完一題清單往上縮，下一顆按鈕補到游標底下：手沒動的第二下不能把它也按下去（Issue #594）。 */
test('問完一題，原地連按第二下不會問到下一題', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '滑鼠連按');
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await toCross(page, 18);
  const steps = page.locator('article.claim .steps > li');
  const weak = (await steps.nth(0).locator('button').last().boundingBox())!;
  const [x, y] = [weak.x + weak.width / 2, weak.y + weak.height / 2];
  await page.mouse.click(x, y, { clickCount: 2, delay: 40 });
  // 問的是比較軟的那句：這一步過了，但不是綠的（Issue #737）。
  await expect(steps.nth(0)).toHaveClass('soft');
  // 第二題真的補到了同一點，只是那一下不算。
  const next = (await steps.nth(1).locator('button').boundingBox())!;
  expect(next.y).toBeLessThan(y);
  expect(next.y + next.height).toBeGreaterThan(y);
  await expect(steps.nth(1)).not.toHaveClass('done');
  // 停一下再按同一點：照常問；中間被擋掉的那一下不會重新計時。
  await page.waitForTimeout(500);
  await page.mouse.click(x, y);
  await page.waitForTimeout(600);
  await page.mouse.click(x, y);
  await expect(steps.nth(1)).toHaveClass('done');
});

const fade = (page: Page) =>
  page
    .locator('.stage-body')
    .evaluate((b) => parseFloat(getComputedStyle(b).getPropertyValue('--body-fade')) || 0);

for (const [who, scene, width, height, more] of [
  ['柯瓦斯基', 18, 1536, 864, false],
  ['蘇菲', 21, 1920, 1080, false],
  ['柯瓦斯基', 18, 1440, 900, false],
  ['蘇菲', 21, 1366, 768, true],
] as const)
  test(`桌機 ${width}×${height} ${who}：放不下時整欄捲、看得出下面還有`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '手機照舊整頁捲（設計師裁定）');
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await toConfront(page, scene);
    const body = page.locator('.stage-body');
    const picks = body.locator('.steps .pick');
    await expect(picks.locator('.pick-text')).toHaveCount(width >= 1440 ? 0 : 5);
    if (more) {
      await expect
        .poll(() => body.evaluate((b) => b.scrollHeight - b.clientHeight))
        .toBeGreaterThan(1);
      await expect.poll(() => fade(page)).toBeGreaterThan(20);
    }
    // 洩漏的論點：狀態標籤在名稱右側（左欄 420 寬、放不下時換到名稱下一行），報讀時是這顆按鈕的說明。
    const a = body.getByRole('button', { name: /出示 論點 A/ });
    await expect(a.locator('.pick-status')).toHaveText(/^已洩漏（.+）・對方有準備$/);
    await expect(a).toHaveAccessibleDescription(/^已洩漏（.+）・對方有準備$/);
    const nameRow = await a.evaluate((b) => {
      const n = b.querySelector('.pick-name')!.getBoundingClientRect();
      const s = b.querySelector('.pick-status')!.getBoundingClientRect();
      const same = s.top < n.bottom && s.bottom > n.top;
      return { same, clear: same ? s.left >= n.right : s.top >= n.bottom - 1 };
    });
    expect(nameRow).toEqual({ same: width >= 1536, clear: true });
    await expect(
      body.getByRole('button', { name: /出示 論點 B/ }).locator('.pick-status'),
    ).toHaveCount(0);
    // Tab 一路走：每一列都整列露出，而且不在淡出區裡。
    await picks.first().focus();
    for (let i = 0; i < 5; i++) {
      if (i) await page.keyboard.press('Tab');
      const row = picks.nth(i);
      await expect(row).toBeFocused();
      await expect
        .poll(async () => {
          const b = (await body.boundingBox())!;
          const r = (await row.boundingBox())!;
          return r.y >= b.y - 0.5 && r.y + r.height <= b.y + b.height - (await fade(page)) + 0.5;
        })
        .toBe(true);
    }
    // 捲到底就不淡。
    await body.evaluate((b) => b.scrollTo({ top: b.scrollHeight }));
    await expect.poll(() => fade(page)).toBeLessThan(1);
  });
