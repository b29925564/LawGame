/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { toPrep } from './desk';
import { readFileSync } from 'node:fs';
import { resume } from './seed';

/**
 * 準備證人的工時（#565）：第一集第三天的辯方證人共用 4 工時。不準備不花工時；不夠的卡選不了；
 * 剩多少、後面還有誰要上場，畫面上看得到。第二集只有一位證人，不顯示工時。
 */
const save = (
  JSON.parse(readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8')) as {
    ep1: Record<string, unknown>;
  }
).ep1;

async function open(page: Page, scene: number, scenes: Record<string, unknown> = {}) {
  await page.goto('/');
  await page.evaluate(
    ([progress]) => {
      localStorage.setItem(
        'lawgame-ep-auto',
        JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
      );
    },
    [
      {
        ...save,
        scene,
        step: 0,
        cards: ['heart-rate', 'ride-receipt', 'watch-photo'],
        flags: ['ethan-testifies'],
        scenes: { ...(save.scenes as object), ...scenes },
      },
    ] as const,
  );
  await page.reload();
  await resume(page);
  const beat = page.locator('.place-beat');
  if (await beat.count()) await beat.click();
  await toPrep(page);
  await expect(page.locator('.prep')).toBeVisible();
}

/** 剩幾工時：桌機在證人名字下面那張表的第一列；手機貼在畫面下緣（標頭裡），不在表裡重複。 */
async function hoursRow(page: Page, left: string) {
  if (page.viewportSize()!.width >= 1024) return [`準備證人的工時${left}`];
  await expect(page.locator('.shell-head .patience')).toHaveText(`準備證人的工時 ${left}`);
  return [];
}

const BROOKS = 24;

test('布魯克斯：剩 4 工時，列出後面三位；不準備不花工時', async ({ page }) => {
  await open(page, BROOKS);
  await expect(page.locator('.prep-hours > div')).toHaveText([
    ...(await hoursRow(page, '剩 4 / 4')),
    '之後出庭',
    '普莉亞・奈爾2 工時',
    '奧瑪・哈桑1 工時',
    '伊森・蕭3 工時',
  ]);
  await expect(page.locator('.card-paper .hours')).toHaveText(['0 工時', '2 工時', '2 工時']);
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
});

test('伊森：前面花掉 3 工時，準備的兩張卡選不了，鍵盤也跳過', async ({ page }) => {
  await open(page, BROOKS + 3, {
    'defense-brooks-ep1': { prep: 'prep-honest' },
    'defense-omar': { prep: 'omar-honest' },
  });
  const cards = page.locator('.prep-card');
  await expect(page.locator('.prep-hours > div')).toHaveText(await hoursRow(page, '剩 1 / 4'));
  await expect(cards.nth(1)).toHaveAttribute('aria-disabled', 'true');
  await expect(cards.nth(1)).toContainText('3 工時・不夠');
  await cards.nth(1).click({ force: true });
  await expect(cards.nth(1)).toHaveAttribute('aria-checked', 'false');
  await cards.nth(0).click();
  await page.keyboard.press('ArrowDown');
  await expect(cards.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: '直接傳喚' })).toBeEnabled();
});
