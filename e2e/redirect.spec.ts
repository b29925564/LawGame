import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { finishCross } from './desk';
import { resume } from './seed';

/**
 * 檢方的再主詰問在庭上演完才休庭（Issue #763；設計師 #4 分鏡）：法官席開場、證人席問答，
 * 盧卡斯拿得出卡才切辯方席，卡和他那句同進同出；拿不出來就留在證人席，什麼都不提示。
 */
const load = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')).ep1;

/** 瑞秋那場，主詰問剛問完；談判時洩漏過 exposed，手上另外有 cards。 */
async function open(page: Page, exposed: string[], cards: string[] = [], theory = 'doubt') {
  const p = structuredClone(load('court-kowalski'));
  const court = structuredClone(load('hung-jury').scenes['court-rachel']);
  p.scene = 22;
  p.step = 0;
  p.cards = [...new Set([...p.cards, ...cards])];
  p.scenes['plea-morrow'].exposed = exposed;
  p.scenes.theory = { chosen: theory, skipped: false };
  p.scenes['court-rachel'] = {
    ...court,
    stage: 'cross',
    i: 7,
    log: [{ who: '法官', text: '辯方可以詰問瑞秋・艾德勒。' }],
  };
  await page.addInitScript(
    ([save, lang]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-lang', lang);
      localStorage.setItem('lawgame-ep-auto', save);
    },
    [
      JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p }),
      process.env.L ?? 'zh',
    ] as const,
  );
  await page.goto('/');
  await resume(page);
  await expect(page.locator('article.claim')).toBeVisible();
}

/** 第 n 項證詞：鎖定、鋪陳、出示論點。用鍵盤按，不碰「同一個位置連點」那條。 */
async function confront(page: Page, n: number, arg: string) {
  await page
    .getByRole('button', { name: new RegExp(`(證詞|Testimony|Claim) ${n}`) })
    .press('Enter');
  const steps = page.locator('.steps > li');
  await steps.nth(0).locator('button').first().press('Enter');
  await steps.nth(1).locator('button').first().press('Enter');
  await steps
    .nth(2)
    .locator('button.pick', { hasText: new RegExp(`(論點|Argument) ${arg}`) })
    .press('Enter');
  // 出示成立那一拍演完才放開。
  await expect(page.locator('.finish > .locked')).toHaveCount(0, { timeout: 20_000 });
}

const cam = (page: Page) => page.locator('.court-plate');
const sub = (page: Page) => page.locator('.sub-card');
const card = (page: Page) => page.locator('.redirect-card');
const next = (page: Page) => page.locator('.sub-actions > .next');

/** 一張一張按過去，直到這一句出現。 */
async function until(page: Page, text: RegExp) {
  for (let i = 0; i < 12 && !text.test(await sub(page).innerText()); i++) await next(page).click();
  await expect(sub(page)).toContainText(text);
}

test('兩段連續：有卡切辯方席並亮出那張卡，沒卡留在證人席、不提示', async ({ page }) => {
  await open(page, ['arg-b', 'arg-c']);
  await confront(page, 1, 'B');
  await confront(page, 2, 'C');
  await finishCross(page);
  await expect(cam(page)).toHaveAttribute('data-cam', 'bench');
  await expect(sub(page)).toContainText('再主詰問');
  await expect(card(page)).toHaveCount(0);
  await until(page, /有沒有可能脫落/);
  await expect(cam(page)).toHaveAttribute('data-cam', 'witness');
  await until(page, /驗屍照片顯示手錶/);
  await expect(cam(page)).toHaveAttribute('data-cam', 'defense');
  await expect(card(page)).toHaveText('驗屍照片：死者的手錶');
  // 卡在字幕框上面，兩個不疊，也不蓋到任何人的頭。
  await expect(page.locator('.cam-stage[data-cam="defense"] .cam-standee').first()).toBeVisible();
  const c = (await card(page).boundingBox())!;
  const s = (await sub(page).boundingBox())!;
  expect(c.y + c.height).toBeLessThanOrEqual(s.y);
  await until(page, /中間離開那一下/);
  await expect(card(page)).toHaveCount(0);
  await until(page, /我手上沒有那場會議/);
  await expect(cam(page)).toHaveAttribute('data-cam', 'witness');
  await expect(card(page)).toHaveCount(0);
  await expect(next(page)).toHaveText('休庭');
  await next(page).click();
  await expect(page.locator('.recess-page')).toBeVisible();
});

test('沒有洩漏過的論點：按「詰問完畢」直接休庭', async ({ page }) => {
  await open(page, []);
  await confront(page, 1, 'B');
  await finishCross(page);
  await expect(page.locator('.recess-page')).toBeVisible();
  await expect(cam(page)).toHaveCount(0);
});

test('瑞秋援引緘默權：先停在詰問結束，再主詰問演完才輪到緘默權', async ({ page }) => {
  await open(page, ['arg-b'], ['meeting-name'], 'rachel');
  await confront(page, 1, 'B');
  await confront(page, 2, 'C');
  await confront(page, 3, 'D');
  await expect(page.getByRole('heading', { name: '詰問結束' })).toBeVisible();
  await expect(page.getByText('自證己罪')).toHaveCount(0);
  await page.locator('button.next', { hasText: '繼續' }).click();
  await expect(sub(page)).toContainText('再主詰問');
  await until(page, /自證己罪/);
  await expect(cam(page)).toHaveAttribute('data-cam', 'witness');
  for (let i = 0; i < 8 && (await next(page).innerText()) === '繼續'; i++) await next(page).click();
  await next(page).click();
  await expect(page.locator('.recess-page')).toBeVisible({ timeout: 10_000 });
});
