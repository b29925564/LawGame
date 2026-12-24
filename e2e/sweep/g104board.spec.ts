/// <reference lib="dom" />
/** 手機證據板與調查頁（#718）：每一步拍圖、查蓋住和截斷，中途重整。結果寫 /tmp/g/board.txt。 */
import { test, type Page } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { deskState } from '../seed';
import { answer, delegate, link, readFact, solve } from './playx';
import { fileMotion } from './motion';
import { backToDesk } from '../desk';
const BASE = ['ethan-accused', 'ethan-ride', 'ethan-message', 'indictment'];
for (const [w, h] of [
  [390, 844],
  [360, 640],
  [412, 839],
] as const)
  test(`board ${w}`, async ({ page: p }, info) => {
    test.setTimeout(300_000);
    if (info.project.name === 'desktop') return;
    await p.setViewportSize({ width: w, height: h });
    const dir = `/tmp/g/board${w}`;
    mkdirSync(dir, { recursive: true });
    const say = (s: string) => appendFileSync('/tmp/g/board.txt', `${w} ${s}\n`);
    p.on('pageerror', (e) => say(`頁面錯誤 ${e.message.slice(0, 150)}`));
    let n = 0;
    const snap = async (k: string) => {
      await p.waitForTimeout(900);
      const a = await p.evaluate(() => {
        const out: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push('橫捲');
        for (const e of document.querySelectorAll<HTMLElement>(
          'main button, main p, main li, main h2',
        )) {
          if (!e.offsetWidth || !e.innerText?.trim() || e.closest('.cork-measure,[inert]'))
            continue;
          const c = getComputedStyle(e);
          if (c.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1)
            out.push(`省略「${e.innerText.trim().slice(0, 16)}」`);
          if (c.webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + 2)
            out.push(`截行「${e.innerText.trim().slice(0, 16)}」`);
        }
        return [...new Set(out)].slice(0, 5);
      });
      if (a.length) say(`${k}：${a.join('；')}`);
      await p.screenshot({ path: `${dir}/${String(++n).padStart(2, '0')}-${k}.png` });
    };
    const cont = async () => {
      await p.getByRole('button', { name: /^繼續（/ }).click();
      await p.waitForTimeout(900);
      const b = p.locator('.place-beat');
      if (await b.count()) await b.click().catch(() => {});
    };
    await p.addInitScript(
      (s) => {
        localStorage.setItem('rd.dev.intro', '0');
        if (!localStorage.getItem('lawgame-ep-auto')) localStorage.setItem('lawgame-ep-auto', s);
      },
      JSON.stringify({
        version: 5,
        savedAt: 1,
        label: 'x',
        progress: {
          episode: 'ep1',
          choices: {},
          flags: [],
          ethics: [],
          cards: BASE,
          scene: 7,
          step: 0,
          scenes: { investigate: deskState({}) },
        },
      }),
    );
    await p.goto('/');
    await cont();
    await snap('郵件');
    await readFact(p, /看守所財物清單/, [/智慧手錶 1 支/]);
    await readFact(p, /警方報告與附件/, [/另有一組員工證於 23:26/, /稱下班後直接回家/]);
    await snap('卷宗');
    await p.getByRole('button', { name: '委託', exact: true }).click();
    await snap('委託');
    await delegate(p, /叫車公司/);
    await delegate(p, /智慧手錶/);
    const board = () => p.getByRole('button', { name: '證據板' }).click();
    await board();
    await snap('板清單');
    say(
      `連錯：${(await (await link(p, '伊森說是沃斯叫他上去的', ['手錶通知紀錄', '叫車收據'], /矛盾/)).innerText()).replace(/\s+/g, ' ').slice(0, 60)}`,
    );
    await snap('連錯');
    await p.reload();
    await cont();
    await board();
    await snap('重整後板');
    say(
      `連對：${(await (await link(p, '伊森說是沃斯叫他上去的', ['手錶通知紀錄', /伊森的說法：訊息被收回/], /支持/)).innerText()).replace(/\s+/g, ' ').slice(0, 60)}`,
    );
    await snap('連起來');
    const f = p.locator('section.workbench').getByRole('button', { name: /^發現 1，/ });
    await f.tap();
    await snap('答案放入');
    await f.tap().catch(() => {});
    await snap('再點一次發現');
    if (!(await p.getByRole('button', { name: /^提交/ }).isVisible())) await f.tap();
    await p.getByRole('button', { name: /^提交/ }).click();
    await snap('已確認');
    await readFact(p, /驗屍報告/, [/死亡時間推估/, /錶帶完好/]);
    await delegate(p, /蘇菲，問沃斯/);
    await board();
    await p
      .locator('.q-item', { hasText: '沃斯的手錶死後還戴在身上' })
      .click()
      .catch(async () => {
        await p.getByRole('button', { name: '← 全部疑問' }).click();
        await p.locator('.q-item', { hasText: '沃斯的手錶死後還戴在身上' }).click();
      });
    await snap('第二題空');
    await solve(
      p,
      '沃斯的手錶死後還戴在身上',
      ['驗屍照片：死者的手錶', '蘇菲陳述：他每天盯著健康 App'],
      /支持/,
      2,
    );
    await snap('第二題完');
    await p.getByRole('button', { name: '法院系統' }).click();
    await snap('聲請狀');
    await fileMotion(p, '核發傳票給手錶廠商', '相關性', /手錶能縮小死亡時間/);
    await snap('裁定');
    await backToDesk(p);
    await board();
    say(
      `第三題：${(await (await link(p, '驗屍只給了一個範圍', [/驗屍報告$/, '沃斯手錶的心率紀錄'], /縮小範圍/)).innerText()).replace(/\s+/g, ' ').slice(0, 60)}`,
    );
    await snap('第三題連');
    await answer(p, 3);
    await snap('第三題完');
    const tl = p.locator('.timeline-entry').first();
    const back = p.getByRole('button', { name: '← 全部疑問' });
    if (await back.isVisible()) await back.click();
    await p.waitForTimeout(300);
    if (await tl.isVisible()) {
      await tl.click();
      await snap('時間線');
      say(`時間線頁有結束調查=${await p.getByRole('button', { name: '結束調查' }).isVisible()}`);
      if (await back.isVisible()) await back.click();
    }
    const end = p.getByRole('button', { name: '結束調查' });
    say(`清單有結束調查=${await end.first().isVisible()}`);
    await end.first().tap();
    await p.waitForTimeout(600);
    await snap('確定結束');
    const sure = p.getByRole('button', { name: /確定結束/ });
    await p.waitForTimeout(5000);
    say(`5 秒後確定鈕還在=${await sure.isVisible()}`);
    await p.touchscreen.tap(w / 2, 30);
    await p.waitForTimeout(400);
    say(`點別處後確定鈕=${await sure.isVisible()}`);
    await end.first().tap();
    await p.waitForTimeout(600);
    await sure.tap();
    await p.waitForTimeout(2500);
    await snap('結束後');
    say(
      `到場 ${await p.evaluate(() => JSON.parse(localStorage.getItem('lawgame-ep-auto')!).progress.scene)}：${(await p.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 80)}`,
    );
  });
