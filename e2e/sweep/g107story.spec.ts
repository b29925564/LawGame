/** v104：伊森拒絕條件（場 19，三種版本）和撤銷庭期（場 29、30）逐句走一遍，拍圖、記台詞。輸出 /tmp/g/story/。 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { test, type Page } from '@playwright/test';
import { audit } from './g107audit';
const H = JSON.parse(readFileSync('e2e/fixtures/hung-jury.json', 'utf8')).ep1;
const dir = '/tmp/g/story';
mkdirSync(dir, { recursive: true });
async function walk(p: Page, tag: string, progress: unknown, max = 24, lang = 'zh') {
  const say = (s: string) => appendFileSync(`${dir}/log.txt`, `${tag} ${s}\n`);
  p.on('pageerror', (e) => say(`頁面錯誤 ${e.message}`));
  await p.addInitScript(
    ([s, l]) => {
      localStorage.setItem('rd.dev.intro', '0');
      localStorage.setItem('lawgame-lang', l);
      if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
    },
    [JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress }), lang] as const,
  );
  await p.goto('/');
  await p.getByRole('button', { name: /^(繼續（|Continue)/ }).click();
  let last = '';
  let n = 0;
  for (let i = 0; i < max * 3 && n < max; i++) {
    await p.waitForTimeout(650);
    const m = p.locator('main').first();
    if (!(await m.count())) continue;
    const t = (await m.innerText()).replace(/\s+/g, ' ').trim();
    const sc = await p.evaluate(() => JSON.parse(localStorage.getItem('lawgame-ep-auto')!).sceneId);
    if (t !== last) {
      last = t;
      say(`#${n} [${sc}] ${t.slice(0, 170)} 查=${JSON.stringify(await p.evaluate(audit))}`);
      await p.screenshot({ path: `${dir}/${tag}-${String(n++).padStart(2, '0')}.png` });
    }
    const vo = p.locator('.vo-hit');
    const next = p.locator('main button.primary:visible');
    if (await vo.count())
      await vo
        .first()
        .click()
        .catch(() => {});
    else if (await next.count())
      await next
        .first()
        .click({ timeout: 1500 })
        .catch(() => {});
    else await p.mouse.click(180, 260);
  }
}
for (const r of ['impeached', 'softened', 'none'])
  for (const lang of ['zh', 'en'])
    test(`g107 伊森 ${r} ${lang}`, async ({ page }, info) => {
      test.setTimeout(120_000);
      await walk(
        page,
        `${info.project.name}-offer-${r}-${lang}`,
        {
          ...H,
          scene: 19,
          step: 0,
          scenes: {
            'voir-dire': H.scenes['voir-dire'],
            'court-kowalski': { claims: { 0: { result: r } } },
          },
        },
        10,
        lang,
      );
    });
for (const lang of ['zh', 'en'])
  test(`g107 撤銷 ${lang}`, async ({ page }, info) => {
    test.setTimeout(180_000);
    await walk(
      page,
      `${info.project.name}-dismiss-${lang}`,
      {
        ...H,
        scene: 29,
        step: 0,
        scenes: {
          'voir-dire': H.scenes['voir-dire'],
          'court-rachel': { ...H.scenes['court-rachel'], pleaded: true },
        },
      },
      34,
      lang,
    );
  });
