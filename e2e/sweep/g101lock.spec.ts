/// <reference lib="dom" />
import { test, type Page } from '@playwright/test';
import { readFileSync, appendFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
const L2 = (x: string[]) => console.log(x.join('|').slice(0, 300));
const cont = async (p: Page) => {
  await p.getByRole('button', { name: /^繼續/ }).first().click();
  await p.waitForTimeout(800);
  const b = p.locator('.place-beat');
  if (await b.count()) await b.click().catch(() => {});
};
for (const mode of ['none', 'reload', 'newtab', 'menu', 'title', 'step', 'wait'] as const)
  test(`lock ${mode}`, async ({ page, context }, info) => {
    test.setTimeout(150_000);
    await page.goto('/');
    await page.evaluate(
      (p) => {
        localStorage.setItem('rd.dev.intro', '0');
        localStorage.setItem(
          'lawgame-ep-auto',
          JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p }),
        );
      },
      { ...K, scene: 18, step: 0 },
    );
    await page.reload();
    await cont(page);
    const cross = page.getByRole('button', { name: '開始交互詰問' }),
      pass = page.getByRole('button', { name: '不異議' });
    for (let i = 0; i < 90 && !(await cross.isVisible()); i++) {
      if (await pass.isVisible()) await pass.click({ timeout: 2000 }).catch(() => {});
      else
        await page
          .getByRole('button', { name: /^(開庭|傳喚證人)$/ })
          .or(page.locator('button.primary:visible:not(.locked)'))
          .first()
          .click({ timeout: 1000 })
          .catch(() => {});
      await page.waitForTimeout(250);
    }
    await cross.click();
    const open = page.locator('article.claim .steps > li:not(.done) button.wide');
    for (let i = 0; i < (mode === 'step' ? 1 : 4) && (await open.count()); i++) {
      await open.first().click();
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(3000);
    let p = page;
    if (mode === 'reload') {
      await p.reload();
      await cont(p);
    }
    if (mode === 'newtab') {
      await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      p = await context.newPage();
      await page.close();
      await p.goto('/');
      await cont(p);
    }
    if (mode === 'menu') {
      await p.getByRole('button', { name: '選單' }).click();
      await p
        .getByRole('tab', { name: '存檔' })
        .click()
        .catch(() => {});
      await p.getByRole('button', { name: /存到存檔 1/ }).click();
      await p.waitForTimeout(500);
      if (!(await p.getByRole('tab', { name: '讀檔' }).isVisible()))
        await p.getByRole('button', { name: '選單' }).click();
      await p.screenshot({ path: `/tmp/g/menu-${info.project.name}.png` });
      L2(await p.locator('button:visible').allTextContents());
      await p.getByRole('tab', { name: '讀檔' }).click();
      await p
        .getByRole('button', { name: /讀取存檔 1/ })
        .last()
        .click();
      await p.waitForTimeout(1000);
    }
    if (mode === 'title') {
      await p.getByRole('button', { name: '選單' }).click();
      await p.getByRole('button', { name: '回標題' }).click();
      await p.waitForTimeout(800);
      await cont(p);
    }
    if (mode === 'step') {
      await p.reload();
      await cont(p);
      await p.locator('article.claim .steps > li:not(.done) button.wide').first().click();
      await p.waitForTimeout(3000);
    }
    if (mode === 'wait') {
      await p.reload();
      await cont(p);
      await p.waitForTimeout(15000);
    }
    await p
      .locator('article.claim .pick-name')
      .filter({ hasText: /論點 A/ })
      .first()
      .click();
    const t0 = Date.now();
    let ok = -1;
    while (Date.now() - t0 < 45_000) {
      if (
        !(await p.locator('button.primary[inert]').count()) &&
        (await p.getByRole('button', { name: '詰問完畢' }).isVisible())
      ) {
        ok = Date.now() - t0;
        break;
      }
      await p.waitForTimeout(200);
    }
    appendFileSync(
      '/tmp/g/lock.txt',
      `${process.env.V} ${info.project.name} ${mode}: ${ok < 0 ? '45 秒仍鎖住' : ok + 'ms 放開'}\n`,
    );
    if (ok < 0) {
      // 逃得掉嗎？立即顯示全文、點畫面、重整
      const all = p.getByRole('button', { name: '立即顯示全文' });
      if (await all.isVisible()) await all.click();
      await p.waitForTimeout(3000);
      const a = await p.locator('button.primary[inert]').count();
      await p.reload();
      await cont(p);
      await p.waitForTimeout(1500);
      appendFileSync(
        '/tmp/g/lock.txt',
        `   立即顯示全文後鎖=${a}；重整後鎖=${await p.locator('button.primary[inert]').count()} 詰問完畢可見=${await p.getByRole('button', { name: '詰問完畢' }).isVisible()}\n`,
      );
    }
  });

test('lock ep2 reload + 異議第一動', async ({ page }, info) => {
  test.setTimeout(150_000);
  const put = async (pr: object) => {
    await page.goto('/');
    await page.evaluate((p) => {
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem(
        'lawgame-ep-auto',
        JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p }),
      );
    }, pr);
    await page.reload();
    await cont(page);
  };
  await put({
    episode: 'ep2',
    choices: {},
    flags: [],
    ethics: [],
    scenes: {},
    cards: ['arg-a', 'arg-b', 'pharmacy', 'app-log'],
    scene: 19,
    step: 0,
  });
  const cross = page.getByRole('button', { name: '開始交互詰問' }),
    pass = page.getByRole('button', { name: '不異議' });
  let objd = false;
  for (let i = 0; i < 90 && !(await cross.isVisible()); i++) {
    if (await pass.isVisible()) {
      if (!objd) {
        objd = true;
        await page.reload();
        await cont(page);
        await page.getByRole('button', { name: /^無關/ }).first().click();
        const t0 = Date.now();
        let judge = false,
          free = -1;
        while (Date.now() - t0 < 20_000) {
          if (await page.getByText('異議駁回。').first().isVisible()) judge = true;
          if (
            judge &&
            (await page.getByRole('button', { name: '聽下一個問題' }).isVisible()) &&
            !(await page.locator('button.primary[inert]').count())
          ) {
            free = Date.now() - t0;
            break;
          }
          await page.waitForTimeout(100);
        }
        appendFileSync(
          '/tmp/g/lock.txt',
          `${process.env.V} ${info.project.name} 讀檔後第一動異議：法官那拍=${judge} ${free}ms 放開\n`,
        );
      } else await pass.click({ timeout: 2000 }).catch(() => {});
    } else
      await page
        .getByRole('button', { name: /^(開庭|傳喚證人)$/ })
        .or(
          page
            .locator('button.primary:visible:not(.locked)')
            .filter({ hasNotText: '開始交互詰問' }),
        )
        .first()
        .click({ timeout: 1000 })
        .catch(() => {});
    await page.waitForTimeout(250);
  }
  await cross.click();
  const open = page.locator('article.claim .steps > li:not(.done) button.wide');
  for (let i = 0; i < 4 && (await open.count()); i++) {
    await open.first().click();
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(2500);
  await page.reload();
  await cont(page);
  await page
    .locator('article.claim .pick-name')
    .filter({ hasText: /論點 A/ })
    .first()
    .click();
  const t0 = Date.now();
  let ok = -1;
  while (Date.now() - t0 < 45_000) {
    if (
      !(await page.locator('button.primary[inert]').count()) &&
      (await page.getByRole('button', { name: '詰問完畢' }).isVisible())
    ) {
      ok = Date.now() - t0;
      break;
    }
    await page.waitForTimeout(200);
  }
  appendFileSync(
    '/tmp/g/lock.txt',
    `${process.env.V} ${info.project.name} 第二集重整後對質：${ok}ms\n`,
  );
});
