import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { install, reset, translate } from '../i18n';
import { curly } from '../i18n/curly';
import { lineBreaks, sentencesOf } from './court/subtitleSplit';
import { quoteOk, subCards } from './subCards';

/**
 * 底圖上的字幕（設計師 #296）：一張卡一個句子，任何字級（100／125／150%）、桌機和手機的卡寬都不超過兩行。
 * 規則在這裡擋住，不靠有人逐場去看。e2e（scene-plate.spec.ts）再用真的瀏覽器量一次。
 */
type Node = Record<string, unknown>;
type L = { who?: string; text: string; mark?: unknown; thought?: boolean; voice?: string };

const { plates } = JSON.parse(
  readFileSync(new URL('./plates/plates.json', import.meta.url), 'utf8'),
) as { plates: { scene: string }[] };
const scenes: Record<string, Node[]> = Object.fromEntries(
  ['ep1', 'ep2'].map((ep) => [
    ep,
    (
      parse(readFileSync(new URL(`../content/${ep}.yaml`, import.meta.url), 'utf8')) as {
        scenes: Node[];
      }
    ).scenes,
  ]),
);
const dir = new URL('../content/en/', import.meta.url);
const en: Record<string, string> = Object.assign(
  {},
  ...readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => parse(readFileSync(new URL(f, dir), 'utf8')) ?? {}),
);

/** 有底圖的場景裡會進字幕卡的台詞：選項的回應也算（玩家選了之後會看到）。 */
function lines(scene: Node): L[] {
  const out: L[] = [...((scene.intro as L[] | undefined) ?? [])];
  for (const s of (scene.steps as Node[] | undefined) ?? []) {
    // 手機戲（冷開場）：只有帶底圖的那幾格（caption＋rig）是字幕卡，其他是手機畫面。
    if (scene.type === 'phone') {
      if (s.do === 'caption' && s.rig) out.push({ who: '旁白', text: s.text as string });
      continue;
    }
    if (s.do === 'say') out.push(s as unknown as L);
    if (s.do === 'choose')
      for (const o of s.options as { text: string; then: L[] }[]) {
        out.push({ who: '盧卡斯', text: o.text }, ...o.then);
      }
  }
  return out.filter((l) => l.text && !l.mark && !l.thought && l.voice !== 'off');
}

const oneWord = (x: string) =>
  /\p{Script=Han}/u.test(x)
    ? [...x.replace(/[\s。！？.!?」』"”’)）…—]/gu, '')].length < 3
    : x.split(/\s+/).length < 2;

// 桌機卡內寬 728px、20px 字；手機最窄 360px 的卡內寬 296px、17px 字（字級乘設定的 1／1.25／1.5）。
const WIDTHS = [
  { name: '桌機', inner: 728, px: 20 },
  { name: '手機', inner: 296, px: 17 },
];
const SCALES = [1, 1.25, 1.5];

describe('字幕卡（有底圖的場景）', () => {
  afterAll(reset);
  reset();
  install(en);

  const keys = [...new Set(plates.map((p) => p.scene))];
  for (const key of keys) {
    const [ep, id] = key.split(':');
    const scene = scenes[ep].find((s) => s.id === id) as Node;
    for (const lang of ['zh', 'en'] as const) {
      for (const w of WIDTHS)
        for (const k of SCALES) {
          it(`${key}・${lang}・${w.name} ${k * 100}%：一句一張、不超過兩行、拼回原文`, () => {
            const em = Math.floor((w.inner / (w.px * k)) * (lang === 'zh' ? 0.95 : 1));
            for (const l of lines(scene)) {
              const text = lang === 'zh' ? l.text : curly(translate(l.text, id));
              const cards = subCards(text, em);
              expect(cards.length).toBeGreaterThan(0);
              expect(cards.map((c) => c.text).join(lang === 'zh' ? '' : ' ')).toBe(text);
              for (const c of cards) {
                expect((c.lines ?? lineBreaks(c.text, em)).length, c.text).toBeLessThanOrEqual(2);
                // 一張只放一個句子；例外只有「一個字的句子」併進旁邊那句。
                const inCard = sentencesOf(c.text).filter(Boolean);
                expect(inCard.filter((x) => !oneWord(x)).length, c.text).toBeLessThanOrEqual(1);
              }
            }
          });
        }
    }
  }

  it('英文每一行都不比框寬（切分器收尾的放寬不能漏到字幕框）', () => {
    // 用每字 0.5em 的假字型量；框寬 16em：「courtroom leads to the holding cells.」放不下一行。
    const measure = (t: string) => t.length * 0.5;
    const s = 'The side door of the sentencing courtroom leads to the holding cells.';
    const cards = subCards(s, 16, measure);
    expect(cards.map((c) => c.text).join(' ')).toBe(s);
    for (const c of cards) {
      for (const l of c.lines ?? [c.text]) expect(measure(l), l).toBeLessThanOrEqual(16);
      expect(c.text.split(' ').length, c.text).toBeGreaterThan(1);
    }
  });

  it('旁白兩句拆成兩張（量刑庭的側門）', () => {
    const cards = subCards('量刑庭的側門通往羈押室。法警在門口停了一下，讓伊森回頭。', 34);
    expect(cards.map((c) => c.text)).toEqual([
      '量刑庭的側門通往羈押室。',
      '法警在門口停了一下，讓伊森回頭。',
    ]);
    const e = subCards(
      'The side door of the sentencing courtroom leads to the holding room. The bailiff paused in the doorway so Ethan could look back.',
      34,
    );
    expect(e.length).toBe(2);
  });

  it('一個字的句子不單獨一張', () => {
    expect(subCards('是。我沒有看到他走進去。', 34).map((c) => c.text)).toEqual([
      '是。我沒有看到他走進去。',
    ]);
    expect(subCards('No. I never saw him go in.', 34).length).toBe(1);
  });

  it('長句不截斷：在逗號切子句，再放不下才在詞界斷', () => {
    const s =
      '當晚十點四十七分我在三十一樓的影印室，聽見隔壁傳來重物倒地的聲音，但是我以為只是有人在搬東西，所以沒有出去看。';
    const cards = subCards(s, 12);
    expect(cards.length).toBeGreaterThan(1);
    expect(cards.map((c) => c.text).join('')).toBe(s);
    for (const c of cards) expect(lineBreaks(c.text, 12).length).toBeLessThanOrEqual(2);
  });

  it('中文一張兩行：在最靠中間的逗號後面換行', () => {
    const cards = subCards('法警在門口停了一下，讓伊森回頭。', 14);
    expect(cards.length).toBe(1);
    expect(cards[0].lines).toEqual(['法警在門口停了一下，', '讓伊森回頭。']);
    // 放得進一行就不硬換。
    expect(subCards('法警在門口停了一下，讓伊森回頭。', 34)[0].lines).toBeUndefined();
  });

  it('中文沒有逗號能換成兩行：在逗號分張；沒有逗號在詞與詞之間換行，不交給瀏覽器（體驗評測 v93：「沾了／血」）', () => {
    const cards = subCards('他站起來的時候，袖口沾了血，手裡多了一座水晶獎盃。', 13);
    expect(cards.map((c) => c.lines ?? [c.text])).toEqual([
      ['他站起來的時候，', '袖口沾了血，'],
      ['手裡多了一座水晶獎盃。'],
    ]);
    // 只有一個逗號、前半一行放不下：前半在詞與詞之間換行，最勻的那一處。
    const w = subCards('伊森跪下去摸他的脖子，摸不到脈搏。', 9);
    expect(w.map((c) => c.lines ?? [c.text])).toEqual([
      ['伊森跪下去', '摸他的脖子，'],
      ['摸不到脈搏。'],
    ]);
    // 方位詞不放行首（「沃斯倒在辦公桌／旁的地毯上」），虛詞不放行尾（「沃斯倒在／辦公桌旁」，第二道關卡 e771fcf 第 3 項）。
    expect(subCards('沃斯倒在辦公桌旁的地毯上。', 11)[0].lines).toEqual([
      '沃斯',
      '倒在辦公桌旁的地毯上。',
    ]);
    // 「的」不放行尾（「手上的／論點」，第 4 項）；代名詞也不放行尾（「靠你／手上的」）。
    expect(subCards('故事要靠你手上的論點撐起來。', 11)[0].lines).toEqual([
      '故事要靠',
      '你手上的論點撐起來。',
    ]);
    // 數量詞不放行尾：「你要告訴陪審團一個／故事」換成「你要告訴陪審團／一個故事，一個就好。」
    expect(subCards('你要告訴陪審團一個故事，一個就好。', 11)[0].lines).toEqual([
      '你要告訴陪審團',
      '一個故事，一個就好。',
    ]);
  });

  it('中文整句在詞與詞之間排得成兩行就一張，不先在逗號拆成兩張（第二道關卡 e771fcf 第 4 項：卡數 5→7）', () => {
    expect(
      subCards('中途改口，陪審團只會記得你改過口。', 10).map((c) => c.lines ?? [c.text]),
    ).toEqual([['中途改口，陪審團', '只會記得你改過口。']]);
    // 排不成兩行（沒有好位置）才在逗號拆張。
    expect(
      subCards('你要告訴陪審團一個故事，一個就好。', 9).map((c) => c.lines ?? [c.text]),
    ).toEqual([['你要告訴陪審團', '一個故事，'], ['一個就好。']]);
  });

  it('「著」後面緊接開引號才不算虛詞收尾（設計師 #473：正例、反例）', () => {
    expect(quoteOk('接待櫃台後的銅牌寫著', '「惠特洛克・海爾」。')).toBe(true);
    expect(quoteOk('封面上印著', '『機密』兩個字。')).toBe(true);
    // 「著」後面不是引號：照樣擋
    expect(quoteOk('他手裡拿著', '一份文件。')).toBe(false);
    // 其他虛詞後面接引號：不比照
    expect(quoteOk('銅牌上寫的', '「海爾」比較新。')).toBe(false);
    // 引號不是緊接著（中間隔了字）：不算
    expect(quoteOk('他看著', '我說「好」。')).toBe(false);
    // 實際排版：「寫著」那句在最窄的框排成兩行時，換行點在引號前
    expect(
      subCards('接待櫃台後的銅牌寫著「惠特洛克・海爾」。', 11).map((c) => c.lines ?? [c.text]),
    ).toEqual([['接待櫃台後的銅牌寫著', '「惠特洛克・海爾」。']]);
    // 反例：「著」後面不是引號時，不選「著」收尾的換行點
    for (const c of subCards('他站在門口一直看著窗外那盞路燈慢慢熄掉。', 11))
      for (const l of (c.lines ?? [c.text]).slice(0, -1)) expect(l, c.text).not.toMatch(/著$/u);
  });

  it('句尾短詞不黏成一個單位：「行事曆／交給我」可以換行，不在「的」後面換（#447 第一集尾聲，#525）', () => {
    for (const em of [9, 11])
      expect(subCards('是在把沃斯的行事曆交給我。', em).map((c) => c.lines ?? [c.text])).toEqual([
        ['是在把沃斯的行事曆', '交給我。'],
      ]);
  });

  it('字幕卡的中文每一行：行尾不是虛詞、行首不是方位詞或助詞（所有有底圖的場景、兩種寬度、三種字級）', () => {
    const END = /[的之與和及或在於對把被為從到以而並是了著過沒不又也都就還再很我你他她它]$/u;
    // 「過失」是詞（量刑庭：「法官接受認罪協商：／過失致死」），不是助詞「過」
    const START = /^(?!過失)[旁上下裡內外中的了著過，。、；：！？]/u;
    const bad: string[] = [];
    for (const key of [...new Set(plates.map((p) => p.scene))]) {
      const [ep, id] = key.split(':');
      const scene = scenes[ep].find((s) => s.id === id) as Node;
      for (const l of lines(scene))
        for (const w of [...WIDTHS, { name: '320', inner: 266, px: 17 }])
          for (const k of SCALES) {
            const em = Math.floor((w.inner / (w.px * k)) * 0.95);
            for (const c of subCards(l.text, em)) {
              const ls = c.lines ?? [c.text];
              ls.slice(0, -1).forEach((x, i) => {
                // 「著」後面緊接開引號：在引號前換行可以（subCards.ts quoteOk，設計師 #473）
                if ((END.test(x) && !quoteOk(x, ls[i + 1])) || START.test(ls[i + 1]))
                  bad.push(`${em}：${ls.join('／')}`);
              });
            }
          }
    }
    expect(bad).toEqual([]);
  });

  it('沒標斷點的英文句：片語規則、每行不比框寬、接續卡至少三個字', () => {
    const measure = (t: string) => t.length * 0.46;
    const s = 'The witness will say that nobody else was anywhere near the room that night.';
    const cards = subCards(s, 14, measure);
    expect(cards.map((c) => c.text).join(' ')).toBe(s);
    expect(cards.length).toBeGreaterThan(1);
    cards.forEach((c, i) => {
      for (const l of c.lines ?? [c.text]) expect(measure(l), l).toBeLessThanOrEqual(14);
      for (const l of c.lines ?? [])
        expect(l, '不在冠詞、介系詞後面換行').not.toMatch(/\b(the|of|that)$/);
      if (i > 0) expect(c.text.split(' ').length).toBeGreaterThanOrEqual(3);
    });
  });
});

/** 結辯演出的台詞（#490）：基調開場句與收尾句、論點講稿、對方反駁、法官退庭句；scope 是台詞所在的場景。 */
function closingLines(ep: string): { scope: string; text: string }[] {
  const out: { scope: string; text: string }[] = [];
  for (const s of scenes[ep]) {
    if (s.type === 'closing') {
      for (const t of s.tones as { text: string; close?: string }[]) {
        out.push({ scope: s.id as string, text: t.text });
        if (t.close) out.push({ scope: s.id as string, text: t.close });
      }
      for (const l of (s.adjourn as L[] | undefined) ?? [])
        out.push({ scope: s.id as string, text: l.text });
    }
    const qs = Array.isArray(s.questions)
      ? (s.questions as { argument?: { closing?: string; rebut?: L } }[])
      : [];
    for (const q of qs) {
      if (q.argument?.closing) out.push({ scope: s.id as string, text: q.argument.closing });
      if (q.argument?.rebut) out.push({ scope: s.id as string, text: q.argument.rebut.text });
    }
  }
  return out;
}

describe('字幕卡（結辯演出，設計師 #490 審查）', () => {
  beforeAll(() => {
    reset();
    install(en);
  });
  afterAll(reset);
  for (const ep of ['ep1', 'ep2'])
    for (const lang of ['zh', 'en'] as const)
      for (const w of WIDTHS)
        for (const k of SCALES)
          it(`${ep}・${lang}・${w.name} ${k * 100}%：結辯每張卡不超過兩行、拼回原文`, () => {
            const em = Math.floor((w.inner / (w.px * k)) * (lang === 'zh' ? 0.95 : 1));
            const all = closingLines(ep);
            expect(all.length).toBeGreaterThan(5);
            for (const l of all) {
              const text = lang === 'zh' ? l.text : translate(l.text, l.scope);
              const cards = subCards(text, em);
              const squash = (x: string) => x.replace(/\s+/g, '');
              expect(squash(cards.map((c) => c.text).join(''))).toBe(squash(text));
              for (const c of cards)
                expect((c.lines ?? lineBreaks(c.text, em)).length, c.text).toBeLessThanOrEqual(2);
            }
          });
});

it('兩個短句一行放得下就不換行（會見伊森「Ethan. Breathe.」，設計師）', () => {
  const cards = subCards("Ethan. Breathe. I'm not going anywhere.", 30);
  expect(cards.map((c) => [c.text, c.lines])).toEqual([
    ['Ethan. Breathe.', undefined],
    ["I'm not going anywhere.", undefined],
  ]);
});

describe('連著兩個短句併一張（Issue 790，設計師 v106 字幕規則 A）', () => {
  const pair = (s: string, em = 34) =>
    subCards(s, em, undefined, 2, undefined, true).map((c) => c.lines ?? [c.text]);
  it('兩個短句一張、一句一行；沒開就照舊一句一張', () => {
    const s = '決定你要對誰說話。十二個人不是同一種人。';
    expect(pair(s)).toEqual([['決定你要對誰說話。', '十二個人不是同一種人。']]);
    expect(subCards(s, 34)).toHaveLength(2);
    expect(pair('You can go. Go home, Ethan.', 40)).toEqual([['You can go.', 'Go home, Ethan.']]);
  });
  it('問句、驚嘆句、停頓、劇本標的「｜」、長句、放不進一行的都不併', () => {
    for (const s of [
      '你聽見了嗎？那是幾點。',
      '別說了！這支電話有錄音。',
      '等一下……讓我想想。我不確定。',
      '我沒有說謊。｜我只說她說了謊。',
      '沃斯的手錶死後還戴在他的左手腕上。沒有人看過。',
    ])
      expect(pair(s).length, s).toBeGreaterThan(1);
    expect(pair('決定你要對誰說話。十二個人不是同一種人。', 9).length).toBeGreaterThan(1);
  });
  it('一張最多兩句；第二句明顯短、又能跟第三句，就讓第一句自己一張', () => {
    expect(pair('他們會說我跑了兩天。我想上去講。我想自己講。')).toEqual([
      ['他們會說我跑了兩天。'],
      ['我想上去講。', '我想自己講。'],
    ]);
  });
  it('英文兩行長短差太多不併', () => {
    expect(pair("Pier Nine. I wasn't the only one who signed.", 60)).toHaveLength(2);
  });
});
