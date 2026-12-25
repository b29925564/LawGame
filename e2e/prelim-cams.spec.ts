/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { resume, seed } from './seed';

/**
 * 第 1 集預審用法庭機位演（法庭介面 #2、設計師 #3 12-10 裁定）：每句照說話的人切機位，
 * 旁白和玩家的抉擇在辯方席（盧卡斯、伊森），法官在法官席，莫羅在檢方席反打，證人和盧卡斯問證人的話在證人席，
 * 盧卡斯回莫羅的話留在檢方席。鏡頭真的切到那個機位（底圖解碼好、那一格是它），機位裡的人都在。
 */
async function toPrelim(page: Page, scene = 8) {
  await page.addInitScript((scene) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    localStorage.setItem('rd.dev.intro', '0');
    localStorage.setItem(
      'lawgame-ep-auto',
      JSON.stringify({
        version: 5,
        savedAt: Date.now(),
        label: 'x',
        progress: {
          episode: 'ep1',
          scene,
          step: 0,
          choices: {},
          cards: [],
          flags: [],
          ethics: [],
          scenes: {},
        },
      }),
    );
  }, scene);
  await page.goto('/');
  await resume(page);
  await page.locator('.court-plate').waitFor({ timeout: 15000 });
}

/** 鏡頭切到這個機位、這一格畫出來了（等底圖解碼）。 */
async function onCam(page: Page, cam: string, who: string[]) {
  await expect(page.locator('.court-plate')).toHaveAttribute('data-cam', cam);
  await expect(page.locator('.court-plate .cam-frame')).toHaveAttribute('data-shot', cam, {
    timeout: 10000,
  });
  const stage = page.locator(`.court-plate .cam-stage[data-cam="${cam}"][data-on]`);
  await expect(stage.locator('.cam-layer[data-plate]')).toHaveCount(1);
  for (const w of who)
    await expect(stage.locator(`.cam-pose[data-on] .cam-standee[data-who="${w}"]`)).toHaveCount(1);
}

/** 按「繼續」直到字幕換成這個人說的話（一句拆成幾張時先翻完）。 */
async function nextBy(page: Page, who: string) {
  const sub = page.locator('main[data-court] .sub-card .who');
  for (let i = 0; i < 6; i++) {
    await page.getByRole('button', { name: '繼續', exact: true }).click();
    if ((await sub.count()) && (await sub.first().innerText()).trim() === who) return;
  }
  throw new Error(`沒有輪到 ${who}`);
}

test('預審：每句照說話的人切到對的機位', async ({ page }) => {
  test.setTimeout(90000);
  await toPrelim(page);
  // 旁白：辯方席（盧卡斯與伊森）。
  await onCam(page, 'defense', ['lucas', 'ethan']);
  await nextBy(page, '法官');
  await onCam(page, 'bench', ['法官']);
  // 法官的軀幹補到前板後面，不浮在桌面上方：前板的前景從原圖 0.735 起擋住，剪影下緣要更低。
  const low = await page.evaluate(() => {
    const stage = document.querySelector('.court-plate .cam-stage[data-cam="bench"][data-on]')!;
    const plate = stage.querySelector('.cam-plate')!.getBoundingClientRect();
    const body = stage.querySelector('.cam-pose[data-on] .silhouette')!.getBoundingClientRect();
    return (body.bottom - plate.top) / plate.height;
  });
  expect(low).toBeGreaterThanOrEqual(0.745);
  await nextBy(page, '莫羅');
  await onCam(page, 'prosecution', ['morrow']);
  await nextBy(page, '柯瓦斯基');
  await onCam(page, 'witness', ['柯瓦斯基']);
  await nextBy(page, '莫羅');
  await nextBy(page, '法官');
  // 玩家的抉擇：辯方席。
  const ask = page.locator('main[data-court] .choices button').first();
  for (let i = 0; i < 4 && !(await ask.isVisible()); i++)
    await page.getByRole('button', { name: '繼續', exact: true }).click();
  await onCam(page, 'defense', ['lucas', 'ethan']);
  // 法官上一句已經說完：不掛在被告席的畫面上（#734）。
  await expect(page.locator('main[data-court] .sub-card')).toHaveCount(0);
  await ask.click();
  // 證人回答：證人席。
  await onCam(page, 'witness', ['柯瓦斯基']);
  // 盧卡斯對證人說的話：和交互詰問同一套，證人席。
  await nextBy(page, '盧卡斯');
  await onCam(page, 'witness', ['柯瓦斯基']);
  await nextBy(page, '法官');
  await onCam(page, 'bench', ['法官']);
  await nextBy(page, '莫羅');
  await onCam(page, 'prosecution', ['morrow']);
  // 盧卡斯回莫羅的話：留在檢方席，不切回證人席。
  await nextBy(page, '盧卡斯');
  await onCam(page, 'prosecution', ['morrow']);
});

test('預審（手機）：鏡頭鋪滿整頁，字幕和按鈕在下緣，不留一塊黑（#593）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await toPrelim(page);
  await onCam(page, 'defense', ['lucas', 'ethan']);
  const cam = (await page.locator('.court-plate .cam-frame').boundingBox())!;
  const sub = (await page.locator('main[data-court] .sub-card').boundingBox())!;
  expect([cam.x, cam.y, cam.width, Math.round(cam.height)]).toEqual([0, 0, 390, 844]);
  expect(sub.y).toBeGreaterThan(844 / 2);
});

for (const [width, height] of [
  [1366, 768],
  [1440, 900],
] as const)
  test(`預審的抉擇：字幕和選項不壓伊森、盧卡斯的頭（${width}×${height}）`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', '桌機版面');
    await page.setViewportSize({ width, height });
    await toPrelim(page);
    const ask = page.locator('main[data-court] .choices button').first();
    for (let i = 0; i < 20 && !(await ask.isVisible()); i++)
      await page.getByRole('button', { name: '繼續', exact: true }).click();
    await onCam(page, 'defense', ['lucas', 'ethan']);
    const hits = await page.evaluate(() => {
      const heads = [
        ...document.querySelectorAll(
          '.cam-stage[data-cam="defense"] .cam-pose[data-on] .cam-standee',
        ),
      ].map((e) => e.getBoundingClientRect());
      return [
        ...document.querySelectorAll('main[data-court] :is(.sub-card, .sub-actions)'),
      ].flatMap((e) => {
        const b = e.getBoundingClientRect();
        // 頭：立牌中間三分之一寬、頂往下 40%（同 court-sub-head）。
        return heads.filter(
          (h) =>
            b.left < h.right - h.width / 3 &&
            b.right > h.left + h.width / 3 &&
            b.top < h.top + h.height * 0.4 &&
            b.bottom > h.top,
        );
      }).length;
    });
    expect(hits).toBe(0);
    // 離盧卡斯的輪廓（含肩膀）至少 16px：立牌框右緣就是輪廓最寬的地方，框本身已比輪廓大一點。
    const body = (await page
      .locator('.cam-stage[data-cam="defense"] .cam-pose[data-on] .cam-standee[data-who="lucas"]')
      .boundingBox())!;
    const card = (await page.locator('main[data-court] .sub-actions').boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(body.x + body.width);
    expect(card.x + card.width).toBeLessThanOrEqual(width);
  });

test('預審的抉擇（手機）：選項和字幕框同寬，只有提示那一列讓位給「筆錄」', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await toPrelim(page);
  // 抉擇時沒有字幕框（法官的話收掉了），寬度跟前一句的字幕框比。
  const card = (await page.locator('main[data-court] .sub-card').boundingBox())!;
  const ask = page.locator('main[data-court] .choices button').first();
  for (let i = 0; i < 20 && !(await ask.isVisible()); i++)
    await page.getByRole('button', { name: '繼續', exact: true }).click();
  const box = async (s: string) =>
    (await page.locator(`main[data-court] ${s}`).first().boundingBox())!;
  const [option, rec] = [await box('.choices button'), await box('.rec-toggle')];
  expect(Math.abs(option.width - card.width)).toBeLessThan(2);
  expect(rec.y + rec.height).toBeLessThanOrEqual(option.y);
});

test('撤回起訴：陪審席是空的，兩名警員和瑞秋在旁聽席站起來（#734）', async ({ page }) => {
  await page.goto('/');
  await seed(page, { episode: 'ep1', scene: 29, step: 0 }, { clear: true });
  await page.reload();
  await resume(page);
  await onCam(page, 'jury', []);
  const jury = page.locator('.court-plate .cam-stage[data-cam="jury"]');
  await expect(jury.locator('.cam-plate img')).toHaveAttribute('src', /jury-prelim-default/);
  await expect(jury.locator('.cam-standee')).toHaveCount(0);
  const sub = page.locator('main[data-court] .sub-card');
  for (let i = 0; i < 10 && !(await sub.innerText()).includes('旁聽席'); i++)
    await page.getByRole('button', { name: '繼續', exact: true }).click();
  await onCam(page, 'gallery', []);
  const gallery = page.locator('.court-plate .cam-stage[data-cam="gallery"]');
  await expect(gallery.locator('.cam-standee')).toHaveCount(0);
  const people = gallery.locator('.cam-front img').first();
  await expect(people).toHaveAttribute('src', /prosecution-prelim-gallery/);
  // 瑞秋下一句才起身，再下一句回到辯方席。
  await expect(people).not.toHaveCSS('clip-path', 'none');
  // 三個人（原圖 0.596–0.916）都在畫面裡，頭不被字幕壓到。
  const b = (await people.boundingBox())!;
  const view = page.viewportSize()!;
  expect(b.x + b.width * 0.596).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width * 0.916).toBeLessThanOrEqual(view.width);
  expect((await sub.boundingBox())!.y).toBeGreaterThan(b.y + b.height * 0.37);
  await page.getByRole('button', { name: '繼續', exact: true }).click();
  await expect(sub).toContainText('瑞秋');
  await onCam(page, 'gallery', []);
  await expect(people).toHaveCSS('clip-path', 'none');
  await page.getByRole('button', { name: '繼續', exact: true }).click();
  await expect(sub).toContainText('她經過辯方席');
  await onCam(page, 'defense', ['lucas', 'ethan']);
});

test('海爾、羅根來交代事情：坐在盧卡斯旁邊那張椅子（#734）', async ({ page }) => {
  await toPrelim(page, 18);
  const next = page.getByRole('button', { name: '繼續', exact: true });
  for (let i = 0; i < 8; i++) {
    const who = page.locator('.sub-card .who');
    if ((await who.count()) && (await who.first().innerText()) === '羅根') break;
    await next.click();
  }
  await onCam(page, 'defense', ['lucas', 'ethan', '羅根']);
  // 頭沒有被裁掉，也不壓到盧卡斯的頭。
  const box = async (who: string) =>
    (await page
      .locator(`.cam-stage[data-cam="defense"] .cam-standee[data-who="${who}"]`)
      .first()
      .boundingBox())!;
  const [lucas, logan] = [await box('lucas'), await box('羅根')];
  const w = page.viewportSize()!.width;
  expect(logan.x + logan.width * 0.75).toBeLessThanOrEqual(w);
  expect(logan.x + logan.width * 0.25).toBeGreaterThan(lucas.x + lucas.width * 0.75);
});
