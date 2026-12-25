import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { throughVerdict } from './desk';
import { resume, seed } from './seed';

/**
 * 判決頁的帳（第二道關卡 2e7e99e）：瑞秋三句證詞只拆一句時，「主要原因」「傷到你的」「幫到你的」
 * 說的是同一件事，不能一邊寫沒有被彈劾、一邊寫被你彈劾了。
 */
const { ep1 } = JSON.parse(
  readFileSync(new URL('./fixtures/hung-jury.json', import.meta.url), 'utf8'),
) as { ep1: { episode: string; scene: number; scenes: Record<string, Record<string, object>> } };

for (const [lang, some, none, never] of [
  [
    'zh',
    '瑞秋・艾德勒的 3 句證詞，有 1 句被你彈劾了',
    '瑞秋・艾德勒的 3 句證詞，有 2 句沒有被彈劾',
    '瑞秋・艾德勒的證詞沒有被彈劾',
  ],
  [
    'en',
    'Rachel Adler’s testimony: you impeached 1 of 3 statements',
    'Rachel Adler’s testimony: 2 of 3 statements were never impeached',
    'Rachel Adler’s testimony was never impeached',
  ],
] as const)
  test(`三句只彈劾一句，三個地方說法一致（${lang}）`, async ({ page }) => {
    const progress = structuredClone(ep1);
    const court = progress.scenes['court-rachel'];
    court.directEnd = Object.fromEntries(Object.keys(court.jury).map((j) => [j, 96]));
    court.claims = {
      ...court.claims,
      'rc-2250': { lock: 'strong', setup: true, result: 'impeached' },
    };
    await page.goto('/');
    await seed(page, progress, { lang });
    await page.reload();
    await resume(page);
    const skip = page.getByRole('button', { name: /^(略過|Skip)/ });
    await skip.first().click();
    await throughVerdict(page);
    const fold = page.locator('details.ledger');
    // 手機收著要點開；桌機一開始就攤開（設計師 12-25）。
    if (await fold.evaluate((d) => !(d as HTMLDetailsElement).open))
      await fold.locator('summary').click();
    const [hurt, helped] = [fold.locator('ol').first(), fold.locator('ol').last()];
    await expect(helped).toContainText(some);
    await expect(hurt).toContainText(none);
    await expect(page.locator('main.vdict .hero')).toContainText(none);
    await expect(page.locator('main.vdict')).not.toContainText(never);
  });
