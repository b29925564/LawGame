/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { startClosing } from './desk';
import { resume, seed } from './seed';

/** 第一次玩的零碎外觀（Issue #772、#743）：法官席的機位、休庭頁的筆錄、手機的裁決書。 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
).ep1;

async function open(page: Page, p: typeof save) {
  await page.goto('/');
  await seed(page, p, { clear: true, items: { 'rd.dev.intro': '0' } });
  await page.reload();
  await resume(page);
}

test('休庭頁：筆錄最後一頁只有兩行，就接著前一頁的結尾一起看', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌機才是整份攤開的一張紙');
  const log = Array.from({ length: 12 }, (_, i) =>
    i % 2
      ? { who: '瑞秋・艾德勒', text: '對。一兩分鐘。之後我一直開到結束。' }
      : { who: '你', text: '艾德勒女士，您中間離開那一下，很快就回來了，對嗎？' },
  );
  log.push({ who: '旁白', text: '陪審席上，那位超市店長皺起了眉，在筆記本上寫了一行字。' });
  const rachel = { ...save.scenes['court-rachel'], log, said: log.length, stage: 'done' };
  await open(page, { ...save, scene: 22, scenes: { ...save.scenes, 'court-rachel': rachel } });
  const box = page.locator('.recess-page .rec-scroll');
  await expect(box.locator('.rec-head')).toHaveCount(2);
  const inView = () =>
    box.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return [...el.querySelectorAll('[data-row]')].filter((n) => {
        const r = n.getBoundingClientRect();
        return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
      }).length;
    });
  await expect.poll(inView).toBeGreaterThan(15);
  await expect(box.locator('[data-row]').last()).toBeInViewport();
});

test('結辯最後一鏡和庭上同一個法官席；手機的裁決書是置中的一張紙', async ({ page }, info) => {
  const p = structuredClone(save);
  delete p.scenes.closing;
  await open(page, p);
  await startClosing(page);
  for (let i = 0; i < 3; i++) await page.locator('.closing-args .pick-name').nth(i).click();
  await page.getByRole('button', { name: '訴求基調' }).click();
  await page.locator('.closing-tones .pick-name').first().click();
  await page.getByRole('button', { name: '開始結辯' }).click();
  const cs = page.locator('.closing-speech');
  const next = page.locator('.cs-actions .primary');
  await expect(async () => {
    if ((await cs.getAttribute('data-shot')) !== 'bench') await next.click({ timeout: 500 });
    await expect(cs).toHaveAttribute('data-shot', 'bench', { timeout: 100 });
  }).toPass({ timeout: 20000 });
  await expect(cs.locator('.cs-bench-at')).toHaveCSS('opacity', '1');
  await expect(
    cs.locator('.cam-stage[data-cam="bench"][data-on] .cam-plate img').first(),
  ).toHaveAttribute('src', /bench-d2-pm-p5/);
  await next.click();
  const form = page.locator('.vdict[data-stage="form"] .vform');
  await form.waitFor({ timeout: 15000 });
  if (info.project.name === 'desktop') return;
  const b = (await form.boundingBox())!;
  const h = page.viewportSize()!.height;
  expect(b.height).toBeGreaterThan(h * 0.36);
  expect(Math.abs(b.y + b.height / 2 - h / 2)).toBeLessThan(8);
});
