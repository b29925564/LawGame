/**
 * 剪影替身（設定集第 7.6、8.2、8.4 章）：陪審員與法庭上的說話者。照視覺設計師 #2 的參考實作
 * ux/jury-silhouettes/jury-silhouette.mjs 移植，主要角色的新增照 cast-draft（設計師 10-09 通過），
 * 數字一個都不改；要改先問視覺設計師。
 *
 * 座標 400×500（y 向下），兩眼連線 y = 190，頸根 N = (225, 365)，下巴 y = 342。
 * 每個形狀都是頂點多邊形，姿勢一律用第 8.2 章的頂點 morph，不准整張 transform。
 */

import { cardOf, drawCard, drawShade, hairOf, INKS } from './card';
import { drawn, drawnSheet, block, type Seat } from './drawn';

export type Pt = [number, number];
export type Poly = Pt[];
export type Pose = 'J1' | 'J2' | 'J3' | 'J4';
type Size = 'narrow' | 'medium' | 'wide';

export interface JurorLook {
  id: string;
  hair: string;
  build?: Size;
  head?: Size;
  jaw?: 'round' | 'square' | 'long';
  slope?: number;
  lift?: number;
  beard?: 'full' | 'goatee' | 'pointed';
  acc?: string[];
  glasses?: 'round' | 'square' | 'cateye' | 'aviator' | 'halfmoon' | 'big';
  /** 主要角色才有（設定集第 7.6 章鉤子表）：粗頸、縮肩、方肩、法袍。 */
  neck?: number;
  hunch?: boolean;
  square?: boolean;
  robe?: boolean;
  /** 主要角色「光的個性」（LIGHT）；陪審員沒有，走共用的左側主光。 */
  light?: string;
  /** 席號（入座後才有）。 */
  no?: string;
}

const N: Pt = [225, 365];
const CX = 208,
  CY = 206,
  RY = 136; // 頭（轉向畫面左 20°，所以頭心在頸根左邊）
const BUILD = {
  narrow: { sw: 122, nw: 28 },
  medium: { sw: 158, nw: 35 },
  wide: { sw: 198, nw: 44 },
};
const HEAD = { narrow: 86, medium: 98, wide: 110 };

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rad = (d: number) => (d * Math.PI) / 180;
const ell = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 48) => {
  const pts: Poly = [];
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n);
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return pts;
};

interface Head {
  pts: Poly;
  rx: number;
  ry: number;
  /** 轉頭（turn）：頭心移到頸根右邊。 */
  cx: number;
  turn?: boolean;
}

/**
 * 轉頭（援引緘默權那一格；設定集第 3 章 :54「證人轉進暗部……只剩一隻眼睛有眼神光」、第 7 章 :57、:73）：
 * 臉從朝畫面左 20° 轉向離窗那側（畫面右），四分之三側臉，臉的平面和鏡頭軸約 60°，肩不動。
 * 頭心移到頸根右邊 TURN_DX；鼻子、嘴、下巴的線落在剪影右緣；近窗那隻眼睛留在畫面裡，眼神光是整格最亮的一點。
 * 珍珠照解剖位置（同一隻耳朵轉向鏡頭，頭的中間偏下），跟著臉進暗部、不畫受光點（設計師轉頭審查）。
 */
const TURN_DX = 30;
/**
 * 四分之三側臉的右緣（卡面 y → 往外推多少）：眉骨、鼻根、鼻尖、人中、上唇、唇縫、下唇、頦唇溝、下巴，再收進下顎。
 * 線性內插，頭的輪廓在這一段加密取點，每個起伏都有好幾個點（設計師 #247 第三輪：不能只有一個尖鼻子）。
 */
const PROFILE: [number, number][] = [
  [150, 0],
  [172, 3], // 眉骨
  [186, 3],
  [197, -1], // 鼻根
  [212, 5],
  [228, 13], // 鼻尖
  [234, 12],
  [240, 7], // 鼻下
  [248, 7], // 人中
  [255, 11], // 上唇
  [261, 8], // 唇縫
  [268, 11], // 下唇
  [278, 7], // 頦唇溝
  [292, 13], // 下巴（下臉往前補，不然橢圓收得太快，下巴會往後縮）
  [304, 12],
  [318, 5],
  [338, 0],
];
const profile = (y: number) => {
  if (y <= PROFILE[0][0] || y >= PROFILE[PROFILE.length - 1][0]) return 0;
  const i = PROFILE.findIndex(([py]) => py > y);
  const [y0, d0] = PROFILE[i - 1],
    [y1, d1] = PROFILE[i];
  const t = (y - y0) / (y1 - y0);
  return d0 + (d1 - d0) * (t * t * (3 - 2 * t));
};

// ── 頭：上半橢圓，下半往下巴收（jaw 0.82 圓、0.9 方、0.8 長）
function head(p: JurorLook, turn = false): Head {
  const rx = HEAD[p.head || 'medium'],
    jaw = p.jaw === 'square' ? 0.9 : p.jaw === 'long' ? 0.8 : 0.82;
  const ry = p.jaw === 'long' ? RY + 8 : RY;
  const cx = turn ? CX + TURN_DX : CX;
  const pts: Poly = [];
  const n = turn ? 360 : 96; // 轉頭時側臉在右緣，取點要密才畫得出唇和下巴
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI,
      s = Math.sin(a),
      c = Math.cos(a);
    // 下半收窄；轉頭時下巴在右下，左下是後頸，只收一點。
    const side = turn ? (c > 0 ? 1 : 0.3) : 1;
    const k = s > 0 ? 1 - (1 - jaw) * Math.pow(s, 1.6) * side : 1;
    const y = CY + ry * s;
    pts.push([cx + rx * c * k + (turn && c > 0 ? profile(y) : 0), y]);
  }
  return { pts, rx, ry, cx, turn };
}

/** 轉頭時的頭髮。目前只有瑞秋的不對稱鮑伯照轉過的樣子重畫；其他髮型先整組跟著頭心平移。 */
function turnedHair(p: JurorLook, h: Head): Poly[] {
  const { rx, ry, cx } = h;
  if (p.hair !== 'bob')
    return hair(p, { ...h, cx: CX, turn: false }).map((q) =>
      q.map(([x, y]): Pt => [x + TURN_DX, y]),
    );
  const arc = (th: (deg: number) => number, a0: number, a1: number, n = 64) => {
    const o: Poly = [];
    for (let i = 0; i <= n; i++) {
      const deg = a0 + ((a1 - a0) * i) / n,
        t = th(deg);
      o.push([cx + (rx + t) * Math.cos(rad(deg)), CY + (ry + t) * Math.sin(rad(deg))]);
    }
    return o;
  };
  // 瑞秋的不對稱鮑伯，轉過來的樣子（視覺設計師 tests-v3/review-v3 第 5 節）：她轉向離窗那側，長的那一側（她的右側，
  // 正面圖的畫面左邊）轉到朝鏡頭。髮量從後腦垂到下巴線，髮尾一刀平切在 y = 326（和正面長邊的髮尾同一條線），
  // 再往前收到耳前、下顎上；短的那一側轉到臉後面，看不到。後腦外凸和正面長邊一樣（往外 15–18）。
  const cap = arc((deg) => 15 * (1 - ss(296, 334, deg)), 180, 334);
  return [
    cap.concat([
      [cx + rx * 0.55, CY - 60],
      [cx + rx * 0.08, CY - 10],
      [cx + rx * 0.02, 318],
      [cx - rx * 0.45, 326],
      [cx - rx - 6, 326],
      [cx - rx - 18, CY + 60],
    ]),
  ];
}

interface Torso {
  neck: Poly;
  sh: Poly;
  b: { sw: number; nw: number };
  sl: number;
}

// ── 頸與肩
function torso(p: JurorLook): Torso {
  const b = { ...BUILD[p.build || 'medium'] },
    sl = p.slope ?? 14,
    x = N[0];
  if (p.neck) b.nw = p.neck; // 粗頸（柯瓦斯基）
  const L = (dx: number, y: number): Pt => [x - dx, y],
    R = (dx: number, y: number): Pt => [x + dx, y];
  const tn = (p.acc || []).includes('turtleneck') ? 14 : 0; // 高領（惠特洛克）：頸變粗、筒狀一路到下巴
  const neck = [
    L(b.nw + tn, 300 - (p.lift || 0)),
    R(b.nw + tn, 300 - (p.lift || 0)),
    R(b.nw + 4 + tn, 372),
    L(b.nw + 4 + tn, 372),
  ];
  const hu = p.hunch ? 22 : 0; // 縮起來的肩（伊森）：肩線整組上提、往頸靠
  // 全劇最方正的肩線（普萊斯）
  if (p.square)
    return {
      neck,
      b,
      sl,
      sh: [
        L(b.nw + 2, 366),
        L(b.sw * 0.6, 372),
        L(b.sw, 378),
        L(b.sw + 4, 392),
        L(b.sw + 8, 500),
        R(b.sw + 8, 500),
        R(b.sw + 4, 392),
        R(b.sw, 378),
        R(b.sw * 0.6, 372),
        R(b.nw + 2, 366),
      ],
    };
  // 法袍：圓而寬、從頸根就鼓起的肩（雷耶斯）
  if (p.robe)
    return {
      neck,
      b,
      sl,
      sh: [
        L(b.nw + 2, 360),
        L(b.nw + 44, 364),
        L(b.sw * 0.72, 380),
        L(b.sw * 0.96, 408),
        L(b.sw + 14, 448),
        L(b.sw + 20, 500),
        R(b.sw + 20, 500),
        R(b.sw + 14, 448),
        R(b.sw * 0.96, 408),
        R(b.sw * 0.72, 380),
        R(b.nw + 44, 364),
        R(b.nw + 2, 360),
      ],
    };
  const sh = [
    L(b.nw + 2, 366 - hu),
    L(b.sw * 0.5, 386 + sl * 0.4 - hu * 1.6),
    L(b.sw * 0.82, 404 + sl - hu),
    L(b.sw, 432 + sl * 1.2),
    L(b.sw + 8, 500),
    R(b.sw + 8, 500),
    R(b.sw, 432 + sl * 1.2),
    R(b.sw * 0.82, 404 + sl - hu),
    R(b.sw * 0.5, 386 + sl * 0.4 - hu * 1.6),
    R(b.nw + 2, 366 - hu),
  ];
  return { neck, sh, b, sl };
}

// ── 髮型（外輪廓；內側點落在頭裡，和頭同色，聯集就是剪影）
function hair(p: JurorLook, h: Head): Poly[] {
  if (h.turn) return turnedHair(p, h);
  const rx = h.rx,
    ry = h.ry,
    top = CY - ry;
  const arc = (th: (a: number) => number, a0 = 180, a1 = 360, n = 64) => {
    const o: Poly = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const t = th(a);
      o.push([CX + (rx + t) * Math.cos(rad(a)), CY + (ry + t) * Math.sin(rad(a))]);
    }
    return o;
  };
  const inside: Poly = [
    [CX + rx * 0.7, CY - 10],
    [CX - rx * 0.7, CY - 10],
  ];
  const S: Poly[] = [];
  switch (p.hair) {
    case 'crew': {
      // 平頭：頂幾乎是平的（留一點弧，不是一刀切平）；兩側髮量收到 0 接回頭形，
      // 髮際不留台階（設計師 #3 #540：台階讀成戴帽的假人）。
      const flat = top - 2;
      const o = arc((a) => 7 * ss(188, 215, a) * ss(352, 325, a), 188, 352).map(([x, y]): Pt => [
        x,
        y < flat ? flat + (y - flat) * 0.3 : y,
      ]);
      S.push(o.concat(inside));
      break;
    }
    case 'buzz':
      S.push(arc((a) => 4 * ss(185, 208, a) * ss(355, 332, a), 185, 355).concat(inside));
      break;
    case 'bald': // 只剩耳上一圈
      S.push(
        arc(() => 5, 160, 200, 16).concat([[CX - rx * 0.6, CY + 10]]),
        arc(() => 6, 330, 380, 16).concat([[CX + rx * 0.6, CY + 10]]),
      );
      break;
    case 'receding':
      S.push(
        arc(() => 7, 155, 215, 20).concat([[CX - rx * 0.6, CY + 10]]),
        arc(() => 8, 300, 385, 30).concat([[CX + rx * 0.5, CY + 10]]),
      );
      break;
    case 'sidepart': // 前側（左）較蓬
      S.push(arc((a) => 13 + 9 * ss(250, 205, a), 185, 352).concat(inside));
      break;
    case 'quiff':
      S.push(arc((a) => 10 + 30 * Math.exp(-(((a - 235) / 22) ** 2)), 185, 350).concat(inside));
      break;
    case 'curly':
      S.push(arc((a) => 36 + 7 * Math.sin(rad(a * 14)), 170, 370, 120).concat(inside));
      break;
    case 'afro':
      S.push(
        arc((a) => 66 + 5 * Math.sin(rad(a * 18)), 160, 380, 140).concat([
          [CX + rx * 0.8, CY + 30],
          [CX - rx * 0.8, CY + 30],
        ]),
      );
      break;
    case 'shaggy':
      S.push(
        arc((a) => 20 + 6 * Math.sin(rad(a * 9)) + 10 * ss(300, 360, a), 175, 372, 90).concat([
          [CX + rx * 0.9, CY + 40],
          [CX - rx * 0.7, CY],
        ]),
      );
      break;
    case 'pixie': // 額前一撮
      S.push(arc((a) => 12 + 14 * Math.exp(-(((a - 205) / 18) ** 2)), 175, 352).concat(inside));
      break;
    case 'bouffant':
      S.push(arc((a) => 14 + 44 * Math.sin(rad(a - 180)) ** 2, 175, 365, 80).concat(inside));
      break;
    case 'topknot':
      S.push(arc(() => 8, 190, 350).concat(inside), ell(CX + 26, top - 14, 22, 20, 0, 360, 32));
      break;
    case 'topbun':
      S.push(arc(() => 10, 185, 355).concat(inside), ell(CX + 14, top - 22, 32, 28, 0, 360, 36));
      break;
    case 'ponytail': {
      // 高馬尾往後（右）甩
      S.push(arc(() => 10, 185, 355).concat(inside));
      S.push([
        [CX + rx * 0.55, top + 30],
        [CX + rx + 16, top + 10],
        [CX + rx + 44, top + 40],
        [CX + rx + 40, CY - 10],
        [CX + rx + 22, CY + 60],
        [CX + rx + 6, CY + 20],
        [CX + rx * 0.7, top + 60],
      ]);
      break;
    }
    case 'wavy': {
      // 及肩波浪
      const o = arc(() => 18, 160, 380, 80);
      S.push(o.concat(inside));
      const side = (sgn: number) => {
        const xs = CX + sgn * (rx + 14),
          pts: Poly = [];
        for (let y = CY - 10; y <= 368; y += 8)
          pts.push([xs + sgn * (6 * Math.sin(y / 14) + (y - CY) * 0.12), y]);
        pts.push([CX + sgn * (rx - 30), 360], [CX + sgn * (rx - 40), CY]);
        return pts;
      };
      S.push(side(-1), side(1));
      break;
    }
    case 'long': {
      // 過肩長直髮
      S.push(arc(() => 14, 165, 375, 80).concat(inside));
      const side = (sgn: number): Poly => [
        [CX + sgn * (rx + 12), CY - 20],
        [CX + sgn * (rx + 20), CY + 80],
        [CX + sgn * (rx + 26), 420],
        [CX + sgn * (rx - 10), 430],
        [CX + sgn * (rx - 34), CY + 40],
      ];
      S.push(side(-1), side(1));
      break;
    }
    case 'braid': {
      // 一條長辮從前肩（左）垂下
      S.push(arc(() => 9, 180, 355).concat(inside));
      const b: Poly = [];
      for (let y = CY + 40; y <= 480; y += 14) {
        const w = 13 - (y - CY) * 0.012;
        b.push([CX - rx + 2 - w + 4 * Math.sin(y / 9), y]);
      }
      const back = b
        .slice()
        .reverse()
        .map(([x, y]): Pt => [x + 26, y]);
      S.push(b.concat(back));
      break;
    }
    case 'headscarf-knot': {
      // 頭巾綁在頭頂後側，結往右上翹
      S.push(
        arc(() => 12, 180, 365)
          .map(([x, y]): Pt => [x, Math.max(y, top - 8)])
          .concat(inside),
      );
      S.push([
        [CX + rx * 0.4, top + 4],
        [CX + rx * 0.9, top - 30],
        [CX + rx + 10, top - 8],
        [CX + rx * 0.8, top + 20],
      ]);
      break;
    }
    case 'cap': {
      // 鴨舌帽：帽冠＋帽簷往前（左）伸
      S.push(
        arc(() => 18, 185, 355)
          .map(([x, y]): Pt => [x, Math.max(y, top - 16)])
          .concat(inside),
      );
      S.push([
        [CX - rx * 0.4, top + 40],
        [CX - rx - 80, top + 56],
        [CX - rx - 78, top + 72],
        [CX - rx * 0.3, top + 66],
      ]);
      break;
    }
    // ── 主要角色（第 7.6 章鉤子表；法庭介面 #2 草稿 10-09）
    case 'fringe': {
      // 盧卡斯：中分碎蓋，頂部較長、碎瀏海往前蓋到眉毛，兩側收短
      S.push(
        arc((a) => 18 + 3 * Math.sin(rad(a * 9)) - 10 * ss(315, 350, a), 182, 352, 90).concat(
          inside,
        ),
      );
      S.push([
        [CX - rx * 0.3, top + 4],
        [CX - rx - 18, top + 44],
        [CX - rx - 28, 150],
        [CX - rx - 20, 166],
        [CX - rx - 6, 160],
        [CX - rx + 4, 174],
        [CX - rx + 16, 162],
        [CX - rx + 28, 172],
        [CX - rx * 0.2, top + 44],
      ]); // 碎瀏海像屋簷往前伸、尾端參差蓋到眉
      break;
    }
    case 'bob': {
      // 瑞秋：及下巴不對稱鮑伯，前側（左）長到下巴、後側短到耳下
      S.push(arc(() => 15, 165, 375, 80).concat(inside));
      S.push([
        [CX - rx - 14, CY - 10],
        [CX - rx - 18, CY + 60],
        [CX - rx - 6, 326],
        [CX - rx + 36, 318],
        [CX - rx + 30, CY],
      ]);
      S.push([
        [CX + rx + 14, CY - 10],
        [CX + rx + 16, CY + 40],
        [CX + rx - 4, 272],
        [CX + rx - 44, 266],
        [CX + rx - 40, CY],
      ]);
      break;
    }
    case 'slick': {
      // 海爾：銀灰後梳，前額貼、往後腦堆高後掃
      S.push(
        arc((a) => 6 + 22 * ss(250, 330, a) - 10 * ss(345, 360, a), 190, 360, 70).concat(inside),
      );
      S.push([
        [CX + rx * 0.5, top + 6],
        [CX + rx + 24, top + 34],
        [CX + rx + 22, CY - 20],
        [CX + rx * 0.7, CY - 30],
      ]);
      break;
    }
    case 'crop': {
      // 惠特洛克：貼耳銀白短髮，蓋過耳、收在耳垂下
      S.push(arc(() => 9, 160, 380, 80).concat(inside));
      S.push([
        [CX + rx + 8, CY - 20],
        [CX + rx + 10, 262],
        [CX + rx - 30, 270],
        [CX + rx - 30, CY],
      ]);
      break;
    }
    case 'tightcurl':
      S.push(arc((a) => 14 + 4 * Math.sin(rad(a * 22)), 168, 372, 140).concat(inside));
      break; // 貼頭短捲（門多薩、布魯克斯）
    case 'messy':
      S.push(
        arc((a) => 22 + 9 * Math.sin(rad(a * 7)) + 6 * Math.sin(rad(a * 17)), 172, 368, 110).concat(
          [
            [CX + rx * 0.9, CY + 20],
            [CX - rx * 0.8, CY],
          ],
        ),
      );
      break; // 伊森：微捲亂髮
    case 'bangs': {
      // 普莉亞：齊瀏海往前蓋到眉、後面收短（受光側的鉤子在額前）
      S.push(arc(() => 12, 178, 352, 70).concat(inside));
      S.push([
        [CX - rx * 0.1, top + 2],
        [CX - rx - 16, top + 40],
        [CX - rx - 22, 172],
        [CX - rx + 34, 172],
        [CX - rx * 0.05, top + 40],
      ]);
      break;
    }
    case 'scrubcap': {
      // 唐醫師：手術帽，頂部包住、前額一圈帽緣
      S.push(
        arc(() => 16, 182, 358, 70)
          .map(([x, y]): [number, number] => [x, Math.max(y, top - 10)])
          .concat(inside),
      );
      S.push([
        [CX - rx - 18, top + 58],
        [CX - rx - 10, top + 40],
        [CX + rx * 0.2, top + 30],
        [CX + rx * 0.2, top + 46],
        [CX - rx - 4, top + 70],
      ]);
      break;
    }
    case 'mohawk': // 兩側推短、頂上一束
      S.push(arc((a) => 6 + 34 * Math.exp(-(((a - 270) / 30) ** 2)), 190, 350).concat(inside));
      break;
  }
  return S;
}

// ── 鬍子、配件（會改外輪廓的才算剪影鉤子）
function extras(p: JurorLook, h: Head, t: Torso, standee = false) {
  const S: Poly[] = [],
    H: Poly[] = [],
    LIT: Poly[] = [],
    EDGE: Poly[] = [],
    rx = h.rx,
    top = CY - h.ry,
    x = N[0],
    b = t.b;
  if (p.beard === 'full')
    H.push(
      ell(CX, CY + 70, rx * 0.86 + 8, 86, 10, 170, 40).concat([
        [CX + rx * 0.7, CY + 20],
        [CX - rx * 0.7, CY + 20],
      ]),
    );
  if (p.beard === 'goatee') H.push(ell(CX - 6, 344, 22, 22, 0, 180, 20).concat([[CX - 28, 330]]));
  // 尖的山羊鬍（奧卡福）：從下巴前緣往前、往下長出來，72px 時比一般的 goatee 往前約 3px、往下約 2px，
  // 受光那一側的輪廓光才勾得到它（設計師 #225 第三輪：原本在 72px 只剩下巴一個小折角）。
  if (p.beard === 'pointed')
    H.push([
      [CX - 44, 324],
      [CX - 50, 340],
      [CX - 47, 358],
      [CX - 40, 372],
      [CX - 28, 375],
      [CX - 12, 369],
      [CX + 6, 358],
      [CX + 16, 346],
      [CX + 4, 338],
    ]);
  for (const a of p.acc || []) {
    if (a === 'hood')
      S.push([
        [x - 6, 330],
        [x + 40, 316],
        [x + 96, 342],
        [x + 118, 392],
        [x + 60, 392],
        [x + 10, 372],
      ]); // 帽 T 帽子堆在頸後
    if (a === 'collar')
      S.push(
        [
          [x - b.nw - 6, 372],
          [x - b.nw + 2, 338],
          [x - b.nw + 22, 368],
        ],
        [
          [x + b.nw + 6, 372],
          [x + b.nw - 2, 338],
          [x + b.nw - 22, 368],
        ],
      ); // 襯衫領尖
    if (a === 'popped')
      S.push(
        [
          [x - b.nw - 14, 376],
          [x - b.nw - 6, 326],
          [x - b.nw + 14, 360],
        ],
        [
          [x + b.nw + 14, 376],
          [x + b.nw + 6, 326],
          [x + b.nw - 14, 360],
        ],
      ); // 立起的外套領
    if (a === 'scarf')
      S.push([
        // 立牌：圍巾上緣從頸寬開始往下張開，不在頸側留一個平台（和髮尾之間的直角缺口，設計師 #3 #544 後續）。
        [x - b.nw - (standee ? 2 : 22), 334],
        [x + b.nw + (standee ? 2 : 22), 334],
        [x + b.nw + 28, 392],
        [x - b.nw - 28, 392],
      ]);
    if (a === 'headphones')
      S.push(
        ell(x - b.nw - 10, 352, 20, 24, 0, 360, 28),
        ell(x + b.nw + 10, 352, 20, 24, 0, 360, 28),
      ); // 掛在脖子上的耳機
    if (a === 'strap')
      S.push([
        [x - b.sw * 0.62, 392],
        [x - b.sw * 0.5, 378],
        [x - b.sw * 0.3, 384],
        [x - b.sw * 0.3, 410],
      ]); // 後背包肩帶（近側）
    // 立牌樣式不畫脫離剪影的細線配件（設計師 #3 #550：同眼鏡鍊原則）：肩章兩條細條、髮髻上的鉛筆。
    if (a === 'epaulette' && !standee)
      S.push(
        [
          [x - b.sw * 0.9, 406],
          [x - b.sw * 0.55, 384],
          [x - b.sw * 0.5, 394],
          [x - b.sw * 0.86, 418],
        ],
        [
          [x + b.sw * 0.9, 406],
          [x + b.sw * 0.55, 384],
          [x + b.sw * 0.5, 394],
          [x + b.sw * 0.86, 418],
        ],
      );
    if (a === 'pads')
      S.push(
        [
          [x - b.sw - 6, 420 + t.sl],
          [x - b.sw * 0.7, 392],
          [x - b.sw * 0.6, 402],
          [x - b.sw - 2, 436 + t.sl],
        ],
        [
          [x + b.sw + 6, 420 + t.sl],
          [x + b.sw * 0.7, 392],
          [x + b.sw * 0.6, 402],
          [x + b.sw + 2, 436 + t.sl],
        ],
      ); // 西裝墊肩
    if (a === 'hoops')
      H.push(ell(CX - rx * 0.86, 262, 9, 12, 0, 360, 20).concat([[CX - rx * 0.86 + 4, 248]])); // 近側耳環
    if (a === 'pencil' && !standee)
      H.push([
        [CX + 20, top - 30],
        [CX + 66, top - 74],
        [CX + 72, top - 68],
        [CX + 28, top - 24],
      ]); // 髮髻上的鉛筆
    if (a === 'pearl') {
      // 轉頭時照解剖位置（同一隻耳朵轉向鏡頭），跟著臉進暗部，不畫受光點。
      if (h.turn) H.push(ell(h.cx - rx * 0.32, 334, 9, 9, 0, 360, 16));
      else {
        H.push(ell(CX - rx + 22, 336, 9, 9, 0, 360, 16));
        LIT.push(ell(CX - rx + 20, 334, 4, 4, 0, 360, 12));
      }
    } // 珍珠垂在鮑伯前緣髮尾下；它是彈劾時最後一個還亮著的高光                                               // 瑞秋的珍珠：垂在鮑伯下緣、下顎外側（只此一人）
    if (a === 'highcollar')
      S.push(
        [
          [x - b.nw - 10, 374],
          [x - b.nw - 4, 318],
          [x - b.nw + 12, 352],
        ],
        [
          [x + b.nw + 10, 374],
          [x + b.nw + 4, 318],
          [x + b.nw - 12, 352],
        ],
      ); // 高挺領口
    if (a === 'pocketsq')
      EDGE.push([
        [x - b.sw * 0.62, 468],
        [x - b.sw * 0.5, 446],
        [x - b.sw * 0.4, 468],
      ]); // 口袋巾三角：海爾永遠在逆光裡，整塊不發亮，只在上緣留一道亮邊（設計師 10-09）
    if (a === 'arms')
      S.push([
        [x - b.sw - 6, 444],
        [x - 60, 430],
        [x + 60, 430],
        [x + b.sw + 6, 444],
        [x + b.sw + 30, 500],
        [x - b.sw - 30, 500],
      ]); // 手肘往外撐                                // 雙臂交抱（莫羅）：J1 也抱
    if (a === 'clip')
      H.push([
        [CX - rx * 0.86, CY - 52],
        [CX - rx - 26, CY - 60],
        [CX - rx - 24, CY - 46],
        [CX - rx * 0.86, CY - 40],
      ]); // 單側髮夾，從近側髮緣伸出
    if (a === 'chain' && !standee)
      H.push([
        [CX - rx * 0.62, 196],
        [CX - rx * 1.04, 284],
        [CX - rx * 0.66, 352],
        [CX - rx * 0.62, 346],
        [CX - rx * 0.96, 284],
        [CX - rx * 0.56, 198],
      ]); // 眼鏡鍊：從鏡腳垂到頸側（只此一人）
    if (a === 'readers')
      H.push([
        [CX - rx * 0.5, top + 18],
        [CX - rx * 0.1, top - 4],
        [CX + rx * 0.2, top - 2],
        [CX + rx * 0.1, top + 16],
      ]); // 推到頭頂的老花眼鏡
  }
  return { head: H, body: S, lit: LIT, edge: EDGE };
}

// 眼鏡只畫線（第 8.4 章：0.8px、不透明度 ≤ 0.6），不進剪影
function glasses(p: JurorLook): Poly[] {
  const ex = CX - 52,
    ey = 190;
  if (p.glasses === 'round')
    return [
      ell(ex, ey, 20, 20, 0, 360, 24),
      [
        [ex + 20, ey],
        [CX + 40, ey - 4],
      ],
    ];
  if (p.glasses === 'square')
    return [
      [
        [ex - 22, ey - 14],
        [ex + 22, ey - 14],
        [ex + 22, ey + 14],
        [ex - 22, ey + 14],
        [ex - 22, ey - 14],
      ],
      [
        [ex + 22, ey - 6],
        [CX + 40, ey - 8],
      ],
    ];
  if (p.glasses === 'cateye')
    return [
      [
        [ex - 24, ey - 18],
        [ex + 20, ey - 10],
        [ex + 16, ey + 12],
        [ex - 18, ey + 12],
        [ex - 24, ey - 18],
      ],
      [
        [ex + 20, ey - 8],
        [CX + 40, ey - 8],
      ],
    ];
  if (p.glasses === 'halfmoon')
    return [
      [
        [ex - 22, ey + 2],
        [ex + 22, ey + 2],
        [ex + 18, ey + 16],
        [ex - 18, ey + 16],
        [ex - 22, ey + 2],
      ],
      [
        [ex + 22, ey + 4],
        [CX + 40, ey - 2],
      ],
    ];
  if (p.glasses === 'big')
    return [
      ell(ex, ey, 28, 28, 0, 360, 28),
      [
        [ex + 28, ey],
        [CX + 40, ey - 4],
      ],
    ];
  if (p.glasses === 'aviator')
    return [
      [
        [ex - 22, ey - 14],
        [ex + 22, ey - 14],
        [ex + 18, ey + 16],
        [ex - 4, ey + 22],
        [ex - 20, ey + 10],
        [ex - 22, ey - 14],
      ],
      [
        [ex + 22, ey - 10],
        [CX + 40, ey - 10],
      ],
    ];
  return [];
}

// ── 姿勢 morph（第 8.2 章，逐字照抄）
const POSE: Record<Pose, [number, number, number, number]> = {
  J1: [0, 0, 0, 0],
  J2: [-14, 21, -18, 6],
  J3: [6, -10, 14, -4],
  J4: [-24, 32, -10, 8],
};
export function morph([px, py]: Pt, pose: Pose): Pt {
  const [deg, drop, dx, dy] = POSE[pose];
  if (pose === 'J1') return [px, py];
  const wH = ss(380, 300, py),
    wS = ss(500, 380, py),
    th = rad(deg);
  const rx = Math.cos(th) * (px - N[0]) - Math.sin(th) * (py - N[1]) + N[0];
  const ry = Math.sin(th) * (px - N[0]) + Math.cos(th) * (py - N[1]) + N[1];
  return [px + wH * (rx - px) + wS * dx, py + wH * (ry - py + drop) + wS * dy];
}

// 第 8.4 章臉光，v 先量化成四階代表值（規格 v2.0 §18，10-09 裁定）
export const band = (v: number) => (v >= 70 ? 85 : v >= 50 ? 60 : v >= 25 ? 40 : 35);
export const shadowPct = (v: number) => (v >= 70 ? 0 : v >= 50 ? 30 : v >= 25 ? 60 : 90);
export const poseFor = (v: number): Pose => (v >= 70 ? 'J3' : v < 50 ? 'J2' : 'J1');
/**
 * 影子的寬（SVG 單位，卡面 400 寬）：量的是頭，不是卡面（10-09 修正）。
 * 左緣 x = CX + rx − p×2rx：30% 吃掉後腦，60% 吃到眼睛後方，90% 只剩臉前緣輪廓光。
 */
export function shadowWidth(p: JurorLook, v: number) {
  const sh = shadowPct(v),
    rx = HEAD[p.head || 'medium'];
  return sh ? 400 - (CX + rx - (sh / 100) * 2 * rx) : 0;
}
/** 刻痕只有五格（0／25／50／75／100），不讓玩家用像素反推數值（第 8.4 章）。 */
export const tick = (v: number) => Math.round(v / 25) * 25;

/** 水平線 y 和多邊形的交點（左右最外的兩個 x）。 */
function spanAt(poly: Poly, y: number): [number, number] | undefined {
  const xs: number[] = [];
  poly.forEach(([x0, y0], i) => {
    const [x1, y1] = poly[(i + 1) % poly.length];
    if ((y0 <= y && y < y1) || (y1 <= y && y < y0))
      xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
  });
  return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : undefined;
}
/**
 * 粗頸接下巴（設計師 #3 12-10 證人立牌第 2 點：頸右直角缺口）：頸比下巴寬時，頸頂角凸在臉外，剪影上是一個直角缺口。
 * 頸寬不變（32px 認人要靠它），在凸出那一側補一塊斜面，從頸頂角斜斜接到下巴上方 18 單位的臉緣，輪廓沒有直角。
 */
function neckUnderJaw(neck: Poly, head: Poly): Poly[] {
  const [tl, tr] = neck;
  const y = tl[1];
  const out: Poly[] = [neck];
  // 頸側沿一條平順的弧接到臉緣（設計師 #3 #544 後續：頸兩側都要平順接到下巴，不留台階或尖角）：
  // 從下巴上方 H 的臉緣出發，逐點往頸側線靠（smoothstep），到頸頂剛好併進頸側（頸頂角不能凸在弧外，否則又是台階）。
  // 只在頸比下巴寬、或下巴只比頸寬一點點（≤ LIP，看起來像台階）時補；下巴明顯蓋過頸就是正常的下顎線，不動。
  const H = 30,
    D = 16,
    LIP = 14,
    C = 12,
    N = 10;
  const side = (sgn: -1 | 1) => {
    const nx = sgn < 0 ? tl[0] : tr[0];
    const at = spanAt(head, y + 2);
    const jaw = at ? (sgn < 0 ? at[0] : at[1]) : undefined;
    if (jaw !== undefined && (jaw - nx) * sgn > LIP) return;
    const pts: Pt[] = [];
    const edge = (yy: number) => {
      const sp = spanAt(head, yy);
      return sp ? (sgn < 0 ? sp[0] : sp[1]) : undefined;
    };
    const bot = sgn < 0 ? neck[3] : neck[2],
      m1 = (bot[0] - nx) / (bot[1] - y);
    if (jaw !== undefined && (jaw - nx) * sgn > 0) {
      // 下巴比頸寬一點：頸接下巴是一個凹角。用 Hermite 曲線從下巴（沿下顎切線）接到頸側（沿頸側斜率），把凹角填圓。
      // 凹角在下顎線跨過頸側線的地方（頭蓋過頸頂，所以在頸頂下面）。
      const nl = (yy: number) => nx + m1 * (yy - y);
      let yj = y;
      while (yj < y + 60 && (edge(yj) ?? nl(yj)) * sgn > nl(yj) * sgn) yj++;
      const y0 = yj - C,
        y1 = yj + C,
        x0 = edge(y0) ?? nx,
        m0 = (edge(y0 + 1) ?? x0) - x0,
        x1 = nl(y1),
        L = y1 - y0;
      for (let k = 0; k <= N; k++) {
        const s = k / N,
          s2 = s * s,
          s3 = s2 * s;
        pts.push([
          (2 * s3 - 3 * s2 + 1) * x0 +
            (s3 - 2 * s2 + s) * L * m0 +
            (-2 * s3 + 3 * s2) * x1 +
            (s3 - s2) * L * m1,
          y0 + s * L,
        ]);
      }
    } else {
      // 頸比下巴寬：頸頂角凸在臉外。從下巴上方 H 的臉緣逐點往頸側靠，剛好在頸頂併進頸側。
      for (let k = 0; k <= N; k++) {
        const t = k / N,
          yy = y - H + t * H,
          hx = edge(yy) ?? nx,
          e = t * t * (3 - 2 * t);
        pts.push([hx + (nx - hx) * e, yy]);
      }
      pts.push([nx, y + D]);
    }
    // 往頸中線收口：這一塊只往外補，不在頸裡留縫。
    const cx = (tl[0] + tr[0]) / 2;
    pts.push([cx, Math.max(y + D, pts[pts.length - 1][1])], [cx, pts[0][1]]);
    out.push(pts);
  };
  side(-1);
  side(1);
  return out;
}

export function shapes(
  p: JurorLook,
  pose: Pose = 'J1',
  turn = false,
  /**
   * 立牌畫法：配件要併進實心剪影外形（設計師 #3 #544 第 2 點）。眼鏡鍊是離開臉側的一條細鍊，
   * 輪廓光沿著它多出一條白線、讀成破圖，立牌不畫它。
   */
  standee = false,
) {
  const h = head(p, turn),
    t = torso(p);
  const up = (poly: Poly): Poly => poly.map(([x, y]): Pt => [x, y - (p.lift || 0)]); // lift：坐高（頸長），頭部整組上下移
  const ex = extras(p, h, t, standee);
  const fill: Poly[] = [
    up(h.pts),
    ...neckUnderJaw(t.neck, up(h.pts)),
    t.sh,
    ...hair(p, h).map(up),
    ...ex.head.map(up),
    ...ex.body,
  ];
  // 眼鏡只用外輪廓表現（設計師 #3 12-10 A1 第 2 點：只准外輪廓光，不畫內線）：近側鏡片併進剪影，
  // 前緣比臉側多凸出 6 個卡面單位，輪廓上才看得出鏡框。
  const lens = !turn && p.glasses ? glasses(p)[0] : undefined;
  if (lens) {
    const near = h.pts.filter(([, y]) => y > 170 && y < 210);
    const face = near.length ? Math.min(...near.map(([x]) => x)) : CX - 90;
    const dx = Math.min(0, face - 6 - Math.min(...lens.map(([x]) => x)));
    fill.push(up(lens.map(([x, y]): Pt => [x + dx, y])));
  }
  if (pose === 'J3')
    fill.push([
      [N[0] - 120, 436],
      [N[0] + 120, 436],
      [N[0] + 124, 500],
      [N[0] - 124, 500],
    ]); // 抱胸前臂
  const m = (poly: Poly) => poly.map((q) => morph(q, pose));
  const lit = [
    ...ex.lit.filter((q) => q[0][1] < 400).map(up),
    ...ex.lit.filter((q) => q[0][1] >= 400),
  ];
  return {
    edge: ex.edge.map(m),
    lit: lit.map(m),
    fill: fill.map(m),
    glasses: turn ? [] : glasses(p).map(up).map(m),
    // 轉頭時是近窗那隻眼睛（臉轉到右邊，眼睛跟著到頭心右側）。
    eye: m(
      up(
        turn ? ell(h.cx + h.rx * 0.42, 192, 8, 5, 0, 360, 16) : ell(CX - 52, 190, 9, 5, 0, 360, 16),
      ),
    ),
    head: h,
  };
}

// ── 主要角色的「光的個性」（第 7.6 章鉤子表那一欄；設計師 10-09：不照搬陪審團的左側主光）
// rim：輪廓光畫在哪些區域；key：受光區是剪影減去往 key 方向平移的自己；k：那盞燈的色溫權杖。陪審員沒有 light，走原本的左側主光。
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
interface Light {
  k: string;
  key?: [number, number];
  side: 'left' | 'right' | 'both';
  rim: Rect[];
  flat?: boolean;
  extra?: { k: string; rim: Rect[] };
}
export const LIGHT: Record<string, Light> = {
  window: {
    k: '--k-window,#ffe2c0',
    key: [40, 0],
    side: 'left',
    rim: [R(0, 90, 215, 252), R(0, 0, 262, 114), R(0, 372, 160, 60)],
  }, // 西窗 4800K 標準（瑞秋、蘇菲）
  back: {
    k: '--k-daylight,#fff4ea',
    key: [-30, 0],
    side: 'right',
    rim: [R(CX, 0, 400 - CX, 330), R(0, 0, 400, 96), R(290, 372, 110, 60)],
  }, // 海爾：永遠逆光，輪廓沿後腦與頭頂，臉比髮線暗
  backrim: {
    k: '--k-window,#ffe2c0',
    key: [-24, 0],
    side: 'right',
    rim: [
      R(0, 0, 400, 100),
      R(CX + 20, 0, 400 - CX - 20, 340),
      R(0, 60, 140, 200),
      R(290, 372, 110, 60),
    ],
  }, // 盧卡斯：背影與輪廓光，瀏海邊緣亮起
  right: {
    k: '--k-overcast,#c9d3e2',
    key: [-40, 0],
    side: 'right',
    rim: [R(200, 0, 200, 342), R(280, 372, 120, 60)],
  }, // 莫羅：側光從背面（右）來，高馬尾亮出來
  side: {
    k: '--k-overcast,#c9d3e2',
    key: [52, 0],
    side: 'left',
    rim: [R(0, 0, 230, 342), R(0, 372, 170, 70)],
  }, // 蘿莎：窗邊側光、反差最高
  top: {
    k: '--k-fluoro,#e4efe2',
    key: [0, 40],
    side: 'both',
    rim: [R(0, 0, 400, 150), R(0, 360, 400, 34)],
  }, // 頂光（普萊斯、柯瓦斯基）
  bench: {
    k: '--k-fluoro,#e4efe2',
    key: [0, 40],
    side: 'both',
    rim: [R(0, 0, 400, 150), R(0, 360, 400, 34)], // 雷耶斯：頂光＋綠罩桌燈從紙面反射到下巴的暖光
    extra: { k: '--k-tungsten,#ffb46b', rim: [R(110, 316, 108, 34)] },
  },
  // 平光：受光區不平移，整顆頭臉均勻染色；輪廓光左右等寬（設計師 10-09）
  flat: {
    k: '--k-fluoro,#e4efe2',
    flat: true,
    side: 'both',
    rim: [R(0, 112, 400, 230), R(0, 372, 400, 60)],
  }, // 伊森：看守所平光下最沒地方躲的人
  front: {
    k: '--k-dusk,#ffc387',
    flat: true,
    side: 'both',
    rim: [R(0, 0, 400, 342), R(0, 372, 400, 60)],
  }, // 惠特洛克：全劇唯一永遠正面全亮，頭頂一整圈也亮
  lamp: {
    k: '--k-tungsten,#ffb46b',
    flat: true,
    side: 'both',
    rim: [R(0, 112, 400, 230), R(0, 372, 400, 60)],
  }, // 戴文：檯燈，全劇最平最暖
  neutral: {
    k: '--k-neutral,#f5f3ee',
    flat: true,
    side: 'both',
    rim: [R(0, 112, 400, 230), R(0, 372, 400, 60)],
  }, // 布魯克斯：中性平光（誠實）
  // 次要角色：照身分給燈（設計師 10-09），鉤子都長在受光側
  screen: {
    k: '--k-screen,#b9ccff',
    key: [40, 0],
    side: 'left',
    rim: [R(0, 84, 215, 258), R(0, 372, 160, 60)],
  }, // 普莉亞：鑑識室螢幕光從前方，額前的齊瀏海也照到（鉤子在受光側，設計師第二輪）
  sodium: {
    k: '--k-sodium,#ff8a1e',
    key: [40, 0],
    side: 'left',
    rim: [R(0, 60, 230, 282), R(0, 0, 262, 110), R(0, 372, 160, 60)],
  }, // 奧瑪：夜裡街燈
  daylight: {
    k: '--k-daylight,#fff4ea',
    key: [48, 0],
    side: 'left',
    rim: [R(0, 60, 230, 282), R(0, 0, 262, 110), R(0, 372, 160, 60)],
  }, // 卡爾德：頂樓辦公室晨光
  overcast: {
    k: '--k-overcast,#c9d3e2',
    key: [40, 0],
    side: 'left',
    rim: [R(0, 60, 230, 282), R(0, 0, 262, 110), R(0, 372, 160, 60)],
  }, // 維加：陰天
  desk: {
    k: '--k-neutral,#f5f3ee',
    key: [30, -24],
    side: 'left',
    rim: [R(0, 150, 232, 240), R(0, 372, 170, 60)],
  }, // 崔佛：辦公桌上的 LED 檯燈從前下方打上來（不是頂光，設計師第二輪），襯衫領尖亮起
  counsel: {
    k: '--k-window,#ffe2c0',
    key: [40, -10],
    side: 'left',
    rim: [R(0, 60, 232, 330), R(0, 372, 160, 60)],
  }, // 奧卡福：法院走廊的低角度窗光，從前方略低處來，下巴的山羊鬍讀得到（設計師第二輪）
  hospital: {
    k: '--k-fluoro,#e4efe2',
    key: [0, 40],
    side: 'both',
    rim: [R(0, 0, 400, 150), R(0, 150, 150, 80), R(0, 360, 400, 34)],
  }, // 醫師：醫院日光燈頂光，額前也亮
};

// 暖燈裸色在黃色禁區（設定集第 2 章：色相 50–100°、C* > 30 時 L* ≤ 68）：鎢絲、黃昏的輪廓光、眼神光、
// 配件受光都壓不透明度，乘上剪影的黑之後才落在禁區外（設計師第二輪：tungsten ≤ .80、dusk ≤ .75）。
const CAP: Record<string, number> = { '--k-tungsten': 0.8, '--k-dusk': 0.75 };
export const inkOpacity = (k: string, base: number) => Math.min(base, CAP[k.split(',')[0]] ?? 1);
/** 剪影本體的顏色：輪廓光、眼神光都疊在它上面。 */
export const SIL = INKS.ink;
/** 陪審長手上的紙：背著窗光，壓在暗的木牆上看得出是紙，不搶字幕。 */
const SHEET = INKS.paper;
/**
 * 立牌畫法的輪廓光寬（卡面單位）：畫面上 32px 以下 1px、72px 以上 1.3px，中間線性（設計師 #3 12-10 A1：
 * 72px 用 7.2、32px 用 12.5）。卡面是 400 寬的 viewBox，所以要照顯示寬度換算。
 */
export const standeeRim = (px: number) =>
  +((400 / px) * Math.min(1.3, Math.max(1, 1 + ((px - 32) / 40) * 0.3))).toFixed(2);

const d = (poly: Poly, close = true) =>
  'M' + poly.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + (close ? 'Z' : '');

/**
 * 立牌畫法的輪廓光色：暖色燈（鎢絲、黃昏、鈉燈）在介面上會和黃色主鈕搶（設計師 #3 12-10 A1 第 3 點），
 * 色相 20–110° 的一律壓成低彩度暖白（C* ≤ 12，L* 不動），離 ycheck 黃區（C* > 30）很遠。冷色燈照原色。
 */
export function softRim(hex: string): string {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const X = (0.4124 * lin[0] + 0.3576 * lin[1] + 0.1805 * lin[2]) / 0.95047,
    Y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2],
    Z = (0.0193 * lin[0] + 0.1192 * lin[1] + 0.9505 * lin[2]) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const L = 116 * f(Y) - 16;
  let a = 500 * (f(X) - f(Y)),
    b = 200 * (f(Y) - f(Z));
  const C = Math.hypot(a, b),
    h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (h < 20 || h > 110 || C <= 12) return hex;
  a *= 12 / C;
  b *= 12 / C;
  const fy = (L + 16) / 116,
    fx = fy + a / 500,
    fz = fy - b / 200;
  const fi = (t: number) => (t > 6 / 29 ? t ** 3 : 3 * (6 / 29) ** 2 * (t - 4 / 29));
  const [x, y, z] = [fi(fx) * 0.95047, fi(fy), fi(fz) * 1.08883];
  const rl = [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ];
  return (
    '#' +
    rl
      .map((v) => {
        const u = Math.min(1, Math.max(0, v));
        const g = u <= 0.0031308 ? u * 12.92 : 1.055 * u ** (1 / 2.4) - 0.055;
        return Math.round(g * 255)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}

/**
 * 一張卡面的 SVG（viewBox 400×500）。影子不在這裡：影子要能 300ms 移動（--dur-shadow），
 * 由元件疊一層 HTML 遮罩（參考實作把影子畫在 SVG 裡，形狀與羽化照抄到 CSS）。
 * bg：卡面底色；法庭鏡頭裡的立牌疊在機位底圖上，不畫底。
 * rim：輪廓光的寬（卡面單位，400 寬）。卡面 56–72px 時 8 剛好；鏡頭裡照顯示寬度換算，讓畫面上是 1–1.5px（設計師 P3 裁定）。
 * part：法庭鏡頭把立牌拆兩層——body 是剪影本體，light 是它接到的光（受光染色、輪廓光、配件、眼神光），
 * light 那層再乘上算圖給的受光圖，被百葉窗、盧卡斯的影子擋掉的地方就沒有輪廓光（第 7 章 :166）。
 * turn：轉頭（援引緘默權）。stretch：給算圖用的立牌貼圖，照「轉過以後的投影寬度」先橫向拉寬
 * （1 / cos 立牌轉角），立牌在 3D 裡轉過去以後畫面上才不會變扁（機位審查 review-v1 第 2 條）。
 * 這是貼圖的預先變形，不是姿勢：姿勢照舊用頂點 morph。輪廓光也一起拉寬，轉過去以後剛好回到原本的寬。
 */
export function svg(p: JurorLook, o: SvgOptions = {}): string {
  // 同一個人、同一組參數畫出來的字串永遠一樣：每次點擊都重算十幾個人的外形很貴，記住就好。
  let drawn = drawnSvg.get(p);
  if (!drawn) drawnSvg.set(p, (drawn = new Map()));
  const key = JSON.stringify(o);
  let out = drawn.get(key);
  if (out === undefined) {
    if (drawn.size >= SVG_MAX) drawn.clear();
    drawn.set(key, (out = drawSvg(p, o)));
  }
  return out;
}
type SvgOptions = {
  v?: number;
  pose?: Pose;
  uid?: string;
  bg?: boolean;
  rim?: number;
  /** shade：小卡在懷疑影子裡的樣子（JuryBox）。 */
  part?: 'all' | 'body' | 'light' | 'shade';
  turn?: boolean;
  /** 陪審席鏡頭：坐在椅子上、或站起來宣讀的側面輪廓（drawn.ts）。 */
  seat?: Seat;
  stretch?: number;
  /** 眼神光那一點的邊長（卡面單位）。鏡頭條裡照顯示寬度換算，畫面上至少 2×2 px（設計師轉頭審查）。 */
  catchSize?: number;
  /**
   * 軀幹在卡面底邊以下再往下延伸幾個卡面單位（同寬、同剪影色，不受光）。鏡頭裡的立牌只畫到肩膀，
   * 證人席欄杆和前板之間會露出平切的底邊（v93 關卡 1）；延伸段藏到前板後面。陪審員卡不用。
   */
  below?: number;
  /**
   * 畫法。standee：和底圖立牌同一套（實心 #07090c＋沿受光側連續的細輪廓光，無眼神光、無受光染色；
   * 設計師 #3 12-10 第一集完整版 A1）。card：舊的頭像卡畫法（分區輪廓光＋眼神光）。
   */
  look?: 'card' | 'standee';
  /** 立牌畫法的輪廓光色：法庭鏡頭用機位 json 各時段的 rim_color（場景裡實際的燈），不用人物自己的燈。 */
  rimColor?: string;
  /** 立牌畫法的受光方向（畫面座標，指向光源；y 往下為正）：法庭鏡頭用機位 json 的 rim_dir，不用人物自己的燈。 */
  rimDir?: readonly [number, number];
};
const drawnSvg = new WeakMap<JurorLook, Map<string, string>>();
/** 卡片比鏡頭裡的立牌近多少（以臉的中心放大）。 */
const CARD_ZOOM = 1.28;
/** 每個人最多記幾種畫法。 */
const SVG_MAX = 40;

function drawSvg(
  p: JurorLook,
  {
    v = 60,
    pose,
    uid = p.id,
    bg = true,
    rim = 8,
    part = 'all',
    turn = false,
    seat,
    stretch = 1,
    catchSize = 5,
    below = 0,
    look = 'card',
    rimColor,
    rimDir,
  }: SvgOptions,
): string {
  pose = pose || poseFor(v);
  const s = shapes(p, pose, turn, look === 'standee'),
    vb = band(v),
    tt = Math.min(1, Math.max(0, (vb - 35) / 50));
  const L = p.light ? LIGHT[p.light] : undefined,
    K = L ? L.k : '--k-window,#ffe2c0', // 色溫只染一次：眼神光、前臂、配件都跟這盞燈
    hex = (k: string) => k.split(',')[1];
  const key = 10 + 46 * tt,
    rimTop = 225 - 135 * tt; // 第 8.4 章 keyWidth、rimTop
  const sil = s.fill.map((q) => `<path d="${d(q)}"/>`).join(''); // 每塊各自一條 path：合成一條會因繞向相反挖出洞
  // 卡面底邊上的剪影寬度：延伸段從這裡接下去，左右緣和肩線連續，沒有轉折。
  // 照坐著的人：先往外鼓到手肘（上臂，每邊多肩寬的 2%，合計約 4%），再收回肩寬，直直接到前板後面（設計師 2026-11-06）。
  const foot = s.fill.flat().filter(([, y]) => y >= 498);
  const footX = foot.map(([x]) => x);
  const tail = (() => {
    if (below <= 0 || !foot.length) return '';
    const l = Math.min(...footX),
      r = Math.max(...footX),
      bulge = (r - l) * 0.02,
      elbow = 500 + Math.min(130, below * 0.6),
      end = 500 + below,
      f = (n: number) => n.toFixed(1);
    // 二次曲線的控制點往外推 2 倍，曲線最外側剛好多出 bulge；起點略高於 500，和卡面重疊一點，不留縫。
    return `<path d="M${f(l)} 498Q${f(l - 2 * bulge)} ${f((498 + elbow) / 2)} ${f(l)} ${f(elbow)}L${f(l)} ${f(end)}L${f(r)} ${f(end)}L${f(r)} ${f(elbow)}Q${f(r + 2 * bulge)} ${f((498 + elbow) / 2)} ${f(r)} 498Z"/>`;
  })();
  if (look === 'standee') {
    // 輪廓光：剪影減去「往背光方向平移 rim 的自己」＝沿受光側一圈連續的細邊（立牌 standee.py edge_band 同一個做法）。
    const v0: [number, number] = rimDir
      ? [-rimDir[0], -rimDir[1]]
      : L?.key
        ? L.key
        : L?.flat || L?.side === 'both'
          ? [0, 1]
          : L?.side === 'right'
            ? [-0.85, 0.5]
            : [0.85, 0.5];
    const n0 = Math.hypot(v0[0], v0[1]) || 1;
    const tx = (v0[0] / n0) * rim,
      ty = (v0[1] / n0) * rim + (!rimDir && L?.key && !L.key[1] ? rim * 0.45 : 0);
    const rc = softRim(rimColor ?? hex(K));
    // 配件自己接光（珍珠、口袋巾上緣）照舊；眼鏡不畫內線（已併進剪影外輪廓）。
    const accS = s.lit
      .map((q) => `<path d="${d(q)}" fill="${rc}" opacity="${inkOpacity(K, 0.8)}"/>`)
      .join('');
    // 卡底：中間調、帶這盞燈個性的極淡漸層（像立牌放在底圖上），外圈對剪影 L* 差 ≥ 20（設計師 #3 A1 第 1 點）。
    const gx = 200 - (tx / (rim || 1)) * 150,
      gy = 250 - (ty / (rim || 1)) * 150;
    const cardBg = `<radialGradient id="bg-${uid}" gradientUnits="userSpaceOnUse" cx="${+gx.toFixed(1)}" cy="${+gy.toFixed(1)}" r="420"><stop offset="0" stop-color="${rc}" stop-opacity=".22"/><stop offset="1" stop-color="${rc}" stop-opacity="0"/></radialGradient>`;
    const ground = bg
      ? `<rect width="400" height="500" fill="#3f464e"/><rect width="400" height="500" fill="url(#bg-${uid})"/>`
      : '';
    /** 低頭寫筆記：卡底邊露出來的那一角紙。 */
    const notes = `<path d="M150 470h140v30h-140z" fill="${rc}" opacity=".4"/>`;
    // 有輪廓的人（drawn.ts，3D 人體投影）都用它，鏡頭裡的立牌和卡片是同一個人；沒有的才用參數拼。
    // 鏡頭裡（不畫卡底）肩膀可以比卡面寬，軀幹一路畫到前板後面，不必另接延伸段；卡片裁在卡面裡。
    const hand = drawn(p, turn, seat);
    if (hand) {
      // 坐高差：整個人一起上下移，脖子不拉長；陪審席的坐姿是照椅子擺的，不再移。
      const lift = seat ? 0 : (p.lift || 0) * 0.35;
      // 卡片很小：鏡頭往前推，臉大約佔卡面一半寬，陰影照頭寬（shadowWidth）才對得準。
      const near = ([x, y]: Pt): Pt =>
        bg ? [CX + (x - CX) * CARD_ZOOM, CY + (y - CY) * CARD_ZOOM] : [x, y];
      const body = hand
        .map((q) => `<path d="${d(q.map(([x, y]) => near(morph([x, y - lift], pose))))}"/>`)
        .join('');
      const card = bg && cardOf(p);
      if (card)
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" class="juror-svg" data-look="standee" data-drawn="" data-pose="${pose}" aria-hidden="true" focusable="false">
${part === 'shade' ? drawShade(body) : drawCard(p, card, { body, uid, rim: rim * 1.3, move: ([x, y]) => near(morph([x, y - lift], pose)) })}
${pose === 'J4' ? `<path d="M150 470h140v30h-140z" fill="${INKS.paper}"/>` : ''}</svg>`;
      /** 陪審長手上的裁決書：背光的紙，不是剪影色，站著的人在讀什麼才看得出來。 */
      const sheet =
        seat === 'stand'
          ? `<g class="verdict-sheet" fill="${SHEET}">${drawnSheet(p)
              .map((q) => `<path d="${d(q)}"/>`)
              .join('')}</g>`
          : '';
      const h = 540 + below,
        area = bg
          ? // 左邊多畫 40：刻痕條上的小臉往右移一成（court.css .jb-peek），移出來的那一段照樣有光。
            'x="-40" y="0" width="440" height="500"'
          : // 站著的人（陪審長）整個人都在：往上多出半個人，腳在前排後面。
            seat === 'stand'
            ? 'x="-600" y="-500" width="1200" height="2200"'
            : `x="${seat ? -300 : -80}" y="-40" width="${seat ? 1000 : 580}" height="${h}"`;
      // 版畫：受光側一片深藍網點做體積（離光越遠點越小），最外緣一條紙色細邊。底圖立牌（tools/print）同一個做法。
      const away = (w: number) =>
        `translate(${+((tx / (rim || 1)) * w).toFixed(2)} ${+((ty / (rim || 1)) * w).toFixed(2)})`;
      const cell = +(rim * 2.6).toFixed(2);
      // 坐著的人手臂和身體之間有縫：縫的另一邊不描，細邊只留在受光側最外面那一圈（設計師 #4：斷開的線浮在暗處）。
      const far = seat
        ? Array.from(
            { length: 12 },
            (_, i) => `<use href="#far-${uid}" x="${Math.sign(tx) * 18 * (i + 1)}"/>`,
          ).join('')
        : '';
      const blockOf = (name: 'skin' | 'white' | 'deep' | 'blue' | 'ink') =>
        block(p, seat ?? (turn ? 'turn' : 'front'), name)
          .map((q) => d(q))
          .join('');
      const up = `transform="translate(0 ${+-lift.toFixed(1)})"`;
      // 服裝比皮膚暗一階，網點只留在受光的窄邊；臉、脖子和手的網點照舊（設計師 #4：同一片藍看起來像沒穿服裝）。
      const skin = blockOf('skin');
      // 盧卡斯的臉是毛色，淺，背光面也留一半網點；眼睛、鼻子是墨色，畫在亮邊上面。
      const face = blockOf('ink');
      const wide = `<g fill="#f00">${body}</g><g filter="url(#soft-${uid})" transform="${away(62)}">${body}</g>`;
      const lit = skin
        ? `<g fill="#d00">${body}</g><g filter="url(#edge-${uid})" transform="${away(24)}">${body}</g><g clip-path="url(#skin-${uid})">${wide}${face ? `<g fill="#900" style="mix-blend-mode:lighten">${body}</g>` : ''}</g>`
        : wide;
      const defs = `${skin ? `<clipPath id="skin-${uid}"><path ${up} d="${skin}"/></clipPath><filter id="edge-${uid}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="12"/></filter>` : ''}<filter id="soft-${uid}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="38"/></filter>
<radialGradient id="cone-${uid}"><stop offset="0" stop-color="#0f0"/><stop offset="1" stop-color="#000"/></radialGradient>
<pattern id="dots-${uid}" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="${cell / 2}" cy="${cell / 2}" r="${+(cell * 0.71).toFixed(2)}" fill="url(#cone-${uid})"/></pattern>
<filter id="print-${uid}" filterUnits="userSpaceOnUse" ${area} color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 7 7 0 0 -6.5"/></filter>
<mask id="tone-${uid}" maskUnits="userSpaceOnUse" ${area}><g filter="url(#print-${uid})"><rect ${area} fill="url(#dots-${uid})"/><g style="mix-blend-mode:screen">${lit}</g></g></mask>
<mask id="rim-${uid}" maskUnits="userSpaceOnUse" ${area}><g fill="#fff">${body}</g><g fill="#000" id="far-${uid}" transform="${away(rim)}">${body}</g>${far}</mask><clipPath id="in-${uid}">${body}</clipPath>`;
      // 頭髮整塊墨色，臉才和頭髮分得開（設計師 #4：同一塊時像戴頭套）。
      const hair = seat
        ? block(p, seat, 'hair')
            .map((q) => d(q))
            .join('')
        : hairOf(p, turn);
      const hairInk = hair
        ? `<path class="hair" fill="${SIL}" fill-rule="evenodd" ${up} d="${hair}"/>`
        : '';
      const collar = `<path fill="${INKS.deep}" ${up} d="${blockOf('deep')}"/>${face ? `<path fill="${INKS.blue}" ${up} d="${blockOf('blue')}"/>` : ''}<path fill="${INKS.paper}" ${up} d="${blockOf('white')}"/>`;
      const light = `<g clip-path="url(#in-${uid})"><rect ${area} fill="${INKS.deep}" mask="url(#tone-${uid})"/>${skin ? collar : ''}${hairInk}</g><rect ${area} fill="${INKS.paper}" mask="url(#rim-${uid})"/>${face ? `<path fill="${SIL}" ${up} d="${face}"/>` : ''}`;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" overflow="visible" class="juror-svg" data-look="standee" data-drawn="" data-pose="${pose}"${turn ? ' data-turn=""' : ''} aria-hidden="true" focusable="false">
<defs><clipPath id="cut-${uid}-${part}"><rect ${area}/></clipPath>${part !== 'body' ? defs : ''}</defs>
<g clip-path="url(#cut-${uid}-${part})">${part !== 'light' ? `<g class="silhouette" fill="${SIL}">${body}</g>${sheet}` : ''}${part !== 'body' ? light : ''}</g>
</svg>`;
    }
    const wideS = stretch !== 1;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${+(400 * stretch).toFixed(2)} 500"${tail ? ' overflow="visible"' : ''} class="juror-svg" data-look="standee" data-pose="${pose}"${turn ? ' data-turn=""' : ''} aria-hidden="true" focusable="false">${wideS ? `<g transform="scale(${+stretch.toFixed(4)} 1)">` : ''}
<defs>${bg ? cardBg : ''}<mask id="rim-${uid}"><rect width="400" height="500" fill="#000"/><g fill="#fff">${sil}</g><g fill="#000" transform="translate(${+tx.toFixed(2)} ${+ty.toFixed(2)})">${sil}${tail}</g></mask></defs>
${ground}
${part !== 'light' ? `<g class="silhouette" fill="${SIL}">${sil}${tail}</g>` : ''}
${
  part !== 'body'
    ? `<rect width="400" height="500" fill="${rc}" opacity=".9" mask="url(#rim-${uid})"/>
${accS}${pose === 'J3' ? `<path d="${d([morph([N[0] - 120, 436], 'J3'), morph([N[0] + 120, 436], 'J3')], false)}" stroke="${rc}" stroke-width="${+(rim * 0.6).toFixed(2)}" opacity=".85" fill="none"/>` : ''}${pose === 'J4' ? notes : ''}`
    : ''
}
${wideS ? '</g>' : ''}</svg>`;
  }
  const rects = (rs: Rect[]) =>
    rs.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`).join('');
  // 受光區：剪影減去往光的方向平移的自己；平光不平移，整顆頭臉均勻染色（頭以下不染）。
  const unlit = L?.flat
    ? '<rect y="345" width="400" height="155" fill="#000"/>'
    : `<g fill="#000" transform="translate(${L?.key ? L.key.join(' ') : key.toFixed(1) + ' 0'})">${sil}</g>`;
  const rimClip = L
    ? rects(L.rim)
    : `<rect x="0" y="${rimTop.toFixed(1)}" width="215" height="${(342 - rimTop).toFixed(1)}"/>${rimTop < CY ? `<rect x="0" y="0" width="262" height="${(rimTop + 24).toFixed(1)}"/>` : ''}<rect x="0" y="372" width="160" height="60"/>`;
  const side = L?.side ?? 'left';
  const armClip =
    side === 'left'
      ? '<rect x="0" y="380" width="215" height="120"/>'
      : side === 'right'
        ? '<rect x="185" y="380" width="215" height="120"/>'
        : '<rect x="0" y="380" width="400" height="120"/>';
  const rimFilter = (id: string, color: string, dx: number) =>
    `<filter id="${id}" x="-5%" y="-5%" width="110%" height="110%"><feMorphology in="SourceAlpha" operator="erode" radius="${+rim.toFixed(2)}" result="er"/><feComposite in="SourceAlpha" in2="er" operator="out" result="edge"/><feOffset in="edge" dx="${+((dx * rim) / 8).toFixed(2)}" result="sh"/><feComposite in="sh" in2="SourceAlpha" operator="in" result="band"/><feFlood flood-color="${color}"/><feComposite in2="band" operator="in"/></filter>`;
  const extra = L?.extra;
  const notes =
    pose === 'J4' ? `<path d="M150 470h140v30h-140z" fill="var(${K})" opacity=".4"/>` : '';
  // 配件自己接光（珍珠、口袋巾上緣）：只在那盞燈照得到的一側；不進 32px 測試。
  const acc =
    s.lit
      .map((q) => `<path d="${d(q)}" fill="var(${K})" opacity="${inkOpacity(K, 0.8)}"/>`)
      .join('') +
    s.edge
      .map(
        (q) =>
          `<path d="${d(q, false)}" fill="none" stroke="var(${K})" stroke-width="7" opacity=".5"/>`,
      )
      .join('');
  const wide = stretch !== 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${+(400 * stretch).toFixed(2)} 500"${tail ? ' overflow="visible"' : ''} class="juror-svg" data-pose="${pose}"${turn ? ' data-turn=""' : ''} aria-hidden="true" focusable="false">${wide ? `<g transform="scale(${+stretch.toFixed(4)} 1)">` : ''}
<defs>
 <mask id="lit-${uid}"><rect width="400" height="500" fill="#000"/><g fill="#fff">${sil}</g>${unlit}</mask>
 ${rimFilter(`rim-${uid}`, hex(K), side === 'left' ? -2 : side === 'right' ? 2 : 0)}
 <clipPath id="rimclip-${uid}">${rimClip}</clipPath>
 <clipPath id="armclip-${uid}">${armClip}</clipPath>${extra ? `<clipPath id="xclip-${uid}">${rects(extra.rim)}</clipPath>${rimFilter(`xrim-${uid}`, hex(extra.k), 0)}` : ''}
</defs>
${bg ? '<rect width="400" height="500" fill="var(--cine-bg,#06080b)"/>' : ''}
${part !== 'light' ? `<g class="silhouette" fill="${SIL}">${sil}${tail}</g>` : ''}
${
  part !== 'body'
    ? `<rect width="400" height="500" fill="var(${K})" opacity="${L?.flat ? '.06' : '.10'}" mask="url(#lit-${uid})"/>
<g clip-path="url(#rimclip-${uid})"><g filter="url(#rim-${uid})" opacity="${inkOpacity(K, 0.9)}">${sil}</g></g>${extra ? `<g clip-path="url(#xclip-${uid})"><g filter="url(#xrim-${uid})" opacity="${inkOpacity(extra.k, 0.9)}">${sil}</g></g>` : ''}
${acc}${s.glasses.map((q) => `<path d="${d(q, false)}" fill="none" stroke="#c9ced6" stroke-width="5.7" opacity=".5"/>`).join('')}
${pose === 'J4' || shadowPct(v) >= 90 ? '' : `<path d="${d(s.eye)}" fill="#1a1f26"/>${catchSize > 0 ? `<rect x="${(s.eye[0][0] - 12).toFixed(1)}" y="${(s.eye[0][1] - 4).toFixed(1)}" width="${+catchSize.toFixed(1)}" height="${+catchSize.toFixed(1)}" fill="var(${K})" opacity="${inkOpacity(K, 0.9)}"/>` : ''}`}
${notes}
${pose === 'J3' ? `<path clip-path="url(#armclip-${uid})" d="${d([morph([N[0] - 120, 436], 'J3'), morph([N[0] + 120, 436], 'J3')], false)}" stroke="var(${K})" stroke-width="9.3" opacity="${inkOpacity(K, 0.85)}" fill="none"/>` : ''}`
    : ''
}

${wide ? '</g>' : ''}</svg>`;
}
