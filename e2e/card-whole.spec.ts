/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';
import { deskState, resume, seed } from './seed';
import { fontsReady } from './fonts';

/**
 * 證據板小卡上的字是完整的一句（v103 第二道關卡第 8 點：「沃斯死在伊森進門之前」只剩「沃斯死在伊森進門」，意思反了）。
 * 每一集每張卡、每個論點都擺上板子看一次：手機牌架的卡名、桌機邊緣卡的卡名和內文。
 */
type Desk = {
  type: string;
  id: string;
  cards: { id: string; name: string; short?: string; held?: boolean }[];
  questions: {
    id: string;
    unlock?: string[];
    argument: { id: string; name: string; short?: string };
  }[];
};
const desks = (['ep1', 'ep2'] as const).flatMap((episode) => {
  const { scenes } = parse(readFileSync(`src/content/${episode}.yaml`, 'utf8')) as {
    scenes: Desk[];
  };
  return scenes.flatMap((s, scene) => (s.type === 'desk' ? [{ episode, scene, s }] : []));
});

async function open(
  page: Page,
  { episode, scene, s }: (typeof desks)[number],
  cards: string[],
  confirmed: string[],
  lang: string,
) {
  await page.goto('/');
  await seed(
    page,
    {
      episode,
      scene,
      cards,
      scenes: { [s.id]: deskState({ confirmed, link: { cards: [], relation: null } }) },
    },
    { lang, items: { 'rd.dev.intro': '0' } },
  );
  await page.reload();
  await resume(page);
  const beat = page.locator('.place-beat');
  await page.waitForTimeout(400);
  if (await beat.count()) await beat.click();
  await page
    .getByRole('button', { name: /^(證據板|Board)/ })
    .first()
    .click();
  await page.locator('.q-item:not(.timeline-entry)').first().click();
  await expect(page.locator('.cork')).toBeVisible();
  await fontsReady(page);
  await page.waitForTimeout(500);
}

/** 只比字：空白、直彎引號、句尾標點不算。 */
const bare = (v: string) => v.replace(/[\s\u2060'"‘’“”]+/g, '').replace(/[，,、：:。.]+$/, '');
const upper = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
/** 每個卡名可以怎麼寫：全名、冒號後面那段、短名（可以帶「論點 C：」）。 */
function forms({ episode, s }: (typeof desks)[number], lang: string) {
  const dict = parse(readFileSync(`src/content/en/${episode}.yaml`, 'utf8')) as Record<
    string,
    string
  >;
  const t = (v: string) => (lang === 'en' ? (dict[v] ?? v) : v);
  return new Map(
    [...s.cards, ...s.questions.map((q) => q.argument)].map((c) => {
      const name = t(c.name);
      const at = name.search(/[:：]/);
      const ok = [name, upper(name.slice(at + 1).trim())];
      if (c.short) ok.push(t(c.short), name.slice(0, at + 1) + t(c.short));
      // 手機格子窄：論點可以只留字母（「B: …」；Issue 750）。
      const letter = /^\S+ ([A-Z][：:])/.exec(name)?.[1];
      if (letter)
        ok.push(
          letter + upper(name.slice(at + 1).trim()),
          ...(c.short ? [letter + t(c.short)] : []),
        );
      return [bare(name), ok.map(bare)];
    }),
  );
}

/** 這一頁上的小卡：全名、畫出來的字、是不是完整的一句、有沒有被框切到。 */
const read = (page: Page, sel: string) =>
  page.locator(sel).evaluateAll((els) =>
    els.map((el) => {
      const b = el.querySelector<HTMLElement>('b')!;
      const body = el.querySelector<HTMLElement>(':scope > span:is(.cork-doc-text, .cork-hand)');
      const clipped = (e: HTMLElement | null) =>
        // 行內元素的 clientHeight 是 0，沒有自己的框可切。
        !!e && e.clientHeight > 0 && e.scrollHeight > e.clientHeight + 2;
      // 桌機的邊緣卡沒有逐行量字：每一段連續的字都不比內距以內的寬（Issue 751：斷行的詞組比卡寬，右邊被切掉）。
      // 卡最多歪 2 度，外框多算不到 3px。行首不放句尾標點。
      const cs = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 3;
      const wide: string[] = [];
      if (!el.classList.contains('rack')) {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const box = el.getBoundingClientRect();
        const start = box.left + parseFloat(cs.paddingLeft) + 5;
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          // 出處小字的句尾全形括號右半邊是空白：行尾放不下時瀏覽器擠掉它，量出來的寬有的版本算、有的不算（半個字）。
          const blank =
            !b.contains(t) && !body?.contains(t) && /[）」』]$/.test(t.textContent!) ? 6 : 0;
          const r = document.createRange();
          r.selectNodeContents(t);
          for (const q of r.getClientRects())
            if (q.width > room + blank || q.right > box.right - 4)
              wide.push(
                `${t.textContent!}（字 ${q.width.toFixed(1)}，可放 ${room}，右緣 ${q.right.toFixed(1)}／${box.right.toFixed(1)}）`,
              );
          for (const m of t.textContent!.matchAll(/[，。、；：！？）」』》〉,.;:!?]/g)) {
            r.setStart(t, m.index);
            r.setEnd(t, m.index + 1);
            const q = r.getBoundingClientRect();
            if (q.width && q.left < start) wide.push(`行首「${m[0]}」：${t.textContent!}`);
          }
        }
        if (el.scrollWidth > el.clientWidth + 1) wide.push('卡');
        if (body && body.offsetHeight && body.scrollWidth > body.clientWidth + 1) wide.push('內文');
      }
      return {
        wide,
        name: b.dataset.name ?? b.textContent!,
        shown: b.textContent!,
        whole: b.dataset.whole !== 'false' && !clipped(b) && !clipped(el as HTMLElement),
        body: !clipped(body),
      };
    }),
  );

/** 桌機支援的寬度：板子比例不同，卡寬和字級跟著變。 */
const SIZES = [
  [1366, 768],
  [1440, 900],
  [1530, 860],
  [1920, 1080],
] as const;

for (const d of desks)
  for (const lang of ['zh-TW', 'en'])
    test(`小卡的字完整：${d.episode} ${d.s.id}（${lang}）`, async ({ page }, info) => {
      test.slow();
      const phone = info.project.name !== 'desktop';
      await page.setViewportSize(
        phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      );
      const ids = d.s.cards.map((c) => c.id);
      const all = d.s.questions.map((q) => q.id);
      const seen = new Set<string>();
      const bad: string[] = [];
      let at = '';
      const names = forms(d, lang);
      const check = async (sel: string) => {
        const now: string[] = [];
        for (const c of await read(page, sel)) {
          seen.add(c.name);
          // 桌機沒有 data-name：畫的是短名時，從寫法反查。
          const ok =
            names.get(bare(c.name)) ?? [...names.values()].find((v) => v.includes(bare(c.name)));
          if (!ok?.includes(bare(c.shown)) || !c.whole || !c.body)
            now.push(`${at}${c.name} → ${c.shown}${c.body ? '' : '（內文被切）'}`);
          if (c.wide.length) now.push(`${at}${c.name} 超出卡寬：${c.wide.join(' ｜ ')}`);
        }
        return now;
      };
      if (phone) {
        await open(page, d, ids, all, lang);
        // 窄手機改兩欄三列（Issue 764）：每種寬度每一頁都看。
        for (const width of [390, 360, 320]) {
          await page.setViewportSize({ width, height: 844 });
          await page.waitForTimeout(400);
          at = `${width}：`;
          const dots = page.locator('.cork-dots button');
          for (let k = 0; k < Math.max(1, await dots.count()); k++) {
            if (await dots.count()) await dots.nth(k).click();
            await page.waitForTimeout(150);
            bad.push(...(await check('.cork-rack:not(.marks) .cork-card')));
          }
        }
        expect(seen.size, '每張卡都看過').toBeGreaterThanOrEqual(ids.length);
      } else {
        // 大板邊緣一次只放六張：論點、卡片各分批擺。
        const held = d.s.cards.filter((c) => c.held).length;
        // 第一個疑問要先查到線索才出現的場次，每一批都帶著那幾張。
        const key = d.s.questions.map((q) => q.unlock ?? []).sort((a, b) => a.length - b.length)[0];
        const step = Math.max(1, 6 - held - key.length);
        const sweep = async () => {
          for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(300);
            at = `${width}：`;
            expect(await page.locator('.cork-card:not(.rack)').count(), at).toBeGreaterThan(0);
            // 改視窗大小以後，字級和卡寬分兩步跟上；機器慢時會量到中間那一刻。玩家看到的是停下來的版面：最多等 3 秒。
            let now = await check('.cork-card:not(.rack)');
            for (let k = 0; now.length && k < 6; k++) {
              await page.waitForTimeout(500);
              now = await check('.cork-card:not(.rack)');
            }
            bad.push(...now);
          }
        };
        for (let i = 0; i < ids.length; i += step) {
          await open(page, d, [...new Set([...key, ...ids.slice(i, i + step)])], [], lang);
          await sweep();
        }
        for (let i = 0; i < all.length; i += step) {
          await open(page, d, key, all.slice(i, i + step), lang);
          await sweep();
        }
        expect(seen.size, '每張卡都看過').toBeGreaterThanOrEqual(ids.length);
      }
      if (process.env.DUMP) console.log([...new Set(bad)].join('\n'), seen.size);
      else expect([...new Set(bad)]).toEqual([]);
    });
