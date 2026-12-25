import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useCallback,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { Relation } from '../engine/constants';
import { useLang, useT } from '../i18n';
import { durUi, reducedMotion } from './a11y';
import { scrollPageTo } from './pageScroll';
import { PhotoLogLine, type PhotoRecord } from './Dossier';
import { useScope } from './lang';
import { chineseLines, fitLine, prose } from './prose';
import { nameUnits, proseUnits } from './lineUnits';
import './cork.css';
import { JurySketch, type JuryCard } from './sketch/JurySketch';
import { hasPrint, Print, printRatio } from './prints';

/**
 * 證據板（設定集第 9 章 RD-ART-0903）：一塊軟木板，一盞 2700K 吊燈打在中央。
 * 正在比對的兩張卡（A、B）推進光圈；其他卡退到邊緣、變暗；連過的線是紅（矛盾）、綠（支持）棉線。
 * 合成順序：軟木 → 線 → 卡 → 吊燈（multiply＋soft-light）→ 標記層（槽位標籤、黑條、關係結），標記層不被調光。
 */

export type CorkItem = {
  id: string;
  name: string;
  /** 小卡放不下全名時的短名（劇本 card.short）。 */
  short?: string;
  kind: string;
  text?: string;
  source?: string;
  date?: string;
  time?: string;
  image?: string;
  /** 照片紀錄表（設計師 P2-6）：照片卡的卡名下面一行。 */
  photo?: PhotoRecord;
  /** 有證物袋的卡，光圈裡可以放大檢視。 */
  bag?: unknown;
};

/** 板上連過的線：兩張卡加一種關係。 */
export type CorkLink = { a: CorkItem; b: CorkItem; relation: Relation };

/** 還沒到手、但已經提得出聲請的卡：黑條佔位。 */
export type CorkPending = { id: string; name: string; why: string };

/**
 * 邊緣的位置（板寬、板高的百分比）：左右兩欄、每欄三格，比對中的兩張在中間的光圈裡。
 * 原本上下中間各有一格，比對位置中以後卡會被那兩張壓住半張（設定集第 9 章 :74「其他卡退到邊緣」），改成兩欄。
 */
const EDGE: [number, number][] = [
  [3, 3], // 左上
  [3, 35], // 左中（和左上一條線）
  [80, 3], // 右上
  [80, 35], // 右中（和右上一條線）
  [3, 67], // 左下（黑條佔位優先）
  [80, 67], // 右下
];
const CARD_W = 17; // 邊緣卡寬（%）
const FOCUS_W = 19; // 光圈卡寬（%），再放大 1.15 倍
const FOCUS_SCALE = 1.15;
/**
 * 板子內寬（px）小於這個就用手機的板面（設計師 P2-6 r5：小籤不壓照片、不蓋圖釘）。
 * 光圈卡半寬 19% × 1.15 ÷ 2 ＝ 板寬 10.9%，要放得下：邊距 8＋最寬的籤（英文「Zoom」約 49）＋2＋圖釘半徑 6.3 ≈ 65px。
 */
const ROOMY = 600;
/**
 * 比對位（設計師 P2-6 r5、設定集第 9 章 :74「正在比對的兩張推進光圈」）：兩張對光圈中心左右對稱，
 * 中間只留關係結的寬度：直條最寬是英文的 28px，兩側各 4px（POOL_GAP）。
 * 上下把兩張裡較高的那張置中在光圈中心（RD-ART-0903 (700, 430)／1400×875）。
 * 卡高隨字數、語言、字型載入而變，所以量實際的卡高再算上緣（見 Cork 的 cardH）；還沒量到時用下面的預設。
 * 光圈半徑 360/1400 板寬，兩張 1.15 倍的卡放不進半徑的 85%（量過：最外角約 115%），設計師改成影像中心在 60% 以內（impl/p2-6/r5/designer-review.md 更正段）。
 */
const POOL_GAP = 36;
/** 光圈半徑（板寬的比例，RD-ART-0903 360/1400）。 */
const POOL_R = 360 / 1400;
/** 影像中心離光圈中心最多半徑的幾成（設計師 60%；留 2% 給卡片傾角和取整）。 */
const IMG_IN = 0.58;
const focusX = (w: number) =>
  [-1, 1].map(
    (side) =>
      50 +
      side * ((w ? (POOL_GAP / 2 / w) * 100 : 2.75) + (FOCUS_W * FOCUS_SCALE) / 2) -
      FOCUS_W / 2,
  );
const FOCUS_TOP = 27;
/** 手機：兩張卡佔滿光圈（寬 44%，左右各留 4%）。 */
const COMPACT_X = [4, 52];
/**
 * 手機的板子加高成 4:5，下半部是牌架（設計師 #2 裁定 M1）：同一塊軟木板，上面兩張推進光圈，牌架就是「邊緣」。
 * 牌架 3 欄 × 2 列、每格 4:3（板內寬 330 時約 100×75，觸控 ≥ 44），一頁 6 張，換頁一次一整頁。
 */
// 牌架一頁六張：三欄兩列；窄手機的格子放不下整句卡名，改兩欄三列（Issue 764）。英文字長，360 就要改。
const RACK_PER = 6;
const rackCols = (w: number, en: boolean) => (w && w < (en ? 290 : 255) ? 2 : 3);
const RACK_PAD = 8; // 牌架離板邊（px）
const RACK_GAP = 6; // 格與格（px）
const RACK_DOTS = 44; // 頁碼點那一列的高（px）＝ 觸控範圍 44，只有超過一頁才佔位
const META_H = 15; // 牌架卡名底下那一行時間或出處（px）
const TOP_PAD = 16; // 比對的兩張（手機）離板下緣（px）
const POOL_TO_RACK = 30; // 比對的兩張下緣到牌架上緣至少留這麼多軟木（px）
/**
 * 手機的光圈是圓：中心在 A／B 正中，A／B 最亮；半徑大到照得到牌架兩列（v100 第二道關卡 G7：牌架原本落在暗處，字讀不到）。
 * 牌架最遠的角落在半徑的 RACK_AT 以內，那裡卡上的字還有 4.5:1；暗角只留在板子外緣（cork.css 的內緣暗）。
 */
const AB_HALF = 0.46; // A／B 左右各佔的板寬比例（4%–96%）
const RACK_AT = 0.5; // 牌架最遠的角最多落在半徑的這個比例（亮度停點 46–52% 之間）
const IMG_DARK = 0.62; // A／B 最遠的角最多落在半徑的這個比例
/** 板子上下至少留這麼多（px）：小籤伸出卡片上緣 10px，再留一點軟木。 */
const BOARD_PAD = 24;
const SAG = 34; // 下垂（px）
// 手機兩張卡緊貼、卡名就在圖釘下面：線拉直，不蓋到右卡的卡名和時間（Issue #695）。
const SAG_COMPACT = 3;
const PIN = 7; // 圖釘離卡片上緣（px）
const PIN_R = 5.5; // 圖釘半徑（cork.css .cork-pick::before 11px）

/** 邊緣同一欄上下兩張卡之間至少留的軟木（px）；卡和內文之間的 flex gap（cork.css）。 */
const EDGE_GAP = 6;
const BODY_GAP = 4;
/** 邊緣卡為了放得下最長的字，最寬做到板寬的這麼多 %（CARD_W 之外）。 */
const EDGE_WIDE = 24;
/** 黑條最矮的高度（px）：cork.css .cork-redact 的 min-height。 */
const BAR_MIN = 92;
/** 放卡後捲頁面：整張卡離頂列、答案列至少留這麼多（px）。 */
const SEE_GAP = 8;

type EdgeSize = { h: number; head: number; lh: number; lines: number; minW: number };
/** 邊緣卡的內文（影印紙正文、索引卡和便條的手寫）：整段放不下就整段不放。 */
const BODY = ':scope > span:is(.cork-doc-text, .cork-hand)';
/** 卡頭裡最長的一個字（不含內文；中文算不拆開的詞組）排出來多寬（px）：卡至少要有「字寬＋左右內距」。 */
function longestWord(el: HTMLElement, body: HTMLElement | null): number {
  let max = 0;
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (body?.contains(n)) continue;
    for (const m of (n.textContent ?? '').matchAll(/[^\t\n -]+/g)) {
      if (/[\u3000-\u9fff\uff00-\uffef]/.test(m[0])) continue;
      const r = document.createRange();
      r.setStart(n, m.index);
      r.setEnd(n, m.index + m[0].length);
      max = Math.max(max, r.getBoundingClientRect().width);
    }
  }
  // 中文卡名的詞組（.kw）整段不拆：「瑞秋的宣誓陳述：」比卡寬就把卡加寬（Issue 751）。
  for (const k of el.querySelectorAll<HTMLElement>('b .kw')) max = Math.max(max, k.offsetWidth);
  const cs = getComputedStyle(el);
  return max ? Math.ceil(max + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 1) : 0;
}
function edgeSize(el: HTMLElement): EdgeSize {
  const body = el.querySelector<HTMLElement>(BODY);
  const shown = body?.offsetHeight ?? 0;
  const lh = body ? parseFloat(getComputedStyle(body).lineHeight) || 0 : 0;
  const size = {
    h: el.offsetHeight,
    head: el.offsetHeight - (shown ? shown + BODY_GAP : 0),
    lh,
    minW: longestWord(el, body),
  };
  if (!body || !lh) return { ...size, lines: 0 };
  // 內文被拿掉（.bare）時暫時顯示出來量，量完同一格還回去（不繪製、不觸發 ResizeObserver）。
  const was = body.style.display;
  if (!shown) body.style.display = 'block';
  const lines = Math.round(body.scrollHeight / lh);
  body.style.display = was;
  return { ...size, lines };
}

/** 沖印框跟著照片的比例走（prints.tsx 的 ratios.json），沒登記的是 4:3（cork.css）。 */
const printStyle = (id: string): CSSProperties | undefined => {
  const r = hasPrint(id) ? printRatio(id) : undefined;
  return r ? { aspectRatio: r } : undefined;
};

/** 同一張卡每次都歪同一個角度（±2.5°），不隨機跳動。 */
function tilt(id: string, max = 2.5) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (((h >>> 0) % 1000) / 1000 - 0.5) * 2 * max;
}

/** 卡片長相跟著它是什麼：物品是照片、陳述是索引卡、論點是便條、其他是影印紙。 */
function look(kind: string) {
  if (kind === '物品') return 'photo';
  if (kind === '陳述' || kind === '宣誓陳述') return 'index';
  if (kind === '論點') return 'note';
  return 'copy';
}

function Face({ item, edge }: { item: CorkItem; edge?: boolean }) {
  const t = useT();
  const scope = useScope();
  const when = [item.date && t(item.date, scope), item.time].filter(Boolean).join(' ');
  // 板上的中文也以詞換行（「卡爾德州」「證明」不拆，設計師 P2-6 r3 留給證據板這一輪）。
  const name = prose(cardName(t(item.name, scope)));
  const text = item.text
    ? edge
      ? edgeBody(t(item.text, scope))
      : prose(t(item.text, scope))
    : null;
  switch (look(item.kind)) {
    case 'photo':
      return (
        <>
          {/* 警方照片的閃光燈：中心過曝、四角快速變暗；證物立牌灰白。有照片紀錄表的（驗屍照片）不畫立牌：放大後會把錯的道具放大（設計師 P2-6 r1）。 */}
          <span className="cork-print" style={printStyle(item.id)}>
            {hasPrint(item.id) ? (
              <Print id={item.id} use="board" />
            ) : item.image ? (
              <img src={item.image} alt="" />
            ) : (
              !item.photo && <i className="cork-tent" />
            )}
          </span>
          <span className="cork-strip">
            <b>{name}</b>
            {when && <time>{when}</time>}
            {/* 照片紀錄表的四欄：卡名留在底欄（玩法要讀），紀錄列一行小字，放大時才讀。 */}
            {item.photo && <PhotoLogLine photo={item.photo} />}
          </span>
        </>
      );
    case 'index':
      return (
        <>
          <span className="cork-index-head">
            <b>{name}</b>
            {item.source && <small>{sourceLine(t(item.source, scope))}</small>}
          </span>
          {text && <span className="cork-hand">{text}</span>}
        </>
      );
    case 'note':
      return (
        <>
          <b className="cork-hand">
            {edge
              ? edgeName(
                  noteName(cardName(t(item.name, scope)), item.short && t(item.short, scope)),
                )
              : name}
          </b>
          {text && <span className="cork-hand small">{text}</span>}
        </>
      );
    default:
      return (
        <>
          <b className="cork-doc-name">{name}</b>
          {when && <time>{when}</time>}
          {text && <span className="cork-doc-text">{text}</span>}
        </>
      );
  }
}

/** 牌架上的卡只放標題（設計師 #2 裁定 M1）：整詞、最多兩行（照片卡一行），放不下的整詞拿掉，不加刪節號、不淡出。 */
/** 放不下被截短時，結尾不收在虛詞上（「Autopsy photo: the」→「Autopsy photo:」）。 */
const TRAILING = new Set([
  ...'a an the of in on at to for and or by with from as is are was were his her their its'.split(
    ' ',
  ),
  // 冒號後面不能只剩一個代名詞（「Sophie to police: I」「蘇菲陳述：他」）。
  ...'i he she it they we you'.split(' '),
  ...'的 之 與 和 及 或 在 於 對 把 被 為 從 到 以 而 並'.split(' '),
  ...'是 我 你 他 她 它'.split(' '),
]);
/** 斷行單位：一個詞，加上黏在它後面的標點（標點不能落在下一行行首）。 */
interface Unit {
  w: string;
  p: string;
}
const CJK = /[\u3000-\u9fff\uff00-\uffef]/;
function unitsOf(text: string): Unit[] {
  if (!CJK.test(text)) {
    // 「No. 26-0315-088」的編號不跟「No.」拆開。
    const ws = text.split(/(?<=\s)/).reduce<string[]>((acc, w) => {
      if (/^No\.\s$/.test(acc[acc.length - 1] ?? '')) acc[acc.length - 1] += w;
      else acc.push(w);
      return acc;
    }, []);
    return ws.map((w) => ({ w, p: '' }));
  }
  // 中文用內文同一套斷詞（ICU 詞典加本作人名、固定詞），再把被切成單字的複合詞黏回去（nameUnits）。
  return nameUnits(text);
}
let measureCtx: CanvasRenderingContext2D | null | undefined;
/**
 * 一段要全部放出來、不能截的卡名（矮版答案列的槽位），自己排行：第一行寬 first（前面接著關係），之後每行 rest。
 * 冒號前那段放得下第一行就斷在冒號後面；不然整詞往下排，行尾不留虛詞（TRAILING，和牌架同一套），
 * 留到的虛詞挪到下一行。不靠 CSS 自動換行（text-wrap 不管虛詞；設計師 PR #310 審查）。
 * 第一行連第一個詞都放不下時，第一行只留給關係（回傳的第一行是空字串）。
 */
export function wrapLines(text: string, first: number, rest: number, font: string): string[] {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const ctx = measureCtx;
  if (!ctx || rest <= 0) return [text];
  ctx.font = font;
  const units = unitsOf(text);
  const str = (us: Unit[]) => us.map((u) => u.w + u.p).join('');
  const wide = (us: Unit[], line: number) =>
    ctx.measureText(str(us).trimEnd()).width <= (line ? rest : first);
  const fn = (u: Unit) =>
    TRAILING.has(
      u.w
        .trim()
        .replace(/[:：,，、.。]+$/, '')
        .toLowerCase(),
    );
  const lines: Unit[][] = [];
  let i = 0;
  const colon = units.findIndex((u) => /[:：]\s*$/.test(u.w + u.p));
  if (colon >= 0 && colon < units.length - 1 && wide(units.slice(0, colon + 1), 0)) {
    lines.push(units.slice(0, colon + 1));
    i = colon + 1;
  } else if (units.length && !wide([units[0]], 0)) lines.push([]);
  while (i < units.length) {
    const n = lines.length;
    const cur: Unit[] = [];
    while (i < units.length && (!cur.length || wide([...cur, units[i]], n))) cur.push(units[i++]);
    // 行尾是虛詞：連同前面連著的虛詞一起挪到下一行（整行只剩虛詞就不挪）。
    if (i < units.length) {
      let k = cur.length;
      while (k > 1 && fn(cur[k - 1])) k--;
      i -= cur.length - k;
      cur.length = k;
    }
    lines.push(cur);
  }
  return lines.map((l) => str(l).trimEnd());
}
/**
 * 把卡名排進 width 寬、最多 maxLines 行：只在詞與詞之間斷（英文空白，中文 Intl.Segmenter 詞界），
 * 放不下時取放得下的最長一段，結尾不是虛詞、不留逗號；不加刪節號、不露半個字。
 * 第一個詞就放不下一行時：文字卡放能放的最長整詞（lastResort），照片卡什麼都不放（卡上只有照片）。
 */
export function fitLines(
  text: string,
  width: number,
  font: string,
  maxLines: number,
  lastResort = true,
): string[] {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const ctx = measureCtx;
  if (!ctx || width <= 0 || maxLines < 1) return maxLines < 1 ? [] : [text];
  ctx.font = font;
  const str = (us: Unit[]) => us.map((u) => u.w + u.p).join('');
  const fits = (us: Unit[]) => ctx.measureText(str(us).trimEnd()).width <= width;
  const units = unitsOf(text);
  const lines: Unit[][] = [[]];
  let cut = false;
  for (const u of units) {
    const cur = lines[lines.length - 1];
    if (fits([...cur, u])) cur.push(u);
    else if (cur.length && lines.length < maxLines && fits([u])) lines.push([u]);
    else {
      cut = true;
      // 標點放不下就不放標點（「財物清單：」→「財物清單」）。
      if (cur.length && u.p && fits([...cur, { w: u.w, p: '' }])) cur.push({ w: u.w, p: '' });
      break;
    }
  }
  if (cut) {
    if (!lines[0].length) {
      if (!lastResort) return [];
      const best = units
        .map((u) => ({ w: u.w, p: '' }))
        .filter((u) => fits([u]))
        .sort((x, y) => y.w.trim().length - x.w.trim().length)[0];
      return best ? [best.w.trim()] : [];
    }
    const fn = (u: Unit) =>
      TRAILING.has(
        u.w
          .trim()
          .replace(/[:：,，、.。]+$/, '')
          .toLowerCase(),
      );
    const trim = () => {
      while (lines.length) {
        const l = lines[lines.length - 1];
        // 黏著「的」「之」的詞（「警方的」）被截在這裡時，把「的」「之」拿掉，詞還是詞（「警方」）。
        const end = l[l.length - 1];
        if (end && !end.p && /.[的之]$/.test(end.w)) end.w = end.w.slice(0, -1);
        while (l.length && fn(l[l.length - 1])) l.pop();
        if (l.length) break;
        lines.pop();
      }
    };
    trim();
    // 括號開了沒關（「門禁紀錄（警方標」）：退回括號前面。
    const unclosed = () => {
      const all = lines.map(str).join('');
      return (
        (all.match(/[（(「『《〈【]/g)?.length ?? 0) > (all.match(/[）)」』》〉】]/g)?.length ?? 0)
      );
    };
    while (lines.length && unclosed()) {
      const l = lines[lines.length - 1];
      l.pop();
      if (!l.length) lines.pop();
    }
    trim();
    const tail = lines[lines.length - 1]?.[lines[lines.length - 1].length - 1];
    if (tail) {
      tail.p = tail.p.replace(/[,，、]+$/, '');
      if (!tail.p) tail.w = tail.w.replace(/[,，、]+(\s*)$/, '$1');
    }
  }
  return lines.map((l, i) => (i === lines.length - 1 ? str(l).trimEnd() : str(l)));
}

/**
 * 文字卡名在 12px 放不下第一個詞、或第一個詞只差 2px 就放不下（字型渲染差半個像素就會空白）時，字級退到 11px
 * （照片卡標題本來就是 11px）再排；退了還是比較好才用。small 回報有沒有退。
 */
function fitName(
  text: string,
  width: number,
  font: string,
  n: number,
  lastResort: boolean,
  /** 一律用 11px（手機英文的論點卡：同一種卡同一級字）。 */
  always11 = false,
): { lines: string[]; small: boolean } {
  // 整個卡名放得完就用：先照原字級，再退 11px（v103 第二道關卡第 8 點：「沃斯死在伊森進門之前」不能停在「進門」）。
  // 原字級要留 2px 邊際：只差半個像素就放不下的話，換一種字型渲染會切到字。
  const px11 = font.replace(/\d+(?:\.\d+)?px/, '11px');
  for (const [f, w] of [
    ...(always11 ? [] : ([[font, width - 2]] as const)),
    [px11, width],
  ] as const) {
    const all = fitLines(text, w, f, n, lastResort);
    if (isWhole(text, all)) return { lines: carryArticle(all, w, f), small: f !== font };
  }
  const lines = fitLines(text, width, font, n, lastResort);
  if (!lastResort) return { lines, small: false };
  const first = lines[0]?.trim() ?? '';
  const whole = !!first && text.trimStart().startsWith(first);
  const lone = lines.length === 1 && !/\s/.test(first) && !CJK.test(first);
  const tight = lone && !!measureCtx && measureCtx.measureText(first).width > width - 2;
  if (whole && !tight) return { lines, small: false };
  const small = fitLines(text, width, px11, n, lastResort);
  const next = small[0]?.trim() ?? '';
  if (next && (!whole || text.trimStart().startsWith(next)) && next.length >= first.length)
    return { lines: small, small: true };
  return { lines, small: false };
}

/** 英文冠詞不留在行尾（「He called／a ride」，設計師 v106）：下一行放得下就帶過去，放不下照舊。 */
function carryArticle(lines: string[], width: number, font: string) {
  if (!measureCtx) return lines;
  measureCtx.font = font;
  const out = [...lines];
  for (let i = 0; i < out.length - 1; i++) {
    const m = /^(.*\S\s+)((?:a|an|the)\s*)$/i.exec(out[i]);
    if (!m) continue;
    const next = `${m[2].trim()} ${out[i + 1].trimStart()}`;
    if (measureCtx.measureText(next.trimEnd()).width > width) continue;
    out[i] = m[1];
    out[i + 1] = next;
  }
  return out;
}

/** 排出來的字就是整段（只差行尾空白和句尾標點）。 */
const isWhole = (text: string, lines: string[]) => {
  const bare = (v: string) => v.replace(/\s+/g, '').replace(/[，,、：:。.]+$/, '');
  return bare(lines.join('')) === bare(text);
};

/**
 * 中文論點排出不到三個字的一行（「論點 B：沃斯／死在／伊森進門之前」）時，改成編號自己一行、後面那句重新分行，
 * 每行至少三個字（設計師 v105）。原字級放不下再退 11px；怎麼排都不行就照舊。
 */
function evenLines(text: string, width: number, font: string, n: number) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const ctx = measureCtx;
  if (!ctx) return null;
  const head = headOf(text);
  const ends = new Set<number>();
  proseUnits(text.slice(head.length)).reduce((at, u) => {
    ends.add(at + u.length);
    return at + u.length;
  }, 0);
  const px11 = font.replace(/\d+(?:\.\d+)?px/, '11px');
  for (const [f, room] of [
    [font, width - 2],
    [px11, width],
  ] as const) {
    ctx.font = f;
    const wide = (v: string) => ctx.measureText(v).width;
    const lines = chineseLines(text.slice(head.length), wide, room, true);
    // 拆到詞的不算（「沃斯死在伊／森進門之前」）：退一級字再排。
    let end = 0;
    if (!lines.every((l) => ends.has((end += l.length)))) continue;
    if (head) lines.unshift(head);
    if (
      lines.length <= n &&
      lines.every((l) => wide(l.trimEnd()) <= room) &&
      lines.slice(head ? 1 : 0).every((l) => !stubby(l))
    )
      return { lines, small: f !== font };
  }
  return null;
}
const stubby = (line: string) => (line.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 3;

/** 冒號和它前面那段（「論點 C：」「Argument C: 」）；沒有冒號就是空的。 */
const headOf = (text: string) => /^[^:：]*(?:：|:\s*)/.exec(text)?.[0] ?? '';

/** 桌機邊緣的論點名稱：有短名就用「論點 C：」＋短名；「Argument B:」用不斷行空格，不拆成兩行（設計師 v103）。 */
const noteName = (name: string, short?: string) =>
  (short ? headOf(name) + short : name).replace(/^(\w+) (\w+:)/, '$1\u00a0$2');

/** 中文論點名稱一行最多幾個全形字：排完再由卡寬跟上（longestWord）。 */
const NOTE_EM = 6.2;
const ems = (s: string) => [...s].reduce((n, c) => n + (c <= '\u024f' ? 0.55 : 1), 0);
/**
 * 桌機邊緣的中文論點名稱：「論點 C：」後面那一句先整句排好（每行至少三個字、不拆詞），一行一段不換行，卡再加寬到放得下。
 * 只照詞組排會變成「有人／用了／死者的電腦」「沃斯死在／伊森／進門之前」（Issue 750、756）。
 */
function edgeName(name: string): ReactNode {
  const head = headOf(name);
  if (!CJK.test(name)) return prose(name);
  return [head, ...chineseLines(name.slice(head.length), ems, NOTE_EM, true)]
    .filter(Boolean)
    .map((l, i) => (
      <span key={i} className="kw">
        {l}
      </span>
    ));
}
/** 沒有編號的論點，小卡上只寫名稱：「論點：」後面沒有字母，看起來像漏了（設計師 v104）。 */
const cardName = (name: string) => (/^(?:論點：|Argument: )/.test(name) ? tailOf(name) : name);
/** 出處小字：帶括號的（「電話（蘇菲・馬丁內斯）」）才會折行，照詞組折，不拆人名。 */
const sourceLine = (text: string) => (text.includes('（') ? prose(text) : text);

/** 邊緣卡的內文：「與」「和」跟前後兩個短詞一起（「血跡與死者」），不讓其中一個自己佔一行（Issue 756）。 */
function edgeBody(text: string): ReactNode {
  if (!CJK.test(text)) return prose(text);
  const units = proseUnits(text).reduce<string[]>((out, u, i, all) => {
    const joined = /^[與和及或]$/.test(all[i - 1] ?? '');
    const near = /^[與和及或]$/.test(u) && /^\p{Script=Han}{1,3}$/u.test(out.at(-1) ?? '');
    if (joined || near) out[out.length - 1] += u;
    else out.push(u);
    return out;
  }, []);
  return units.map((u, i) =>
    [...u].length > 1 && u.trim() ? (
      <span key={i} className="kw">
        {u}
      </span>
    ) : (
      u
    ),
  );
}

/**
 * 論點的字母（「Argument B: 」→「B: 」、「論點 C：」→「C：」）：窄格子放不下整個「Argument B:」時至少留字母，
 * 和疑問清單對得起來（Issue 750）。沒有字母的卡是空的。
 */
const letterOf = (text: string) => /^\S+ ([A-Z](?:：|: ))/.exec(text)?.[1] ?? '';

/** 冒號後面那段（「Ethan's account: he called a ride」→「he called a ride」）；沒有冒號、冒號後沒字就是整個卡名。 */
function tailOf(text: string) {
  const at = text.search(/[:：]/);
  const rest = at < 0 ? '' : text.slice(at + 1).trim();
  // 單獨站在卡上時是一句的開頭：英文首字母大寫（設計師 v103）。
  return rest ? rest[0].toUpperCase() + rest.slice(1) : text;
}

/**
 * 牌架上的卡名：量格子寬度和高度（字型載好、換語言、換尺寸都重量），整詞排進放得下的行數。
 * head 是照卡名開頭排的結果，回報給牌架；同一頁有兩張以上 head 一模一樣時，那幾張改排冒號後面那段（tail）。
 */
function RackName({
  id,
  name,
  short,
  meta,
  tail,
  lines,
  className,
  onHead,
}: {
  id: string;
  /** 完整卡名；畫出來的可能短一點（cardName、短名）。 */
  name: string;
  /** 全名和冒號後面那段都放不完時用的短名（劇本 card.short）。 */
  short?: string;
  /** 卡名底下還有空行時多寫一行：時間或出處。放不下就不寫。 */
  meta?: string;
  tail: boolean;
  /** 最多幾行；沒給就量格子放得下的行數，最多三行（論點名稱要整句放得下，設計師 #425）。 */
  lines?: number;
  className?: string;
  onHead: (id: string, head: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const text = cardName(name);
  const [shown, setShown] = useState<string[]>([text]);
  const [small, setSmall] = useState(false);
  const [whole, setWhole] = useState(true);
  const [extra, setExtra] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    const card = el?.closest<HTMLElement>('.cork-card');
    if (!el || !box || !card) return;
    const fit = () => {
      // 退到 11px 時 <b> 上有內聯字級：量字寬要用 CSS 原本的字級，不然 12px／11px 會來回跳。
      const inline = el.style.fontSize;
      el.style.fontSize = '';
      const cs = getComputedStyle(el);
      const num = (v: string) => parseFloat(v) || 0;
      const bs = getComputedStyle(box);
      const width = box.clientWidth - num(bs.paddingLeft) - num(bs.paddingRight);
      const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const lineH = num(cs.lineHeight) || 16;
      let room = 0;
      el.style.fontSize = inline;
      let n = lines ?? 2;
      if (lines === undefined) {
        const ks = getComputedStyle(card);
        room = card.clientHeight - num(ks.paddingTop) - num(ks.paddingBottom);
        n = Math.min(3, Math.floor(room / lineH));
      }
      // 英文論點在格子裡多半要 11px 才放得完整句：同一種卡統一這一級（設計師 v104）。
      const note11 = el.classList.contains('cork-hand') && !CJK.test(text);
      const place = (v: string) => fitName(v, width, font, n, lines === undefined, note11);
      const head = place(text);
      onHead(id, head.lines.join('').trim());
      // 卡名一定是完整的一句：全名 → 冒號後面那段 → 短名，用第一個放得完的；論點先試帶字母的寫法。
      const letter = letterOf(text);
      const rest = [tailOf(text), ...(short ? [short] : [])];
      const tries = [
        ...(tail ? [] : [text]),
        ...(letter ? rest.map((v) => letter + v) : []),
        ...rest,
      ];
      const full = tries.find((v) => isWhole(v, place(v).lines));
      const first = place(full ?? tries[0]);
      const even =
        full !== undefined &&
        el.classList.contains('cork-hand') &&
        CJK.test(full) &&
        // 只剩字母的寫法（「C：」）自己一行太空，不改。
        !(letter && full.startsWith(letter)) &&
        first.lines.some(stubby) &&
        evenLines(full, width, font, n);
      const mine = even || first;
      setShown(mine.lines);
      setSmall(mine.small);
      setWhole(full !== undefined);
      if (meta && measureCtx) measureCtx.font = `400 11px ${cs.fontFamily}`;
      setExtra(
        !!meta &&
          room - mine.lines.length * lineH >= META_H &&
          (measureCtx?.measureText(meta).width ?? Infinity) <= width,
      );
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    ro.observe(card);
    document.fonts?.addEventListener('loadingdone', fit);
    // 字型在這之前就載完時 loadingdone 不會再來：用後備字型量的結果（更寬或更窄）要在字型就緒後重排。
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
      ro.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [id, text, short, meta, tail, lines, onHead]);
  return (
    <>
      <b
        ref={ref}
        className={className}
        data-name={name}
        data-whole={whole}
        style={small ? { fontSize: 11 } : undefined}
      >
        {shown.map((l, i) => (
          <span key={i} className="cork-rack-line">
            {l}
          </span>
        ))}
      </b>
      {extra && <small className="cork-rack-meta">{meta}</small>}
    </>
  );
}

function RackFace({
  item,
  tail,
  onHead,
}: {
  item: CorkItem;
  tail: boolean;
  onHead: (id: string, head: string) => void;
}) {
  const t = useT();
  const scope = useScope();
  const name = t(item.name, scope);
  const nameProps = {
    id: item.id,
    name,
    short: item.short && t(item.short, scope),
    meta:
      [item.date && t(item.date, scope), item.time].filter(Boolean).join(' ') ||
      (item.source && t(item.source, scope)) ||
      undefined,
    tail,
    onHead,
  };
  switch (look(item.kind)) {
    case 'photo':
      return (
        <>
          <span className="cork-print" style={printStyle(item.id)}>
            {hasPrint(item.id) ? (
              <Print id={item.id} use="board" />
            ) : item.image ? (
              <img src={item.image} alt="" />
            ) : (
              !item.photo && <i className="cork-tent" />
            )}
          </span>
          <span className="cork-strip">
            <RackName {...nameProps} lines={1} />
          </span>
        </>
      );
    case 'index':
      return (
        <span className="cork-index-head">
          <RackName {...nameProps} />
        </span>
      );
    case 'note':
      return <RackName {...nameProps} className="cork-hand" />;
    default:
      return <RackName {...nameProps} className="cork-doc-name" />;
  }
}

/** 一條棉線：兩個圖釘之間的二次曲線，下垂 34px；矛盾是斷線加一道暖白高光。 */
function String_({
  from,
  to,
  relation,
  h,
  sagPx = SAG,
  fallPx = 0,
  opacity,
  tried = false,
}: {
  from: [number, number];
  to: [number, number];
  relation: Relation | null;
  h: number;
  /** 下垂（px）；沒釘住的線會加深。 */
  sagPx?: number;
  /** B 端從圖釘鬆脫後往下掉的距離（px）。 */
  fallPx?: number;
  opacity?: number;
  /** 這一組之前連錯過：鉛筆色，不分關係（設計師 #368）。 */
  tried?: boolean;
}) {
  const px = (v: number) => (v / Math.max(h, 1)) * 100;
  const end: [number, number] = [to[0], to[1] + px(fallPx)];
  const mx = (from[0] + end[0]) / 2;
  // 二次曲線中點的下垂是控制點偏移的一半。
  const my = (from[1] + end[1]) / 2 + px(sagPx) * 2;
  const d = `M${from[0]} ${from[1]} Q${mx} ${my} ${end[0]} ${end[1]}`;
  const kind = tried
    ? 'tried'
    : relation === '矛盾'
      ? 'contra'
      : relation === '支持'
        ? 'support'
        : relation
          ? 'other'
          : 'pending';
  const up = (1 / Math.max(h, 1)) * 100;
  return (
    <g className={`cork-string ${kind}`} style={opacity === undefined ? undefined : { opacity }}>
      <path d={d} vectorEffect="non-scaling-stroke" />
      {kind === 'contra' && (
        <path
          className="glint"
          d={d}
          transform={`translate(0 ${-up})`}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </g>
  );
}

/** 介面權杖 --ease 的 cubic-bezier(0.16, 1, 0.3, 1)：給 JS 補間用，和 CSS 同一條曲線。 */
function ease(x: number) {
  const [x1, y1, x2, y2] = [0.16, 1, 0.3, 1];
  const at = (t: number, a: number, b: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
  // 用二分法從 x 反求 t（單調），再算 y。
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid, x1, x2) < x) lo = mid;
    else hi = mid;
  }
  return at((lo + hi) / 2, y1, y2);
}

/**
 * 連錯：這條線沒釘住（設計師 P1-8a，取代抖動）。下垂從 34px 加深、B 端從圖釘鬆脫往下掉、淡出，
 * --dur-ui 180ms --ease。演完叫 onDone，接著兩張卡退出光圈回原位。
 */
function LooseString({
  from,
  to,
  relation,
  h,
  onDone,
}: {
  from: [number, number];
  to: [number, number];
  relation: Relation | null;
  h: number;
  onDone: () => void;
}) {
  const [k, setK] = useState(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const dur = durUi();
    let raf = 0;
    let t0 = -1;
    const step = (now: number) => {
      if (t0 < 0) t0 = now;
      const p = Math.min(1, (now - t0) / dur);
      setK(ease(p));
      if (p < 1) raf = requestAnimationFrame(step);
      else done.current();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <String_
      from={from}
      to={to}
      relation={relation}
      h={h}
      sagPx={SAG + 60 * k}
      fallPx={90 * k}
      opacity={1 - k}
    />
  );
}

/**
 * 軟木平鋪方塊（設定集第 9 章）：256px，雙層雜訊——8px 格的低頻起伏＋逐像素顆粒，6% 暗點、3% 亮點，固有色 #8a6a48。
 * 固定種子，每次開都是同一塊木頭；四邊可以無縫接。只算一次。
 */
let tileUrl: string | null | undefined;
function corkTile(): string | null {
  if (tileUrl !== undefined) return tileUrl;
  tileUrl = null;
  try {
    const N = 256;
    const G = N / 8;
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d');
    if (!ctx) return tileUrl;
    let seed = 0x9e3779b9;
    const rnd = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
    const grid = Array.from({ length: G * G }, () => rnd() * 2 - 1);
    const at = (x: number, y: number) => grid[((y + G) % G) * G + ((x + G) % G)];
    const smooth = (v: number) => v * v * (3 - 2 * v);
    const img = ctx.createImageData(N, N);
    const base = [0x8a, 0x6a, 0x48];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const gx = x / 8;
        const gy = y / 8;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const fx = smooth(gx - x0);
        const fy = smooth(gy - y0);
        const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
        const bot = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
        const low = (top * (1 - fy) + bot * fy) * 0.09;
        const r = rnd();
        const grain = (rnd() * 2 - 1) * 0.07;
        const speck = r < 0.06 ? -0.38 - rnd() * 0.2 : r < 0.09 ? 0.22 + rnd() * 0.12 : 0;
        const k = 1 + low + grain + speck;
        const i = (y * N + x) * 4;
        for (let c = 0; c < 3; c++) img.data[i + c] = Math.max(0, Math.min(255, base[c] * k));
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    tileUrl = cv.toDataURL('image/png');
  } catch {
    tileUrl = null;
  }
  return tileUrl;
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(460);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      setH(el.clientHeight || 460);
      setW(el.clientWidth);
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, h, w] as const;
}

/**
 * 手機牌架的黑條卡（尚未取得）：佔一欄兩列高。標籤本身就是要傳達的資訊，所以說明（「尚未取得、需傳票」）的行數優先，
 * 卡名拿剩下的整行（設計師 #2 2026-10-16）；英文說明在「·」後面斷行（「·」和前一個字之間不斷，不讓點孤零零自成一行）。放不下說明時不縮字，卡名先讓到 0 行，由 e2e 把它報出來。
 */
function RackBar({
  bar,
  style,
  board,
  onNat,
}: {
  bar: CorkPending;
  style: CSSProperties;
  /** 大板邊緣的黑條：高度是這一格往下到下一格的空間，規則和牌架一樣（說明整段放完，卡名拿剩下的整行）。 */
  board?: boolean;
  /** 大板邊緣的黑條：卡名和說明都放完整的高度（px），板子照這個長高，卡名才不會被截成一行。 */
  onNat?: (h: number) => void;
}) {
  const t = useT();
  const scope = useScope();
  const root = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLElement>(null);
  const why = useRef<HTMLSpanElement>(null);
  const [lines, setLines] = useState<number>();
  const natRef = useRef(onNat);
  useEffect(() => {
    natRef.current = onNat;
  });
  useLayoutEffect(() => {
    const el = root.current;
    const b = name.current;
    const w = why.current;
    if (!el || !b || !w) return;
    const fit = () => {
      const cs = getComputedStyle(el);
      // 大板邊緣的黑條高度跟著內容走、最多到 maxHeight（這一格往下的空間）：量能放多高，不量現在多高，
      // 不然板子長高了、卡名行數也回不來。
      const room =
        (parseFloat(el.style.maxHeight) || el.getBoundingClientRect().height) -
        parseFloat(cs.paddingTop) -
        parseFloat(cs.paddingBottom) -
        (parseFloat(cs.borderTopWidth) || 0) -
        (parseFloat(cs.rowGap) || 0) -
        w.getBoundingClientRect().height;
      setLines(
        Math.max(0, Math.floor(room / (parseFloat(getComputedStyle(b).lineHeight) || 16) + 0.05)),
      );
      natRef.current?.(
        Math.max(
          BAR_MIN,
          Math.ceil(
            parseFloat(cs.paddingTop) +
              parseFloat(cs.paddingBottom) +
              (parseFloat(cs.borderTopWidth) || 0) +
              (parseFloat(cs.rowGap) || 0) +
              w.getBoundingClientRect().height +
              b.scrollHeight,
          ),
        ),
      );
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    ro.observe(w);
    return () => ro.disconnect();
  }, [t, style.maxHeight]);
  const parts = t(bar.why).split(' · ');
  return (
    <div ref={root} className={board ? 'cork-redact board' : 'cork-redact'} style={style}>
      <b ref={name} style={lines === undefined ? undefined : { maxHeight: `calc(${lines} * 1lh)` }}>
        {/* 中文在詞界換行，不斷成「心／率」（Issue #429）。 */}
        {fitLine(t(bar.name, scope))}
      </b>
      <span ref={why}>
        {parts.map((p, i) => (
          <Fragment key={i}>
            {p}
            {i < parts.length - 1 && (
              <>
                {'\u00a0·'}
                <br />
              </>
            )}
          </Fragment>
        ))}
      </span>
    </div>
  );
}

/**
 * 牌架分頁排格：一頁 3 欄 × 2 列。尚未取得的黑條卡佔一欄兩列高（標籤本身就是要傳達的資訊，英文「Heart-rate log from Voss’s watch」＋
 * 「Not obtained · subpoena needed」要整張放得下，一格 4:3 放不下），其他卡一格；依序放進第一個放得下的空格，放不下就換頁。
 * 卡在 A／B 時原位空著（呼叫端不畫），格子不補位。
 */
function packRack<T extends { bar?: unknown }>(items: T[], cols: number) {
  type Cell = { item: T; col: number; row: number };
  const pages: Cell[][] = [];
  let free = new Set<number>();
  let page: Cell[] = [];
  const fresh = () => {
    page = [];
    pages.push(page);
    free = new Set(Array.from({ length: RACK_PER }, (_, n) => n));
  };
  fresh();
  for (const item of items) {
    const tall = !!item.bar;
    const fits = (n: number) => free.has(n) && (!tall || free.has(n + cols));
    let at = [...free].sort((a, b) => a - b).find(fits);
    if (at === undefined) {
      fresh();
      at = 0;
    }
    free.delete(at);
    if (tall) free.delete(at + cols);
    page.push({ item, col: at % cols, row: Math.floor(at / cols) });
  }
  return pages;
}

export function Cork({
  focus,
  relation,
  relationLabel,
  ready,
  links,
  loose,
  pending,
  compact: phone,
  onPick,
  slot,
  jury,
  onZoom,
  misses = 0,
  onMissDone,
  tried = false,
  tight = false,
  onTight,
  barOpen = true,
  task,
}: {
  /** A、B 槽裡的卡（沒放就是 undefined）。 */
  focus: [CorkItem | undefined, CorkItem | undefined];
  relation: Relation | null;
  relationLabel: string;
  ready: boolean;
  links: CorkLink[];
  /** 其他已經到手的卡，釘在邊緣空著的位置。 */
  loose: CorkItem[];
  pending: CorkPending[];
  /** 手機：只有光圈裡的兩張（板子太窄時也一樣，見 ROOMY）。 */
  compact: boolean;
  /** 點邊緣的卡＝放上連線台。 */
  onPick: (id: string) => void;
  /** A、B 槽的內容（卡片按鈕、或空槽的提示）。 */
  slot: (i: 0 | 1, face: ReactNode) => ReactNode;
  /** 陪審團視角：只畫被採納的卡（設定集 8.6）。 */
  jury?: { on: boolean; cards: CorkItem[]; provenance: string };
  /** 光圈裡有照片紀錄表或證物袋的卡：標記層一顆「放大檢視」（設計師 P2-6）。 */
  onZoom?: (id: string) => void;
  /** 連錯的次數：一變多就演「線沒釘住」，演完叫 onMissDone 把兩張卡放回原位。 */
  misses?: number;
  onMissDone?: () => void;
  /** 光圈裡這一組（兩張卡加關係）之前連錯過：線直接畫成沒釘住的靜態樣子，不重播、卡不退回。 */
  tried?: boolean;
  /** 答案列現在是不是矮版（Desk.tsx 換 class）；放好的長卡比頂列到答案列的空間高時 Cork 要它換矮版（onTight）。 */
  tight?: boolean;
  onTight?: (tight: boolean) => void;
  /** 答案列展開了沒：手機還沒有發現時只有一列（Desk.tsx），那時不用換矮版；展開以後重量一次。 */
  barOpen?: boolean;
  /** 現在是哪一題：手機的板高只在換題時縮回去。 */
  task?: string;
}) {
  const t = useT();
  const scope = useScope();
  const lang = useLang((s) => s.lang);
  // 牌架上每張卡照卡名開頭排出來的字（RackName 回報）：同一頁有兩張以上一模一樣時，那幾張改排冒號後面那段。
  const [heads, setHeads] = useState<Record<string, string>>({});
  const onHead = useCallback(
    (id: string, head: string) => setHeads((p) => (p[id] === head ? p : { ...p, [id]: head })),
    [],
  );
  const [ref, h, w] = useSize();
  // 手機：每一次從牌架放卡，剛收到卡的那一格若落在答案列後面，就把頁面捲到看得到放進去的是哪張
  // （設計師 2026-10-16 審 #284、gate 2 v92b、v92c E）：不然點了卡，卡從牌架消失、去的地方在第一屏外。
  // 先看 A／B 標籤和卡名有沒有在答案列上面，沒有就把板子上緣貼到頂列下面；再看整張卡：英文卡很長，
  // 標籤和卡名在答案列上面，下半張還是被蓋住（gate 2 v92c E 蓋了 27–46%），所以整張放得下就捲到整張都在
  // 頂列和答案列之間（捲最少），放不下就卡的上緣貼到頂列下面，能看多少看多少。都看得到就不捲；
  // 玩家自己捲動、按鍵會中止（pageScroll.ts）。
  const tightNow = useRef(tight);
  useEffect(() => {
    tightNow.current = tight;
  }, [tight]);
  const fullBar = useRef(0);
  /**
   * 放好的卡加槽位標籤，比頂列到（一般版）答案列之間的空間高，答案列就換矮版（設計師 v93 第二道關卡第 4 處選 A）。
   * 兩個門檻之間留 8px 緩衝，不在臨界值來回跳；只在放卡完成、拔卡之後量，拖曳中不動。回傳有沒有換。
   */
  const settleTight = (slot: number) => {
    const board = ref.current;
    const bar = document.querySelector<HTMLElement>('.answer-bar');
    if (!onTight || !barOpen || !board || !bar) return false;
    if (!tightNow.current) fullBar.current = bar.offsetHeight;
    if (!fullBar.current) return false;
    const filled = focusEls.current.filter(
      (f): f is HTMLDivElement =>
        !!f?.classList.contains('filled') && !f.classList.contains('away'),
    );
    const el = focusEls.current[slot] ?? filled[0];
    let want = false;
    if (el && filled.length) {
      const tag = board.querySelectorAll('.slot-tag')[slot]?.getBoundingClientRect().top;
      const lead = tag === undefined ? 0 : Math.max(0, el.getBoundingClientRect().top - tag);
      const need = Math.max(...filled.map((f) => f.offsetHeight)) + lead;
      const head = document.querySelector('.wb-head')?.getBoundingClientRect().height ?? 0;
      const room = innerHeight - fullBar.current - head - 2 * SEE_GAP;
      want = need > room - (tightNow.current ? 8 : 0);
    }
    if (want === tightNow.current) return false;
    tightNow.current = want;
    onTight(want);
    return true;
  };
  // 剛放的卡（哪一格、什麼時候）和量位置的那一輪還在不在跑：答案列晚一步才換版時要再看一次（下面的 tight effect）。
  const justPlaced = useRef<{ slot: number; at: number } | null>(null);
  const measuring = useRef(false);
  // 卡滑到定位要 180ms，中途量到的上緣還在路上：用排版給的 top（板高的百分比）算停下來以後的位置。
  const restTop = (f: HTMLElement, board: HTMLElement) =>
    f.getBoundingClientRect().top +
    (parseFloat(f.style.top) / 100) * board.clientHeight -
    parseFloat(getComputedStyle(f).top);
  const scrollToSlot = (slot: number, again = false) => {
    let tries = 0;
    let last = '';
    // 再看一次（答案列已經換過版）時不再換版，只重量、重捲。
    let swapped = again;
    if (!again) justPlaced.current = { slot, at: performance.now() };
    measuring.current = true;
    const run = () => {
      const board = ref.current;
      const el = focusEls.current[slot];
      if (!board || !el) {
        measuring.current = false;
        return;
      }
      // 剛放上的卡先畫在原位一兩格（away），內文還沒展開、高度不是最後的：等它進到光圈再量。
      if (el.classList.contains('away') && tries++ < 12) {
        requestAnimationFrame(run);
        return;
      }
      // 板子跟著卡長高、卡的位置跟著板子重排，要晚一兩格：連兩格都一樣才算數。
      const sig = [board.clientHeight, el.style.top, el.offsetHeight].join();
      if (sig !== last && tries++ < 20) {
        last = sig;
        requestAnimationFrame(() => requestAnimationFrame(run));
        return;
      }
      // 答案列換版以後它的位置才是對的：等兩格畫面再量一次（只換一次）。
      if (!swapped && settleTight(slot)) {
        swapped = true;
        requestAnimationFrame(() => requestAnimationFrame(run));
        return;
      }
      const barTop =
        document.querySelector('.answer-bar')?.getBoundingClientRect().top ?? innerHeight;
      const head = document.querySelector('.wb-head')?.getBoundingClientRect().height ?? 0;
      const seen = [
        board.querySelectorAll('.slot-tag')[slot],
        el.querySelector('.cork-doc-name, .cork-index-head b, b.cork-hand, .cork-strip b'),
      ].map((e) => e?.getBoundingClientRect().bottom ?? 0);
      let move = Math.max(...seen) <= barTop ? 0 : board.getBoundingClientRect().top - head;
      const top = restTop(el, board) - move;
      // 兩格都有卡時兩張一起看（拔掉 A、B 的卡補到 A，新卡放進 B：舊卡不能留在答案列後面）；兩張一起放不下就看新放的這張。
      const avail = barTop - head - 2 * SEE_GAP;
      const both = Math.max(
        ...focusEls.current
          .filter(
            (f): f is HTMLDivElement =>
              !!f?.classList.contains('filled') && !f.classList.contains('away'),
          )
          .map((f) => f.offsetHeight),
        el.offsetHeight,
      );
      const hh = both <= avail ? both : el.offsetHeight;
      const toTop = top - (head + SEE_GAP);
      const toBottom = top + hh - (barTop - SEE_GAP);
      if (hh > avail) move += toTop;
      else if (toBottom > 0) move += toBottom;
      else if (toTop < 0) move += toTop;
      // 兩格都放好了，下一步是挑關係、按「連起來」：那一排也要在答案列上面（v97 gate 2 第 7 點：
      // 手機放好 A、B 之後關係和「連起來」都在答案列後面，點了沒反應）。卡的上緣可以讓出去，不讓出頂列下面。
      // 卡還是要整張看得到：往上讓的量不超過最上面那張卡離頂列的空間（兩樣放不下時，卡優先）。
      const filledNow = focusEls.current.filter(
        (f): f is HTMLDivElement =>
          !!f?.classList.contains('filled') && !f.classList.contains('away'),
      );
      const ops = document.querySelector('.bench-ops .bench-foot');
      if (filledNow.length >= 2 && ops) {
        const below = ops.getBoundingClientRect().bottom - move - (barTop - SEE_GAP);
        const cardTop = Math.min(...filledNow.map((f) => restTop(f, board))) - move;
        const spare = cardTop - (head + SEE_GAP);
        if (below > 0 && spare > 0) move += Math.min(below, spare);
      }
      measuring.current = false;
      if (Math.abs(move) >= 1) scrollPageTo(window.scrollY + move);
    };
    requestAnimationFrame(run);
  };
  // 放卡時量的是當下的答案列；之後答案列才換版（慢機器上卡高晚一步定，400ms 那次重量才換，CI 上
  // 量到矮版捲好、再換回一般版，卡下緣被蓋 10px）：剛放卡的 2 秒內換版就照新的答案列再捲一次。
  useEffect(() => {
    const p = justPlaced.current;
    if (!p || measuring.current || performance.now() - p.at > 2000) return;
    scrollToSlot(p.slot, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tight]);
  // 玩家自己捲過、按過鍵，就不再替他捲回去。
  useEffect(() => {
    const off = () => {
      justPlaced.current = null;
    };
    const evs = ['wheel', 'touchstart', 'keydown'] as const;
    for (const ev of evs) window.addEventListener(ev, off, { passive: true });
    return () => {
      for (const ev of evs) window.removeEventListener(ev, off);
    };
  }, []);
  // 板子窄到光圈卡上放不下圖釘兩側的小籤（1350px 以下的桌機視窗），也改用手機的板面。
  const compact = phone || (w > 0 && w < ROOMY);
  // 拔掉卡（或重新整理後板上已經有卡）：沒有放卡的捲動可以等，在卡進出光圈的動畫之後再量一次，放得下就回一般版。
  const focusKey = focus.map((c) => c?.id ?? '').join();
  // 放上新卡就捲到看得到它：不管是從牌架、點空格從證據清單挑，還是兩格都滿了換掉最早那張（新卡落在最後一格）。
  // 只看「多了一張原本不在板上的卡」：拿下卡、換題時板上留著的卡、重新整理都不捲
  // （v93 gate 2 第二輪：清單挑卡和兩格都滿時原本不捲，新卡整張或下緣落在答案列後面）。
  const lastFocus = useRef<string[] | null>(null);
  useEffect(() => {
    const ids = focusKey.split(',');
    const before = lastFocus.current;
    lastFocus.current = ids;
    if (!compact || !before) return;
    const slot = ids.findIndex((id) => id && !before.includes(id));
    if (slot >= 0) scrollToSlot(slot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, compact]);
  useEffect(() => {
    if (!compact || !onTight) return;
    const id = setTimeout(() => settleTight(0), 400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact, focusKey, w, h, barOpen]);
  // 比對位兩格的卡高（在原位的不算）：卡高變了（換卡、換語言、字型載入）就重量。兩格上緣對齊，取高的那張置中。
  const focusEls = useRef<(HTMLDivElement | null)[]>([]);
  const [slotH, setSlotH] = useState([0, 0]);
  const cardH = Math.max(...slotH);
  // 手機：同一題裡板子只長不縮。拿掉卡、換矮一點的卡就縮的話，頁面變短，捲到底下時畫面會自己跳（設計師 v105）。
  const [room, setRoom] = useState({ key: '', h: 0 });
  const roomKey = `${task}|${w}`;
  if (room.key !== roomKey || cardH > room.h) setRoom({ key: roomKey, h: cardH });
  // 邊緣每張卡量到的高度（沒放大、沒歪之前）：整張、不算內文的部分、內文行高。
  // 卡在光圈裡時留著上次量的，退回原位時用。
  const edgeEls = useRef(new Map<string, HTMLElement>());
  const [edgeM, setEdgeM] = useState<Record<string, EdgeSize>>({});
  // 邊緣黑條卡名、說明都放完整要多高（px）。
  const [barNat, setBarNat] = useState<Record<string, number>>({});
  // 照片卡的影像中心離卡片上緣多遠（沒放大前）：用來檢查「影像中心在光圈半徑 60% 以內」。
  const [imgMid, setImgMid] = useState(0);
  // 第一次量好位置以前不跑轉場：不然一進來兩張卡會從預設位置滑到量好的位置。
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (settled || !w || !cardH) return;
    const id = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(id);
  }, [settled, w, cardH]);
  const [tile] = useState(corkTile);
  // 手機牌架：先黑條（尚未取得的證據，第一頁看得到）、再其他已到手的卡；放進 A／B 的卡原位空著，不重複畫。
  const rackItems = compact
    ? [
        ...pending.map((p) => ({ id: p.id, bar: p, card: undefined })),
        ...loose.map((c) => ({ id: c.id, bar: undefined, card: c })),
      ]
    : [];
  const cols = rackCols(w, lang === 'en');
  const rows = RACK_PER / cols;
  const rackPages = packRack(rackItems, cols);
  const pages = rackPages.length;
  const [rackAt, setRackAt] = useState(0);
  const page = Math.min(rackAt, pages - 1);
  // 手指在牌架上滑（想捲頁面）不算點卡：按下到放開移動超過 10px，或頁面捲動過，這次點擊就不放卡
  // （v97 gate 2 第 8 點：從一張卡開始往上滑，卡被放進 A）。鍵盤或程式觸發的點擊（沒有按下的位置）照常。
  const press = useRef<{ x: number; y: number; sy: number } | null>(null);
  const onRackDown = (e: ReactPointerEvent) => {
    press.current = { x: e.clientX, y: e.clientY, sy: window.scrollY };
  };
  const onRackClick = (e: ReactMouseEvent) => {
    const p = press.current;
    press.current = null;
    if (!p || e.detail === 0) return;
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10;
    if (moved || Math.abs(window.scrollY - p.sy) > 2) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const cellW = w ? (w - 2 * RACK_PAD - (cols - 1) * RACK_GAP) / cols : 0;
  // 至少放得下三行卡名（17px × 3＋上下內距 18）：窄手機的格子照比例只剩兩行，卡名會不完整。兩欄時照片卡再高一點，底欄才放得下「Smartwatch」。
  const cellH = cellW ? (cols === 2 ? 76 : Math.max((cellW * 3) / 4, 69)) : 0;
  const rackH = rows * cellH + (rows - 1) * RACK_GAP;
  const dotsH = pages > 1 ? RACK_DOTS : 0;
  const rackTop = RACK_PAD;
  const pinY = (PIN / Math.max(h, 1)) * 100;
  const rackPage = rackPages[page];
  // 整個牌架上冒號前面一樣的卡（「Ethan's account:」好幾張，不論在哪一頁），或同一頁排出來一模一樣的卡，
  // 改排冒號後面那段。
  const tailIds = (() => {
    const groups = new Map<string, string[]>();
    const add = (key: string, id: string) => groups.set(key, [...(groups.get(key) ?? []), id]);
    for (const { card } of rackItems) {
      const name = card && t(card.name, scope);
      if (card && name && /[:：]/.test(name)) add(`p:${name.split(/[:：]/)[0].trim()}`, card.id);
    }
    for (const { item } of rackPage)
      if (item.card && heads[item.id]) add(`h:${heads[item.id]}`, item.id);
    return new Set([...groups.values()].filter((ids) => ids.length > 1).flat());
  })();
  const rackStyle = {
    '--cell-h': `${cellH}px`,
    '--cols': cols,
    '--rows': rows,
    top: RACK_PAD,
  } as CSSProperties;

  // 邊緣位置分配：先給連線（兩兩一組），再給黑條佔位（兩欄最下面那格優先），剩下的放其他卡。
  type Placed = { item: CorkItem; at: [number, number] };
  const placed: Placed[] = [];
  const strings: {
    from: [number, number];
    to: [number, number];
    relation: Relation;
    key: string;
  }[] = [];
  const free = [0, 1, 2, 3, 4, 5];
  const pinOf = (at: [number, number], w: number): [number, number] => [
    at[0] + w / 2,
    at[1] + pinY,
  ];
  // 邊緣的卡不超出板子、不蓋到下一格的卡（第一道關卡 N1）：英文卡名三行、板子矮的時候，
  // 內文整段放不下就不放（正文本來就只在放大時讀），卡名和出處照放。
  // 這一格往下到下一格（或板子下緣）之間的高度（px）。
  // 高度 hh（px）的卡放在 at 這一格、不蓋到下一格，板子至少要多高。
  const spanH = (hh: number, at: [number, number]) => {
    const next = EDGE.map(([, y]) => y).find((y) => y > at[1]);
    return (
      (hh + (next === undefined ? 0 : EDGE_GAP)) / (((next ?? 100 - EDGE[0][1]) - at[1]) / 100)
    );
  };
  const roomOf = (at: [number, number]) => {
    const next = EDGE.map(([, y]) => y).find((y) => y > at[1]) ?? 100 - EDGE[0][1];
    return ((next - at[1]) / 100) * h - (next < 100 - EDGE[0][1] ? EDGE_GAP : 0);
  };
  // 內文整段放得下才放（v103 第二道關卡第 8 點：停在「他沒有車，」讀起來像壞掉）；整段在放大和證據欄讀。
  const linesOf = (id: string, at: [number, number]) => {
    const m = edgeM[id];
    if (!m?.lh) return 0;
    return m.head + BODY_GAP + m.lines * m.lh <= roomOf(at) ? m.lines : 0;
  };
  // 邊緣的照片卡維持 4:3（同一張相片在邊緣和光圈裡裁切一樣，設計師 #270），和其他邊緣卡一樣寬；
  // 底欄放卡名全部的行（英文可能三行，不截名，設計師 #300 審），高度照實量，放不下就由 needH 把板子撐高。
  const boxOf = (item: CorkItem, cell: [number, number]): { x: number; w: number } => {
    // 卡頭最長的字放不下就把卡做寬（最多 EDGE_WIDE），不在字中間斷行；靠右那一欄的卡右緣不動。
    const need = w ? ((edgeM[item.id]?.minW ?? 0) / w) * 100 : 0;
    const pct = Math.min(EDGE_WIDE, Math.max(CARD_W, need));
    return { x: cell[0] > 50 ? cell[0] + CARD_W - pct : cell[0], w: pct };
  };
  // 還是放不下（照片卡、卡名本身就很長）：往上挪，下緣（含歪斜後低下去的那個角）留和上排一樣的 3%。
  const fit = (id: string, at: [number, number]): [number, number] => {
    const H = edgeM[id]?.h;
    if (!H || !w) return at;
    const a = (Math.abs(tilt(id)) * Math.PI) / 180;
    const drop = H * Math.cos(a) + ((CARD_W / 100) * w * Math.sin(a)) / 2;
    const lowest = 100 - EDGE[0][1] - (drop / Math.max(h, 1)) * 100;
    return [at[0], Math.max(EDGE[0][1], Math.min(at[1], lowest))];
  };
  const pinAt = (item: CorkItem, cell: [number, number]): [[number, number], number] => {
    const { x, w: bw } = boxOf(item, cell);
    return [[x, fit(item.id, cell)[1]], bw];
  };
  if (!compact) {
    links.slice(0, 2).forEach((l, i) => {
      const [p, q] = i === 0 ? [0, 1] : [2, 3];
      free.splice(free.indexOf(p), 1);
      free.splice(free.indexOf(q), 1);
      placed.push({ item: l.a, at: EDGE[p] }, { item: l.b, at: EDGE[q] });
      strings.push({
        from: pinOf(...pinAt(l.a, EDGE[p])),
        to: pinOf(...pinAt(l.b, EDGE[q])),
        relation: l.relation,
        key: `${l.a.id}-${l.b.id}`,
      });
    });
  }
  const take = () =>
    free.splice(
      Math.max(
        0,
        free.findIndex((k) => k >= 4),
      ),
      1,
    )[0];
  const bars = compact
    ? []
    : pending.slice(0, Math.min(2, free.length)).map((p) => ({ p, at: EDGE[take()] }));
  if (!compact) {
    const used = new Set(placed.map((x) => x.item.id));
    loose
      .filter((c) => !used.has(c.id))
      .slice(0, free.length)
      .forEach((c, i) => placed.push({ item: c, at: EDGE[free[i]] }));
  }

  // 大板（桌機）邊緣每一欄三格各佔板高的一段：英文卡名長、板子小的時候，不算內文的卡頭就比一格高，
  // 蓋到下一格的卡（關卡 2 重驗 D：1380 的英文）。每張卡（照片卡的整張高度＝卡頭）和黑條照實量的高度把板子撐到放得下，
  // 不縮字、不截卡名。內文放不下就不放（linesOf），所以這裡只看卡頭。
  const needH = compact
    ? 0
    : 20 + // 木框 10px × 2
      Math.ceil(
        Math.max(
          0,
          ...placed.map(({ item, at }) => (edgeM[item.id] ? spanH(edgeM[item.id].head, at) : 0)),
          ...bars.map(({ p, at }) => (barNat[p.id] ? spanH(barNat[p.id], at) : 0)),
        ),
      );

  // 手機：牌架在板子上緣、A／B 在牌架下面（設計師 2026-10-16 審 #284：英文板高 658px，牌架在下緣時第一列落在第一屏外）。
  // 中間只留 POOL_TO_RACK 的軟木：牌架、A／B、關係、「連起來」要在同一屏（v100 第二道關卡 G7）。
  // 空著的格子只留一列：關係和「連起來」就在底下，放了卡板子才往下長；牌架和 A／B 的上緣不動（Issue 768）。
  const reserveH = compact ? Math.max(room.h, cardH, 44) : cardH;
  const abTop = RACK_PAD + rackH + dotsH + POOL_TO_RACK;
  // 比對位上下置中在光圈中心（板高 50%）：卡以（中線, 圖釘）為軸放大，放大後的中心＝上緣＋PIN＋(卡高/2−PIN)×倍率。
  const scale = compact ? 1 : FOCUS_SCALE;
  const focusW = compact ? 44 : FOCUS_W;
  const xs = compact ? COMPACT_X : focusX(w);
  // 照片的影像中心離光圈中心多遠（px）：左右是卡中線到板中線，上下是影像中心到板高一半。
  const imgDx = Math.abs(xs[0] + focusW / 2 - 50) * (w / 100);
  const imgDy = (topPx: number) => h / 2 - (topPx + PIN + (imgMid - PIN) * scale);
  let topPx = cardH ? (compact ? abTop : h / 2 - PIN - (cardH / 2 - PIN) * scale) : 0;
  // 桌機：光圈是設定集的 360/1400，不動。字多、板子小的時候卡比較高，整組置中會讓影像中心超出 60%，
  // 這時卡往下讓到影像中心剛好在 IMG_IN 為止（上下就不完全置中了）。
  if (!compact && cardH && imgMid && w) {
    const dyMax = Math.sqrt(Math.max(0, (IMG_IN * POOL_R * w) ** 2 - imgDx ** 2));
    if (imgDy(topPx) > dyMax) topPx += imgDy(topPx) - dyMax;
  }
  const top = cardH
    ? (topPx / Math.max(h, 1)) * 100
    : compact
      ? (abTop / Math.max(h, 1)) * 100
      : FOCUS_TOP;
  const focusAt = xs.map((x) => [x, top]) as [number, number][];
  // 手機：光圈本來就是為這個版面另設的（設計師 P2-6 r5 更正），小手機上卡比較高，光圈放大到影像中心落在 IMG_IN 以內。
  // 手機光圈（圓）：中心在 A／B 正中；A／B 最遠的角在半徑 62% 以內，牌架最遠的角在 RACK_AT 以內，取大的。
  const lampY = cardH ? topPx + cardH / 2 : h * 0.3;
  const lampR = Math.max(
    Math.hypot(AB_HALF * w, cardH / 2) / IMG_DARK,
    Math.hypot(w / 2 - RACK_PAD, lampY - RACK_PAD) / RACK_AT,
  );
  const pool = compact ? lampR / Math.max(w / 2, 1) : 1;
  // 兩格卡片（放大、歪之前）的中心：速寫版的卡對準這裡（設計師 P2-6 r6 第 1 條）。卡以（中線, 圖釘）為軸放大。
  // 這一格空著就用另一格的卡高；兩格都空就是光圈中心。
  const cellCenter = xs.map((x, i): [number, number] => [
    x + focusW / 2,
    cardH ? ((topPx + PIN + ((slotH[i] || cardH) / 2 - PIN) * scale) / Math.max(h, 1)) * 100 : 50,
  ]);
  const abFrom = pinOf(focusAt[0], focusW);
  const abTo = pinOf(focusAt[1], focusW);
  // 關係結掛在 A–B 線的最低點。
  const knot = { left: (abFrom[0] + abTo[0]) / 2, top: abFrom[1] + (SAG / Math.max(h, 1)) * 100 };

  // 卡的原位：邊緣分到的位置。放進光圈時原位空著（不重複畫），退出時回到這裡。
  const originOf = (id: string): { at: [number, number]; w: number } | undefined => {
    const p = placed.find((q) => q.item.id === id);
    if (!p) return undefined;
    const { x, w: bw } = boxOf(p.item, p.at);
    return { at: [x, fit(id, p.at)[1]], w: bw };
  };
  const focusIds = focus.map((c) => c?.id ?? '');

  // 連錯（設計師 P1-8a，取代抖動）：線沒釘住、鬆脫淡出 → 兩張卡退出光圈回原位 → 清掉連線台。
  // 兩段都是 --dur-ui 180ms --ease；減少動態時線直接消失、卡直接歸位。
  type Miss = {
    phase: 'drop' | 'return';
    from: [number, number];
    to: [number, number];
    relation: Relation | null;
  };
  const [seenMisses, setSeenMisses] = useState(misses);
  const [miss, setMiss] = useState<Miss | null>(null);
  if (misses !== seenMisses) {
    setSeenMisses(misses);
    if (focus[0] && focus[1])
      setMiss({
        phase: reducedMotion() ? 'return' : 'drop',
        from: abFrom,
        to: abTo,
        relation,
      });
  }
  const missDone = useRef(onMissDone);
  useEffect(() => {
    missDone.current = onMissDone;
  });
  // 演到一半板子被收起來（換題、切到陪審團視角）：直接把卡放回去，不留在連線台上。
  const missing = useRef(false);
  useEffect(() => {
    missing.current = !!miss;
  });
  useEffect(() => () => void (missing.current && missDone.current?.()), []);
  useEffect(() => {
    if (miss?.phase !== 'return') return;
    const id = setTimeout(
      () => {
        setMiss(null);
        missDone.current?.();
      },
      reducedMotion() ? 0 : durUi(),
    );
    return () => clearTimeout(id);
  }, [miss?.phase]);

  // 放上光圈：剛放上的卡先畫一格在原位，下一格才推進光圈，轉場看得到從哪裡來。
  const ids = focusIds.join(',');
  const [prevIds, setPrevIds] = useState(ids);
  const [arriving, setArriving] = useState<string[]>([]);
  if (ids !== prevIds) {
    const before = prevIds.split(',');
    setPrevIds(ids);
    setArriving(focusIds.filter((id) => id && !before.includes(id)));
  }
  useEffect(() => {
    if (!arriving.length) return;
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => setArriving([]));
    });
    return () => cancelAnimationFrame(raf);
  }, [arriving]);

  const edgeIds = placed.map((p) => p.item.id).join(',');
  useLayoutEffect(() => {
    const measure = () =>
      setEdgeM((prev) => {
        let next = prev;
        edgeEls.current.forEach((el, id) => {
          const was = prev[id];
          const m = edgeSize(el);
          if (
            was &&
            was.h === m.h &&
            was.head === m.head &&
            was.lh === m.lh &&
            was.minW === m.minW &&
            was.lines === m.lines
          )
            return;
          if (next === prev) next = { ...prev };
          next[id] = m;
        });
        return next;
      });
    measure();
    // 手寫字型載好後每行幾個字會變，但內文框的高度不變（量不到尺寸變化）：字型載好也重量。
    document.fonts?.addEventListener('loadingdone', measure);
    if (typeof ResizeObserver === 'undefined')
      return () => document.fonts?.removeEventListener('loadingdone', measure);
    const ro = new ResizeObserver(measure);
    edgeEls.current.forEach((el) => ro.observe(el));
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener('loadingdone', measure);
    };
  }, [edgeIds, ids, compact]);

  useLayoutEffect(() => {
    const measure = () => {
      const live = [0, 1].map((i) => {
        const el = focusEls.current[i];
        return el && !el.classList.contains('away') ? el : null;
      });
      const hs = live.map((el) => el?.offsetHeight ?? 0);
      setSlotH((prev) => (prev.join() === hs.join() ? prev : hs));
      const mids = live
        .map((el) => el?.querySelector<HTMLElement>('.cork-print'))
        .filter((p): p is HTMLElement => !!p)
        .map((p) => p.offsetTop + p.offsetHeight / 2);
      const mid = mids.length ? Math.min(...mids) : 0;
      setImgMid((prev) => (prev === mid ? prev : mid));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    focusEls.current.forEach((el) => el && ro.observe(el));
    return () => ro.disconnect();
  }, [ids, compact, arriving, miss?.phase]);
  // 「放大」和 A／B 小籤貼在卡片上緣（一半在卡外、一半壓在白邊上），不進入照片的影像範圍（設計師 P2-6 r5）。
  // 用比對位的目標框算，不量 DOM：卡推進光圈時 left／top 在轉場，量到的是半路的位置。
  // 卡以（中線, 圖釘 7px）為軸放大 1.15、歪 --tilt；籤不歪，所以取籤中線那一點的上緣高度。
  // 「放大」離卡角 8px；卡窄（小手機）放不下時往卡角靠、再不夠就伸出卡角，總之不蓋圖釘。籤寬中英文不同，量實際的。
  const zoomEls = useRef<(HTMLButtonElement | null)[]>([]);
  const [zoomW, setZoomW] = useState<number[]>([]);
  useLayoutEffect(() => {
    const next = [0, 1].map((i) => zoomEls.current[i]?.offsetWidth ?? 0);
    setZoomW((prev) => (prev.join() === next.join() ? prev : next));
  }, [w, t, ids]);
  const tabs = focusAt.map(([x, y], i) => {
    const c = focus[i];
    const s = c && !compact ? FOCUS_SCALE : 1;
    const a = ((c ? tilt(c.id, 1.2) : 0) * Math.PI) / 180;
    const half = (focusW / 100) * w * s * 0.5;
    const ox = (x / 100) * w + ((focusW / 100) * w) / 2;
    const oy = (y / 100) * h + PIN;
    const corner = (side: -1 | 1) => ({
      x: ox + side * half * Math.cos(a) + PIN * s * Math.sin(a),
      y: oy + side * half * Math.sin(a) - PIN * s * Math.cos(a),
    });
    const l = corner(-1);
    const r = corner(1);
    const zw = zoomW[i] ?? 0;
    const m = Math.min(8, half - PIN_R * s - 2 - zw);
    // 手機兩張卡靠得近，「放大」在上緣會落在兩顆圖釘中間、看不出是哪一張的（Issue 821）：貼在自己那張卡的右下角。
    if (compact && c && slotH[i]) {
      const down = slotH[i] - PIN;
      const rx = ox + half * Math.cos(a) - down * Math.sin(a);
      const ry = oy + half * Math.sin(a) + down * Math.cos(a);
      return {
        x: l.x,
        y: l.y + Math.tan(a) * 18,
        r: rx - 8,
        ry: ry - Math.tan(a) * (8 + zw / 2),
      };
    }
    // 籤中線離卡角：A／B 是邊距 8＋半個籤寬（約 10），「放大」是 m＋半個籤寬。
    return { x: l.x, y: l.y + Math.tan(a) * 18, r: r.x - m, ry: r.y - Math.tan(a) * (m + zw / 2) };
  });

  // 影子沿離燈方向拉長（燈在板中央）。
  const away = (at: [number, number], w: number) => {
    const dx = at[0] + w / 2 - 50;
    const dy = at[1] + 12 - 50;
    const n = Math.hypot(dx, dy) || 1;
    return {
      '--sx': `${((dx / n) * 10).toFixed(1)}px`,
      '--sy': `${(6 + (dy / n) * 8).toFixed(1)}px`,
    };
  };

  return (
    <div
      ref={ref}
      className={[
        'cork',
        compact && 'compact',
        miss && 'missing',
        tried && !miss && 'tried',
        settled && 'settled',
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          '--cork-tile': tile ? `url(${tile})` : 'none',
          // 手機：板子至少 4:5（cork.css），兩張卡、軟木、牌架放不下時跟著長（含 10px 木框）。
          // 桌機窄板：卡比 4:3 的板子高時，上下各留 BOARD_PAD。
          minHeight: compact
            ? w && 20 + abTop + reserveH + TOP_PAD
            : !cardH
              ? undefined
              : Math.max(cardH * scale + 2 * (BOARD_PAD + 10), needH),
          '--pool': pool,
          ...(compact && w
            ? {
                '--lamp-y': `${lampY}px`,
                '--lamp-r': `${lampR}px`,
              }
            : {}),
        } as CSSProperties
      }
    >
      <svg className="cork-strings" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {strings.map((s) => (
          <String_ key={s.key} from={s.from} to={s.to} relation={s.relation} h={h} />
        ))}
        {miss?.phase === 'drop' ? (
          <LooseString
            from={miss.from}
            to={miss.to}
            relation={miss.relation}
            h={h}
            onDone={() => setMiss((m) => m && { ...m, phase: 'return' })}
          />
        ) : (
          !miss &&
          focus[0] &&
          focus[1] &&
          (tried ? (
            // 連錯動畫 drop 階段的終點姿勢（下垂加深、B 端鬆脫），但不透明、不動。
            <String_
              from={abFrom}
              to={abTo}
              relation={relation}
              h={h}
              sagPx={compact ? SAG_COMPACT : SAG + 60}
              fallPx={compact ? 0 : 90}
              tried
            />
          ) : (
            <String_
              from={abFrom}
              to={abTo}
              relation={relation}
              h={h}
              sagPx={compact ? SAG_COMPACT : SAG}
            />
          ))
        )}
      </svg>
      {placed
        .filter(({ item }) => !focusIds.includes(item.id))
        .map(({ item, at: cell }) => {
          const box = boxOf(item, cell);
          const at: [number, number] = [box.x, fit(item.id, cell)[1]];
          const lines = linesOf(item.id, cell);
          return (
            <button
              key={item.id}
              ref={(el) => {
                if (el) edgeEls.current.set(item.id, el);
                else edgeEls.current.delete(item.id);
              }}
              type="button"
              tabIndex={-1}
              aria-hidden
              className={`cork-card ${look(item.kind)}${lines ? '' : ' bare'}`}
              style={
                {
                  left: `${at[0]}%`,
                  top: `${at[1]}%`,
                  width: `${box.w}%`,
                  '--tilt': `${tilt(item.id)}deg`,
                  '--edge-lines': lines,
                  ...away(at, box.w),
                } as CSSProperties
              }
              onClick={() => onPick(item.id)}
            >
              <Face item={item} edge />
            </button>
          );
        })}
      {focus.map((c, i) => {
        // 退回原位（連錯）或剛放上（還在原位那一格）：畫在原位、原尺寸；手機上沒有原位，就地淡出。
        const back = !!c && (miss?.phase === 'return' || arriving.includes(c.id));
        const origin = back && c ? originOf(c.id) : undefined;
        const at = origin?.at;
        return (
          <div
            key={c ? c.id : `empty-${i}`}
            ref={(el) => {
              focusEls.current[i] = el;
            }}
            className={[
              'cork-focus',
              c && `filled ${look(c.kind)}`,
              back && 'away',
              back && !at && 'gone',
            ]
              .filter(Boolean)
              .join(' ')}
            style={
              {
                left: `${(at ?? focusAt[i])[0]}%`,
                top: `${(at ?? focusAt[i])[1]}%`,
                width: `${origin ? origin.w : focusW}%`,
                '--tilt': c ? `${at ? tilt(c.id) : tilt(c.id, 1.2)}deg` : '0deg',
              } as CSSProperties
            }
          >
            {slot(i as 0 | 1, c ? <Face item={c} /> : null)}
          </div>
        );
      })}
      {/* 手機牌架：在吊燈下面，所以落在光圈外的暗處。 */}
      {compact && w > 0 && (
        <div
          className="cork-rack"
          style={rackStyle}
          onPointerDown={onRackDown}
          onClickCapture={onRackClick}
        >
          {rackPage.map(({ item: { id, card }, col, row }) =>
            card && !focusIds.includes(id) ? (
              <button
                key={id}
                type="button"
                tabIndex={-1}
                aria-hidden
                aria-label={t(card.name, scope)}
                className={`cork-card rack ${look(card.kind)}`}
                style={
                  {
                    gridColumn: col + 1,
                    gridRow: row + 1,
                    '--tilt': `${tilt(id, 1)}deg`,
                  } as CSSProperties
                }
                onClick={() => onPick(id)}
              >
                <RackFace item={card} tail={tailIds.has(id)} onHead={onHead} />
              </button>
            ) : null,
          )}
        </div>
      )}
      <div className="cork-lamp" aria-hidden />
      <div className="cork-warm" aria-hidden />
      {/* 標記層：不被吊燈調光。 */}
      {compact && w > 0 && (
        <div className="cork-rack marks" style={rackStyle}>
          {rackPage.map(({ item: { id, bar }, col, row }) =>
            bar ? (
              <RackBar
                key={id}
                bar={bar}
                style={{ gridColumn: col + 1, gridRow: `${row + 1} / span 2` }}
              />
            ) : null,
          )}
        </div>
      )}
      {compact && pages > 1 && (
        <div
          className="cork-dots"
          aria-hidden
          style={{ height: RACK_DOTS, top: RACK_PAD + rackH, bottom: 'auto' }}
        >
          {Array.from({ length: pages }, (_, n) => (
            <button
              key={n}
              type="button"
              tabIndex={-1}
              aria-current={n === page}
              onClick={() => setRackAt(n)}
            />
          ))}
        </div>
      )}
      {bars.map(({ p, at }) => {
        // 高度最多到下一格（或板子下緣）：說明整段放完，卡名拿剩下的整行（和牌架的黑條一樣），不超出板子、不蓋到下面的卡。
        const room = h ? roomOf(at) : undefined;
        return (
          <RackBar
            key={p.id}
            bar={p}
            board
            onNat={(nat) =>
              setBarNat((prev) => (prev[p.id] === nat ? prev : { ...prev, [p.id]: nat }))
            }
            style={{
              left: `${at[0]}%`,
              top: `${at[1]}%`,
              width: `${CARD_W}%`,
              maxHeight: room,
              minHeight: room === undefined ? undefined : Math.min(BAR_MIN, room),
            }}
          />
        );
      })}
      {focus.map((_, i) => (
        <span
          key={i}
          className="slot-tag cork-tag"
          aria-hidden
          style={w ? { left: tabs[i].x, top: tabs[i].y } : { visibility: 'hidden' }}
        >
          {i === 0 ? 'A' : 'B'}
        </span>
      ))}
      {onZoom &&
        focus.map(
          (c, i) =>
            c &&
            (c.photo || c.bag !== undefined) && (
              <button
                key={c.id}
                type="button"
                ref={(el) => {
                  zoomEls.current[i] = el;
                }}
                className="cork-zoom"
                // 陪審團視角看的是速寫，不是卷宗：停用。
                disabled={jury?.on}
                aria-label={t('放大檢視 {name}', { name: t(c.name, scope) })}
                style={w ? { left: tabs[i].r, top: tabs[i].ry } : { visibility: 'hidden' }}
                onClick={() => onZoom(c.id)}
              >
                {t('放大')}
              </button>
            ),
        )}
      {/* 速寫一直掛著（看不見），在 Worker 裡先畫好：切過去時不用等，也才能交叉淡化。 */}
      {jury && (
        <JurySketch
          on={jury.on}
          cards={jury.cards.map((c, i): JuryCard => {
            const inPool = i < 2;
            // 手機：陪審團聽過的其他卡擺在牌架第一頁的格子裡（桌機在邊緣）。
            const k = (i - 2) % RACK_PER;
            const cell: [number, number] = [
              ((RACK_PAD + (k % cols) * (cellW + RACK_GAP)) / Math.max(w, 1)) * 100,
              ((rackTop + Math.floor(k / cols) * (cellH + RACK_GAP)) / Math.max(h, 1)) * 100,
            ];
            const at = inPool ? focusAt[i] : compact ? cell : EDGE[(i - 2) % EDGE.length];
            return {
              id: c.id,
              kind: c.kind,
              name: c.name,
              text: c.text,
              time: c.time,
              at,
              w: inPool ? focusW : compact ? (cellW / Math.max(w, 1)) * 100 : CARD_W,
              tilt: tilt(c.id, inPool ? 1.2 : 2.5),
              // 光圈裡的兩格：中心對準吊燈版同一格的卡。兩格都有卡時最寬到吊燈版放大後的卡寬（空隙只留給關係結）；
              // 手機照內容檔的寬度，不加寬。
              ...(inPool && {
                center: cellCenter[i],
                maxW: compact || jury.cards.length > 1 ? focusW * scale : undefined,
              }),
            };
          })}
          look={look}
          provenance={jury.provenance}
          pool={pool}
          lamp={compact && w ? { y: lampY / h, sy: 1 } : undefined}
        />
      )}
      {/* 手機上兩張卡之間沒有空隙，關係看下面選中的那顆。 */}
      {!compact && (focus[0] || focus[1]) && (
        <span
          className={ready ? 'cork-knot ready' : relation ? 'cork-knot set' : 'cork-knot'}
          aria-hidden
          style={{ left: `${knot.left}%`, top: `${knot.top}%` }}
        >
          {relationLabel}
        </span>
      )}
    </div>
  );
}
