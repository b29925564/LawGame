/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';

/**
 * v101 第二道關卡（95829a6）的回歸：
 * 第 8 項 回報的場記不壓字幕和按鈕、沒有空白的字幕框、裁定的引號成對；
 * 第 9 項 手機會見伊森時看得到問題。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: { scene: number; step: number; scenes: Record<string, unknown> } };
type Desk = {
  jobs: { id: string; report: unknown[] }[];
  motions: { id: string; granted: unknown[]; request: string; basis: string; support: string[] }[];
};
const { scenes } = parse(
  readFileSync(new URL('../src/content/ep1.yaml', import.meta.url), 'utf8'),
) as { scenes: ({ id: string; type: string } & Partial<Desk>)[] };

async function open(page: Page, scene: number, states: Record<string, unknown>) {
  const p = { ...structuredClone(save.ep1), scene, step: 0, scenes: states };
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

const deskState = {
  hours: 20,
  timeline: [],
  spent: 4,
  marked: [],
  readDocs: [],
  jobs: [],
  mail: [],
  openMail: [],
  link: { cards: [], relation: null },
  found: [],
  badLinks: 0,
  linkNote: null,
  attempts: {},
  confirmed: [],
  submissions: 0,
  wrong: 0,
  report: [],
  feedback: {},
  motions: {},
  flags: [],
  wrapped: false,
};

for (const id of ['job-watch', 'job-sophie'])
  test(`回報 ${id}：場記不壓字幕和按鈕，每一格都有字`, async ({ page }) => {
    const at = scenes.findIndex((s) => s.jobs?.some((j) => j.id === id));
    const job = scenes[at].jobs!.find((j) => j.id === id)!;
    await open(page, at, { [scenes[at].id]: { ...deskState, jobs: [id], report: job.report } });
    const main = page.locator(`main[data-report="${id}"]`);
    const slate = page.locator('.place-slate');
    await expect(main).toBeVisible();
    await expect(slate).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const hits = await page.evaluate(() => {
      const s = document.querySelector('.place-slate')!.getBoundingClientRect();
      return [
        ...document.querySelectorAll(
          '[data-report] > .sub-card, .sub-actions > *, .menu-toggle, .plate-eyebrow',
        ),
      ]
        .filter((e) => {
          const b = e.getBoundingClientRect();
          return (
            getComputedStyle(e).visibility !== 'hidden' &&
            s.left < b.right &&
            b.left < s.right &&
            s.top < b.bottom &&
            b.top < s.bottom
          );
        })
        .map((e) => e.className);
    });
    expect(hits).toEqual([]);
    // 同一個地點不寫兩次：眉標等場記淡出才出現。
    await expect(page.locator('.plate-eyebrow')).toBeHidden();
    await expect(slate).toHaveCount(0, { timeout: 6000 });
    await expect(page.locator('.plate-eyebrow')).toBeVisible();
    const done = page.getByRole('button', { name: '回到桌面' });
    for (let i = 0; i < 12; i++) {
      await expect(main.locator('.sub-card, .sub-mark')).toHaveText(/\S/);
      if (await done.isVisible()) break;
      await main.locator('button.next').click();
    }
    await done.click();
    await expect(main).toHaveCount(0);
  });

test('手機會見伊森：第一次就看得到問題，標頭不佔三分之一', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', '手機版面');
  await page.setViewportSize({ width: 390, height: 844 });
  await open(
    page,
    scenes.findIndex((s) => s.id === 'meet-ethan'),
    {},
  );
  await page
    .locator('.place-beat')
    .click({ timeout: 3000 })
    .catch(() => {});
  const q = page.locator('#iv-panel button');
  const seen = () =>
    page.evaluate(() => {
      const p = document.querySelector('.panel.actions')!.getBoundingClientRect();
      return [...document.querySelectorAll('#iv-panel button')].filter(
        (b) => b.getBoundingClientRect().bottom <= p.bottom,
      ).length;
    });
  await expect(q.first()).toBeVisible();
  expect(await seen()).toBeGreaterThanOrEqual(2);
  // 問過話、筆錄變長以後也一樣。
  await q.first().click();
  await q.first().click();
  expect(await seen()).toBeGreaterThanOrEqual(1);
  const head = (await page.locator('.call').boundingBox())!;
  expect(head.height).toBeLessThan(844 / 4);
});
