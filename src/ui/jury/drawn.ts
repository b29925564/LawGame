/**
 * 法庭鏡頭立牌的輪廓（視覺設計師 #4，v102）：drawn.json 由 tools/standee/human/bust.py 產生，
 * 和場景立牌同一套 CC0 3D 人體投影出來，頭身比、頸肩、髮型才會一致。
 * 座標照 silhouette.ts 的卡面（400×500，兩眼 y≈190）；肩膀可以比卡面寬，軀幹畫到 y≈910。
 */
import data from './drawn.json';
import type { Poly, Pt } from './silhouette';

/** 陪審席鏡頭看過去的姿勢（jury.py）：坐著，靠鏡頭的三欄一個角度、遠的三欄一個角度；站起來宣讀裁決（陪審長）。 */
export type Seat = 'near' | 'far' | 'stand';

/** 控制點 [x, y] 平滑通過，[x, y, 1] 是折角。 */
type Ctl = readonly number[];
type Sheet<K extends string> = {
  polys: Ctl[][];
  who: Record<string, { [k in K]?: number[] } | undefined>;
};
const standing = data as unknown as Sheet<'front' | 'turn'>;
/** 坐姿只有陪審席鏡頭用，跟著鏡頭的 chunk 載入（seated.ts），不放進主程式。 */
/** 皮膚、頭髮、襯衫領、外套領各一塊（dress.py）；證人席正面的頭髮在 cards.json。 */
type Block = 'skin' | 'hair' | 'white' | 'deep' | 'blue' | 'ink';
type Part = `${Seat | 'front' | 'turn'}-${Block}`;
let sitting: Sheet<Seat | Part | 'sheet'> | undefined;
export const addSeated = (sheet: unknown) => {
  sitting = sheet as Sheet<Seat | Part | 'sheet'>;
};

const dist = (a: Ctl, b: Ctl) => Math.hypot(a[0] - b[0], a[1] - b[1]) || 1e-6;

/** 一圈控制點 → 折線（不等距的 Catmull-Rom；折角兩側各自收尾）。和 figs2.py 的 smooth 同一個算法。 */
export function smooth(pts: readonly Ctl[], steps = 8): Poly {
  const n = pts.length;
  const at = (i: number) => pts[(i + n) % n];
  const tangent = (i: number): Pt => {
    const [a, b, c] = [at(i - 1), at(i), at(i + 1)];
    const d1 = dist(a, b),
      d2 = dist(b, c);
    const k = (j: 0 | 1) => (((b[j] - a[j]) / d1) * d2 + ((c[j] - b[j]) / d2) * d1) / (d1 + d2);
    return [k(0), k(1)];
  };
  const out: Poly = [];
  for (let i = 0; i < n; i++) {
    const a = at(i),
      b = at(i + 1),
      len = dist(a, b);
    const chord: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const ta = a[2] ? chord : tangent(i),
      tb = b[2] ? chord : tangent(i + 1);
    for (let s = 0; s < steps; s++) {
      const t = s / steps,
        t2 = t * t,
        t3 = t2 * t;
      const p = (j: 0 | 1) =>
        (2 * t3 - 3 * t2 + 1) * a[j] +
        (t3 - 2 * t2 + t) * len * ta[j] +
        (3 * t2 - 2 * t3) * b[j] +
        (t3 - t2) * len * tb[j];
      out.push([p(0), p(1)]);
    }
  }
  return out;
}

const cache = new Map<readonly Ctl[], Poly>();

/** 某張表裡這個人的第一個有的角度，平滑成折線。 */
function outline<K extends string>(
  { id, hair }: { id: string; hair: string },
  sheet: Sheet<K> | undefined,
  view: K,
): Poly[] | undefined {
  const who = sheet?.who[`${id}/${hair}`] ?? sheet?.who[id];
  return who?.[view]?.map((i) => {
    const pts = sheet!.polys[i];
    let q = cache.get(pts);
    if (!q) cache.set(pts, (q = smooth(pts)));
    return q;
  });
}

/** 這個人的輪廓；沒有的人回傳 undefined（照舊用參數拼的剪影）。兩集共用 id 但髮型不同的陪審員記成 `id/髮型`。 */
export const drawn = (
  p: { id: string; hair: string },
  turn = false,
  seat?: Seat,
): Poly[] | undefined =>
  (seat && outline(p, sitting, seat)) ?? outline(p, standing, turn ? 'turn' : 'front');

/** 站起來的陪審長手上那張裁決書（紙背；手指蓋住的地方已經挖掉）。 */
export const drawnSheet = (p: { id: string; hair: string }) => outline(p, sitting, 'sheet') ?? [];

/** 法庭鏡頭裡這個人的一塊：皮膚、頭髮、襯衫領或外套領。 */
export const block = (
  p: { id: string; hair: string },
  view: Seat | 'front' | 'turn',
  name: Block,
): Poly[] => outline(p, sitting, `${view}-${name}`) ?? [];
