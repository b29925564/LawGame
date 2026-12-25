import type { Page } from '@playwright/test';

/**
 * 有底圖的字幕模式（ReportPlate.tsx）：一句一句按「繼續」，最後一句才出現收尾那顆鈕。
 * 沒有底圖的頁面，收尾的鈕一開始就在。
 */
export async function throughSubs(
  page: Page,
  name: RegExp,
  already?: RegExp | string,
  /** 中途可能出現的選項：出現就按它，再往下走。 */
  via?: RegExp,
) {
  const done = page.getByRole('button', { name });
  const there = !already
    ? null
    : typeof already === 'string'
      ? page.locator(already).first()
      : page.getByRole('button', { name: already }).first();
  const next = page.locator('main.plated[data-report] .sub-actions > button.next');
  for (let i = 0; i < 40; i++) {
    if (await done.isVisible().catch(() => false)) {
      await done.click();
      // 最後一句是畫外獨白時，獨白可能在按下與放開之間蓋上來，這一下就沒按到：還在的話再按一次。
      const gone = await done
        .waitFor({ state: 'hidden', timeout: 2000 })
        .then(() => true)
        .catch(() => false);
      if (!gone) await done.click({ timeout: 3000 }).catch(() => {});
      return;
    }
    // 沒有開場（已經在那個畫面上）：什麼都不用按。
    if (there && (await there.isVisible().catch(() => false))) return;
    const pick = via && page.getByRole('button', { name: via });
    if (pick && (await pick.isVisible().catch(() => false))) await pick.click();
    else if (await next.isVisible().catch(() => false)) await next.click();
    else await page.waitForTimeout(150);
  }
  await done.click();
}

/** 回報頁回到桌面（委託回報有底圖時逐句演）。 */
export const backToDesk = (page: Page) => throughSubs(page, /^(回到桌面|Back to desk)$/);

/** 談判開場「坐下」（開場有底圖時逐句演）。 */
export const sitDown = (page: Page) =>
  throughSubs(page, /^(坐下|Sit down)$/, /^(攤牌|對方開的條件|Lay it out|Their terms)$/);

/** 錄取開場「開始錄取」（桌機的開場有底圖，逐句演）。 */
export const startDepo = (page: Page) => throughSubs(page, /^(開始錄取|Begin deposition)$/);

/** 開庭前那幾句（遴選、傳喚證人）：桌機逐句演完才有「開庭」「傳喚證人」；已經在庭上就不用按。 */
export const enterCourt = (page: Page) =>
  throughSubs(
    page,
    /^(開庭|傳喚證人|Go to court|Call the witness)$/,
    'main.stage, .shell, button.cand, .jury-final-list',
  );

/** 結辯前法官、海爾、盧卡斯那幾句（#738），演完才挑論點；已經在挑的不用按。 */
export async function startClosing(page: Page) {
  const pick = page.locator('.closing-args');
  const next = page.locator('.sub-actions > button.next');
  for (let i = 0; i < 40 && !(await pick.isVisible()); i++) {
    if (await next.isVisible()) await next.click({ timeout: 3000 }).catch(() => {});
    else await page.waitForTimeout(150);
  }
  await pick.waitFor();
}

/** 全站掃描的進場點是結辯：掃挑論點那一頁，不是前面那幾句。 */
export const isClosing = (ep: string, scene: number) => scene === (ep === 'ep1' ? 28 : 21);

/** 開場陳述前法官那一句。 */
export const startOpening = (page: Page) => throughSubs(page, /^(開始陳述|Begin opening)$/);

/** 結束調查後那幾句，演完才有「出席預審」；查得太少時海爾先問一句（#820），選「就到這裡」。 */
export const toPrelim = (page: Page) =>
  throughSubs(page, /^(出席預審|Attend the preliminary hearing)$/, undefined, /^就到這裡$/);

/** 辯方證人出庭前那幾句（走廊、羈押室有底圖，逐句演），演完才有「準備某某出庭」。 */
export const toPrep = (page: Page, who = '.+') =>
  throughSubs(page, new RegExp(`^(準備${who}出庭|Prepare .+)$`));

/** 惠特洛克在走廊要你撤回傳票：她逐句講完才出兩個選項。 */
export const answerTwist = (page: Page, name: RegExp) => throughSubs(page, name);

/** 「問完了」：對方反問留在證人席一句一句演，演完才到「交互詰問結束」那頁。 */
export async function doneAsking(page: Page) {
  await page.getByRole('button', { name: '問完了' }).click();
  const next = page.locator('main.plated[data-report] .sub-actions > button.next');
  const recess = page.locator('.recess-page');
  await next.or(recess).first().waitFor();
  while (!(await recess.isVisible())) await next.click({ timeout: 2000 }).catch(() => {});
}

/** 按「詰問完畢」：還有證詞沒對質時會先問一聲，要再按「確定結束詰問」。 */
export async function endCross(page: Page) {
  await page.getByRole('button', { name: '詰問完畢' }).click();
  const sure = page.getByRole('button', { name: '確定結束詰問' });
  if (await sure.isVisible().catch(() => false)) await sure.click();
}

/** 詰問結束到休庭頁：談判時洩漏過的論點，檢方先再主詰問，一句一句演（#763）；沒有就直接到。 */
export async function toRecess(page: Page) {
  const recess = page.locator('.recess-page');
  const next = page.locator('button.next').first();
  for (let i = 0; i < 80 && !(await recess.isVisible()); i++) {
    if (await next.isVisible()) await next.click({ timeout: 3000 }).catch(() => {});
    else await page.waitForTimeout(150);
  }
  await recess.waitFor();
}

/** 結束詰問，一路到休庭頁。 */
export async function finishCross(page: Page) {
  await endCross(page);
  await toRecess(page);
}

/** 宣判那一段（陪審長站起來宣讀、伊森的反應……）一句句按完，到帳目頁。回傳每一句的機位和字幕。 */
export async function throughVerdict(page: Page) {
  const seen: string[] = [];
  const next = page.locator('[data-report="verdict"] .sub-actions > button.next');
  const ledger = page.locator('.vdict[data-stage="done"]');
  await next.waitFor({ timeout: 30_000 });
  for (let i = 0; i < 30; i++) {
    seen.push((await page.locator('[data-report="verdict"] .sub-card').innerText()).trim());
    await next.click();
    await next.or(ledger).first().waitFor();
    if (await ledger.isVisible()) return seen;
  }
  throw new Error('宣判那一段按了 30 下還沒到帳目');
}
