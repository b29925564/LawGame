import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt, startOpening } from './desk';

/**
 * 陪審席 B（court-cams-system §2，設計師 #3 12-10）：遴選開場是空的陪審席（台詞一次排出來，固定 B 當定場），選定後 12 人照座位坐進去；
 * 開場陳述前法官那一頁在法官席 C（說話的人要在畫面裡），許承諾那一頁在 B。
 * 兩排的遮擋：後排 → 前排座椅（front-back）→ 前排 → 欄杆（front）。
 */
const seeds = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as Record<'ep1', { scene: number; step: number; scenes: Record<string, unknown> }>;

async function seed(page: Page, scene: number, keepJury: boolean) {
  const p = structuredClone(seeds.ep1);
  p.scene = scene;
  p.step = 0;
  if (!keepJury) delete p.scenes['voir-dire'];
  await page.addInitScript(
    (save) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-ep-auto', save);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p }),
  );
  await page.goto('/');
  await page
    .getByRole('button', { name: /^繼續（/ })
    .first()
    .click();
}

const VOIR_DIRE = 16;
const OPENING = 17;
const jury = (page: Page) => page.locator('.cam-stage[data-cam="jury"] .cam-layer').first();

test('遴選開場：陪審席鏡頭當定場，席上沒有人', async ({ page }, info) => {
  test.skip(
    info.project.name === 'desktop',
    '桌機逐句播、鏡頭跟著說話的人，看 court-intro.spec.ts',
  );
  await seed(page, VOIR_DIRE, false);
  await expect(jury(page).locator('.cam-plate img')).toBeVisible({ timeout: 15000 });
  await expect(jury(page).locator('.cam-standee[data-who]')).toHaveCount(0);
});

test('陪審團選定：12 人坐進陪審席，後排、前排之間隔著前排座椅', async ({ page }) => {
  await seed(page, VOIR_DIRE, true);
  await enterCourt(page);
  await expect(page.locator('.eyebrow', { hasText: '陪審團已選定' })).toBeVisible();
  const layer = jury(page);
  await expect(layer.locator('.cam-standee[data-who]')).toHaveCount(12);
  // DOM 順序就是疊的順序：後排六人 → 前排座椅 → 前排六人 → 欄杆。
  const order = await layer.evaluate((el) =>
    [...el.querySelectorAll('.cam-standee[data-who], .cam-front')].map((n) =>
      n.classList.contains('cam-front') ? 'front' : (n as HTMLElement).dataset.who,
    ),
  );
  const at = (k: string) => order.indexOf(k);
  const fronts = order.flatMap((k, i) => (k === 'front' ? [i] : []));
  expect(fronts).toHaveLength(2);
  for (let n = 6; n < 12; n++) expect(at(`juror${n}`)).toBeLessThan(fronts[0]);
  for (let n = 0; n < 6; n++) {
    expect(at(`juror${n}`)).toBeGreaterThan(fronts[0]);
    expect(at(`juror${n}`)).toBeLessThan(fronts[1]);
  }
});

test('開場陳述：法官那一頁在法官席，許承諾那一頁在陪審席', async ({ page }, info) => {
  await seed(page, OPENING, true);
  // 桌機逐句播：第一句旁白在辯方席，下一句才是法官。
  if (info.project.name === 'desktop')
    await page.getByRole('button', { name: '繼續', exact: true }).click();
  await expect(page.locator('.court-cam .cam-stage[data-cam="bench"]')).toBeVisible({
    timeout: 15000,
  });
  await expect(page.locator('.court-cam .cam-stage[data-cam="jury"]')).toHaveCount(0);
  await startOpening(page);
  await expect(jury(page).locator('.cam-standee[data-who]')).toHaveCount(12);
});
