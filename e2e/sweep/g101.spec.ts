/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { link, readFact, delegate, openQ } from './playx';
import { settle } from './playx';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
let tag = '';
const L = (s: string) => appendFileSync('/tmp/g/log.txt', `${tag} ${s}\n`);
const shot = (p: Page, n: string) => p.screenshot({ path: `/tmp/g/shots/${tag}-${n}.png` });
test.beforeEach(async ({ page }, info) => {
  mkdirSync('/tmp/g/shots', { recursive: true });
  tag = info.project.name;
  page.on('pageerror', (e) => L(`!! pageerror ${info.title}: ${e.message}`));
});
async function seed(page: Page, progress: object, store = 'lawgame-ep-auto') {
  await page.goto('/');
  await page.evaluate(
    ([p, k]) => {
      localStorage.clear();
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem(
        k,
        JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress: p }),
      );
    },
    [progress, store] as const,
  );
  await page.reload();
  await page.getByRole('button', { name: /^繼續/ }).first().click();
}
const auto = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress);
const flush = (page: Page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
  });
async function beat(page: Page) {
  for (const s of ['.place-beat', '.vo-hit']) {
    const b = page.locator(s).first();
    if (await b.isVisible().catch(() => false)) {
      await b.click({ timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(200);
    }
  }
}
/** 主詰問不異議一路到交互詰問 */
async function toCross(page: Page) {
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  const pass = page.getByRole('button', { name: '不異議' });
  const start = page.getByRole('button', { name: /^(開庭|傳喚證人)$/ });
  for (let i = 0; i < 60 && !(await cross.isVisible()); i++) {
    await beat(page);
    if (await pass.isVisible()) await pass.click({ timeout: 2000 }).catch(() => {});
    else if (await start.isVisible()) await start.click({ timeout: 2000 }).catch(() => {});
    else
      await page
        .locator('button.primary:visible:not(.locked)')
        .first()
        .click({ timeout: 1000 })
        .catch(() => {});
    await page.waitForTimeout(250);
  }
  await cross.click();
}
const court = async (page: Page, id: string) => {
  await flush(page);
  return (await auto(page)).scenes[id];
};
const tabs = (page: Page) => page.getByRole('navigation', { name: '證詞' }).getByRole('button');
async function present(page: Page, arg: RegExp) {
  await page.waitForTimeout(2500); // 台詞還在出字時，按下去只會把字出完（#639）
  await page.locator('article.claim .pick-name').filter({ hasText: arg }).first().click();
  await page.waitForTimeout(400);
  await settle(page);
}
async function steps(page: Page) {
  const open = page.locator('article.claim .steps > li:not(.done) button.wide');
  const asked: string[] = [];
  for (let i = 0; i < 4 && (await open.count()); i++) {
    asked.push((await open.first().textContent()) || '');
    await open.first().click();
    await page.waitForTimeout(250);
    await settle(page);
  }
  return asked;
}

for (const [k, flag, arg] of [
  [0, 'prelim-watch', /論點 B/],
  [1, 'prelim-access', /論點 D/],
  [2, 'prelim-message', /論點 A/],
] as const)
  test(`P${k} 預審 ${flag} → 第一天對質`, async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, {
      ...K,
      scene: 8,
      step: 0,
      scenes: { 'meet-ethan': K.scenes['meet-ethan'], investigate: K.scenes.investigate },
    });
    const ask = page.getByText('只問一題。讓他把哪句話說死？');
    for (let i = 0; i < 60 && !(await ask.isVisible()); i++) {
      await beat(page);
      await page
        .getByRole('button', { name: /^(繼續|出席預審)$/ })
        .first()
        .click({ timeout: 1500 })
        .catch(() => {});
      await page.waitForTimeout(150);
    }
    await shot(page, `P${k}-choice`);
    await ask.locator('xpath=..').getByRole('button').nth(k).click();
    await page.waitForTimeout(500);
    await flush(page);
    let p = await auto(page);
    expect(p.flags).toContain(flag);
    await seed(page, {
      ...K,
      scene: 18,
      step: 0,
      cards: [...K.cards, 'arg-h', 'arg-i'],
      flags: [...K.flags, flag],
    });
    await toCross(page);
    const n = Math.max(1, await tabs(page).count());
    L(`P${k} 證詞 ${n} 項：${(await tabs(page).allTextContents()).join('｜')}`);
    expect(n).toBe(k === 2 ? 1 : 2);
    if (k !== 2) await tabs(page).nth(1).click();
    const q = await steps(page);
    L(`P${k} 問法：${q.join(' / ')}`);
    expect(q[0]).toContain('預審');
    const cid = ['c-watch', 'c-access', 'c-checked'][k]!;
    const before = await court(page, 'court-kowalski');
    // 不對題
    const wrong = k === 1 ? /論點 A/ : /論點 C/;
    await present(page, wrong);
    const mid = await court(page, 'court-kowalski');
    await shot(page, `P${k}-offpoint`);
    expect(mid.patience).toBe(before.patience - (k === 2 ? 0 : 1));
    expect(mid.claims[cid].result).toBe('none');
    L(
      `P${k} 不對題後台詞：${mid.log
        .slice(-2)
        .map((x: any) => x.who + '：' + x.text)
        .join('｜')}`,
    );
    await present(page, arg);
    const end = await court(page, 'court-kowalski');
    await shot(page, `P${k}-hit`);
    expect(end.claims[cid].result).not.toBe('none');
    expect(end.patience).toBe(mid.patience);
    L(
      `P${k} 命中 result=${end.claims[cid].result} jury ${JSON.stringify(before.jury).slice(0, 160)} → ${JSON.stringify(end.jury).slice(0, 160)}`,
    );
  });

for (const [ep, scene, id, cards, wrong] of [
  ['ep1', 18, 'court-kowalski', null, /論點 C/],
  [
    'ep2',
    17,
    'court-marisol',
    ['arg-a', 'arg-b', 'arg-d', 'arg-h', 'pharmacy', 'contract', 'voice-memo', 'app-log'],
    /論點 B/,
  ],
  [
    'ep2',
    18,
    'court-fisher',
    ['arg-a', 'arg-b', 'arg-c', 'pharmacy', 'fisher-sample', 'app-log'],
    /論點 A/,
  ],
  [
    'ep2',
    19,
    'court-doctor',
    ['arg-a', 'arg-b', 'arg-c', 'pharmacy', 'fisher-sample', 'app-log'],
    /論點 C/,
  ],
] as const)
  test(`X ${id} 一直出示不對題：耐心歸零後仍走得下去`, async ({ page }) => {
    test.setTimeout(240_000);
    const base =
      ep === 'ep1'
        ? { ...K, flags: [...K.flags, 'prelim-watch'] }
        : { episode: 'ep2', choices: {}, flags: [], ethics: [], scenes: {}, cards };
    await seed(page, { ...base, scene, step: 0 });
    await toCross(page);
    if (ep === 'ep1') await tabs(page).nth(1).click();
    await steps(page);
    const ps: number[] = [];
    let s = await court(page, id);
    ps.push(s.patience);
    for (let i = 0; i < 14 && s.stage === 'cross'; i++) {
      await present(page, wrong);
      s = await court(page, id);
      ps.push(s.patience);
      if (i === 0) {
        L(
          `X ${id}：${s.log
            .slice(-2)
            .map((x: any) => x.who + '：' + x.text)
            .join('｜')}`,
        );
        await shot(page, `X-${id}-1`);
      }
      if (i === 1) {
        // 對質中途重新整理
        await page.reload();
        await page.getByRole('button', { name: /^繼續/ }).first().click();
        await beat(page);
        await page.waitForTimeout(500);
        const s2 = await court(page, id);
        expect(s2.patience).toBe(s.patience);
        await shot(page, `X-${id}-reload`);
      }
    }
    L(`X ${id} 耐心 ${ps.join('→')} stage=${s.stage} rebuked=${s.rebuked}`);
    expect(s.rebuked).toBe(true);
    await shot(page, `X-${id}-rebuked`);
    for (let i = 0; i < 40; i++) {
      await flush(page);
      if ((await auto(page)).scene > scene) break;
      await beat(page);
      const b = page.getByRole('button', { name: /^(休庭|繼續|詰問完畢)$/ }).first();
      if (await b.isVisible()) await b.click({ timeout: 1500 }).catch(() => {});
      else
        await page
          .locator('button.primary:visible')
          .first()
          .click({ timeout: 1000 })
          .catch(() => {});
      await page.waitForTimeout(250);
    }
    expect((await auto(page)).scene).toBeGreaterThan(scene);
  });

test('H 第三天四位證人共用 4 工時', async ({ page }) => {
  test.setTimeout(300_000);
  // 先真的打完柯瓦斯基一場，讓陪審團狀態存在，再接到第三天。
  await seed(page, { ...K, scene: 18, step: 0 });
  await toCross(page);
  await page.getByRole('button', { name: '詰問完畢' }).click();
  await page.waitForTimeout(500);
  await flush(page);
  const done = await auto(page);
  await seed(page, { ...done, scene: 24, step: 0, flags: ['ethan-testifies'] });
  const got: string[] = [];
  for (let i = 0; i < 120; i++) {
    await flush(page);
    if ((await auto(page)).scene >= 27) break;
    await beat(page);
    if (await page.locator('.prep-card').nth(1).isVisible()) {
      await page.waitForTimeout(700);
      const c = page.locator('.prep-card');
      if ((await c.count()) < 2) continue;
      const txt = (await page.locator('.prep-hours > div').allTextContents()).join('｜');
      const dis = await c.nth(1).getAttribute('aria-disabled');
      await shot(page, `H-${got.length}`);
      const pick = dis === 'true' ? 0 : 1;
      if ((await c.count()) < 2) continue;
      await c.nth(pick).click();
      const btn = page.getByRole('button', { name: /^(就這樣準備|直接傳喚)/ });
      got.push(`${txt} 第2卡不可選=${dis} 鈕=${await btn.textContent()}`);
      if (got.length === 2) {
        // 準備頁重整，工時不變
        await btn.click();
        await page.waitForTimeout(300);
        await flush(page);
        await page.reload();
        await page.getByRole('button', { name: /^繼續/ }).first().click();
        await page.waitForTimeout(500);
      } else await btn.click();
      await page.waitForTimeout(300);
      if (got.length === 1) await shot(page, 'H-direct');
      continue;
    }
    const q = page
      .getByRole('button', { name: /^(問完了|繼續|休庭|詰問完畢|傳喚證人|開庭)$/ })
      .or(page.getByRole('button', { name: /^準備.+出庭$/ }))
      .first();
    if (await q.isVisible()) await q.click({ timeout: 2000 }).catch(() => {});
    else
      await page
        .locator('main button:visible:enabled')
        .first()
        .click({ timeout: 1000 })
        .catch(() => {});
    await page.waitForTimeout(250);
  }
  got.forEach((g) => L(`H ${g}`));
  expect(got.length).toBeGreaterThanOrEqual(4);
  expect((await auto(page)).scene).toBe(27);
  await shot(page, 'H-closing');
});

test('O 異議裁定：每種理由都有對應說明、錯的扣耐心', async ({ page }) => {
  test.setTimeout(240_000);
  await seed(page, { ...K, scene: 18, step: 0 });
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  const pass = page.getByRole('button', { name: '不異議' });
  const kinds = ['推測', '傳聞', '誘導', '缺乏基礎', '誘導', '傳聞'];
  let n = 0;
  for (let i = 0; i < 300 && !(await cross.isVisible()); i++) {
    await beat(page);
    if (await pass.isVisible()) {
      const s0 = await court(page, 'court-kowalski');
      if (s0.patience <= 2) {
        await pass.click({ timeout: 2000 }).catch(() => {});
        await page.waitForTimeout(250);
        continue;
      }
      const k = kinds[n++ % kinds.length]!;
      const b = page.getByRole('button', { name: new RegExp(`^${k}`) }).first();
      if (!(await b.isVisible())) {
        L(
          `O 沒有「${k}」鈕：${(await page.locator('button:visible').allTextContents()).join('|')}`,
        );
        await pass.click();
        continue;
      }
      await b.click();
      await page.waitForTimeout(400);
      const s1 = await court(page, 'court-kowalski');
      if (n === 1) await shot(page, 'O-ruling');
      L(
        `O ${k} 耐心 ${s0.patience}→${s1.patience}：${s1.log
          .slice(s0.log.length - 1)
          .map((x: any) => x.who + '：' + x.text)
          .join('｜')}`,
      );
    } else {
      const st = page.getByRole('button', { name: /^(開庭|傳喚證人)$/ });
      if (await st.isVisible()) await st.click({ timeout: 2000 }).catch(() => {});
      else
        await page
          .locator('button.primary:visible:not(.locked)')
          .first()
          .click({ timeout: 1000 })
          .catch(() => {});
    }
    await page.waitForTimeout(300);
  }
  expect(n).toBeGreaterThan(2);
  await expect(cross).toBeVisible();
});

test('B583 證據板「支持」第一次點就選到', async ({ page }) => {
  test.setTimeout(400_000);
  await seed(page, {
    episode: 'ep2',
    scene: 6,
    step: 0,
    choices: {},
    flags: [],
    ethics: [],
    scenes: {},
    cards: [],
  });
  const desk = page.getByRole('button', { name: /^卷宗( \d+)?$/ });
  for (let i = 0; i < 40 && !(await desk.isVisible()); i++) {
    await beat(page);
    await page
      .getByRole('button', { name: '繼續' })
      .first()
      .click({ timeout: 800 })
      .catch(() => {});
  }
  await page.getByRole('button', { name: /^郵件/ }).first().click();
  for (const m of await page.locator('main .row-item strong').allTextContents()) {
    await page.locator('main .row-item', { hasText: m }).click();
    await page.getByRole('button', { name: '← 收件匣' }).click();
  }
  await readFact(page, /死亡證明與現場報告/, [/死因：急性心肌梗塞/]);
  await delegate(page, /藥局領藥紀錄/);
  await page.getByRole('button', { name: /^郵件/ }).first().click();
  for (const m of await page.locator('main .row-item.unread strong').allTextContents()) {
    await page.locator('main .row-item', { hasText: m }).click();
    await page.getByRole('button', { name: '← 收件匣' }).click();
  }
  await page.getByRole('button', { name: '證據板' }).click();
  const q = await openQ(page, '赫克托知道自己的身體');
  await page.waitForTimeout(600);
  await shot(page, 'B583-board');
  const links = q.locator('section.links');
  const rel = links.getByRole('radio', { name: /支持/ });
  const side = page.locator('.sheet.side');
  const cards = (await side.isVisible())
    ? side.locator('.card.pickable')
    : page.locator('.cork-rack:not(.marks) .cork-card');
  L(`B583 牌 ${await cards.count()} 張`);
  let miss = 0,
    tot = 0;
  const why: string[] = [];
  for (let r = 0; r < 40; r++) {
    // 放兩張後立刻點（不等動畫）；r%4 控制延遲
    for (let c = 0; c < 2; c++) {
      const cnt = await links.getByRole('button', { name: /^拿下 / }).count();
      await cards.nth(c === 0 ? 0 : Math.min(1, (await cards.count()) - 1)).click();
      await expect(links.getByRole('button', { name: /^拿下 / }))
        .toHaveCount(cnt + 1, { timeout: 3000 })
        .catch(() => {});
    }
    await page.waitForTimeout([0, 60, 200, 500][r % 4]!);
    await rel.scrollIntoViewIfNeeded();
    const b = (await rel.boundingBox())!;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    if (tag === 'mobile') await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await page.waitForTimeout(250);
    tot++;
    if (
      (await rel.getAttribute('aria-checked')) !== 'true' &&
      !(await rel.isChecked().catch(() => false))
    ) {
      miss++;
      const b2 = await rel.boundingBox();
      why.push(`r${r} 延遲${[0, 60, 200, 500][r % 4]} y ${b.y.toFixed(0)}→${b2?.y.toFixed(0)}`);
      if (miss <= 3) await shot(page, `B583-miss${miss}`);
    }
    for (let i = 0; i < 4 && (await links.locator('button.slot-clear').count()); i++)
      await links.locator('button.slot-clear').first().click();
    await page.waitForTimeout(100);
    if ((await rel.getAttribute('aria-checked')) === 'true') {
      await links.getByRole('radio', { name: /矛盾/ }).click();
    }
  }
  L(`B583 ${tot} 次，沒選到 ${miss} 次 ${why.join('；')}`);
  expect(miss).toBe(0);
});

test('V 畫面：黑鏡頭會不會回來、筆錄抽屜、陪審團、結辯、父親來電、直條寬度', async ({ page }) => {
  test.setTimeout(300_000);
  await seed(page, { ...K, scene: 18, step: 0 });
  await toCross(page);
  await steps(page);
  await page
    .locator('article.claim .pick-name')
    .filter({ hasText: /論點 A/ })
    .first()
    .click();
  for (const ms of [300, 900, 1500, 3000]) {
    await page.waitForTimeout(ms);
    await shot(page, `V-cam${ms}`);
  }
  const rec = page.getByRole('button', { name: '筆錄', exact: true });
  if (await rec.isVisible()) {
    await rec.click();
    await page.waitForTimeout(500);
    await shot(page, 'V-record');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
  if (tag === 'mobile') {
    await page.getByRole('button', { name: /^證據/ }).last().click();
    await page.waitForTimeout(500);
    await shot(page, 'V-evidence');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  } else
    for (const w of [1024, 1280, 1535, 1536]) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.waitForTimeout(600);
      await shot(page, `V-w${w}`);
      L(
        `V ${w} 橫向溢出 ${await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)}`,
      );
    }
  if (tag !== 'mobile') {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: /^證據/ }).last().click();
    await page.waitForTimeout(600);
    await shot(page, 'V-rail-open');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1530, height: 860 });
  }
  await page.getByRole('button', { name: '詰問完畢' }).click();
  await page.waitForTimeout(500);
  await flush(page);
  const done = await auto(page);
  await seed(page, { ...done, scene: 28, step: 0, flags: [] });
  await page.waitForTimeout(1500);
  await beat(page);
  await page.waitForTimeout(500);
  await shot(page, 'V-closing');
  await seed(page, { ...done, scene: 47, step: 0, flags: [] });
  await page.waitForTimeout(1500);
  await beat(page);
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(700);
    if (i < 5) await shot(page, `V-call${i}`);
    L(
      `V 來電${i} ${(
        await page
          .locator('main')
          .innerText()
          .catch(() => '')
      )
        .replace(/\s+/g, ' ')
        .slice(-90)}`,
    );
    await page
      .getByRole('button', { name: '繼續' })
      .first()
      .click({ timeout: 1500 })
      .catch(() => {});
  }
});

test('S 對質中途手動存檔 → 關分頁再開 → 讀檔繼續', async ({ page, context }) => {
  test.setTimeout(240_000);
  await seed(page, { ...K, scene: 18, step: 0 });
  await toCross(page);
  await steps(page);
  const s0 = await court(page, 'court-kowalski');
  await page.getByRole('button', { name: '選單' }).click();
  await page.waitForTimeout(400);
  await shot(page, 'S-menu');
  L(`S 選單：${(await page.locator('button:visible').allTextContents()).join('|').slice(0, 400)}`);
  await page.close();
  const p2 = await context.newPage();
  await p2.goto('/');
  await p2.getByRole('button', { name: /^繼續/ }).first().click();
  await beat(p2);
  await p2.waitForTimeout(500);
  const s1 = await court(p2, 'court-kowalski');
  expect(s1.claims).toEqual(s0.claims);
  await present(p2, /論點 A/);
  const s2 = await court(p2, 'court-kowalski');
  expect(s2.claims['c-checked'].result).toBe('impeached');
  await p2.getByRole('button', { name: '詰問完畢' }).click();
});

test('W 畫面二：法官剪影、陪審團浮層、辯方直接詰問、異議窗開著看筆錄', async ({ page }) => {
  test.setTimeout(240_000);
  if (tag === 'desktop') await page.setViewportSize({ width: 1024, height: 768 });
  await seed(page, { ...K, scene: 18, step: 0 });
  const cross = page.getByRole('button', { name: '開始交互詰問' });
  const pass = page.getByRole('button', { name: '不異議' });
  let done = false;
  for (let i = 0; i < 60 && !(await cross.isVisible()); i++) {
    await beat(page);
    if (await pass.isVisible()) {
      if (!done) {
        done = true;
        const rec = page.getByRole('button', { name: '筆錄', exact: true });
        if (await rec.isVisible()) {
          await rec.click();
          await page.waitForTimeout(500);
          await shot(page, 'W-record-window');
          expect(await pass.isVisible()).toBe(true);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        }
        await page
          .getByRole('button', { name: /^(推測|誘導|傳聞)/ })
          .first()
          .click();
        for (const ms of [500, 700, 900, 900, 1200]) {
          await page.waitForTimeout(ms);
          await shot(page, `W-judge${ms}-${Date.now() % 100000}`);
        }
      } else await pass.click({ timeout: 2000 }).catch(() => {});
    } else
      await page
        .getByRole('button', { name: /^(開庭|傳喚證人)$/ })
        .or(page.locator('button.primary:visible:not(.locked)'))
        .first()
        .click({ timeout: 1000 })
        .catch(() => {});
    await page.waitForTimeout(250);
  }
  await cross.click();
  await page.waitForTimeout(600);
  const j = page.getByRole('button', { name: /陪審團/ }).first();
  if (await j.isVisible()) {
    await j.click();
    await page.waitForTimeout(600);
    await shot(page, 'W-jury');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await page.getByRole('button', { name: '詰問完畢' }).click();
  await page.waitForTimeout(400);
  await flush(page);
  const d = await auto(page);
  if (tag === 'desktop') await page.setViewportSize({ width: 1530, height: 860 });
  await seed(page, { ...d, scene: 25, step: 0 });
  for (
    let i = 0;
    i < 40 && !(await page.getByRole('button', { name: /^準備.+出庭$/ }).isVisible());
    i++
  ) {
    await beat(page);
    await page
      .getByRole('button', { name: '繼續', exact: true })
      .click({ timeout: 800 })
      .catch(() => {});
    await page.waitForTimeout(300);
  }
  await page.getByRole('button', { name: /^準備.+出庭$/ }).click();
  await page.locator('.prep-card').nth(1).click();
  await page.getByRole('button', { name: '就這樣準備' }).click();
  await page.waitForTimeout(1200);
  await shot(page, 'W-direct');
  for (let i = 0; i < 2; i++) {
    await page.locator('main ul.stack li button:enabled').first().click();
    await page.waitForTimeout(1500);
  }
  await shot(page, 'W-direct-asked');
  await page.getByRole('button', { name: '問完了' }).click();
  await page.waitForTimeout(1500);
  await shot(page, 'W-direct-done');
});

for (const [scene, id] of [
  [17, 'court-marisol'],
  [18, 'court-fisher'],
  [19, 'court-doctor'],
] as const)
  test(`Q 第二集異議 ${id}：該異議的都喊對，全部成立、耐心不扣`, async ({ page }) => {
    test.setTimeout(240_000);
    const RX: [RegExp, string][] = [
      [/告訴他不准休息/, '傳聞'],
      [/在乎他的命/, '推測'],
      [/難道不是冷血/, '誘導'],
      [/明明可以讓他下線/, '缺乏基礎'],
    ];
    await seed(page, {
      episode: 'ep2',
      choices: {},
      flags: [],
      ethics: [],
      scenes: {},
      cards: ['arg-a', 'arg-b', 'arg-c', 'arg-d', 'pharmacy', 'app-log'],
      scene,
      step: 0,
    });
    const cross = page.getByRole('button', { name: '開始交互詰問' });
    const pass = page.getByRole('button', { name: '不異議' });
    let n = 0;
    for (let i = 0; i < 60 && !(await cross.isVisible()); i++) {
      await beat(page);
      if (await pass.isVisible()) {
        const s0 = await court(page, id);
        const hit = RX.find(([r]) => r.test(s0.log.at(-1).text));
        await (
          hit ? page.getByRole('button', { name: new RegExp(`^${hit[1]}`) }).first() : pass
        ).click();
        await page.waitForTimeout(400);
        if (hit) {
          const s1 = await court(page, id);
          n++;
          L(
            `Q ${id} ${hit[1]} 耐心 ${s0.patience}→${s1.patience} 成立 ${s0.struck}→${s1.struck}：${s1.log.at(-1).text}`,
          );
          expect(s1.struck).toBe(s0.struck + 1);
          expect(s1.patience).toBe(s0.patience);
        }
      } else
        await page
          .getByRole('button', { name: /^(開庭|傳喚證人)$/ })
          .or(
            page
              .locator('button.primary:visible:not(.locked)')
              .filter({ hasNotText: /開始交互詰問|詰問完畢/ }),
          )
          .first()
          .click({ timeout: 1000 })
          .catch(() => {});
      await page.waitForTimeout(400);
    }
    await expect(cross).toBeVisible();
    L(`Q ${id} 共異議 ${n} 次`);
  });

const T: Record<string, [string, string, string[], string][]> = {
  // 證詞 id, 正解, near, 完全不相干
  'court-kowalski': [['c-checked', 'A', ['B', 'C', 'D', 'H'], '']],
  'court-kowalski+watch': [
    ['c-checked', 'A', ['B'], ''],
    ['c-watch', 'B', ['A'], 'D'],
  ],
  'court-kowalski+access': [
    ['c-checked', 'A', ['D'], ''],
    ['c-access', 'D', ['C', 'H'], 'B'],
  ],
  'court-sophie': [['sc-home', 'H', [], 'B']],
  'court-rachel': [
    ['rc-2250', 'B', [], 'H'],
    ['rc-meeting', 'C', ['D'], 'H'],
    ['rc-31f', 'D', ['C'], 'H'],
  ],
  'court-marisol': [
    ['c-healthy', 'A', [], 'C'],
    ['c-forced', 'D', ['B', 'H'], 'C'],
    ['c-home', 'H', ['B', 'D'], 'C'],
  ],
  'court-fisher': [
    ['c-applies', 'C', [], 'A'],
    ['c-nowarn', 'B', ['H'], 'A'],
  ],
  'court-doctor': [
    ['c-cause', 'A', [], 'C'],
    ['c-unaware', 'B', ['H'], 'C'],
  ],
};
const SC: Record<string, number> = {
  'court-kowalski': 18,
  'court-sophie': 20,
  'court-rachel': 21,
  'court-marisol': 17,
  'court-fisher': 18,
  'court-doctor': 19,
};
for (const [key, claims] of Object.entries(T))
  test(`N ${key}：有關的不罰、不相干的罰、正解成立`, async ({ page }) => {
    test.setTimeout(400_000);
    const [id, extra] = key.split('+') as [string, string | undefined];
    const ep1 = /kowalski|sophie|rachel/.test(id);
    const base = ep1
      ? {
          ...K,
          cards: [...K.cards, 'arg-h', 'arg-i'],
          flags: [...K.flags, ...(extra ? [`prelim-${extra}`] : [])],
        }
      : {
          episode: 'ep2',
          choices: {},
          flags: [],
          ethics: [],
          scenes: {},
          cards: [
            'arg-a',
            'arg-b',
            'arg-c',
            'arg-d',
            'arg-h',
            'pharmacy',
            'contract',
            'voice-memo',
            'fisher-sample',
            'app-log',
          ],
        };
    await seed(page, { ...base, scene: SC[id], step: 0 });
    await toCross(page);
    const nTabs = await tabs(page).count();
    for (const [k, [cid, right, near, off]] of claims.entries()) {
      if (nTabs > 1) await tabs(page).nth(k).click({ timeout: 4000 });
      await page.waitForTimeout(300);
      await steps(page);
      for (const a of near) {
        const s0 = await court(page, id);
        await present(page, new RegExp(`論點 ${a}`));
        const s1 = await court(page, id);
        expect(s1.patience, `${cid} ${a}`).toBe(s0.patience);
        expect(s1.jury).toEqual(s0.jury);
        expect(s1.claims[cid].result).toBe('none');
        L(
          `N ${key} ${cid} 有關 ${a} 耐心 ${s0.patience}→${s1.patience}：${s1.log.at(-1).who}：${s1.log.at(-1).text}`,
        );
        if (a === near[0]) await shot(page, `N-${key}-${cid}`);
      }
      const s2 = await court(page, id);
      if (off) await present(page, new RegExp(`論點 ${off}`));
      const s3 = await court(page, id);
      expect(s3.patience).toBe(s2.patience - (off ? 1 : 0));
      await present(page, new RegExp(`論點 ${right}`));
      const s4 = await court(page, id);
      expect(s4.claims[cid].result).not.toBe('none');
      L(
        `N ${key} ${cid} 不相干 ${off} ${s2.patience}→${s3.patience}，正解 ${right} → ${s4.claims[cid].result}`,
      );
      if (s4.stage !== 'cross') break;
    }
  });

test('U1 手機回報、談判、會見、信封、來電、選項', async ({ page }) => {
  test.setTimeout(300_000);
  const D = {
    hours: 20,
    timeline: [],
    spent: 4,
    marked: [],
    readDocs: [],
    jobs: [],
    mail: [],
    openMail: [],
    link: { cards: [], relation: null },
    found: [],
    badLinks: 0,
    linkNote: null,
    attempts: {},
    confirmed: [],
    submissions: 0,
    wrong: 0,
    report: [],
    feedback: {},
    motions: {},
    flags: [],
    wrapped: false,
  };
  const ep = (await import('yaml')).parse(readFileSync('src/content/ep1.yaml', 'utf8'));
  const jobs = ep.scenes[7].jobs;
  const sub = () =>
    page
      .locator('main .sub-card, main .sub-mark')
      .first()
      .innerText()
      .then((x) => x.replace(/\s+/g, ' '))
      .catch(() => '（無）');
  for (const id of ['job-watch', 'job-sophie', 'job-ride']) {
    const job = jobs.find((j: any) => j.id === id);
    if (!job) continue;
    await seed(page, {
      ...K,
      scene: 7,
      step: 0,
      scenes: { investigate: { ...D, jobs: [id], report: job.report } },
    });
    await page.waitForTimeout(700);
    await shot(page, `U-${id}-0`);
    await page.waitForTimeout(3200);
    const seen: string[] = [];
    const done = page.getByRole('button', { name: '回到桌面' });
    for (let i = 0; i < 20; i++) {
      const tx = await sub();
      seen.push(tx);
      expect(tx, `${id} 第 ${i} 張`).toMatch(/\S/);
      if (await done.isVisible()) break;
      await page.locator('main button.next').click({ timeout: 3000 });
      await page.waitForTimeout(350);
    }
    await shot(page, `U-${id}-end`);
    L(`U ${id}：${seen.join(' ／ ')}`);
    await done.click();
  }
  await seed(page, { ...K, scene: 12, step: 0, scenes: { ...K.scenes, 'plea-morrow': undefined } });
  await page.waitForTimeout(700);
  await shot(page, 'U-nego-0');
  await page.waitForTimeout(3200);
  const seen: string[] = [];
  const sit = page.getByRole('button', { name: '坐下' });
  for (let i = 0; i < 12; i++) {
    seen.push(await sub());
    if (await sit.isVisible()) break;
    await page.locator('main button.next').click({ timeout: 3000 });
    await page.waitForTimeout(350);
  }
  L(`U 談判開場：${seen.join(' ／ ')}`);
  await shot(page, 'U-nego-end');
  await seed(page, { ...K, scene: 4, step: 0, scenes: {} });
  await page.waitForTimeout(1200);
  await beat(page);
  await page.waitForTimeout(700);
  await shot(page, 'U-ethan');
  await seed(page, { ...K, scene: 42, step: 0 });
  await page.waitForTimeout(1200);
  await beat(page);
  const env: string[] = [];
  for (let i = 0; i < 7; i++) {
    await page.waitForTimeout(500);
    env.push(
      await page
        .locator('.sub-card, .sub-text')
        .first()
        .innerText()
        .then((x) => x.replace(/\s+/g, ' '))
        .catch(() => '?'),
    );
    await shot(page, `U-env${i}`);
    await page
      .getByRole('button', { name: '繼續' })
      .first()
      .click({ timeout: 1500 })
      .catch(() => {});
  }
  L(`U 信封：${env.join(' ／ ')}`);
  await seed(page, { ...K, scene: 47, step: 0 });
  await page.waitForTimeout(1200);
  await beat(page);
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(500);
    await page
      .getByRole('button', { name: '繼續' })
      .first()
      .click({ timeout: 1500 })
      .catch(() => {});
  }
  await page.waitForTimeout(700);
  await shot(page, 'U-call');
  await page.getByRole('button', { name: '選單' }).click();
  await page.getByRole('tab', { name: '選項' }).click();
  await page.waitForTimeout(300);
  await shot(page, 'U-options');
  const opt = (await page.locator('.menu-panel').innerText()).replace(/\s+/g, ' ');
  L(`U 選項：${opt}`);
  expect(opt).not.toContain('法庭光影');
});

test('U2 瑞秋拒絕回答', async ({ page }) => {
  test.setTimeout(240_000);
  await seed(page, {
    ...K,
    scene: 18,
    step: 0,
    scenes: {
      ...K.scenes,
      theory: { ...(K.scenes.theory ?? {}), choice: 'rachel', chosen: 'rachel', pick: 'rachel' },
    },
  });
  L(`U2 theory 狀態 ${JSON.stringify(K.scenes.theory)}`);
  await seed(page, {
    ...K,
    scene: 22,
    step: 0,
    scenes: {
      ...K.scenes,
      theory: {
        ...K.scenes.theory,
        ...Object.fromEntries(
          Object.keys(K.scenes.theory)
            .filter((k) => typeof K.scenes.theory[k] === 'string')
            .map((k) => [k, 'rachel']),
        ),
      },
    },
  });
  await toCross(page);
  for (const [i, a] of ['B', 'C', 'D'].entries()) {
    await tabs(page)
      .nth(i)
      .click({ timeout: 3000 })
      .catch(() => {});
    await page.waitForTimeout(300);
    await steps(page);
    if (a !== 'D') {
      await present(page, new RegExp(`論點 ${a}`));
      continue;
    }
    await page
      .locator('article.claim .pick-name')
      .filter({ hasText: /論點 D/ })
      .first()
      .click();
  }
  let max = 0;
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(400);
    const n = await page.evaluate(
      () =>
        [...document.querySelectorAll('main *')].filter(
          (e) =>
            e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            !e.closest('.sr-only') &&
            [...e.childNodes].some((c) => c.nodeType === 3 && /拒絕回答/.test(c.textContent || '')),
        ).length,
    );
    max = Math.max(max, n);
    if (i % 6 === 2) await shot(page, `U2-${i}`);
  }
  await shot(page, 'U2-end');
  const s = await court(page, 'court-rachel');
  L(`U2 同時看得到「拒絕回答」最多 ${max} 處 pleaded=${s.pleaded}`);
  expect(max).toBeLessThanOrEqual(2);
  await page.getByRole('button', { name: '休庭' }).click();
});

test('R 准予裁定的引號成對', async ({ page }) => {
  const { fileMotion } = await import('./motion');
  await seed(page, {
    ...K,
    scene: 10,
    step: 0,
    scenes: { ...K.scenes, pretrial: { ...K.scenes.pretrial, motions: {}, wrapped: false } },
  });
  await page.waitForTimeout(800);
  await beat(page);
  await page.getByRole('button', { name: '法院系統' }).click();
  await fileMotion(page, '排除該項供述', '米蘭達警告', /那句話是警員問出來的/);
  await expect(page.getByText('本庭排除該項供述').first()).toBeVisible();
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(700);
    const tx = await page.evaluate(() =>
      [...document.querySelectorAll('main p, main span, main div, main blockquote')]
        .filter(
          (e) =>
            /本庭排除該項供述/.test(e.textContent || '') &&
            ![...e.children].some((c) => /本庭排除該項供述/.test(c.textContent || '')),
        )
        .map((e) => (e.textContent || '').replace(/\s+/g, ' ')),
    );
    L(`R 裁定：${tx.join(' ｜ ')}`);
    for (const x of tx) expect((x.match(/「/g) || []).length).toBe((x.match(/」/g) || []).length);
  }
  await shot(page, 'R-ruling');
});
