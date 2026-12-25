import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { enterCourt } from './desk';
import { resume } from './seed';

/**
 * 兩次第一次玩的評測都有人按了「無因迴避」、沒按第二顆定案鈕，就「就用這 12 位」，想剔除的人留了下來
 * （Issue #737）。沒決定的人要一直看得出來，還沒決定完不能選定。
 */
const save = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
).ep1;
const episode = readFileSync(new URL('../src/content/ep1.yaml', import.meta.url), 'utf8');
/** 遴選是第幾場。 */
const SCENE = [...episode.matchAll(/^ {2}- type: (.+)$/gm)].findIndex((m) => m[1] === 'voirdire');

async function openVoirDire(page: Page, lang = 'zh') {
  const p = structuredClone(save);
  p.scene = SCENE;
  p.step = 0;
  delete p.scenes['voir-dire'];
  await page.addInitScript(
    ([s, l]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-lang', l);
      localStorage.setItem('lawgame-ep-auto', s);
    },
    [JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p }), lang] as const,
  );
  await page.goto('/');
  await resume(page);
  await enterCourt(page);
}

test('按了無因迴避還沒定案：看得出是誰，不能選定；留下或刪掉之後才可以', async ({ page }) => {
  await openVoirDire(page);
  const row = (name: string) => page.locator('button.cand').filter({ hasText: name });
  const prof = page.locator('.prof');
  const seat = page.getByRole('button', { name: /就用這 12 位/ });
  const strike = async (name: string) => {
    await row(name).click();
    await prof.getByRole('button', { name: /^無因迴避/ }).click();
    // 他那張卡開著：底下不出「先決定他」（按了不會變，#813），也還不能選定。
    await expect(page.getByRole('button', { name: `先決定${name}` })).toHaveCount(0);
    await expect(seat.and(page.locator(':enabled'))).toHaveCount(0);
  };
  await expect(seat).toBeEnabled();
  await strike('華特・班奈特');
  await page.keyboard.press('Escape');
  await strike('保羅・林德');
  await page.keyboard.press('Escape');
  await expect(row('華特・班奈特')).toContainText('未決定');
  await expect(row('保羅・林德')).toContainText('未決定');

  // 底下那顆說是誰，按了回到他那張卡，不會選定。
  await page.getByRole('button', { name: '先決定華特・班奈特' }).click();
  await prof.getByRole('button', { name: '刪掉華特・班奈特', exact: true }).click();
  await expect(row('華特・班奈特')).toHaveClass(/struck/);
  await page.keyboard.press('Escape');
  await expect(seat).toHaveCount(0);

  await page.getByRole('button', { name: '先決定保羅・林德' }).click();
  await prof.getByRole('button', { name: '留下' }).click();
  await page.keyboard.press('Escape');
  await expect(row('保羅・林德')).not.toContainText('未決定');
  await expect(row('保羅・林德')).not.toHaveClass(/struck/);
  await seat.click();
  await expect(page.getByText('陪審長')).toBeVisible();
});
