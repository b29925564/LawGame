/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { sitDown, startDepo } from './desk';

/**
 * 錄取、談判的桌機全螢幕版型（PlateStage；設計師 steam-1080p/rest/spec.md 甲組）：
 * 底圖鋪滿、整頁不捲；證人與對手的頭肩不被面板蓋住；對方的話是字幕，前文在筆錄抽屜。
 */
const SAVES = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
);

async function open(page: Page, scene: number, id: string) {
  const progress = structuredClone(SAVES.ep1);
  progress.scene = scene;
  progress.step = 0;
  delete progress.scenes[id];
  await page.goto('/');
  await page.evaluate(
    (save) => {
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', save);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
  );
  await page.reload();
  await page
    .getByRole('button', { name: /^繼續（/ })
    .first()
    .click();
  await (id === 'depo-rachel' ? startDepo : sitDown)(page);
  await expect(page.locator('main.stage')).toBeVisible();
}

/** 立牌的頭肩（上面四成）和面板、字幕的交集；頁面不捲。 */
const covered = (page: Page, who: string) =>
  page.evaluate((who) => {
    const s = document.querySelector(`.plate-stage [data-standee="${who}"]`)!;
    const b = s.getBoundingClientRect();
    const bottom = b.top + b.height * 0.4;
    // 圖檔左右各留了一點透明邊。
    const pad = b.width * 0.05;
    const hits = [...document.querySelectorAll('.stage-left > *, .stage-side, .sub-card')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.width &&
          r.left < b.right - pad &&
          r.right > b.left + pad &&
          r.top < bottom &&
          r.bottom > b.top
        );
      })
      .map((e) => e.className);
    const el = document.documentElement;
    return { hits, scroll: el.scrollHeight > innerHeight || el.scrollWidth > innerWidth };
  }, who);

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
];

for (const size of SIZES) {
  test(`錄取 ${size.width}×${size.height}：問答走字幕，瑞秋的頭肩不被蓋住`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', '桌機版型');
    await page.setViewportSize(size);
    await open(page, 11, 'depo-rachel');
    await expect(page.locator('[data-standee="lucas"]')).toBeHidden();
    await page.getByRole('button', { name: '妳說妳聽見隔壁有人倒地。那是幾點？' }).click();
    await expect(page.locator('.sub-card')).toContainText('十點五十分');
    // 讀完自動換下一張。
    await expect(page.locator('.sub-card')).toContainText('右下角');
    await page.locator('.evidence-tab').click();
    expect(await covered(page, 'rachel')).toEqual({ hits: [], scroll: false });

    const rec = page.locator('.rec-toggle');
    await rec.click();
    await expect(page.locator('.stage-log')).toContainText('那是幾點？');
    await page.keyboard.press('Escape');
    await expect(rec).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.stage-log')).toBeHidden();

    await page.getByRole('button', { name: '結束錄取' }).click();
    await expect(page.getByRole('heading', { name: '錄取結束' })).toBeVisible();
    await expect(page.locator('.sub-card')).toContainText('還有事嗎？');
  });

  test(`談判 ${size.width}×${size.height}：攤牌、離席都在同一格，兩個人的頭肩不被蓋住`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', '桌機版型');
    await page.setViewportSize(size);
    await open(page, 12, 'plea-morrow');
    await expect(page.locator('.sub-card')).toContainText('二級謀殺');
    const clear = async () => {
      for (const who of ['lucas', 'morrow'])
        expect(await covered(page, who), who).toEqual({ hits: [], scroll: false });
    };
    await clear();
    await page.getByRole('button', { name: '攤牌', exact: true }).click();
    // 第一次攤牌盧卡斯心裡講一句。
    const vo = page.locator('.vo-hit');
    await expect(vo).toBeVisible();
    await expect(async () => {
      if (await vo.count()) await vo.first().click({ timeout: 500 });
      await expect(vo).toHaveCount(0, { timeout: 450 });
    }).toPass();
    await clear();
    await page.getByRole('button', { name: '離席', exact: true }).click();
    await clear();
    await page.getByRole('button', { name: '離席，上法庭' }).click();
    await expect(page.locator('.sub-card')).toContainText('那就法庭見');
    await expect(page.locator('.stats')).toBeVisible();
  });
}
