/** v104：審前扣掉的法官耐心在第一個法庭畫面就對（#732）；刻痕條露臉連拍；手機英文論點卡帶字母。輸出 /tmp/g/misc/。 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { enterCourt } from '../desk';
import { deskState } from '../seed';
const K = JSON.parse(readFileSync('e2e/fixtures/court-kowalski.json', 'utf8')).ep1;
const dir = '/tmp/g/misc';
mkdirSync(dir, { recursive: true });
const say = (s: string) => appendFileSync(`${dir}/log.txt`, s + '\n');
for (const denied of [false, true])
  test(`g107 耐心 ${denied}`, async ({ page: p }, info) => {
    const progress = {
      ...K,
      scene: 18,
      step: 0,
      scenes: {
        ...K.scenes,
        investigate: {
          ...(K.scenes.investigate ?? deskState()),
          flags: denied ? ['motion-denied'] : [],
        },
      },
    };
    await p.addInitScript(
      (s) => {
        localStorage.setItem('rd.dev.intro', '0');
        if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
      },
      JSON.stringify({ version: 5, savedAt: 1, label: 'x', progress }),
    );
    await p.goto('/');
    await p.getByRole('button', { name: /^繼續（/ }).click();
    await enterCourt(p);
    const read = () => p.locator('.patience').first().getAttribute('aria-label');
    await p.waitForTimeout(600);
    const a = await read();
    await p.screenshot({ path: `${dir}/patience-${info.project.name}-${denied}.png` });
    await p.getByRole('button', { name: '聽下一個問題' }).click();
    await p.waitForTimeout(600);
    say(`${info.project.name} 被駁回=${denied} 第一格 ${a}；按一下之後 ${await read()}`);
  });
for (const L of ['en', 'zh'])
  for (const [w, h] of [
    [320, 568],
    [360, 640],
    [390, 844],
    [412, 839],
    [430, 932],
  ] as const)
    test(`g107 論點卡 ${L} ${w}`, async ({ page: p }, info) => {
      await p.setViewportSize({ width: w, height: h });
      test.skip(info.project.name !== 'mobile');
      await p.addInitScript(
        (s) => {
          localStorage.setItem('rd.dev.intro', '0');
          localStorage.setItem('lawgame-lang', s[1]);
          if (!localStorage.getItem('lawgame-ep-auto'))
            localStorage.setItem('lawgame-ep-auto', s[0]);
        },
        [
          JSON.stringify({
            version: 5,
            savedAt: 1,
            label: 'x',
            progress: {
              ...K,
              scene: 7,
              step: 0,
              scenes: {
                investigate: deskState({ confirmed: ['q1', 'q2a', 'q2', 'q3', 'q4', 'q5', 'q6'] }),
              },
            },
          }),
          L,
        ],
      );
      await p.goto('/');
      await p.getByRole('button', { name: /^(Continue|繼續（)/ }).click();
      for (let i = 0; i < 10 && !(await p.locator('.cork').count()); i++) {
        await p.waitForTimeout(700);
        await p
          .locator('.place-beat')
          .click({ timeout: 500 })
          .catch(() => {});
        await p
          .getByRole('button', { name: /^(Board|證據板)/ })
          .first()
          .click({ timeout: 500 })
          .catch(() => {});
        await p
          .locator('.q-item:not(.timeline-entry)')
          .first()
          .click({ timeout: 500 })
          .catch(() => {});
        if (!(await p.locator('.cork').count()))
          await p
            .locator('main button.primary:visible')
            .first()
            .click({ timeout: 500 })
            .catch(() => {});
      }
      await p.waitForTimeout(600);
      await p.locator('.cork').scrollIntoViewIfNeeded();
      await p.screenshot({ path: `${dir}/${L}-board-${w}.png` });
      await p.evaluate(() => {
        for (const e of document.querySelectorAll<HTMLElement>('body *'))
          if (getComputedStyle(e).position === 'sticky') e.style.position = 'static';
      });
      const dots = p.locator('.cork-dots button');
      for (let k = 0; k < 5; k++) {
        if (k >= (await dots.count())) break;
        await dots.nth(k).click();
        await p.waitForTimeout(400);
        await p.locator('.cork').screenshot({ path: `${dir}/${L}-cork-${w}-${k}.png` });
        say(
          `小卡 ${L} ${w} 第 ${k + 1} 頁 ${JSON.stringify(await p.locator('.cork-rack .cork-card').evaluateAll((els) => els.map((e) => [e.querySelector('b')!.textContent, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])))}`,
        );
      }
    });
