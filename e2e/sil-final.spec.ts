import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enterCourt, throughVerdict } from './desk';
import { resume } from './seed';

/**
 * 剪影就是定稿（使用者 11-16，設計師 remove-portrait-tag 規格）：
 * 不再有「待放 AI 立繪」標籤或虛線框；標籤空出來的位置收回，剪影旁的字不貼著剪影、不被蓋住。
 */
const seeds = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as Record<'ep1', { scene: number; step: number; scenes: Record<string, unknown> }>;
const kowalski = JSON.parse(
  readFileSync(new URL('./fixtures/court-kowalski.json', import.meta.url), 'utf8'),
) as Record<'ep1', unknown>;

async function open(page: Page, progress: unknown) {
  await page.addInitScript(
    (save) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('lawgame-ep-auto', save);
    },
    JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
  );
  await page.goto('/');
  await resume(page);
}

/** 畫面上沒有標籤字、也沒有虛線（虛線只准撕開的借據用）。 */
async function noPlaceholder(page: Page) {
  await expect(page.getByText('待放 AI 立繪')).toHaveCount(0);
  const dashed = await page.evaluate(
    () =>
      [
        ...document.querySelectorAll(
          '.portrait.sil, .jf-face, .idphoto, .silcard, .cands, .jb-grid',
        ),
      ]
        .flatMap((el) => [el, ...el.querySelectorAll('*')])
        .filter((el) => {
          const s = getComputedStyle(el);
          return (
            s.borderStyle.includes('dashed') || (el.getAttribute('stroke-dasharray') ?? '') !== ''
          );
        }).length,
  );
  expect(dashed).toBe(0);
}

test('宣判：陪審長站起來宣讀，之後才是帳目，兩頁都只有剪影', async ({ page }) => {
  await open(page, seeds.ep1);
  await page.locator('.vstage-skip').press('Escape');
  const sub = page.locator('[data-report="verdict"] .sub-card');
  await expect(sub).toContainText('陪審長站起來。');
  await expect(page.locator('.court-plate')).toHaveAttribute('data-cam', 'jury');
  // 站著的那一位比同排坐著的高出一大截；畫面上沒有陪審團面板、耐心、略過（第一次看）。
  const heads = await page
    .locator('.cam-stage[data-cam="jury"] .silhouette')
    .evaluateAll((els) =>
      [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))].sort((x, y) => x - y),
    );
  expect(heads[1] - heads[0]).toBeGreaterThan(30);
  // 陪審長在前排椅子前面會再疊一份一樣的，所以數的是位置：只有一處有判決書。
  const sheets = await page
    .locator('.cam-stage[data-cam="jury"] .verdict-sheet path')
    .evaluateAll((els) => [
      ...new Set(
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return [r.left, r.top, r.width, r.height].map(Math.round).join();
        }),
      ),
    ]);
  expect(sheets).toHaveLength(1);
  await expect(page.locator('.jurybox, .patience, .vstage-skip')).toHaveCount(0);
  await noPlaceholder(page);
  const said = await throughVerdict(page);
  expect(said.join()).toContain('無法達成一致的裁決');
  await expect(page.locator('.vdict')).not.toContainText('陪審長站起來');
  await noPlaceholder(page);

  // 同一段看過了：再來一次多一顆「略過」，直接到帳目。
  await page.reload();
  await resume(page);
  await page.locator('.vstage-skip').press('Escape');
  await expect(page.locator('.court-plate')).toHaveAttribute('data-cam', 'jury');
  await page.locator('.vstage-skip').click();
  await expect(page.locator('.vdict')).toHaveAttribute('data-stage', 'done');
});

test('陪審團遴選：名單和陪審席只有剪影', async ({ page }) => {
  const p = structuredClone(seeds.ep1);
  p.scene = 16;
  p.step = 0;
  delete p.scenes['voir-dire'];
  await open(page, p);
  await enterCourt(page);
  await expect(page.locator('.cands').first()).toBeVisible();
  await noPlaceholder(page);
});

test('法庭：陪審席和證人只有剪影，手機上鏡頭常駐、說話的人名字在字幕上', async ({ page }, info) => {
  await open(page, kowalski.ep1);
  await enterCourt(page);
  await expect(page.getByRole('button', { name: '聽下一個問題' })).toBeVisible();
  await noPlaceholder(page);
  if (info.project.name !== 'chromium') return;
  // 手機法庭重排（v99）：不再另放說話者剪影卡，鏡頭常駐在頂端，字幕帶名字。
  await expect(page.locator('.cam-tap .court-cam')).toBeVisible();
  await expect(page.locator('.court-now')).toHaveCount(0);
});
