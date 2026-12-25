import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  throughVerdict,
  answerTwist,
  backToDesk,
  enterCourt,
  finishCross,
  toRecess,
  sitDown,
  startDepo,
  startClosing,
  startOpening,
  toPrelim,
  toPrep,
  doneAsking,
} from './desk';

// 片頭 40 秒預設會播（title-intro.spec.ts 測）。這裡只看片頭前後的畫面：關掉片頭，冷開場之後直接是集名卡。
test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('rd.dev.intro', '0')));

// 整集通關一次就接近 30 秒，CI 機器較慢。
test.describe.configure({ timeout: 90_000 });

/** 按「繼續」；遇到幕卡（自己停 2.5 秒後切走，沒有按鈕）就點一下跳過。 */
async function next(page: Page, name: string | RegExp = '繼續') {
  // 精確比對：集尾卡下的「繼續第 2 集」不是「繼續」。
  const button = page.getByRole('button', { name, exact: typeof name === 'string' }).first();
  const card = page.locator('main[data-auto]');
  await button.or(card).first().waitFor();
  if (await card.isVisible()) {
    await card.click();
    await card.waitFor({ state: 'detached' });
  } else await button.click();
}

/**
 * 卡片按鈕只比對第一行的名字。
 * 按鈕上還印著卡片內容（就是為了不必切分頁去對照），
 * 那段文字裡可能剛好出現別張卡的名字，所以不能整顆按鈕一起比。
 */
/** 畫面上 --hl／--hl-edge 的區塊（背景、左右下邊線、陰影）：一格一黃，必須 ≤ 1。 */
async function yellowBlocks(page: Page) {
  return page.evaluate(() => {
    const probe = (v: string) => {
      const d = document.createElement('div');
      d.style.color = `var(${v})`;
      document.body.appendChild(d);
      const c = getComputedStyle(d).color;
      d.remove();
      return c;
    };
    const nums = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const targets = [probe('--hl'), probe('--hl-edge')].map(nums);
    const near = (c: string) =>
      /^rgb/.test(c) && targets.some((t) => t.every((v, i) => Math.abs(v - nums(c)[i]) < 3));
    const hits: string[] = [];
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      const parentBg = el.parentElement ? getComputedStyle(el.parentElement).backgroundColor : '';
      const bg = near(cs.backgroundColor) && !near(parentBg);
      const bl = parseFloat(cs.borderLeftWidth) > 0 && near(cs.borderLeftColor);
      const bb = parseFloat(cs.borderBottomWidth) > 0 && near(cs.borderBottomColor);
      const sh = (cs.boxShadow.match(/rgba?\([^)]*\)/g) ?? []).some(near);
      if (bg || bl || bb || sh) hits.push(`${el.tagName.toLowerCase()}.${el.className}`);
    }
    return hits;
  });
}

const card = (root: Page | ReturnType<Page['locator']>, name: string | RegExp) =>
  root.locator('.pick-name', { hasText: name });

/** 聲請狀：請求、依據點開小選單選一個；證物在電腦版從證據欄點，手機從挑卡片抽屜點；然後遞狀。 */
async function fileMotion(page: Page, request: string, basis: string, exhibit: RegExp) {
  const paper = page.locator('article.plead');
  await paper.getByRole('button', { name: '點這裡選請求' }).click();
  await page.getByRole('option', { name: request, exact: true }).click();
  await paper.getByRole('button', { name: '點這裡選依據' }).click();
  await page.getByRole('option', { name: basis, exact: true }).click();
  const fromSheet = paper.getByRole('button', { name: '點這裡出示證物' });
  if (await fromSheet.isVisible()) {
    await fromSheet.click();
    await card(page.locator('.card-sheet'), exhibit).click();
  } else {
    await page.locator('li.card.mini.pickable', { hasText: exhibit }).getByRole('button').click();
  }
  await paper.getByRole('button', { name: /遞狀/ }).click();
}

/** 推理兩步：在疑問的工作台上，先用連線台把兩張卡連成發現，再拿第 n 條發現回答。 */
async function solve(
  page: Page,
  _tab: string,
  title: string,
  names: (string | RegExp)[],
  relation: RegExp,
  n: number,
) {
  await toList(page);
  await page.locator('.q-item', { hasText: title }).click();
  const q = page.locator('section.workbench');
  await expect(q).toContainText(title);
  const links = q.locator('section.links');
  // 電腦版的卡片在右邊證據欄，點了直接放上連線台；手機版點連線台的空格打開挑卡片抽屜。
  const side = page.locator('.sheet.side');
  const wide = await side.isVisible();
  for (const name of names) {
    if (wide)
      await side
        .locator('.card.pickable', { has: page.locator('strong', { hasText: name }) })
        .first()
        .click();
    else {
      // 手機：點連線台的空格打開挑卡片抽屜，點一張就放上去。
      await links
        .getByRole('button', {
          name: /點板上的卡|Tap a card on the board|^放到 [AB]$|^Place in [AB]$/,
        })
        .first()
        .click();
      await card(page.locator('.card-sheet'), name).click();
    }
  }
  await links.getByRole('radio', { name: relation }).click();
  await links.getByRole('button', { name: '連起來' }).click();
  await expect(links.getByRole('status')).toContainText('連起來了');
  await q.getByRole('button', { name: new RegExp(`^發現 ${n}，`) }).click();
  await q.getByRole('button', { name: /^提交/ }).click();
  await expect(q).toContainText('已確認');
}

/** 手機版一次一欄：工作台開著就先回到疑問清單（工作台裡答案列取代底列，「結束調查」在清單頁）。 */
async function toList(page: Page) {
  const back = page.getByRole('button', { name: '← 全部疑問' });
  if (await back.isVisible()) await back.click();
}

/** 一直按「繼續」直到某個東西出現；對話長度改了測試也不會壞。 */
async function until(page: Page, target: ReturnType<Page['getByRole']>, limit = 30) {
  const go = page
    .getByRole('button', { name: '繼續', exact: true })
    .or(page.locator('main[data-auto]'));
  for (let i = 0; i < limit; i++) {
    // 集尾卡的那一句停留結束才出現：等目標或下一步其中一個先出來。
    await target.or(go).first().waitFor();
    if (await target.isVisible().catch(() => false)) return;
    await next(page);
  }
  await expect(target).toBeVisible();
}

/** 自動通關：冷開場 → 第一幕 → 調查 → 庭審，玩到瑞秋的第三項證詞（論點 D）為止。 */
async function playToRachelLast(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: '新遊戲' }).click();
  // 只有第 1 集能選時「新遊戲」直接開始（#452）；第 2 集也列出來時才有清單。
  const ep1 = page.getByRole('button', { name: /^第 1 集/ });
  if (await ep1.isVisible()) await ep1.click();

  // 冷開場
  await next(page);
  await next(page);
  await page.getByRole('button', { name: /^聊天 葛蘭特・沃斯/ }).click();
  await page.getByRole('button', { name: '好。' }).click();
  await next(page);
  await page.getByRole('button', { name: '叫車' }).click();
  await next(page);
  await page.getByRole('button', { name: '嗯，算是吧。' }).click();
  await next(page);
  await next(page);
  await page.getByRole('button', { name: '感應員工證' }).click();
  await page.getByRole('button', { name: '推開門' }).click();
  // 22:49 有定場鏡頭（31 樓的底圖）：next 先點掉場記（data-auto 的那一格），旁白一句一張字幕（三句三張）。
  await next(page);
  await next(page);
  await next(page);
  await next(page);
  await next(page); // 23:01 大廳閘門
  // 23:14 港邊公車亭也有定場鏡頭：場記＋兩句兩張字幕。
  await next(page);
  await next(page);
  await next(page);
  await expect(page.getByText('此訊息已被收回')).toBeVisible();
  await next(page);
  // 公車開走（同鏡頭淡到 b 版）：兩句兩張。
  await next(page);
  await next(page); // 片頭

  // 第一幕：事務所與看守所來電。大廳 08:00 和盧卡斯辦公室 09:40 都接上底圖（#447）：一句一張字幕卡，
  // 長句在手機分成幾張，到電話裡第一個選項要按的「繼續」比 30 次多。
  await until(page, page.getByRole('button', { name: '慢慢說。從你收到訊息開始。' }), 80);
  await page.getByRole('button', { name: '慢慢說。從你收到訊息開始。' }).click();
  await until(page, page.getByRole('button', { name: '星期五下午，沃斯找你做什麼？' }));

  // 訪談伊森：關鍵話題問完才能結束
  await expect(page.getByRole('button', { name: '還有關鍵的事沒問' })).toBeDisabled();
  await page.getByRole('button', { name: '星期五下午，沃斯找你做什麼？' }).click();
  await page.getByRole('button', { name: '那天晚上你怎麼去公司的？' }).click();
  await page.getByRole('button', { name: '他傳給你的訊息，還在嗎？' }).click();
  await page.getByRole('button', { name: '結束會見' }).click();

  // 接案
  await until(page, page.getByRole('button', { name: '四十小時。那我把午餐省下來。' }));
  await page.getByRole('button', { name: '四十小時。那我把午餐省下來。' }).click();
  await until(page, page.getByRole('button', { name: /^卷宗( \d+)?$/ }));

  // 第二幕：讀卷宗、標記事實、委託、推理鏈
  await expect(page.getByLabel(/剩餘工時 24/)).toBeVisible();
  await page.getByRole('button', { name: /^卷宗( \d+)?$/ }).click();
  await page.getByRole('button', { name: /看守所財物清單/ }).click();
  await page.getByRole('button', { name: /智慧手錶 1 支/ }).click();
  await page.getByRole('button', { name: '← 卷宗' }).click();
  await page.getByRole('button', { name: /警方報告與附件/ }).click();
  await page.getByRole('button', { name: /另有一組員工證於 23:26/ }).click();
  await page.getByRole('button', { name: '← 卷宗' }).click();

  await page.getByRole('button', { name: '委託', exact: true }).click();
  await page
    .getByRole('button', { name: /^委託（2 工時）$/ })
    .first()
    .click();
  await backToDesk(page);
  await page.getByRole('button', { name: '委託', exact: true }).click();
  await page
    .getByRole('button', { name: /^委託（2 工時）$/ })
    .first()
    .click();
  await backToDesk(page);
  await expect(page.getByLabel(/剩餘工時 20/)).toBeVisible();

  await page.getByRole('button', { name: '證據板' }).click();
  await solve(page, '疑問 1', '沃斯叫他上去的', ['手錶通知紀錄', '叫車收據'], /支持/, 1);
  // 過關的推理鏈確認了，但要玩家自己收工，剩下的工時還能查。
  await toList(page);
  await expect(page.getByRole('button', { name: '結束調查' })).toBeVisible();

  // 第二幕後半：先把手錶相關性鏈確認起來，才提得出傳票聲請。
  await page.getByRole('button', { name: /^卷宗( \d+)?$/ }).click();
  await page.getByRole('button', { name: /驗屍報告/ }).click();
  await page.getByRole('button', { name: /死亡時間推估/ }).click();
  await page.getByRole('button', { name: /錶帶完好/ }).click();
  await page.getByRole('button', { name: '← 卷宗' }).click();
  await page.getByRole('button', { name: '委託', exact: true }).click();
  await page
    .getByRole('button', { name: /^委託（1 工時）$/ })
    .first()
    .click();
  await backToDesk(page);
  await page.getByRole('button', { name: '證據板' }).click();
  await solve(
    page,
    '疑問 2',
    '它平常記錄什麼',
    ['驗屍照片：死者的手錶', '蘇菲陳述：他每天盯著健康 App'],
    /支持/,
    2,
  );

  // 法院系統：依據、支撐、請求三樣都要對。
  await page.getByRole('button', { name: '法院系統' }).click();
  await expect(page.locator('article.plead')).toContainText('死者的智慧手錶');
  await fileMotion(page, '核發傳票給手錶廠商', '相關性', /手錶能縮小死亡時間/);
  // 法官准了：證物貼紙的「供辨識」劃掉，蓋「已採納」章。
  await expect(page.locator('.xs.admitted')).toHaveCount(1);
  // 貼紙就是這一格的黃：主按鈕降級、其他黃退成鉛筆。
  await page.waitForTimeout(400);
  expect(await yellowBlocks(page)).toHaveLength(1);
  await expect(page.getByText(/22:24，心率歸零。|23 分鐘/).first()).toBeVisible();
  await backToDesk(page);

  // 聊天稽核紀錄的傳票：核准之後對方聲請撤銷，惠特洛克要她收手。
  await page.getByRole('button', { name: '法院系統' }).click();
  await page.getByRole('button', { name: /^聲請 2/ }).click();
  await expect(page.locator('article.plead')).toContainText('稽核紀錄');
  await fileMotion(page, '核發傳票給卡爾德物流', '相關性', /論點 A/);
  await backToDesk(page);
  await answerTwist(page, /^我出庭答辯。$/);
  // 走廊有底圖，逐句演：手機一句拆成兩張字幕，先看到前半句。
  await expect(page.locator('.sub-card')).toContainText('答辯庭只開了二十分鐘');
  await backToDesk(page);

  // 拿到心率與稽核紀錄之後，把論點 B、C、D 也拼起來。
  await page.getByRole('button', { name: '證據板' }).click();
  const chains: [string, string, (string | RegExp)[], RegExp][] = [
    ['疑問 3', '把這個範圍縮小', [/驗屍報告$/, '沃斯手錶的心率紀錄'], /縮小範圍/],
    ['疑問 4', '沃斯還能打字嗎', ['聊天系統稽核紀錄', '論點 B：沃斯死在伊森進門之前'], /矛盾/],
    ['疑問 5', '誰還刷卡留在 31 樓', ['聊天系統稽核紀錄', '完整門禁紀錄'], /說明機會/],
  ];
  let n = 3;
  for (const [tab, title, names, relation] of chains)
    await solve(page, tab, title, names, relation, n++);

  // 收工，海爾在開庭前說出彈劾三步驟的那句話。
  await toList(page);
  await page.getByRole('button', { name: '結束調查' }).click();
  await page.getByRole('button', { name: /^確定結束/ }).click();
  await toPrelim(page);
  // 預審：只問柯瓦斯基一題，讓他把話說死；法官當庭裁定之後是第三幕字卡。
  const prelim = page.getByRole('button', { name: /這件事你們查了嗎/ });
  await until(page, prelim);
  await prelim.click();
  await until(page, page.getByRole('button', { name: /^卷宗( \d+)?$/ }));

  // 第三幕之一：米蘭達動議
  await page.getByRole('button', { name: /^卷宗( \d+)?$/ }).click();
  await page.getByRole('button', { name: /逮捕報告與巡邏車錄影/ }).click();
  await page.getByRole('button', { name: /逮捕時間 14:05，地點/ }).click();
  await page.getByRole('button', { name: /沒有唸出任何權利告知/ }).click();
  await page.getByRole('button', { name: '← 卷宗' }).click();
  await page.getByRole('button', { name: '證據板' }).click();
  await solve(
    page,
    '疑問 1',
    '車上那句話',
    [/逮捕報告：「自願陳述」/, '巡邏車錄影：沒有警告'],
    /矛盾/,
    1,
  );
  await page.getByRole('button', { name: '法院系統' }).click();
  await expect(page.locator('article.plead')).toContainText('巡邏車上的供述');
  await fileMotion(page, '排除該項供述', '米蘭達警告', /那句話是警員問出來的/);
  await expect(page.getByText('本庭排除該項供述')).toBeVisible();
  await backToDesk(page);
  await page.getByRole('button', { name: '結束調查' }).click();
  await page.getByRole('button', { name: /^確定結束/ }).click();
  await next(page, '繼續');

  // 第三幕之二：證詞錄取。無害的問題定錨，底牌話題留著不問。
  await startDepo(page);
  await page.getByRole('button', { name: /妳說妳聽見隔壁有人倒地/ }).click();
  await page.getByRole('button', { name: '那場會議' }).click();
  await page.getByRole('button', { name: /整晚都在線上會議/ }).click();
  await page.getByRole('button', { name: '結束錄取' }).click();
  await expect(page.getByText('宣誓下定錨的說法')).toBeVisible();
  await next(page);

  // 第三幕之三：認罪協商。虛張聲勢被識破，攤牌，最後建議伊森撐下去。
  await sitDown(page);
  await expect(page.getByText('二級謀殺，十五年').first()).toBeVisible();
  // 條件、攤牌、虛張聲勢各是一個分頁，筆錄留在上面不會被換掉。
  await page.getByRole('button', { name: '虛張聲勢' }).click();
  await page.getByRole('button', { name: /證明你的證人整晚不在座位上/ }).click();
  await expect(page.getByText('你在虛張聲勢').filter({ visible: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '攤牌' }).click();
  await card(page, /亮出 論點 A/).click();
  await page.getByRole('button', { name: '對方開的條件' }).click();
  await page.getByRole('button', { name: '建議撐下去' }).click();
  await page.getByRole('button', { name: '離席' }).click();
  // 不可逆的動作走定案列：選了先看帳，按定案鈕才送出。
  await page.getByRole('button', { name: /離席，上法庭/ }).click();
  await expect(page.getByText('那就法庭見').filter({ visible: true }).first()).toBeVisible();
  await next(page);

  // 週日下午看守所：伊森想作證。答應他，第三天辯方舉證時他會上證人席。
  const testify = page.getByRole('button', { name: /最難聽的問題，你得先聽過一遍/ });
  await until(page, testify);
  await testify.click();
  await next(page);

  // 第三幕收尾（週日深夜）：選案件理論。四條論點都確認了，選難的那條。
  // 開場頁是字幕卡，一張一張翻到最後，按鈕才變成「選擇案件理論」。
  const pick = page.getByRole('button', { name: '選擇案件理論' });
  await until(page, pick);
  await pick.click();
  // 點卡片只是選中，底部定案列的按鈕才真的選定。
  await page.locator('button.theory-card', { hasText: '另有其人：瑞秋' }).click();
  await page.getByRole('button', { name: '以這個理論開庭' }).click();
  await next(page);

  await next(page); // 第四幕字卡

  // 陪審團遴選：問出偏見、有因迴避、無因迴避，再入席
  await enterCourt(page);
  // 點名單上的人，人物卡（寬螢幕在右邊、手機是底部抽屜）才有那三顆按鈕。
  const prof = page.locator('.prof');
  await page.locator('button.cand').filter({ hasText: '唐娜・麥克雷' }).click();
  await prof.getByRole('button', { name: /^提問/ }).click();
  await expect(page.getByText('他們裁了我')).toBeVisible();
  await prof.getByRole('button', { name: '聲請有因迴避' }).click();
  await expect(page.locator('button.cand.struck').filter({ hasText: '唐娜・麥克雷' })).toHaveCount(
    1,
  );
  await page.keyboard.press('Escape');
  await page.locator('button.cand').filter({ hasText: '華特・班奈特' }).click();
  await prof.getByRole('button', { name: /^無因迴避/ }).click();
  await prof.getByRole('button', { name: /刪掉華特・班奈特/ }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /就用這 12 位/ }).click();
  await expect(page.getByText('陪審長')).toBeVisible();
  await next(page);

  // 開場陳述：許三個承諾，庭上要一個一個兌現。
  await startOpening(page);
  for (const t of [/死了/, /誰傳的/, /只剩下一個人/])
    await page.getByRole('button', { name: t }).click();
  await page.getByRole('button', { name: /許下 3 個承諾/ }).click();
  await next(page, '繼續');

  await enterCourt(page); // 羅根交代異議規則之後，檢方傳第一位證人
  // 上場的是遴選留下的人，不是劇本裡的預設陪審團。
  await expect(page.getByRole('list', { name: '陪審團' }).getByText('華特・班奈特')).toHaveCount(0);

  // 庭審：異議、彈劾三步驟
  await page.getByRole('button', { name: '聽下一個問題' }).click();
  await page.getByRole('button', { name: '不異議' }).click();
  await page.getByRole('button', { name: '聽下一個問題' }).click();
  await page.getByRole('button', { name: '誘導' }).click();
  // 庭上的筆錄收在抽屜裡（手機 v99、桌機全螢幕版型）：字在筆錄上就好，畫面上看的是鏡頭字幕。
  const onRecord = (l: Locator) => expect(l).toBeAttached({ timeout: 25_000 });
  await onRecord(page.locator('.rec-bar').getByText('異議成立'));
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: '聽下一個問題' }).click();
    await page.getByRole('button', { name: '不異議' }).click();
  }
  await page.getByRole('button', { name: '開始交互詰問' }).click();

  // 預審問過「有人傳訊」那一題：鎖定只剩引用預審筆錄的那一句（#563）。
  await expect(page.getByRole('button', { name: /「所有」是指所有/ })).toHaveCount(0);
  await page.getByRole('button', { name: /唸筆錄/ }).click();
  await page.getByRole('button', { name: /智慧手錶會同步手機的通知/ }).click();
  // 談判裡攤牌過的論點，庭上名稱右側標「已洩漏・對方有準備」（v97 設計師裁定）。
  await expect(
    page.locator('.pick', { has: card(page, /出示 論點 A/) }).locator('.pick-status'),
  ).toHaveText('已洩漏（談判）・對方有準備');
  await card(page, /出示 論點 A/).click();
  // 字幕列會重複同一句：在筆錄裡找。
  await onRecord(page.locator('.record').getByText('那則通知……我沒有看過'));
  await finishCross(page);
  await expect(page.getByText('成功彈劾')).toBeVisible();
  await next(page);
  // 羈押室：第一天彈劾了柯瓦斯基，莫羅開的是緩刑，伊森自己拒絕（#741）。
  await until(page, page.getByText(/緩刑五年/).filter({ visible: true }));
  await until(page, page.getByText('我沒有做。').filter({ visible: true }));
  await until(page, page.getByRole('heading', { name: /第二天/ }));
  await next(page); // 第二天字卡

  // 庭審第二天上午：蘇菲。這條線沒走的話，直詰聽完就結束。
  await enterCourt(page);
  for (let i = 0; i < 6; i++) {
    await page.getByRole('button', { name: '聽下一個問題' }).click();
    await page.getByRole('button', { name: '不異議' }).click();
  }
  await page.getByRole('button', { name: '開始交互詰問' }).click();
  await finishCross(page);
  await next(page);

  // 庭審第二天：瑞秋。錄取時定錨過的說法，這裡不必再鎖一次。
  await enterCourt(page);
  for (let i = 0; i < 7; i++) {
    await page.getByRole('button', { name: '聽下一個問題' }).click();
    await page.getByRole('button', { name: '不異議' }).click();
  }
  await page.getByRole('button', { name: '開始交互詰問' }).click();

  // 一次只處理一項證詞，打完會自動換到下一項。
  const claim = page.locator('article.claim');
  await expect(claim).toContainText('十點五十分聽見');
  // 錄取時定錨過的說法，鎖定那一步已經是完成狀態。
  await expect(claim.locator('li.done').first()).toBeVisible();
  await claim.getByRole('button', { name: /智慧手錶會記錄心率/ }).click();
  await card(claim, /出示 論點 B/).click();

  // 出示成立後停在對質那一拍，證人的字幕整句播完再加一拍才換下一項（設計師 i354-confront 裁定 A），手機約 7 秒。
  const settle = { timeout: 25_000 };
  await expect(claim).toContainText('全程在線上會議', settle);
  await claim.getByRole('button', { name: /出席紀錄由系統自動產生/ }).click();
  await card(claim, /出示 論點 C/).click();

  await expect(claim).toContainText('三十一樓還有誰', settle);
  await claim.getByRole('button', { name: /那個時間，三十一樓除了您/ }).click();
  await claim.getByRole('button', { name: /門禁紀錄顯示/ }).click();
  return claim;
}

/** 畫外字幕蓋住整個畫面：一出現就點掉（出字中點一下出完，再點一下前進，多拍就多點幾次）。 */
test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.locator('.vo'), async () => {
    for (let k = 0; k < 12 && (await page.locator('.vo').count()); k++) {
      await page.locator('.vo-hit').click({ force: true });
      await page.waitForTimeout(700);
    }
  });
});

/** 證人準備：點第二張索引卡，再按確認；共用的工時不夠了（#565）就直接傳喚。 */
async function prepare(page: Page) {
  const honest = page.getByRole('radio').nth(1);
  const short = (await honest.getAttribute('aria-disabled')) === 'true';
  await (short ? page.getByRole('radio').first() : honest).click();
  await page.getByRole('button', { name: /就這樣準備|直接傳喚/ }).click();
}

test('第 1 集可以一路從冷開場玩到判決', async ({ page }, info) => {
  // 整集玩完單跑約 62 秒；CI 並行時偶發超過 90 秒（gate 1），這一條單獨放寬。
  // WebKit 冒煙（playwright.webkit.config.ts）在 CI 上整集要 4～5.5 分鐘，跟機器快慢等比例；
  // 慢三成的機器要 6 分鐘多（PR 761 那一輪），留到 9 分鐘。
  test.setTimeout(info.project.name.startsWith('webkit') ? 540_000 : 150_000);
  await playToRachelLast(page);
  // 不出示論點 D：瑞秋不會援引緘默權，照常走到辯方證人和結辯。
  await finishCross(page);
  await next(page);

  await next(page); // 第三天字卡

  // 辯方證人：正常準備，照時間順序問三題，檢方反詰問後收尾。
  await toPrep(page, '艾倫・布魯克斯');
  await prepare(page);
  // 直接詰問的鏡頭在證人席 A（和交互詰問同一套，設計師 #3 12-10），證人的回答上字幕列。
  await expect(
    page.locator('main:is([data-defense], [data-screen="defense"]) .cam-frame'),
  ).toHaveAttribute('data-shot', 'witness', { timeout: 10_000 });
  if (info.project.name === 'chromium') {
    // 手機：版面和交互詰問同一套（#494、設計師 v100 裁定 G5）：鏡頭鋪到底列、陪審刻痕條疊在鏡頭最下緣（#593），整頁深色、一屏放滿。
    const shell = page.locator("main[data-screen='defense']");
    const [cam, jury, done] = await Promise.all([
      shell.locator('.cam-tap').boundingBox(),
      shell.locator('.jurybox').boundingBox(),
      page.getByRole('button', { name: '問完了' }).boundingBox(),
    ]);
    expect(jury!.y + jury!.height).toBeLessThanOrEqual(cam!.y + cam!.height + 1);
    expect(done!.y + done!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
      'dark',
    );
  }
  for (const q of [/死亡時間是週五晚上/, /智慧手錶，您在驗屍/, /心率歸零，代表什麼/]) {
    await page.getByRole('button', { name: q }).click();
  }
  await expect(
    page.locator('main:is([data-defense], [data-screen="defense"]) .cam-sub', {
      hasText: '布魯克斯',
    }),
  ).not.toHaveCount(0);
  await page.getByRole('button', { name: '問完了' }).click();
  await next(page);

  // 其他辯方證人：普莉亞、奧瑪，以及答應過要作證的伊森。
  for (const [who, qs] of [
    ['普莉亞・奈爾', [/心率紀錄，可信嗎/, /有沒有地方留下紀錄/, /從哪裡發出、又是從哪裡收回/]],
    ['奧瑪・哈桑', [/在哪裡載到被告/, /他要去做什麼/, /他一路上在做什麼/]],
    ['伊森・蕭', [/你收到了什麼/, /看到了什麼/]],
  ] as const) {
    await toPrep(page, who);
    await prepare(page);
    for (const q of qs) await page.getByRole('button', { name: q }).click();
    await doneAsking(page);
    await next(page);
  }

  // 結辯：挑三個論點排順序、選基調，然後是三輪評議與判決。
  await startClosing(page);
  await card(page, /論點 A/)
    .first()
    .click();
  await card(page, /論點 D/)
    .first()
    .click();
  await card(page, /論點 B/)
    .first()
    .click();
  // 已挑的順序列在下面，最後一個講的會標出近因效應。
  await expect(page.locator('ol.picked')).toContainText('3. 論點 B');
  await page.getByRole('button', { name: '訴求基調' }).click();
  await card(page, /程序正義/).click();
  await page.getByRole('button', { name: '開始結辯' }).click();
  // 判決先走四拍（裁決書、黑條、字卡、窗光），結論帶這時還不出現；按 Esc 跳到宣判。
  await expect(page.getByRole('button', { name: '略過' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /無罪|有罪|無法達成裁決/ })).toBeHidden();
  await page.keyboard.press('Escape');
  await throughVerdict(page);
  await expect(page.getByText('第 1 輪', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /無罪|有罪|無法達成裁決/ })).toBeVisible();
});

test('瑞秋援引緘默權後，檢方撤回起訴，直接進尾聲（E1）', async ({ page }, info) => {
  // 跟整集那一條一樣從冷開場玩起；出示成立的對質停格撐到字幕播完後，每一次多約 5 秒，90 秒不夠。
  test.setTimeout(info.project.name.startsWith('webkit') ? 360_000 : 150_000);
  const claim = await playToRachelLast(page);
  await card(claim, /出示 論點 D/).click();
  await expect(page.getByText('自證己罪').filter({ visible: true }).first()).toBeVisible({
    timeout: 25_000,
  });
  // 桌機：這句話由放大的鏡頭和字幕說，中欄不再抄一份筆錄；說明卡等她說完才出現（評測 95829a6 第 7 項）。
  if (info.project.name === 'desktop') {
    const card = page.locator('.panel.adjourn');
    await expect(card).toBeHidden();
    await expect(card.locator('.record')).toHaveCount(0);
    await expect(card).toBeVisible({ timeout: 20_000 });
  }
  // 最後一句落地後先停在筆錄上，再主詰問演完才進休庭頁。
  await toRecess(page);
  await next(page);
  // 撤回起訴在法庭上由莫羅和法官開口（#742）。
  await until(page, page.getByText('我們起訴錯了人。').filter({ visible: true }));
  // 走廊這場有底圖（#447）：台詞在字幕卡上，筆錄裡另有一份藏著的，只等看得見的那一份。
  await until(page, page.getByText('下次，早點打給我。').filter({ visible: true }));
  // 沒走蘿莎的停車場線，不知道潔德是誰：信封不能交給她。
  const keep = page.getByRole('button', { name: /自己保留/ });
  await until(page, keep);
  await expect(page.getByRole('button', { name: /交給記者潔德/ })).toHaveCount(0);
  await keep.click();
  await until(page, page.getByText('第 1 集到此結束。'));
});
