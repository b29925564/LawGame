/**
 * 人像小卡（使用者 2026-12-25：整個遊戲改成和盧卡斯頭像一樣的版畫風）：頭分明暗兩個面、頭髮一塊、
 * 服裝領口，右緣一條紙色細邊，不畫五官。輪廓來自和場景同一套 3D 人體（tools/standee/human/cards.py）。
 * 光一律從左邊來，和盧卡斯的卡一樣；陪審員的懷疑從右邊吃進來（JuryBox 的 .jf-shadow）。
 */
import data from './cards.json';

/** 版畫的四色和兩塊疊印色（tools/print/print.py 同一組）。 */
export const INKS = {
  ink: '#141a2a',
  deep: '#324b69',
  blue: '#6f9cc4',
  paper: '#ece2cf',
} as const;
const { ink, deep, blue, paper } = INKS;
/** 臉的亮面、暗面、卡底：盧卡斯頭像用的灰藍。 */
const LIT = '#a9b7bd',
  SHADE = '#5b7c99',
  GROUND = '#66757f',
  /** 深藍背光的那一面。 */
  DUSK = '#26374f',
  SHIRT_SHADE = '#86a3b8';

/** [底色, 背光面]：墨、深藍、灰白。 */
const HAIR = [
  [ink, '#0f1420'],
  ['#2a3e59', '#1b263b'],
  ['#c9c9c3', '#8b98a3'],
] as const;
const TOPS = [
  [deep, DUSK],
  [blue, '#46688c'],
  [SHIRT_SHADE, '#546f87'],
  [paper, '#a3b0b8'],
] as const;

export interface Card {
  /** 每塊輪廓是攤平的 [x, y, x, y …]。 */
  head: number[][];
  hair: number[][];
  acc: number[][];
  mid: number[];
  /** 眼睛高度上沒被頭髮蓋住的臉：左、右緣。 */
  eye: number[];
  /** 領口左、右、頸窩、外套第一顆釦、左右翻領，各一個點。 */
  cut: number[];
  /** 轉開臉時頭髮的輪廓（瑞秋）。 */
  turn?: number[][];
  wear: string;
  hue: number;
  top: number;
}
type P = readonly [number, number];
type Look = {
  id: string;
  hair: string;
  acc?: string[];
  glasses?: string;
};

/** 臉的中心（silhouette.ts 的 CX）。 */
const CX = 208;
const cards = data.who as unknown as Record<string, Card | undefined>;
export const cardOf = ({ id, hair }: Look) => cards[`${id}/${hair}`] ?? cards[id];

const n = (v: number) => +v.toFixed(1);
const line = (...pts: P[]) => 'M' + pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + 'Z';
const pairs = (a: number[]): P[] =>
  Array.from({ length: a.length / 2 }, (_, i) => [a[2 * i], a[2 * i + 1]]);

/** 折線過中點修圓。 */
const round = (pts: P[]) => {
  const mid = pts.map(([x, y], i): P => {
    const [a, b] = pts[(i + 1) % pts.length];
    return [(x + a) / 2, (y + b) / 2];
  });
  const [x, y] = mid[mid.length - 1];
  return `M${n(x)} ${n(y)}${pts.map(([a, b], i) => `Q${n(a)} ${n(b)} ${n(mid[i][0])} ${n(mid[i][1])}`).join('')}Z`;
};

const EYE_Y = 188;
/** 眼鏡（沒有五官，只有鏡框）。side：側臉朝哪邊（-1 左、1 右、0 正面）；側臉只看得到一片和一支鏡腳。 */
function glasses(kind: string, [left, right]: readonly number[], nose: number, side: number) {
  const y = EYE_Y;
  const span = right - left;
  const w = side ? 17 : Math.min(kind === 'big' ? 26 : 22, span * 0.21);
  const lens = (c: number, s: number) => {
    if (kind === 'round' || kind === 'big') return `<circle cx="${n(c)}" cy="${y}" r="${n(w)}"/>`;
    if (kind === 'halfmoon')
      return `<path d="M${n(c - w)} ${y}h${n(2 * w)}a${n(w)} 17 0 0 1 ${n(-2 * w)} 0Z"/>`;
    const tip = kind === 'cateye' ? 9 : 0;
    const drop = kind === 'aviator' ? 7 : 0;
    return `<path d="${line(
      [c - w - (s < 0 ? tip : 0), y - 13 - (s < 0 ? tip : 0)],
      [c + w + (s > 0 ? tip : 0), y - 13 - (s > 0 ? tip : 0)],
      [c + w - 3, y + 14 + (s < 0 ? drop : 0)],
      [c - w + 3, y + 14 + (s > 0 ? drop : 0)],
    )}"/>`;
  };
  const bar = (a: number, b: number) => `<path fill="none" d="M${n(a)} ${y - 4}H${n(b)}"/>`;
  const front = side > 0 ? right - w - 9 : left + w + 9;
  const drawn = side
    ? lens(front, side) + bar(front - side * w, side > 0 ? left - 30 : right + 30)
    : lens(nose - span * 0.25, -1) +
      lens(nose + span * 0.25, 1) +
      bar(nose - span * 0.25 + w, nose + span * 0.25 - w);
  return `<g class="glasses" fill="${paper}" fill-opacity=".35" stroke="${ink}" stroke-width="5">${drawn}</g>`;
}

/** 法庭鏡頭裡這個人的頭髮（正面或轉開臉），平滑過的路徑；陪審席的坐姿另存在 seated.json。 */
export function hairOf(p: Look, turn: boolean): string {
  const c = cardOf(p);
  return ((turn ? c?.turn : undefined) ?? c?.hair ?? []).map((q) => round(pairs(q))).join('');
}

/** 懷疑的影子：墨底，人只留深藍的平塊，看得出是誰（設計師 #4 12-25）。 */
export const drawShade = (body: string) =>
  `<rect x="-40" width="440" height="500" fill="${ink}"/><g fill="${deep}">${body}</g>`;

/**
 * 卡面內容（400×500）。body：整個人的輪廓；move：這個姿勢把點搬到哪裡（silhouette.ts morph＋推近）；rim：右緣細邊寬。
 */
export function drawCard(
  p: Look,
  c: Card,
  o: { body: string; move: (pt: [number, number]) => [number, number]; uid: string; rim: number },
): string {
  const { uid, body } = o;
  const at = (pts: P[]) => pts.map(([x, y]): P => o.move([x, y]));
  const shape = (pts: P[]) => round(at(pts));
  const cut = (...pts: P[]) => line(...at(pts));
  const all = (qs: number[][]) => qs.map((q) => shape(pairs(q))).join('');
  const [nl, nr, pit, v, ll, lr] = pairs(c.cut);
  const [cx, cy] = pit;

  // 臉的明暗交界沿著臉的中線；側臉時中線在輪廓上，往內收才有兩個面。
  const hx = c.head.flatMap((q) => pairs(q)).flatMap(([x, y]) => (y < 270 ? [x] : []));
  const [x0, x1] = [Math.min(...hx), Math.max(...hx)];
  const mid = pairs(c.mid).map(([x, y]): P => [
    Math.min(Math.max(x, x0 + 0.34 * (x1 - x0)), x0 + 0.66 * (x1 - x0)),
    y,
  ]);
  const chin = mid.filter(([, y]) => y <= 292).at(-1)!;
  const shade = cut(...mid, [cx, cy + 40], [700, cy + 40], [700, -60], [mid[0][0], -60]);
  /** 下巴投在脖子上的影子。 */
  const neck = shape([
    [nl[0] - 60, nl[1] - 30],
    [chin[0], chin[1] + 34],
    [nr[0] + 60, nr[1] - 30],
    [nr[0] + 60, 440],
    [nl[0] - 60, 440],
  ]);

  /** 領口裡的脖子：蓋掉頭和服裝之間露出來的縫。 */
  const throat = cut(
    [nl[0] - 6, nl[1] - 20],
    [nr[0] + 6, nr[1] - 20],
    [nr[0] + 6, nr[1] + 16],
    [cx, cy + 46],
    [nl[0] - 6, nl[1] + 16],
  );
  const fill = (color: string, path: string, more = '') =>
    `<path fill="${color}" d="${path}"${more}/>`;
  const lapel = (a: P, l: P, s: number) =>
    cut(
      [a[0], a[1] - 4],
      [a[0] + s * 26, a[1] + 18],
      [l[0] + s * 14, l[1] + 20],
      [l[0], l[1] + 34],
      [l[0] + s * 10, l[1] + 52],
      v,
    );
  const lapels = fill(deep, lapel(nl, ll, -1)) + fill(DUSK, lapel(nr, lr, 1));
  let wear: string;
  if (c.wear === 'tee') {
    const neckline: P[] = [
      [nr[0] + 10, nr[1] - 16],
      ...[0.75, 0.45, 0.15, -0.15, -0.45, -0.75].map((t): P => {
        const [a, b] = t > 0 ? [nr, t] : [nl, -t];
        return [cx + (a[0] - cx) * b * 1.1, cy + 18 + (a[1] - 16 - cy - 18) * b ** 2.4];
      }),
      [nl[0] - 10, nl[1] - 16],
    ];
    const seam = at(neckline.map(([x, y]) => [cx + (x - cx) * 1.16, y + 14]));
    wear =
      fill(
        TOPS[c.top][0],
        cut(...neckline, [-250, nl[1] - 8], [-250, 620], [700, 620], [700, nr[1] - 8]),
      ) +
      `<path fill="${TOPS[c.top][1]}" d="${cut(...neckline.slice(0, 4), [cx + 44, 620], [700, 620], [700, nr[1] - 8])}"/>` +
      `<path fill="none" stroke="${ink}" stroke-width="4" d="M${seam.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}"/>`;
  } else if (c.wear === 'robe') {
    // 法袍：整件墨色，乾淨的白襯 V 領，兩道深藍的前緣。
    const low: P = [cx, cy + 58];
    const edge = (a: P, s: number) =>
      cut(
        [a[0], a[1] - 8],
        low,
        [cx, 620],
        [cx + s * 26, 620],
        [cx + s * 30, cy + 74],
        [a[0] + s * 30, a[1] + 14],
      );
    wear =
      fill(paper, cut([nl[0], nl[1] - 8], low, [nr[0], nr[1] - 8], [cx, cy - 6])) +
      fill(SHIRT_SHADE, cut([cx, cy - 6], low, [nr[0], nr[1] - 8])) +
      fill(deep, edge(nl, -1)) +
      fill(DUSK, edge(nr, 1));
  } else if (c.wear === 'turtleneck') {
    wear =
      fill(
        blue,
        cut([nl[0], nl[1] - 34], [cx, cy - 26], [nr[0], nr[1] - 34], [nr[0] + 8, nr[1] + 24], v, [
          nl[0] - 8,
          nl[1] + 24,
        ]),
      ) + lapels;
  } else {
    const [vx, vy] = v;
    wear =
      fill(
        paper,
        cut(
          [nl[0] - 4, nl[1] - 2],
          [cx, cy + 8],
          [nr[0] + 4, nr[1] - 2],
          [nr[0] + 18, nr[1] + 34],
          v,
          [nl[0] - 18, nl[1] + 34],
        ),
      ) + fill(SHIRT_SHADE, cut([cx, cy + 8], [nr[0] + 4, nr[1] - 2], [nr[0] + 18, nr[1] + 34], v));
    if (c.wear === 'tie') {
      const tx = (vx + cx) / 2;
      const wing = (a: P, s: number) =>
        cut(
          [a[0] + s * 4, a[1] - 6],
          [cx, cy + 8],
          [cx + s * 22, cy + 34],
          [a[0] + s * 14, a[1] + 20],
        );
      wear +=
        fill(
          c.top % 2 ? blue : deep,
          cut(
            [cx - 11, cy + 10],
            [cx + 11, cy + 10],
            [cx + 7, cy + 30],
            [tx + 17, vy - 30],
            v,
            [tx - 17, vy - 30],
            [cx - 7, cy + 30],
          ),
        ) +
        `<g stroke="${ink}" stroke-width="2">${fill(paper, wing(nl, -1))}${fill(paper, wing(nr, 1))}</g>`;
    } else {
      wear += fill(LIT, cut([nl[0], nl[1] - 4], [cx, cy + 44], [nr[0], nr[1] - 4], [cx, cy - 20]));
    }
    wear += lapels;
  }
  const worn = c.acc.length
    ? `<path fill="${p.acc?.includes('scarf') ? blue : deep}" stroke="${ink}" stroke-width="3" d="${all(c.acc)}"/>`
    : '';
  const [hair, hairShade] = HAIR[c.hue];
  // 眼鏡跟著頭一起動：用眼睛中心的位移。
  const [ex, ey] = o.move([CX, EYE_Y]);
  const [kx, ky] = o.move([CX + 100, EYE_Y]);
  const turn = `matrix(${[(kx - ex) / 100, (ky - ey) / 100, (ey - ky) / 100, (kx - ex) / 100].map((q) => q.toFixed(3)).join(' ')} ${n(ex)} ${n(ey)}) translate(${-CX} ${-EYE_Y})`;
  const nose = pairs(c.mid).reduce((a, b) =>
    Math.abs(b[1] - EYE_Y) < Math.abs(a[1] - EYE_Y) ? b : a,
  )[0];
  const [el, er] = c.eye;
  const off = (nose - el) / (er - el);
  const specs = p.glasses
    ? `<g transform="${turn}">${glasses(p.glasses, c.eye, (el + er) / 2 + (nose - (el + er) / 2) * 0.5, off > 0.8 ? 1 : off < 0.2 ? -1 : 0)}</g>`
    : '';
  const box = 'x="-120" y="-60" width="760" height="700"';
  return `<defs><pattern id="dots-${uid}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="8" cy="8" r="5.2" fill="${ink}"/></pattern>
<clipPath id="body-${uid}">${body}</clipPath><clipPath id="head-${uid}"><path d="${all(c.head)}"/></clipPath><clipPath id="hair-${uid}"><path clip-rule="evenodd" d="${all(c.hair)}"/></clipPath>
<mask id="rim-${uid}" maskUnits="userSpaceOnUse" ${box}><g fill="#fff">${body}</g><g fill="#000" transform="translate(${n(-o.rim)} ${n(o.rim * 0.55)})">${body}</g></mask></defs>
<rect x="-40" width="440" height="500" fill="${GROUND}"/><rect x="-40" width="440" height="500" fill="url(#dots-${uid})"/><circle cx="200" cy="205" r="172" fill="${GROUND}"/>
<g class="silhouette" fill="${ink}">${body}</g>
<g clip-path="url(#body-${uid})">${fill(deep, throat)}<g clip-path="url(#head-${uid})"><rect ${box} fill="${LIT}"/>${fill(SHADE, shade)}${fill(deep, neck)}</g>${wear}${worn}${specs}
<g clip-path="url(#hair-${uid})"><rect ${box} fill="${hair}"/>${fill(hairShade, shade)}</g></g>
<rect ${box} fill="${paper}" mask="url(#rim-${uid})"/>`;
}
