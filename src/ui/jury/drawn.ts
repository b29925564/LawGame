/**
 * 法庭鏡頭立牌的輪廓（視覺設計師 #4，v102）：drawn.json 由 tools/standee/human/bust.py 產生，
 * 和場景立牌同一套 CC0 3D 人體投影出來，頭身比、頸肩、髮型才會一致。
 * 座標照 silhouette.ts 的卡面（400×500，兩眼 y≈190）；肩膀可以比卡面寬，軀幹畫到 y≈910。
 */
import data from './drawn.json';
import type { Poly, Pt } from './silhouette';

/** 陪審席鏡頭看過去的坐姿（jury.py）：靠鏡頭的三欄一個角度，遠的三欄一個角度。 */
export type Seat = 'near' | 'far';

/** 控制點 [x, y] 平滑通過，[x, y, 1] 是折角。 */
type Ctl = readonly number[];
type Sheet<K extends string> = {
  polys: Ctl[][];
  who: Record<string, { [k in K]?: number[] } | undefined>;
};
const standing = data as unknown as Sheet<'front' | 'turn'>;
/** 坐姿只有陪審席鏡頭用，跟著鏡頭的 chunk 載入（seated.ts），不放進主程式。 */
let sitting: Sheet<Seat> | undefined;
export const addSeated = (sheet: unknown) => {
  sitting = sheet as Sheet<Seat>;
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

/** 這個人的輪廓；沒有的人回傳 undefined（照舊用參數拼的剪影）。兩集共用 id 但髮型不同的陪審員記成 `id/髮型`。 */
export function drawn(
  { id, hair }: { id: string; hair: string },
  turn = false,
  seat?: Seat,
): Poly[] | undefined {
  const find = <K extends string>(sheet: Sheet<K> | undefined, ...views: K[]) => {
    const w = sheet?.who[`${id}/${hair}`] ?? sheet?.who[id];
    const ref = views.map((v) => w?.[v]).find((r) => r);
    return ref?.map((i) => sheet!.polys[i]);
  };
  const polys = (seat && find(sitting, seat)) ?? find(standing, turn ? 'turn' : 'front');
  return polys?.map((pts) => {
    let q = cache.get(pts);
    if (!q) cache.set(pts, (q = smooth(pts)));
    return q;
  });
}
