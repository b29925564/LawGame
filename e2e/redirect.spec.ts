import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { endCross } from './desk';
import { resume } from './seed';

/**
 * 檢方的再主詰問在庭上演完才休庭（Issue #763；設計師 #4 分鏡）：法官席開場、證人席問答，
 * 盧卡斯拿得出卡才切辯方席，卡和他那句同進同出；拿不出來就留在證人席，什麼都不提示。
 */
const load = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')).ep1;

/** 瑞秋那場，主詰問剛問完；談判時洩漏過 exposed，手上有會議紀錄，沒有 without 那張卡。 */
async function open(page: Page, exposed: string[], without = '', theory = 'doubt') {
  const p = structuredClone(load('court-kowalski'));
  const court = structuredClone(load('hung-jury').scenes['court-rachel']);
  // 這份存檔在庭外取證時就把前兩項證詞定錨了。
  court.claims['rc-2250'].lock = 'strong';
  court.claims['rc-meeting'].lock = 'strong';
  // 兩份存檔的陪審團差一位：換成這一局坐上去的那位，不然心證算出 NaN，存檔讀不回來。
  for (const jury of [court.jury, court.opening]) {
    jury['c-clerk'] = jury['c-fired'];
    delete jury['c-fired'];
  }
  p.scene = 22;
  p.step = 0;
  p.cards = [...new Set([...p.cards, 'meeting-name'])].filter((c) => c !== without);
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

const tab = (page: Page, n: number) =>
  page.getByRole('button', { name: new RegExp(`(證詞|Testimony|Claim) ${n}$`) });
const ended = (page: Page) => page.getByRole('heading', { name: '詰問結束' });

/** 第 n 項證詞：鎖定、鋪陳、出示論點。用鍵盤按，不碰「同一個位置連點」那條。 */
async function confront(page: Page, n: number, arg: string) {
  await tab(page, n).press('Enter');
  const steps = page.locator('.steps > li');
  // 庭外取證時就定錨的證詞不用再鎖。每一問都等證人答完，才問下一句。
  for (const i of [0, 1]) {
    await expect(steps.nth(2)).toBeVisible();
    const ask = steps.nth(i).locator('button').first();
    if (await ask.count()) {
      await ask.press('Enter');
      await expect(steps.nth(i)).toHaveClass('done');
    }
    await expect(page.locator('.finish > .locked')).toHaveCount(0, { timeout: 20_000 });
  }
  await steps
    .nth(2)
    .locator('button.pick', { hasText: new RegExp(`(論點|Argument) ${arg}`) })
    .press('Enter');
  // 這一題對質完、該演的演完才放開；全部問完那一次直接換成「詰問結束」。
  await expect(tab(page, n).locator('.tick').or(ended(page))).toBeVisible({ timeout: 20_000 });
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
  // 每次出示都先演盧卡斯那一句（#819），一場要三十多秒。
  test.setTimeout(90_000);
  await open(page, ['arg-b', 'arg-c'], 'watch-photo');
  await confront(page, 2, 'C');
  await confront(page, 1, 'B');
  await endCross(page);
  await expect(cam(page)).toHaveAttribute('data-cam', 'bench');
  await expect(sub(page)).toContainText('再主詰問');
  await expect(card(page)).toHaveCount(0);
  await until(page, /很快就回來了/);
  await expect(cam(page)).toHaveAttribute('data-cam', 'witness');
  await until(page, /就沒有再上線/);
  await expect(cam(page)).toHaveAttribute('data-cam', 'defense');
  await expect(card(page)).toContainText('會議');
  // 卡在字幕框上面，兩個不疊，也不蓋到任何人的頭。
  await expect(page.locator('.cam-stage[data-cam="defense"] .cam-standee').first()).toBeVisible();
  const c = (await card(page).boundingBox())!;
  const s = (await sub(page).boundingBox())!;
  expect(c.y + c.height).toBeLessThanOrEqual(s.y);
  await until(page, /有沒有可能脫落/);
  await expect(card(page)).toHaveCount(0);
  await until(page, /我手上沒有能證明/);
  await expect(cam(page)).toHaveAttribute('data-cam', 'witness');
  await expect(card(page)).toHaveCount(0);
  await expect(next(page)).toHaveText('休庭');
  await next(page).click();
  await expect(page.locator('.recess-page')).toBeVisible();
});

test('再主詰問演到一半重新整理：回來還演得到，演完再重新整理才留在休庭頁（#816）', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await open(page, ['arg-b']);
  await confront(page, 1, 'B');
  await endCross(page);
  await expect(sub(page)).toContainText('再主詰問');
  await page.waitForTimeout(500);
  await page.reload();
  await resume(page);
  await expect(ended(page)).toBeVisible();
  await page.getByRole('button', { name: '繼續', exact: true }).click();
  await expect(sub(page)).toContainText('再主詰問');
  for (let i = 0; i < 20 && !(await page.locator('.recess-page').isVisible()); i++) {
    await next(page).click();
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.recess-page')).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(page.locator('.recess-page')).toBeVisible();
});

test('沒有洩漏過的論點：按「詰問完畢」直接休庭', async ({ page }) => {
  await open(page, []);
  await confront(page, 1, 'B');
  await endCross(page);
  await expect(page.locator('.recess-page')).toBeVisible();
  await expect(cam(page)).toHaveCount(0);
});

test('瑞秋援引緘默權：先停在詰問結束，再主詰問演完才輪到緘默權', async ({ page }) => {
  // 每次出示都先演盧卡斯那一句（#819），一場要三十多秒。
  test.setTimeout(90_000);
  await open(page, ['arg-b'], '', 'rachel');
  await confront(page, 1, 'B');
  await confront(page, 2, 'C');
  await confront(page, 3, 'D');
  await expect(ended(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('自證己罪')).toHaveCount(0);
  await page.locator('button.next', { hasText: '繼續' }).click();
  await expect(sub(page)).toContainText('再主詰問');
  await until(page, /自證己罪/);
  await expect(cam(page)).toHaveAttribute('data-cam', 'witness');
  for (let i = 0; i < 8 && (await next(page).innerText()) === '繼續'; i++) await next(page).click();
  await next(page).click();
  await expect(page.locator('.recess-page')).toBeVisible({ timeout: 10_000 });
});
