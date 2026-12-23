/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * 交互詰問「3 對質」清單（全螢幕版型，設計師 PR 602 裁定）：左欄放不下時整欄一起捲，還沒到底時下緣淡出，
 * 看得出下面還有；Tab 到框外的列，欄自己捲到整列露出。證據欄開著（≥1536 預設）時每列只寫名稱，收著時帶說明。
 * 洩漏的論點是名稱右側的狀態標籤「已洩漏・效果減半」，螢幕報讀當說明念。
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

async function toConfront(page: Page, scene: number) {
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
  await page
    .getByRole('button', { name: /^繼續（/ })
    .first()
    .click();
  await page.getByRole('button', { name: /^(開庭|傳喚證人)$/ }).click();
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  for (let i = 0; i < 20 && !(await cross.isVisible()); i++) {
    await page.locator('button.primary.wide:not(.locked)').first().click();
    const pass = page.getByRole('button', { name: '不異議' });
    await pass.waitFor({ timeout: 3000 }).catch(() => {});
    if (await pass.isVisible()) await pass.click();
  }
  await cross.click();
  const open = page.locator('article.claim .steps > li:not(.done) button.wide');
  for (let i = 0; i < 4 && (await open.count()); i++) await open.first().click();
  await expect(page.locator('article.claim .steps .pick')).toHaveCount(5);
}

const fade = (page: Page) =>
  page
    .locator('.stage-body')
    .evaluate((b) => parseFloat(getComputedStyle(b).getPropertyValue('--body-fade')) || 0);

for (const [who, scene, width, height, more] of [
  ['柯瓦斯基', 18, 1536, 864, false],
  ['蘇菲', 20, 1920, 1080, false],
  ['柯瓦斯基', 18, 1440, 900, true],
  ['蘇菲', 20, 1366, 768, true],
] as const)
  test(`桌機 ${width}×${height} ${who}：放不下時整欄捲、看得出下面還有`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', '手機照舊整頁捲（設計師裁定）');
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await toConfront(page, scene);
    const body = page.locator('.stage-body');
    const picks = body.locator('.steps .pick');
    await expect(picks.locator('.pick-text')).toHaveCount(width >= 1536 ? 0 : 5);
    if (more) {
      await expect
        .poll(() => body.evaluate((b) => b.scrollHeight - b.clientHeight))
        .toBeGreaterThan(1);
      await expect.poll(() => fade(page)).toBeGreaterThan(20);
    }
    // 洩漏的論點：狀態標籤在名稱右側（左欄 420 寬、放不下時換到名稱下一行），報讀時是這顆按鈕的說明。
    const a = body.getByRole('button', { name: /出示 論點 A/ });
    await expect(a.locator('.pick-status')).toHaveText(/^已洩漏（.+）・效果減半$/);
    await expect(a).toHaveAccessibleDescription(/^已洩漏（.+）・效果減半$/);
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
