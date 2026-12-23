import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { check } from '../../engine/props/check';
import { curly, straight } from '../../i18n/curly';
import { judgeCards, lineBreaks, sentencesOf, splitCards, type Card } from '../court/subtitleSplit';
import { glueNames, NB } from '../enNames';
import { fitLineUnits, innerUnits, nameUnits, proseUnits } from '../lineUnits';
import { layout, ROWS_PER_PAGE, textWidth, wrap, type RecordEntry } from '../record';
import { subCards, unitsOf } from '../subCards';
import { anyEn, anyZh, EN, ink, JUDGE_LINES, words, ZH } from './corpus';

/**
 * 排字的性質。修過的 bug 大多是同三件事：字不見或重複、標點落在不該在的地方、超過行數或行寬。
 * 「證明」＝兩集全部台詞 × 列出的寬度，一句不漏；劇本改了就重新證一次。「抽樣」＝隨機拼的句子，沒找到反例而已。
 */
const EMS = [8, 10, 12, 14, 17, 20, 24, 30, 36];
const BAD_START = /^[，。、；：！？）」』，,.;:!?)]/;
const SPLITTERS: Record<string, (s: string, em: number) => Card[]> = {
  '法庭字幕 splitCards': (s, em) => splitCards(s, em),
  '法官字幕 judgeCards': (s, em) => judgeCards(s, em, null),
  '底圖字幕 subCards': (s, em) => subCards(s, em),
};
const isZh = (s: string) => /\p{Script=Han}/u.test(s);

/** 斷點落在原句的小數中間（「2.｜4 倍」）。原句那裡有空白的（「21:55. 22:31」）不算。 */
const cutsNumber = (s: string, a: string, b = '') =>
  /\d\.$/.test(a) && /^\d/.test(b) && s.includes(a.slice(-2) + b[0]);

/** 一句分成的卡有什麼毛病；沒有就回空字串。 */
function flaw(s: string, cards: Card[]): string {
  const glue = isZh(s) ? '' : ' ';
  const norm = isZh(s) ? ink : words;
  if (norm(cards.map((c) => c.text).join(glue)) !== norm(s)) return '字不一樣';
  for (const c of cards) {
    const lines = c.lines ?? [c.text];
    if (lines.length > 2) return '超過兩行';
    if (norm(lines.join(glue)) !== norm(c.text)) return '行和卡的字不一樣';
    if (lines.some((l) => !ink(l))) return '空的行';
    if (cards.length + lines.length > 2 && lines.some((l) => BAD_START.test(l))) return '標點開頭';
    if (lines.some((l, i) => cutsNumber(s, l, lines[i + 1]))) return '拆開小數';
  }
  if (cards.some((c, i) => cutsNumber(s, c.text, cards[i + 1]?.text))) return '拆開小數';
  return '';
}

describe('字幕分張（#257、#283、#290、#296、#322、#324、#590、#595）', () => {
  for (const [name, split] of Object.entries(SPLITTERS)) {
    it(`證明：${name} 不掉字、沒有空的卡或行、最多兩行、不以標點開頭、不拆小數`, () => {
      const bad: { s: string; em: number; why: string }[] = [];
      const said = name.includes('法官') ? JUDGE_LINES : [...ZH, ...EN];
      for (const s of said)
        for (const em of EMS) {
          const why = flaw(s, split(s, em));
          if (why) bad.push({ s, em, why });
        }
      expect(bad.slice(0, 5)).toEqual([]);
    }, 30_000);
    it(`抽樣：${name} 對隨機句子也一樣`, () =>
      check(
        fc.property(fc.oneof(anyZh, anyEn), fc.integer({ min: 8, max: 40 }), (s, em) => {
          expect(flaw(s, split(s, em))).toBe('');
        }),
      ));
  }

  it('證明：分句、併短句、斷行都不掉字', () => {
    for (const s of [...ZH, ...EN]) {
      expect(ink(sentencesOf(s).join(''))).toBe(ink(s));
      expect(ink(unitsOf(s).join(''))).toBe(ink(s));
    }
    for (const s of [...ZH, ...EN])
      for (const em of EMS) expect(ink(lineBreaks(s, em).join(''))).toBe(ink(s));
  });
});

describe('不換行的單位（#233、#305、#309、#324–#333、#455）', () => {
  const CUTS: Record<string, (s: string) => string[]> = {
    proseUnits: (s) => proseUnits(s),
    fitLineUnits: (s) => fitLineUnits(s),
    innerUnits,
    nameUnits: (s) => nameUnits(s).map((u) => u.w + u.p),
  };
  for (const [name, cut] of Object.entries(CUTS)) {
    it(`證明：${name} 切開再接起來就是原句`, () => {
      expect(ZH.find((s) => cut(s).join('') !== s)).toBeUndefined();
    });
    it(`證明：${name} 沒有單位以收尾標點開頭、以開括號結尾`, () => {
      expect(
        ZH.find((s) =>
          cut(s).some((u, i, all) => {
            const opens = i > 0 && BAD_START.test(u);
            return opens || (i < all.length - 1 && /[（「『〔《〈([]$/.test(u));
          }),
        ),
      ).toBeUndefined();
    });
    it(`抽樣：${name} 對隨機句子也不掉字`, () =>
      check(
        fc.property(anyZh, (s) => {
          expect(cut(s).join('')).toBe(s);
        }),
      ));
  }
});

describe('筆錄（#220、#225、#244、#247、#449）', () => {
  const kinds = ['q', 'a', 'say', 'note'] as const;
  it('證明：一行不超過行寬，標點最多懸出一個字；不以標點開頭；不掉字', () => {
    for (const [corpus, zh, em] of [
      [ZH, true, 24],
      [EN, false, 26.4],
    ] as const)
      for (const s of corpus)
        for (const reserve of [0, 4]) {
          const rows = wrap(s, em, em - 4.4, zh, reserve);
          expect(ink(rows.join(''))).toBe(ink(s));
          rows.forEach((r, i) => {
            expect(textWidth(r, zh), s).toBeLessThanOrEqual((i ? em : em - 4.4) + 1 + 1e-6);
            if (i) expect(BAD_START.test(r), `${s} → ${r}`).toBe(false);
          });
        }
  });
  it('抽樣：頁行號連續；兩種語言同一頁同一行；放得進一頁的話不跨頁', () => {
    const entry = fc.record({
      kind: fc.constantFrom(...kinds),
      zh: fc.oneof(fc.constantFrom(...ZH), anyZh),
      en: fc.oneof(fc.constantFrom(...EN), anyEn),
      ruling: fc.constantFrom(undefined, '成立' as const, '駁回' as const),
    });
    return check(
      fc.property(fc.array(entry, { maxLength: 30 }), (es) => {
        const tag = { q: ['問', 'Q.'], a: ['答', 'A.'], say: ['法官：', 'JUDGE:'], note: ['', ''] };
        const side = (k: 0 | 1): RecordEntry[] =>
          es.map((e) => ({
            kind: e.kind,
            tag: tag[e.kind][k],
            text: k ? e.en : e.zh,
            ruling: e.ruling,
            twin: { tag: tag[e.kind][1 - k], text: k ? e.zh : e.en },
          }));
        const stampZh = () => 3;
        const stampEn = () => 6;
        const zh = layout(side(0), 24, true, stampZh, { measure: 26.4, zh: false, stamp: stampEn });
        const en = layout(side(1), 26.4, false, stampEn, { measure: 24, zh: true, stamp: stampZh });
        const at = (rows: typeof zh) => rows.map((r) => [r.page, r.line, r.entry, r.first]);
        expect(at(zh)).toEqual(at(en));
        zh.forEach((r, i) => {
          expect(r.index).toBe(i);
          expect((r.page - 1) * ROWS_PER_PAGE + r.line - 1).toBe(i);
        });
        es.forEach((_, k) => {
          const inked = zh.filter((r, i) => r.entry === k && (r.text || en[i].text));
          if (inked.length <= ROWS_PER_PAGE)
            expect(new Set(inked.map((r) => r.page)).size).toBeLessThanOrEqual(1);
          expect(ink(inked.map((r) => r.text).join(''))).toBe(ink(es[k].zh));
        });
      }),
      150,
    );
  });
});

describe('英文引號與名字（#265、#327）', () => {
  it('證明：英文台詞換成彎引號後沒有直引號；換回去是原句；換兩次和換一次一樣', () => {
    for (const s of EN) {
      expect(s).not.toMatch(/['"]/);
      expect(curly(straight(s))).toBe(s);
      expect(curly(s)).toBe(s);
    }
  });
  it('抽樣：任何字串換彎引號再換回來都一樣', () =>
    check(
      fc.property(fc.string({ unit: fc.constantFrom(...'aZ9 \'"(.,—') }), (s) => {
        expect(straight(curly(s))).toBe(s);
        expect(curly(s)).not.toMatch(/['"]/);
      }),
    ));
  it('證明：黏名字只把空白換成不斷行空格', () => {
    for (const s of EN) expect(glueNames(s).replaceAll(NB, ' ')).toBe(s.replaceAll(NB, ' '));
  });
});
