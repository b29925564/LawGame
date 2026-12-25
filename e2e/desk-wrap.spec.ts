import { expect, test, type Page } from '@playwright/test';
import { deskState, resume, seed } from './seed';

/**
 * 調查桌的兩個「不公平」（Issue #350，原草稿 #210 的 C4、C6）：
 * 雙擊「結束調查」不能直接定案（第二下落在定案鈕上，結束調查不能復原）；
 * 連錯的一組連按兩下只扣 1 工時。
 */
const desk = deskState({
  link: { cards: [] as string[], relation: null as string | null },
  confirmed: ['q1'],
  submissions: 1,
});
const CARDS = [
  'ethan-accused',
  'ethan-ride',
  'ethan-message',
  'indictment',
  'watch-listed',
  'access-partial',
  'sophie-home',
  'ride-receipt',
  'watch-notice',
  'car-statement',
  'watch-photo',
];

/** 第一集調查（第 7 場），q1 已確認，所以「結束調查」在。 */
async function open(page: Page, extra: Partial<typeof desk> = {}) {
  await page.goto('/');
  await seed(
    page,
    { episode: 'ep1', scene: 7, cards: CARDS, scenes: { investigate: { ...desk, ...extra } } },
    { lang: 'zh' },
  );
  await page.reload();
  await resume(page);
  const beat = page.locator('.place-beat');
  await page.waitForTimeout(300);
  if (await beat.count()) await beat.click();
}

/** 查得太少就按結束調查：一句一句聽完，停在兩個選項。 */
async function leave(page: Page, first: string) {
  await page.getByRole('button', { name: '結束調查' }).click();
  const sure = page.getByRole('button', { name: /^確定結束/ });
  await expect(sure).not.toHaveAttribute('aria-disabled', 'true');
  await sure.click();
  const next = page.locator('.sub-actions > .next');
  await expect(page.locator('.sub-card')).toContainText(first);
  const stay = page.getByRole('button', { name: '再查下去' });
  for (let i = 0; i < 6 && !(await stay.isVisible()); i++) {
    await next.click();
    await page.waitForTimeout(1100);
  }
  return stay;
}

test('雙擊「結束調查」只換成定案鈕，不會直接結束調查', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '結束調查' }).dblclick();
  await expect(page.getByRole('button', { name: /^確定結束/ })).toBeVisible();
  await expect(page.locator('.scene.report')).toHaveCount(0);
  // 定案鈕照樣按得下去（等雙擊的那一下過去以後）。
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /^確定結束/ }).click();
  await expect(page.getByRole('button', { name: /^確定結束/ })).toHaveCount(0);
});

test('查得太少就結束調查：先聽海爾問，回去查不扣工時，「就到這裡」才收工（#820）', async ({
  page,
}) => {
  await open(page);
  await (await leave(page, '你打算說什麼')).click();
  await expect(page.locator('.hours').first()).toHaveAttribute('aria-label', '剩餘工時 20 小時');
  await leave(page, '你打算說什麼');
  await page.getByRole('button', { name: '就到這裡' }).click();
  await expect(page.locator('.sub-card')).toContainText('案情會議通過了');
});

test('第三幕只有一題：沒答也能結束調查，先聽海爾問（#737）', async ({ page }) => {
  await page.goto('/');
  await seed(page, { episode: 'ep1', scene: 10 }, { lang: 'zh' });
  await page.reload();
  await resume(page);
  const beat = page.locator('.place-beat');
  await page.waitForTimeout(300);
  if (await beat.count()) await beat.click();
  await (await leave(page, '伊森在警車上說的那句話')).click();
  await expect(page.locator('.hours').first()).toHaveAttribute('aria-label', '剩餘工時 8 小時');
  await leave(page, '伊森在警車上說的那句話');
  await page.getByRole('button', { name: '就到這裡' }).click();
  await expect(page.locator('.sub-card')).toContainText('那句話，陪審團會聽到');
});

test('定案鈕不會自己變回去；點別處或按 Esc 才取消（#696）', async ({ page }) => {
  await open(page);
  const wrap = page.getByRole('button', { name: '結束調查' });
  const sure = page.getByRole('button', { name: /^確定結束/ });
  await wrap.click();
  await page.waitForTimeout(5000);
  await expect(sure).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(wrap).toBeVisible();
  await wrap.click();
  await expect(sure).toBeVisible();
  await page.locator('.hours').first().click();
  await expect(wrap).toBeVisible();
});

test('連錯的一組連按兩下「連起來」，只扣 1 工時', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, { link: { cards: ['sophie-home', 'ride-receipt'], relation: '矛盾' } });
  await page
    .getByRole('button', { name: /^證據板/ })
    .first()
    .click();
  const hours = page.locator('.hours').first();
  await expect(hours).toHaveAttribute('aria-label', '剩餘工時 20 小時');
  await page.getByRole('button', { name: '連起來' }).dblclick();
  await expect(page.locator('.board-note')).toContainText('白花了 1 工時');
  await page.waitForTimeout(1200);
  await expect(hours).toHaveAttribute('aria-label', '剩餘工時 19 小時');
});

for (const [w, h] of [
  [1440, 900],
  [390, 844],
] as const)
  test(`自己再拼回同一組連錯的線：線畫成沒釘住的鉛筆線、「連起來」按不下去；換關係就恢復（#358・${w}）`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, {
      link: { cards: ['ride-receipt', 'sophie-home'], relation: '矛盾' },
      badLinks: 1,
      badTried: ['ride-receipt|sophie-home|矛盾'],
    } as Partial<typeof desk>);
    await page
      .getByRole('button', { name: /^證據板/ })
      .first()
      .click();
    // 手機先挑疑問才進工作台。
    if (w < 768) await page.locator('.q-list button', { hasText: '沃斯的手錶' }).first().click();
    const connect = page.getByRole('button', { name: '連起來' });
    await expect(connect).toBeDisabled();
    const cork = page.locator('.cork').first();
    await expect(cork).toHaveClass(/\btried\b/);
    await expect(cork.locator('.cork-string.tried')).toHaveCount(1);
    const knot = cork.locator('.cork-knot');
    if (await knot.count()) await expect(knot).toHaveCSS('opacity', '0');
    const shot = process.env.SHOT_DIR;
    await cork.scrollIntoViewIfNeeded();
    if (shot) await page.screenshot({ path: `${shot}/${w}-disabled.png` });
    await page.getByRole('radio', { name: '支持' }).click();
    await expect(connect).toBeEnabled();
    await expect(cork).not.toHaveClass(/\btried\b/);
    await expect(cork.locator('.cork-string.tried')).toHaveCount(0);
    if (shot) await page.screenshot({ path: `${shot}/${w}-recovered.png` });
  });
