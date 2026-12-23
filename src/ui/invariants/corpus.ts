import { readdirSync, readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { parse } from 'yaml';
import { JUDGE } from '../../engine/episode/trial';
import { curly, straight } from '../../i18n/curly';
import { JUDGE_BREAKS, parseMarked, plainOf } from '../court/judgeBreaks';

const read = (path: string) =>
  parse(readFileSync(new URL(`../../content/${path}`, import.meta.url), 'utf8')) as unknown;

/** 劇本裡每一個 text 欄位（台詞、旁白、筆錄、文件內文），去掉重複；｜只是心聲的斷句記號。 */
function spoken(node: unknown, out: Set<string>) {
  if (Array.isArray(node)) for (const x of node) spoken(x, out);
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) {
      if (k === 'text' && typeof v === 'string' && v.trim()) out.add(v.replace(/｜/g, ''));
      else spoken(v, out);
    }
}

const zh = new Set<string>();
for (const ep of ['ep1.yaml', 'ep2.yaml']) spoken(read(ep), zh);
/** 兩集所有的中文台詞。 */
export const ZH: string[] = [...zh];

const catalog: Record<string, string> = Object.assign(
  {},
  ...readdirSync(new URL('../../content/en/', import.meta.url))
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => read(`en/${f}`) ?? {}),
);
/** 英文對照表裡，那些中文台詞的英文（顯示時的彎引號版）。 */
export const EN: string[] = [
  ...new Set(
    Object.entries(catalog)
      .filter(([k, v]) => v && !/\{\w+/.test(v) && zh.has(k.replace(/^.*::/, '')))
      .map(([, v]) => curly(v.replace(/｜/g, ''))),
  ),
];

/** 法官的台詞，中英都有。 */
export const JUDGE_LINES: string[] = (() => {
  const out = new Set<string>();
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (o.who === JUDGE && typeof o.text === 'string') out.add(o.text);
    Object.values(o).forEach(walk);
  };
  for (const ep of ['ep1.yaml', 'ep2.yaml']) walk(read(ep));
  for (const [k, v] of Object.entries(catalog))
    if (out.has(k.replace(/^.*::/, ''))) out.add(curly(v));
  for (const s of JUDGE_BREAKS) out.add(plainOf(parseMarked(s)));
  return [...out];
})();

/** 隨機拼的句子：不通順，但標點、括號、名字、數字會落在劇本沒出現過的位置。括號成對，標點前面一定有字。 */
const sentence = (words: string[], wraps: [string, string][], ends: string[], glue: string) =>
  fc
    .array(
      fc
        .tuple(
          fc.array(fc.constantFrom(...words), { minLength: 1, maxLength: 9 }),
          fc.constantFrom(...wraps),
          fc.constantFrom(...ends),
          fc.boolean(),
        )
        .map(([ws, [l, r], end, inside]) =>
          inside ? l + ws.join(glue) + end + r : l + ws.join(glue) + r + end,
        ),
      { minLength: 1, maxLength: 8 },
    )
    .map((xs) => xs.join(glue));

export const anyZh = sentence(
  [
    ...['盧卡斯', '蘇菲・馬丁尼茲', '三十一樓', '影印室', '獎盃', '派單', '他', '我', '沒有', '的'],
    ...['在', '了', '看見', '10:33', '2.4', '倍', 'V.', '一台', '第三天', '因為'],
  ],
  [
    ['', ''],
    ['', ''],
    ['「', '」'],
    ['（', '）'],
  ],
  ['，', '。', '？', '！', '……', '：', '；', '、'],
  '',
);
export const anyEn = sentence(
  [
    ...['the', 'a', 'of', 'and', 'Lucas', 'Grey', 'Mr.', 'Officer', 'Kowalski', 'phone', 'I', 'to'],
    ...['blunt-force', '10:33', '2.4', '$1,500', 'p.m.', 'there', 'is', 'testified', 'don’t'],
  ],
  [
    ['', ''],
    ['', ''],
    ['“', '”'],
    ['(', ')'],
  ],
  [',', '.', '?', '!', '…', ':', ';'],
  ' ',
);

/** 去掉空白比字：斷行、分張可以動空白，不能動字。直彎引號算同一個字（人工斷點表寫的是直引號）。 */
export const ink = (s: string) => straight(s).replace(/\s/g, '');
/** 連空白也不能多：英文把兩段接起來時，原本連著的字（「2.4」）中間不能多一格。 */
export const words = (s: string) => straight(s).trim().split(/\s+/).join(' ');
