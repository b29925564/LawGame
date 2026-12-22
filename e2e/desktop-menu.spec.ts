import { expect, test, type Page } from '@playwright/test';

// 桌面版（desktop/ 外殼）才有的「全螢幕」和「離開遊戲」；網頁版不出現。
/** 假的外殼：記下被叫了什麼，也能像 F11 一樣從外面切全螢幕。 */
const shell = (page: Page, full = true) =>
  page.addInitScript((full) => {
    const w = window as unknown as Record<string, unknown>;
    let on = full;
    const subs = new Set<(on: boolean) => void>();
    const change = (v: boolean) => {
      on = v;
      subs.forEach((f) => f(v));
    };
    w.__quit = 0;
    w.__f11 = () => change(!on);
    w.lawgameDesktop = {
      quit: () => void (w.__quit = (w.__quit as number) + 1),
      isFullscreen: () => Promise.resolve(on),
      setFullscreen: change,
      onFullscreen: (f: (on: boolean) => void) => {
        subs.add(f);
        return () => subs.delete(f);
      },
    };
  }, full);
const quits = (page: Page) => page.evaluate(() => (window as unknown as { __quit: number }).__quit);

/** 從一份存檔接續，打開選單。 */
const saved = (page: Page) =>
  page.addInitScript(() =>
    localStorage.setItem(
      'lawgame-ep-auto',
      JSON.stringify({
        version: 5,
        savedAt: Date.now(),
        label: 'x',
        progress: {
          episode: 'ep1',
          scene: 7,
          step: 0,
          choices: {},
          cards: ['indictment'],
          flags: [],
          ethics: [],
          scenes: {},
        },
      }),
    ),
  );
async function openMenu(page: Page) {
  await page.getByRole('button', { name: /^繼續（/ }).click();
  await page.waitForTimeout(500);
  const beat = page.locator('.place-beat');
  if (await beat.count()) await beat.click();
  await page.getByRole('button', { name: '選單' }).click();
}

test('桌面版：標題和選單有「離開遊戲」，選項有「全螢幕」，按 F11 開關也跟著變', async ({
  page,
}) => {
  await shell(page);
  await saved(page);
  await page.goto('/');
  await page.getByRole('button', { name: '離開遊戲' }).click();
  expect(await quits(page)).toBe(1);

  await openMenu(page);
  const box = page.getByRole('dialog', { name: '選單' });
  await box.getByRole('button', { name: '離開遊戲' }).click();
  expect(await quits(page)).toBe(2);
  await box.getByRole('tab', { name: '選項' }).click();
  const full = box.getByRole('checkbox', { name: '全螢幕' });
  await expect(full).toBeChecked();
  await full.click();
  await expect(full).not.toBeChecked();
  await page.evaluate(() => (window as unknown as { __f11: () => void }).__f11());
  await expect(full).toBeChecked();
  await page.screenshot({ path: 'test-results/desktop-menu.png' });
});

test('網頁版：沒有「離開遊戲」和「全螢幕」，也沒有試做中的選項', async ({ page }) => {
  await saved(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: '製作群' })).toBeVisible();
  await expect(page.getByRole('button', { name: '離開遊戲' })).toHaveCount(0);
  await openMenu(page);
  const box = page.getByRole('dialog', { name: '選單' });
  await expect(box.getByRole('button', { name: '離開遊戲' })).toHaveCount(0);
  await box.getByRole('tab', { name: '選項' }).click();
  await expect(box.getByRole('checkbox', { name: '減少動態' })).toBeVisible();
  await expect(box.getByRole('checkbox', { name: '全螢幕' })).toHaveCount(0);
  await expect(box.getByText('試做')).toHaveCount(0);
});
