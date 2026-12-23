/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { seed } from './seed';

/**
 * 辦公桌、遴選名單、選理論、結辯選論點的桌機滿版（work.css；設計師 steam-1080p/rest/spec.md 丙組）：
 * 鋪滿整個視窗、左右 24 跟著放大、整頁不捲；淺色主題的紙是淺的，後面還是深色。
 */
const read = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')).ep1;

const SCREENS = [
  {
    name: '辦公桌',
    save: 'court-kowalski',
    scene: 7,

    root: '.shell[data-screen="desk"]',
  },
  { name: '選理論', save: 'court-kowalski', scene: 14, root: '.theory-pick' },
  { name: '遴選名單', save: 'court-kowalski', scene: 16, root: '.vd-screen' },
  {
    name: '選論點',
    save: 'hung-jury',
    scene: 27,

    root: '.shell[data-screen="closing"]',
  },
];

async function open(page: Page, s: (typeof SCREENS)[number]) {
  const save = read(s.save);
  await page.goto('/');
  await seed(
    page,
    {
      ...save,
      episode: save.episode ?? 'ep1',
      scene: s.scene,
      step: 0,
      scenes: {},
    },
    { settings: { voAuto: false }, clear: true, items: { 'rd.dev.intro': '0' } },
  );
  await page.reload();
  await page
    .getByRole('button', { name: /^繼續（/ })
    .first()
    .click();
  const root = page.locator(s.root);
  // 前面的黑卡、旁白和字幕都按過去。
  await expect(async () => {
    const skip = page.locator(
      '.vo-hit, .place-beat, .sub-actions button.primary, main.scene > button.primary.next',
    );
    if (!(await root.isVisible())) await skip.first().click({ timeout: 500 });
    await expect(root).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 30_000 });
  return root;
}

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, '手機版面不變');
});

for (const s of SCREENS)
  test(`${s.name}：2560×1440 滿版、等比例放大、後面是深色`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 2560, height: 1440 });
    const root = await open(page, s);
    const box = (await root.boundingBox())!;
    expect(box.x).toBeCloseTo(0, 0);
    expect(box.width).toBeCloseTo(2560, 0);
    const menu = (await page.locator('.menu-toggle').boundingBox())!;
    expect(menu.x + menu.width).toBeCloseTo(2560 - 32, 0);
    const got = await page.evaluate(() => ({
      over: [
        document.documentElement.scrollWidth - innerWidth,
        document.documentElement.scrollHeight - innerHeight,
      ],
      back: getComputedStyle(document.documentElement).backgroundColor,
      plate: !!document.querySelector('.work-plate img, .theory-pick .scene-bg, .plate-stage'),
    }));
    expect(got.over).toEqual([0, 0]);
    if (s.scene === 7 || s.scene === 16) expect(got.back).toBe('rgb(11, 14, 19)');
    if (s.scene === 27) expect(got.plate).toBe(true);
  });
