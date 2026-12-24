/// <reference lib="dom" />
/** 斷線與慢速網路（v102 第一道關卡）。結果寫 /tmp/g/net.txt。 */
import { test, type Page } from '@playwright/test';
import { readFileSync, appendFileSync } from 'node:fs';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
const seed = (page: Page, progress?: object) =>
  page.addInitScript(
    (p) => {
      localStorage.setItem('rd.dev.intro', '0');
      if (sessionStorage.getItem('s')) return;
      sessionStorage.setItem('s', '1');
      if (p) localStorage.setItem('lawgame-ep-auto', p);
    },
    progress && JSON.stringify({ version: 5, savedAt: 1, label: '第 1 集・測試', progress }),
  );
const state = (p: Page) =>
  p.evaluate(() => ({
    scr:
      document.querySelector('main')?.getAttribute('data-screen') ??
      document.querySelector('main')?.className ??
      '-',
    btn: [...document.querySelectorAll('button')]
      .filter((b) => b.offsetWidth)
      .map((b) => (b.innerText || b.ariaLabel || '').trim().slice(0, 14))
      .slice(0, 9),
    status: [...document.querySelectorAll('[role=status],[role=alert]')]
      .map((s) => (s as HTMLElement).innerText)
      .filter(Boolean)
      .join('/')
      .slice(0, 90),
    scene: JSON.parse(localStorage.getItem('lawgame-ep-auto') ?? '{}').progress?.scene,
  }));
const run = (name: string, fn: (p: Page, say: (k: string) => Promise<void>) => Promise<void>) =>
  test(`net ${name}`, async ({ page }, info) => {
    test.setTimeout(90_000);
    const err: string[] = [];
    page.on('pageerror', (e) => err.push(e.message.slice(0, 120)));
    const say = async (k: string) => {
      appendFileSync(
        '/tmp/g/net.txt',
        `${info.project.name} ${name} · ${k}: ${JSON.stringify(await state(page))}\n`,
      );
      await page.screenshot({ path: `/tmp/g/shots/net-${info.project.name}-${name}-${k}.png` });
    };
    await fn(page, say);
    appendFileSync(
      '/tmp/g/net.txt',
      `${info.project.name} ${name} 頁面錯誤=${JSON.stringify(err)}\n`,
    );
  });
const CONT = /^繼續（/;
for (const [mode, ms] of [
  ['立刻失敗', 0],
  ['慢失敗', 2500],
] as const)
  for (const chunk of ['Play', 'ep1'])
    run(`新遊戲-${chunk}-${mode}`, async (p, say) => {
      await seed(p);
      const re = new RegExp(`/assets/${chunk}-[^/]+\\.js$`);
      await p.route(re, async (r) => {
        await new Promise((d) => setTimeout(d, ms));
        await r.abort().catch(() => {});
      });
      await p.goto('/');
      await p.getByRole('button', { name: '新遊戲' }).click();
      await p.waitForTimeout(ms * 2 + 1500);
      await say('斷線時');
      await p.unroute(re);
      await p
        .getByRole('button', { name: '新遊戲' })
        .click({ timeout: 5000 })
        .catch(() => {});
      await p.waitForTimeout(1500);
      await say('恢復後不重整再按');
    });
for (const scene of [4, 7, 11, 14, 18, 28])
  run(`繼續-scenes斷線-${scene}`, async (p, say) => {
    await seed(p, { ...K, scene, step: 0 });
    const re = /\/assets\/scenes-[^/]+\.js$/;
    await p.route(re, async (r) => {
      await new Promise((d) => setTimeout(d, 1000));
      await r.abort().catch(() => {});
    });
    await p.goto('/');
    await p.getByRole('button', { name: CONT }).click();
    await p.waitForTimeout(4000);
    await say('斷線時');
    await p.unroute(re);
    await p
      .getByRole('button', { name: CONT })
      .click({ timeout: 5000 })
      .catch(() => {});
    await p.waitForTimeout(2500);
    await say('恢復後不重整再按');
  });
run('新遊戲-完全沒回應', async (p, say) => {
  await seed(p);
  await p.route(/\/assets\/Play-/, () => {});
  await p.goto('/');
  await p.getByRole('button', { name: '新遊戲' }).click();
  await p.waitForTimeout(8000);
  await say('8 秒後');
});
run('讀檔清單斷線', async (p, say) => {
  await seed(p, K);
  await p.route(/\/assets\/SlotList-/, (r) => r.abort());
  await p.goto('/');
  await p.getByRole('button', { name: '讀取存檔', exact: true }).click();
  await p.waitForTimeout(2000);
  await say('斷線時');
  await p.unroute(/\/assets\/SlotList-/);
  await p
    .getByRole('button', { name: '讀取存檔', exact: true })
    .click({ timeout: 4000 })
    .catch(() => {});
  await p.waitForTimeout(1500);
  await say('恢復後');
});
run('標題後整個斷線再新遊戲', async (p, say) => {
  await seed(p);
  await p.goto('/');
  await p.waitForTimeout(8000); // 背景預載
  await p.context().setOffline(true);
  await p.getByRole('button', { name: '新遊戲' }).click();
  await p.waitForTimeout(2500);
  await say('斷線新遊戲');
  for (let i = 0; i < 12; i++) {
    await p
      .locator('button:visible')
      .filter({ hasNotText: /選單|筆錄/ })
      .last()
      .click({ timeout: 1500 })
      .catch(() => {});
    await p.waitForTimeout(500);
  }
  await say('斷線玩 12 下');
});
run('法庭中途斷線', async (p, say) => {
  await seed(p, { ...K, scene: 18, step: 0 });
  await p.goto('/');
  await p.getByRole('button', { name: CONT }).click();
  await p.waitForTimeout(4000);
  await p.context().setOffline(true);
  const cross = p.getByRole('button', { name: '開始交互詰問' }),
    pass = p.getByRole('button', { name: '不異議' });
  for (let i = 0; i < 90 && !(await cross.isVisible()); i++) {
    if (await pass.isVisible()) await pass.click({ timeout: 2000 }).catch(() => {});
    else
      await p
        .getByRole('button', { name: /^(開庭|傳喚證人)$/ })
        .or(p.locator('button.primary:visible:not(.locked)'))
        .first()
        .click({ timeout: 1000 })
        .catch(() => {});
    await p.waitForTimeout(250);
  }
  await say('斷線走到詰問前');
  await cross.click({ timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(2000);
  await say('斷線詰問');
  await p.context().setOffline(false);
  await p.reload();
  await p.getByRole('button', { name: CONT }).click();
  await p.waitForTimeout(2500);
  await say('恢復重整');
});
