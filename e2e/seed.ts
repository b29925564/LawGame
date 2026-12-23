import type { Page } from '@playwright/test';

/** 起點存檔：沒寫的欄位都是空的。 */
type Start = { episode: string; scene: number } & Record<string, unknown>;

/** 證據板那一場的初始狀態（第 1 集第二幕），只寫要改的欄位。 */
export const deskState = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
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
  ...over,
});

/** 把自動存檔寫進目前這一頁（先 goto，之後 reload 再按「繼續」）。items：其他要一起寫的 localStorage。 */
export async function seed(
  page: Page,
  start: Start,
  {
    lang,
    settings,
    clear = false,
    items = {},
  }: {
    lang?: string;
    settings?: Record<string, unknown>;
    clear?: boolean;
    items?: Record<string, string>;
  } = {},
) {
  const progress = {
    step: 0,
    choices: {},
    cards: [],
    flags: [],
    ethics: [],
    scenes: {},
    ...start,
  };
  const all = {
    ...(lang && { 'lawgame-lang': lang }),
    ...(settings && { 'lawgame-settings': JSON.stringify({ state: settings, version: 1 }) }),
    ...items,
  };
  await page.evaluate(
    ([progress, all, clear]) => {
      if (clear) localStorage.clear();
      for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v);
      localStorage.setItem(
        'lawgame-ep-auto',
        JSON.stringify({ version: 5, savedAt: Date.now(), label: 'x', progress }),
      );
    },
    [progress, all, clear] as const,
  );
}

/**
 * 在標題按「繼續」，等到真的進了遊戲。
 * 遊戲本體是延遲載入的一包（#636）：還沒到時標題會多留一下。不等的話，CI 忙的時候測試會對著標題找地點字卡、
 * 量還沒出現的東西，甚至再按一次標題上的鈕（#642 起那一批重跑才過的測試）。
 */
export async function resume(page: Page) {
  await page
    .getByRole('button', { name: /^(繼續|Continue)/ })
    .first()
    .click();
  await page.locator('.title-screen').waitFor({ state: 'detached' });
}
