/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { resume, seed } from './seed';

/** 連點不會替玩家選、重句不會自己消失、還在說的話不會被切掉（v104 第一次玩，Issue 769）。 */
const ep1 = parse(readFileSync('src/content/ep1.yaml', 'utf8')) as {
  scenes: { id: string; steps?: { do: string; voice?: string }[] }[];
};
const sceneOf = (id: string) => ep1.scenes.findIndex((s) => s.id === id);

async function open(page: Page, scene: number, step = 0) {
  await page.goto('/');
  await seed(
    page,
    { episode: 'ep1', scene, step },
    { clear: true, items: { 'rd.dev.intro': '0' } },
  );
  await page.reload();
  await resume(page);
  await page
    .locator('.place-beat')
    .click({ timeout: 3000 })
    .catch(() => {});
}

test('手機對話：在「繼續」連點，不會選掉剛出現的回答', async ({ page }) => {
  const steps = ep1.scenes[0].steps!;
  await open(
    page,
    0,
    steps.findIndex((s) => s.do === 'talk'),
  );
  const next = page.locator('.phone').getByRole('button', { name: '繼續' });
  const b = (await next.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  const replies = page.locator('.replies button');
  await page.mouse.click(x, y);
  await expect(replies).toHaveCount(2);
  // 「繼續」的位置真的壓在回答上，這條測試才有意義。
  expect(
    await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.replies button'),
      [x, y],
    ),
  ).toBe(true);
  await page.mouse.click(x, y);
  await page.mouse.click(x, y);
  await expect(replies).toHaveCount(2);
  // 停下來看過再按同一點，就算數。
  await page.waitForTimeout(1300);
  await page.mouse.click(x, y);
  await expect(replies).toHaveCount(0);
});

test('尾聲的信：重句等玩家按才走，選擇之前看得到在問什麼', async ({ page }) => {
  test.setTimeout(60_000);
  const scene = sceneOf('epilogue-envelope');
  const step = ep1.scenes[scene].steps!.findIndex((s) => s.voice === 'off');
  await open(page, scene, step);
  const line = page.locator('.vo-text');
  await expect(line).toContainText('十二年前', { timeout: 15_000 });
  await expect(page.locator('.vo-cue.on')).toBeVisible();
  await page.waitForTimeout(5000);
  await expect(line).toContainText('十二年前');
  await page.locator('.vo-hit').click({ position: { x: 5, y: 200 } });
  await expect(line).toHaveCount(0);
  await page.locator('button.primary.next').click();
  await expect(page.locator('.choices')).toContainText('這封信，交給誰？');
});

test('桌機會見：回答還在播就按「結束會見」，剩下的話照樣播完才輪到收尾', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '全螢幕版型');
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, sceneOf('meet-ethan'));
  const leave = page.locator('.stage-base button, button.next').last();
  const sub = page.locator('.sub-card .tx');
  for (
    let i = 0;
    i < 20 &&
    !(await page
      .getByRole('button', { name: '結束會見' })
      .isEnabled({ timeout: 500 })
      .catch(() => false));
    i++
  )
    await page.locator('#iv-panel button').first().click();
  const end = page.getByRole('button', { name: '結束會見' });
  await expect(end).toBeEnabled();
  // 再問一題長的，馬上走人。
  await page.locator('#iv-panel button').first().click();
  const first = await sub.textContent();
  await expect(end).not.toHaveClass(/primary/);
  await end.click();
  await expect(sub).toHaveText(first!);
  await expect(sub).toContainText('獄警在門外敲了兩下', { timeout: 40_000 });
  await expect(sub).toContainText('你會接我的案子嗎', { timeout: 15_000 });
  await expect(leave).toHaveClass(/primary/);
});
