import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt } from './desk';
import { resume } from './seed';

/**
 * 出示論點（Issue #819）：先切辯方席，盧卡斯說一句、證據卡同進同出，說完才回證人；拿對拿錯演法一樣。
 * 異議時法官還沒開口，耐心不先變。還有證詞沒對質時「詰問完畢」不是黃的。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as { ep1: object };

async function toCross(page: Page, flags: string[] = []) {
  await page.addInitScript(
    (s) => {
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-ep-auto', s);
    },
    JSON.stringify({
      version: 5,
      savedAt: Date.now(),
      label: 'x',
      progress: { ...save.ep1, flags },
    }),
  );
  await page.goto('/');
  await resume(page);
  await enterCourt(page);
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  for (let i = 0; i < 12 && !(await cross.isVisible()); i++) {
    await page.locator('button.primary.wide:not(.locked)').first().click();
    const pass = page.getByRole('button', { name: '不異議' });
    await pass.waitFor({ timeout: 3000 }).catch(() => {});
    if (await pass.isVisible()) await pass.click();
  }
  await cross.click();
  await expect(page.locator('article.claim')).toBeVisible();
}

const ask = async (page: Page, ...qs: RegExp[]) => {
  for (const q of qs)
    await page.locator('article.claim').getByRole('button', { name: q }).press('Enter');
};
const SETUP = [/「所有」是指所有/, /智慧手錶會同步手機的通知/];

for (const [name, arg, said, card] of [
  ['拿對', /出示 論點 A/, '警探，這一則您看過嗎？', '手錶通知紀錄'],
  ['拿錯', /出示 論點 B/, '您的回答還是一樣嗎？', '沃斯手錶的心率紀錄'],
] as const)
  test(`${name}：辯方席、盧卡斯說一句、卡同時出現，再回證人`, async ({ page }) => {
    test.setTimeout(90_000);
    await toCross(page);
    await ask(page, ...SETUP);
    const cam = page.locator('.court-cam');
    await ask(page, arg);
    await expect(cam).toHaveAttribute('data-shot', 'defense');
    const box = page.locator('.present-card');
    await expect(box).toContainText(card);
    await expect(page.locator('.cam-sub', { hasText: '盧卡斯' }).first()).toBeVisible();
    // 卡不壓到兩個人的頭，也不壓字幕。
    const b = (await box.boundingBox())!;
    const apart = (r: { x: number; y: number; width: number; height: number }, h = r.height) =>
      b.x >= r.x + r.width || b.x + b.width <= r.x || b.y >= r.y + h || b.y + b.height <= r.y;
    for (const who of await page.locator('.cam-stage[data-cam="defense"] .silhouette').all()) {
      const r = (await who.boundingBox())!;
      expect(apart(r, r.height * 0.4)).toBe(true);
    }
    for (const sub of await page.locator('.cam-sub:visible').all())
      expect(apart((await sub.boundingBox())!)).toBe(true);
    await expect(cam).toHaveAttribute('data-shot', 'witness', { timeout: 15_000 });
    await expect(box).toHaveCount(0);
    // 這一句記進筆錄，只記一次。
    await expect(page.locator('.record')).toContainText(said);
  });

test('還沒鋪陳就出示：異議讀得完，法官開口之前耐心不變', async ({ page }) => {
  test.setTimeout(90_000);
  await toCross(page);
  await expect(page.getByRole('button', { name: '詰問完畢' })).not.toHaveClass(/primary/);
  await page.evaluate(() => {
    const seen: string[] = [];
    const heard: number[] = [];
    Object.assign(window, { seen, heard });
    const visible = (p: Element) => getComputedStyle(p).visibility === 'visible';
    const tick = () => {
      const judge = [...document.querySelectorAll('.cam-sub[data-judge]')].some(
        (p) => visible(p) && +getComputedStyle(p).opacity > 0,
      );
      const da = [...document.querySelectorAll('.cam-sub')].some(
        (p) => p.textContent?.includes('莫羅') && visible(p) && +getComputedStyle(p).opacity > 0.5,
      );
      if (da) heard.push(performance.now());
      const n = document.querySelector('.patience')?.getAttribute('aria-label');
      const now = `${judge ? '法官' : '－'} ${n}`;
      if (seen.at(-1) !== now) seen.push(now);
      requestAnimationFrame(tick);
    };
    tick();
  });
  await ask(page, /出示 論點 A/);
  await expect(page.locator('.patience')).toHaveAttribute('aria-label', '法官耐心 4 / 5', {
    timeout: 20_000,
  });
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen.filter((s) => s.startsWith('－') && s.includes('4 / 5'))).toEqual([]);
  // 檢察官的異議（23 個字）至少留兩秒半，法官才接話；以前半秒就被蓋掉。
  const heard = await page.evaluate(() => (window as unknown as { heard: number[] }).heard);
  expect(heard.at(-1)! - heard[0]).toBeGreaterThan(2500);
});

/** 證人答話要好幾秒：這段時間「證詞 2」「詰問完畢」第一下就算數，不用等字幕播完（v106 第二道關卡）。 */
for (const [size, viewport] of [
  ['桌機', { width: 1440, height: 900 }],
  ['手機', { width: 390, height: 844 }],
] as const)
  test.describe(`對質後第一下就算數（${size}）`, () => {
    test.use({ viewport, isMobile: size === '手機', hasTouch: size === '手機' });
    // eslint-disable-next-line no-empty-pattern
    test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', '尺寸自己設'));
    for (const press of ['證詞 2', '詰問完畢'])
      test(press, async ({ page }) => {
        test.setTimeout(90_000);
        // 預審問過手錶：多一項證詞，才有「證詞 2」。
        await toCross(page, ['prelim-watch']);
        await ask(page, ...SETUP);
        await ask(page, /出示 論點 A/);
        const button = page.getByRole('button', { name: press });
        // 盧卡斯還在說：看起來就按不到。
        await expect(page.locator('.court-cam')).toHaveAttribute('data-shot', 'defense');
        await expect(page.locator('.finish > button')).toHaveClass(/locked/);
        await expect(page.locator('.court-cam')).toHaveAttribute('data-shot', 'witness', {
          timeout: 15_000,
        });
        await expect(
          page.locator('.cam-sub:visible', { hasText: '柯瓦斯基' }).first(),
        ).toBeVisible();
        await button.click();
        if (press === '證詞 2') await expect(button).toHaveAttribute('aria-current', 'true');
        else
          await expect(page.getByRole('button', { name: '確定結束詰問' })).toBeVisible({
            timeout: 2000,
          });
      });
  });
