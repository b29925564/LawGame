import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from 'react';
import { useLang, useT } from '../../i18n';
import { reducedMotion } from '../a11y';
import { JUDGE } from '../../engine/episode/trial';
import {
  NO_SUN_SLOTS,
  benchNames,
  layerNames,
  seatNames,
  juryNames,
  tightCrop,
  coverCrop,
  witnessNames as witnessFor,
} from './camNames';
import { courtSlot } from './courtSlot';
import { tokensFrom } from './beat';
import { P_FROM, P_TO, climbCoef, easeOf } from './climb';
import { useSettings } from '../../engine/settings';
import { useScope } from '../lang';
import type { Cue } from '../record';
import {
  judgeCards,
  readUnits,
  splitCards,
  twoLines,
  subEm,
  SUB_MIN_UNITS,
  type Card,
} from './subtitleSplit';
import { measureOf } from './subtitleMeasure';
import { proseUnits } from '../lineUnits';
import { castLook, lookById } from '../jury/cast';
import type { Seat } from '../jury/drawn';
import '../jury/seated';
import type { JurorLook, Pose } from '../jury/silhouette';
import type { CourtCam } from './speakerCam';
import { stageScale } from '../stageScale';
import { standeeRim, svg } from '../jury/silhouette';

/**
 * 法庭鏡頭（設定集第 7 章「3D 立牌」與 :21–22 裁切規則、第 10.3／10.4 章；設計師 P3 裁定 5）。
 * 桌機是中欄一條 2.39:1 的鏡頭條，手機在招牌時刻插一張 16:9；兩種都從同一張機位圖裁，眼線在畫面高度 1/3。
 *
 * 一個機位由這幾個檔組成（src/ui/court/cam/，算圖來了直接覆蓋，不用改程式）：
 * - `{機位}.json`：清單。standee＝立牌（400×500 的剪影卡面）在 16:9 畫面裡的左、上、寬（比例）；
 *   crop239＝鏡頭條的裁切框 [x, y, w, h]（比例）；eye＝眼線高度；slots＝法官席每一場的窗光時段；
 *   placeholder＝占位圖（框上方標「待放 3D 機位」）。
 * - `{機位}-{狀態}.avif／.webp`：那個狀態的底圖（各層光已合成好、調過色，人不在圖裡、影子在）。
 *   證人席的狀態是 default／lock／build／confront／fifth；法官席是 p0–p5（耐心剩幾根燈管），
 *   有時段就是 bench-{時段}-p{n}，英文介面先找 -en（背牆的字）；找不到退回 bench-d2-pm。
 * - `{機位}-{狀態}-rim.webp`：立牌的受光圖（灰階，和底圖同一個畫面）。輪廓光乘上它，被百葉窗光條、
 *   盧卡斯的影子擋掉的地方就沒有輪廓光；沒有這張就照剪影自己的燈畫。
 *   英文底圖（-en）不另放 rim／front，共用中文版那張（layerNames）。
 * - 證人席 lock→build、build→confront 另有 `{機位}-{從}-{到}-climb.png`：影子往上爬的遮罩（climb.ts），換狀態時 --dur-shadow 掃過去；其他狀態互換淡化，減少動態直接換。
 * - `{機位}-front.webp`（或 `{機位}-{狀態}-front.webp`）：擋在立牌前面的東西（證人席桌面、欄杆、法官席桌緣），帶 alpha。
 */

const PLATES = import.meta.glob('./cam/*.{avif,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
/** 影子往上爬的遮罩（climb.ts），檔名 {機位}-{從}-{到}-climb.png，例如 witness-lock-build-climb.png。 */
const CLIMBS = import.meta.glob('./cam/*-climb.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const MANIFESTS = import.meta.glob('./cam/{bench,witness,defense,prosecution,gallery,jury}.json', {
  eager: true,
  import: 'default',
}) as Record<string, Manifest>;

export type Crop = readonly [number, number, number, number];

/** 機位的清單（眼線、立牌框、手機裁切框）：法庭機位的對話場（CourtPlate）照它算裁切。 */
export const camManifest = (cam: Cam): Manifest | undefined => MANIFESTS[`./cam/${cam}.json`];

interface Manifest {
  placeholder?: boolean;
  eye: number;
  crop239: [number, number, number, number];
  /** 法官席鏡頭裁切後一定要看得見的東西（plate 比例 [x,y,w,h]）：燈管（含發光）；機位拍得到牆上的鐘才有 clock。 */
  inView?: { tubes: Crop; clock?: Crop };
  /** 法官背後的圓牌連同牆上那行字（原圖比例）：手機直式鏡頭左右照它和法官置中。 */
  emblem?: Crop;
  /** 這個機位那一位的立牌框（證人、法官）；多人的機位（陪審席）只給 standees。 */
  standee?: { x: number; y: number; w: number };
  /** 一個機位裡不只一個人（辯方席：盧卡斯、伊森；檢方席：莫羅）：鍵是 cast.json 的 id。有它就照它畫，不用 standee。 */
  standees?: Record<string, { x: number; y: number; w: number; h?: number; head?: Crop }>;
  /** 辯方席第三張椅子：開庭前來說話的人（海爾、羅根）坐這裡，只有他們開口的那一段才有人（#734）。 */
  beside?: {
    x: number;
    y: number;
    w: number;
    h?: number;
    head: Crop;
    /** 桌面後緣的兩點（原圖比例）：前景圖只照盧卡斯和伊森切，這裡的身體照這條線收在桌子後面。 */
    table: [[number, number], [number, number]];
  };
  /** 桌面版換成寬圖的時段與寬度（px；desktop/hires.js 建置時寫進來），沒列的是 PLATE_W。 */
  wide?: Record<string, number>;
  /** 手機頂部 16:9 鏡頭的安全裁切框（以說話者立牌為中心）。 */
  phone?: Crop;
  /**
   * 各時段立牌的輪廓光（場景光影 #4 算的）：color＝那個時段實際的主光顏色，
   * dir＝主光投影到這個機位的方向（畫面座標、指向光源、y 往下為正），輪廓光落在剪影那一側。
   */
  rim?: Record<string, { color: string; dir: [number, number] }>;
}

export type Cam = CourtCam;

/** 手機直式鏡頭：證人席的原圖往上推掉多少（下緣露出的空在操作後面，壓暗）；頭頂留 8%。 */
const TALL_WITNESS_Y = 0.07;
/** 手機直式法官席：原圖最多往上推掉多少（牆上那行字在 0.405，上面還要留空）。 */
const TALL_BENCH_UP = 0.31;
/** 手機直式切到法官席時，桌緣以下要留給字幕（兩行）和操作區的高（px）；固定的數，操作區長短變了鏡頭不跟著動。 */
const TALL_BENCH_ROOM = 232;
/** 法官席原圖上桌燈燈罩的左緣（比例）。 */
const BENCH_LAMP_X = 0.692;
const benchDesk = (h: number) => (h ? Math.max(0, 1 - TALL_BENCH_ROOM / h) : 1);

/**
 * 手機直式鏡頭的裁切框。法官席從原圖上緣開始露整張高，左右以法官和圓牌（bench.json 的 emblem，含牆上那行字）
 * 合起來的中線為準。這個寬度放不下整排燈管，會切到一半：燈管那一段換成往上延伸的牆，原圖下緣再往下接法官席正面
 * （CamLayer 的 cam-wall、cam-panel），畫面才鋪得滿。desk：桌緣最低落在畫面高的哪裡，畫面矮就把原圖往上推。
 */
function tallCrop(cam: Cam, aspect: number, m: Manifest, desk: number): Crop | undefined {
  if (cam === 'defense' || cam === 'prosecution' || cam === 'gallery') {
    // 辯方席、檢方席、旁聽席：每個人的頭都要整顆在框裡；兩個人比畫面寬時縮小一點，下緣露出的空在字幕後面。
    const heads = Object.values(m.standees ?? {}).flatMap((s) => (s.head ? [s.head] : []));
    if (!heads.length) return undefined;
    const l = Math.min(...heads.map((h) => h[0]));
    const r = Math.max(...heads.map((h) => h[0] + h[2]));
    const w = Math.max(aspect / (16 / 9), r - l + 0.1);
    return [Math.min(1 - w, Math.max(0, (l + r - w) / 2)), 0, w, w / (aspect / (16 / 9))];
  }
  if (cam === 'jury') {
    // 陪審席：只放得下幾個人，挑整顆頭最多、邊上不切到頭的那一段。
    const heads = Object.values(m.standees ?? {}).flatMap((s) => (s.head ? [s.head] : []));
    const w = Math.min(1, aspect / (16 / 9));
    let best = { x: 0, score: -Infinity };
    for (let x = 0; x <= 1 - w; x += 0.005) {
      const cut = heads.filter(
        ([l, , hw]) =>
          l - 0.01 < x + w && l + hw + 0.01 > x && !(l > x + 0.01 && l + hw < x + w - 0.01),
      ).length;
      const whole = heads.filter(([l, , hw]) => l > x + 0.01 && l + hw < x + w - 0.01).length;
      if (whole - 2 * cut > best.score) best = { x, score: whole - 2 * cut };
    }
    return [best.x, 0, w, 1];
  }
  if (!m.standee) return undefined;
  const mid = m.standee.x + m.standee.w / 2;
  if (cam === 'witness') {
    const [x, , w, h] = coverCrop(aspect, { x: mid, eye: m.eye });
    return [x, TALL_WITNESS_Y, w, h];
  }
  const l = Math.min(m.standee.x, m.emblem?.[0] ?? 1);
  const r = Math.max(m.standee.x + m.standee.w, m.emblem ? m.emblem[0] + m.emblem[2] : 0);
  // 法官和圓牌合起來比畫面寬時縮小一點，下緣露出的空由法官席正面補。
  const fill = aspect / (16 / 9);
  // 0.065：法官的肩膀比立牌框寬一點，320 寬的手機兩邊也各留 16px（設計師 PR 797）。
  const w = Math.min(1, Math.max(fill, r - l + 0.065));
  const edge = m.emblem ? m.emblem[1] + m.emblem[3] : 0;
  const up = Math.min(TALL_BENCH_UP, Math.max(0, edge - (desk * w) / fill));
  // 桌燈只露得出一角時往左移，讓它整盞在框外。
  const x = Math.min((l + r - w) / 2, BENCH_LAMP_X - w);
  return [Math.min(1 - w, Math.max(0, x)), up, w, w / fill];
}

/** 全螢幕鏡頭在這個機位的裁切框：人在哪裡、哪些東西不能裁掉，都照機位的 json。 */
export function fullCrop(cam: Cam, aspect: number, tall = false, desk = 1): Crop | undefined {
  const m = MANIFESTS[`./cam/${cam}.json`];
  if (!m) return undefined;
  const own = tall ? tallCrop(cam, aspect, m, desk) : undefined;
  if (own) return own;
  const boxes = m.standee ? [m.standee] : Object.values(m.standees ?? {});
  const l = Math.min(1, ...boxes.map((b) => b.x));
  const r = Math.max(0, ...boxes.map((b) => b.x + b.w));
  const { tubes, clock } = m.inView ?? {};
  const keep: Crop | undefined =
    tubes && clock
      ? [
          Math.min(tubes[0], clock[0]),
          Math.min(tubes[1], clock[1]),
          Math.max(tubes[0] + tubes[2], clock[0] + clock[2]) - Math.min(tubes[0], clock[0]),
          Math.max(tubes[1] + tubes[3], clock[1] + clock[3]) - Math.min(tubes[1], clock[1]),
        ]
      : tubes;
  return coverCrop(aspect, { x: boxes.length ? (l + r) / 2 : 0.5, eye: m.eye }, keep);
}
/** 審判場用到的機位（證人席、法官席）。 */
const TRIAL_CAMS: readonly Cam[] = ['witness', 'bench'];
export type Shot = Cam | 'black';
/** 證人席的五個狀態（第 10.4 章：作證、鎖定、鋪陳、對質，加上援引緘默權）。 */
export type WitnessState = 'default' | 'lock' | 'build' | 'confront' | 'fifth';

const LABEL: Record<Cam, string> = {
  witness: '證人席',
  bench: '法官席',
  defense: '辯方席',
  prosecution: '檢方席',
  gallery: '旁聽席',
  jury: '陪審席',
};

function pick(names: string[]) {
  for (const name of names) {
    const avif = PLATES[`./cam/${name}.avif`];
    const webp = PLATES[`./cam/${name}.webp`];
    if (avif || webp) return { name, avif, webp: webp ?? avif };
  }
  return null;
}

/**
 * 鏡頭框的樣子：full 鋪滿整個視窗（桌機法庭）、strip 2.39:1 鏡頭條、insert 16:9（手機）、
 * tall 手機直式：從頂列鋪到底列，操作浮在鏡頭下半（Issue #593）。
 */
export type CamMode = 'full' | 'strip' | 'insert' | 'tall';

type Plate = NonNullable<ReturnType<typeof pick>>;
/** 一層：底圖、受光圖、前景（同一個狀態的三張圖）。換狀態時新舊兩層疊著，用遮罩或透明度換。 */
interface Layer {
  name: string;
  plate: Plate;
  rim: Plate | null;
  front: Plate | null;
  /** 陪審席：只擋後排的前景（前排座椅），畫在後排立牌和前排立牌之間。旁聽席：站起來的那幾個人（已經去背的一張圖）。 */
  frontBack: Plate | null;
}

function resolve(cam: Cam, names: string[]): Layer | null {
  const plate = pick(names);
  if (!plate) return null;
  return {
    name: plate.name,
    plate,
    rim: pick(layerNames(plate.name, 'rim')),
    front: pick([...layerNames(plate.name, 'front'), `${cam}-front`]),
    frontBack:
      cam === 'jury'
        ? pick(layerNames(plate.name, 'front-back'))
        : cam === 'gallery'
          ? pick([plate.name.replace(/default$/, 'gallery')])
          : null,
  };
}

/** 從這一層換到那一層的方式：有遮罩就由下往上爬；證人席其他狀態互換用淡化；其餘（轉頭、法官席）直接換。 */
function changeOf(cam: Cam, from: Layer, to: Layer): { climb: string } | 'fade' | null {
  if (cam !== 'witness') return null;
  const state = (l: Layer) => l.name.slice(l.name.indexOf('-') + 1);
  if (state(from) === 'fifth' || state(to) === 'fifth') return null;
  const climb = CLIMBS[`./cam/${from.name}-${state(to)}-climb.png`];
  return climb ? { climb } : 'fade';
}

function Img({
  src,
  className,
  onReady,
}: {
  src: { avif?: string; webp: string };
  className: string;
  /** 這張圖載好、解碼完了。 */
  onReady?: () => void;
}) {
  const ready = (img: HTMLImageElement) =>
    void (img.decode ? img.decode() : Promise.resolve()).catch(() => undefined).then(onReady);
  return (
    <picture className={className}>
      {src.avif && src.avif !== src.webp && <source type="image/avif" srcSet={src.avif} />}
      <img
        src={src.webp}
        alt=""
        decoding="async"
        draggable={false}
        onLoad={(e) => ready(e.currentTarget)}
        ref={(el) => {
          if (el?.complete && el.naturalWidth) ready(el);
        }}
      />
    </picture>
  );
}

/** 一層的畫面：底圖、立牌（本體＋受光）、前景。 */
/** 鏡頭裡的一個人：剪影外型、立牌框（16:9 原圖比例換成的 CSS）、輪廓光寬。 */
interface Figure {
  key: string;
  look: ReturnType<typeof castLook>;
  box: CSSProperties;
  rimUnits: number;
  /** 陪審席後排（被前排座椅擋）。 */
  back?: boolean;
  /** 陪審席：這張椅子從鏡頭看過去是哪個角度。 */
  seat?: Seat;
  /** 受光圖沒算到的人：畫在最後，光邊不套受光圖。 */
  extra?: boolean;
  /** 姿勢（陪審席照陪審員現在的值）；不給就端坐 J1。 */
  pose?: Pose;
}

function CamLayer({
  cam,
  layer,
  figures,
  turn,
  catchSize,
  rimColor,
  rimDir,
  tall,
  fx,
}: {
  cam: Cam;
  layer: Layer;
  figures: Figure[];
  turn: boolean;
  catchSize: number;
  rimColor?: string;
  rimDir?: readonly [number, number];
  /** 手機直式的法官席：上面接牆、下面接法官席正面，都取自同一張底圖。 */
  tall?: boolean;
  fx?: { mask?: string; fade?: boolean };
}) {
  const figKey = figures
    .map((f) => `${f.key}:${f.look?.id ?? ''}:${f.rimUnits}:${f.pose ?? ''}:${f.seat ?? ''}`)
    .join('|');
  // 證人席有正面和轉頭兩張立牌，換的時候交叉淡化（第 7 章 :75，--dur-turn），不硬切。
  const poses = useMemo(() => {
    return (cam === 'witness' ? [false, true] : [false]).map((t) => ({
      turn: t,
      figs: figures.flatMap(({ key, look, box, rimUnits, back, seat, extra, pose }) => {
        if (!look) return [];
        const o = {
          v: 85,
          pose: pose ?? ('J1' as const),
          bg: false,
          rim: rimUnits,
          catchSize,
          // 鏡頭裡的立牌和底圖立牌同一套畫法（設計師 #3）：實心剪影＋沿受光側的細輪廓光，色照這個時段的燈。
          look: 'standee' as const,
          rimColor,
          rimDir,
          turn: t,
          seat,
          uid: `cam-${layer.name}-${look.id}${t ? '-turn' : ''}`,
          // 證人席：卡底在黃銅欄杆下面，前板的前景要到原圖 0.741 才開始擋。
          // 軀幹往下補到前板後面（眼高 1.56 的立牌框，補 250 個卡面單位到原圖約 0.765），不再露出肩膀的平切邊。
          // 陪審席：坐著的人軀幹一路到欄杆、座椅後面（受光圖的代理人到原圖 y≈0.93）。
          // 法官席：卡底在原圖 0.697，前板的前景到 0.731 才開始擋；補到約 0.756，剪影不再浮在桌面上方。
          below: BELOW[cam] ?? 0,
        };
        return [
          {
            key,
            back,
            box,
            up: extra || seat === 'stand',
            body: svg(look, { ...o, part: 'body' }),
            light: svg(look, { ...o, part: 'light' }),
          },
        ];
      }),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [figKey, catchSize, rimColor, rimDir, cam, layer.name]);
  const { rim, front, plate } = layer;
  // 底圖還沒畫出來，立牌（剪影）就不能出現：只剩剪影的黑格從 #281 起不准（設計師 #287 第三輪）。
  const [loaded, setLoaded] = useState('');
  return (
    <div
      className="cam-layer"
      data-plate={loaded === plate.webp ? '' : undefined}
      data-fx={fx ? (fx.mask ? 'climb' : 'fade') : undefined}
      style={
        fx?.mask
          ? {
              maskImage: `url(#${maskId(layer.name)})`,
              WebkitMaskImage: `url(#${maskId(layer.name)})`,
            }
          : fx
            ? { opacity: 0 }
            : undefined
      }
    >
      <Img src={plate} className="cam-plate" onReady={() => setLoaded(plate.webp)} />
      {tall && (
        <>
          <span className="cam-wall">
            <Img src={plate} className="cam-stretch" />
          </span>
          <span className="cam-panel">
            <Img src={plate} className="cam-stretch" />
          </span>
        </>
      )}
      {poses.map((p) =>
        // 陪審席兩排：後排 → 前排座椅（frontBack）→ 前排；其他機位只有一組。
        (layer.frontBack ? [true, false] : [undefined]).map((row) => {
          const figs = row === undefined ? p.figs : p.figs.filter((f) => !!f.back === row);
          return (
            <Fragment key={`${p.turn}-${row}`}>
              <span className="cam-pose" data-on={p.turn === turn || undefined}>
                {/* 站起來的那一位（陪審長）擋在同一排的人前面，最後才畫；受光圖是照坐著的人算的，他不套，邊光才一樣亮。 */}
                {[false, true].map((up) => {
                  const same = figs.filter((f) => !!f.up === up);
                  if (!same.length) return null;
                  const lit = rim && !up;
                  return (
                    <Fragment key={String(up)}>
                      {same.map((f) => (
                        <span
                          key={f.key}
                          className="cam-standee"
                          data-who={f.key}
                          data-up={up || undefined}
                          style={f.box}
                          dangerouslySetInnerHTML={{ __html: f.body }}
                        />
                      ))}
                      <span
                        className="cam-light"
                        style={
                          lit ? ({ '--rim': `url("${rim.webp}")` } as CSSProperties) : undefined
                        }
                        data-rim={lit ? '' : undefined}
                        data-up={up || undefined}
                      >
                        {same.map((f) => (
                          <span
                            key={f.key}
                            className="cam-standee"
                            style={f.box}
                            dangerouslySetInnerHTML={{ __html: f.light }}
                          />
                        ))}
                      </span>
                    </Fragment>
                  );
                })}
              </span>
              {row === true && layer.frontBack && (
                <Img src={layer.frontBack} className="cam-front" />
              )}
              {/* 站在後排的那一位：前排椅子的扶手不從她腿前橫過去，椅背照舊擋著（v106 第二道關卡）。 */}
              {row === true &&
                figs
                  .filter((f) => f.up)
                  .map((f) => (
                    <span
                      key={f.key}
                      className="cam-pose"
                      data-on={p.turn === turn || undefined}
                      style={{ clipPath: ABOVE_CHAIRS }}
                    >
                      {[f.body, f.light].map((html, i) => (
                        <span
                          key={i}
                          className="cam-standee"
                          data-up=""
                          style={f.box}
                          dangerouslySetInnerHTML={{ __html: html }}
                        />
                      ))}
                    </span>
                  ))}
            </Fragment>
          );
        }),
      )}
      {front && <Img src={front} className="cam-front" />}
    </div>
  );
}

/** 陪審席前排椅背的上緣連成的線以上（原圖比例，三個時段同一個構圖）。 */
const ABOVE_CHAIRS =
  'polygon(0 0, 100% 0, 100% 72%, 60% 61.4%, 45.5% 57.8%, 35% 55.2%, 26% 52.9%, 0 46.8%)';

/**
 * 陪審席的立牌框照頭框對（場景光影 #4 算受光圖時，代理人的頭就在頭框裡）：剪影卡面上的頭（silhouette.ts，
 * 中等頭寬 196、頭頂在卡面 y 70，卡面 400×500）對齊頭框，卡面的左、上、寬由它推回去。
 */
const CARD_HEAD = { x: 110 / 400, y: 70 / 500, w: 196 / 400 };
function cardFromHead([hx, hy, hw]: Crop) {
  const w = hw / CARD_HEAD.w;
  // 卡面高（畫面高的比例）＝寬 × 16/9 × 500/400。
  const h = (w * 16 * 500) / (9 * 400);
  return { x: hx - CARD_HEAD.x * w, y: hy - CARD_HEAD.y * h, w };
}

/** 立牌框裡，桌面後緣以上的部分（卡面 400×500，原圖 16:9）。 */
function behindTable(b: NonNullable<Manifest['beside']>) {
  const h = b.w * (16 / 9) * (500 / 400);
  const [[x1, y1], [x2, y2]] = b.table;
  const at = (x: number) =>
    (((y1 + ((y2 - y1) * (x - x1)) / (x2 - x1) - b.y) / h) * 100).toFixed(1);
  // 身體比卡面寬一點：左右多留，只收桌緣以下。
  return `polygon(-20% -20%, 120% -20%, 120% ${at(b.x + b.w * 1.2)}%, -20% ${at(b.x - b.w * 0.2)}%)`;
}

function seatLook(key: string, jurors?: readonly (JurorLook | undefined)[]) {
  const seat = /^juror(\d+)$/.exec(key);
  return seat ? jurors?.[Number(seat[1])] : lookById(key);
}

/** 陪審席：juror0–5 前排，6–11 後排（jury.json）。 */
const JURY_FRONT_ROW = 6;
/** 每排六張椅子，前三張靠鏡頭（jury.py 的 FAR 同一個分法）。 */
const seatView = (n: number): Seat => (n % JURY_FRONT_ROW < 3 ? 'near' : 'far');
/** 陪審員立牌軀幹往下補的長度（卡面單位）：坐著的人一路到欄杆、前排座椅後面。 */
const JURY_BELOW = 420;

/** 證人席立牌軀幹往下補的長度（卡面單位，卡面 400×500）。 */
export const WITNESS_BELOW = 250;
/** 法官席立牌軀幹往下補的長度（卡面單位）。 */
const BENCH_BELOW = 250;
/** 各機位立牌往下補多少；沒列的（辯方、檢方）立牌框本來就到桌板後面。 */
const BELOW: Partial<Record<Cam, number>> = {
  witness: WITNESS_BELOW,
  jury: JURY_BELOW,
  bench: BENCH_BELOW,
};

function maskId(name: string) {
  return `cam-climb-${name}`;
}

/** 遮罩的 SVG 定義：遮罩圖過一道 feComponentTransfer（climb.ts 的係數），進度由 Stage 每格改 intercept。 */
function ClimbDefs({ name, src }: { name: string; src: string }) {
  const c = climbCoef(P_FROM);
  const f = { type: 'linear', slope: c.slope, intercept: c.intercept } as const;
  return (
    <svg className="cam-defs" width="0" height="0" aria-hidden focusable="false">
      <defs>
        <filter
          id={`${maskId(name)}-f`}
          colorInterpolationFilters="sRGB"
          x="0"
          y="0"
          width="1"
          height="1"
        >
          <feComponentTransfer>
            <feFuncR {...f} />
            <feFuncG {...f} />
            <feFuncB {...f} />
          </feComponentTransfer>
        </filter>
        <mask
          id={maskId(name)}
          maskContentUnits="objectBoundingBox"
          x="0"
          y="0"
          width="1"
          height="1"
        >
          <image
            href={src}
            x="0"
            y="0"
            width="1"
            height="1"
            preserveAspectRatio="none"
            filter={`url(#${maskId(name)}-f)`}
          />
        </mask>
      </defs>
    </svg>
  );
}

/**
 * 圖解碼好了沒：切鏡頭前新鏡頭的每一層都要解碼完，不然切過去那一格只有剪影和字幕（設計師 #281 第三輪）。
 * 底圖與前景在畫面上是 <picture>（有 avif 就用 avif），這裡要解碼的也得是瀏覽器真正會用的那一個，
 * 不然「解碼好了」是另一個檔，畫面上還在載（設計師 #287 第三輪）。只有真的解碼成功才算好；失敗隔一秒再試，三次都失敗就不算。
 */
const warmed = new Map<string, Promise<boolean>>();
const warmedDone = new Set<string>();
/** webp 網址 → 同一層的 avif 網址（Img 會優先用它）。 */
const avifOf = new Map<string, string>();
/** 輪廓光的遮罩圖（CSS mask-image）：樣式是用 CORS 模式抓的，預熱要用同樣的模式，不然進場又抓一次。 */
const rimUrls = new Set<string>();
/** 解碼好的圖留著參照，不然瀏覽器會把它丟掉；只留最近 24 張。 */
const kept = new Map<string, HTMLImageElement>();
function decode(url: string): Promise<boolean> {
  const img = new Image();
  const avif = avifOf.get(url);
  if (avif) {
    const pic = document.createElement('picture');
    const source = document.createElement('source');
    source.type = 'image/avif';
    source.srcset = avif;
    pic.append(source, img);
  }
  if (rimUrls.has(url)) img.crossOrigin = 'anonymous';
  img.src = url;
  const done = img.decode
    ? img.decode()
    : new Promise<void>((ok, no) => {
        img.onload = () => ok();
        img.onerror = () => no(new Error('img'));
      });
  return done.then(
    () => {
      kept.delete(url);
      kept.set(url, img);
      for (const k of kept.keys()) if (kept.size > 24) kept.delete(k);
      return true;
    },
    () => false,
  );
}
function warm(url: string): Promise<boolean> {
  let p = warmed.get(url);
  if (!p) {
    p = (async () => {
      for (let i = 0; i < 3; i++) {
        if (await decode(url)) {
          warmedDone.add(url);
          return true;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      warmed.delete(url);
      return false;
    })();
    warmed.set(url, p);
  }
  return p;
}
/** 進場等圖的保險上限（ms）：到了才先出字幕，鏡頭仍黑。 */
const ENTRY_CAP = 8000;
const layerUrls = (l: Layer | null) => {
  if (!l) return [];
  for (const src of [l.plate, l.front, l.frontBack])
    if (src?.avif && src.avif !== src.webp) avifOf.set(src.webp, src.avif);
  if (l.rim) rimUrls.add(l.rim.webp);
  return [l.plate.webp, l.rim?.webp, l.front?.webp, l.frontBack?.webp].filter(
    (u): u is string => !!u,
  );
};

/** 這一場在這個狀態下，兩個機位各要哪幾層圖。CourtCamera 和進場前的預熱用同一個函式，網址集合不會分叉。 */
export function shotUrls(
  scene: string,
  state: WitnessState,
  patience: number,
  en: boolean,
  /** 場戲自己給的時段（法庭機位的對話場：預審）。 */
  slotOver?: string,
) {
  // 判決那一格直接給格名（verdict-e1-164845 之類，verdictSlot 算出來的）；其餘照開庭第幾天（courtSlot）。
  const slot = slotOver ?? courtSlot(scene);
  const witnessNames = witnessFor(slot, state);
  const benchPick = benchNames(slot, patience, en);
  return {
    slot,
    witnessNames,
    benchPick,
    /** 沒日光的時段：證人席的狀態用緊構圖表現。 */
    tight: !!slot && NO_SUN_SLOTS.includes(slot),
    urls: {
      witness: layerUrls(resolve('witness', witnessNames)),
      bench: layerUrls(resolve('bench', benchPick)),
      defense: layerUrls(resolve('defense', seatNames('defense', slot))),
      prosecution: layerUrls(resolve('prosecution', seatNames('prosecution', slot))),
      gallery: layerUrls(resolve('gallery', seatNames('prosecution', slot))),
      jury: layerUrls(resolve('jury', juryNames(slot))),
    } satisfies Record<Cam, string[]>,
  };
}

/** 進場時（default、耐心滿）CourtCamera 會要的全部網址。 */
export function entryUrls(scene: string, patience: number, en: boolean) {
  const { witness, bench } = shotUrls(scene, 'default', patience, en).urls;
  return [...witness, ...bench];
}

/** 用法庭機位演的對話場（預審、撤回起訴）：地點字卡還在時就先解碼它的機位，第一句不落在全黑上（#816）。 */
export function warmCams(slot: string, cams: readonly CourtCam[]) {
  const { urls } = shotUrls('', 'default', 5, useLang.getState().lang === 'en', slot);
  for (const u of new Set(cams.flatMap((c) => urls[c]))) void warm(u);
}

/**
 * 下一場確定是審判時，在前一場就先把第一個機位的圖解碼好（設計師 #286 第二輪）：
 * 前一場自己的圖都載完、瀏覽器閒下來才開始，不讓前一場的圖變晚；上限 5 秒不再等。
 */
export function warmCourt(scene: string, patience: number) {
  const en = useLang.getState().lang === 'en';
  const run = () => {
    for (const u of entryUrls(scene, patience, en)) void warm(u);
  };
  const idle = () =>
    typeof requestIdleCallback === 'function'
      ? requestIdleCallback(run, { timeout: 500 })
      : setTimeout(run, 200);
  const pending = [...document.images].filter((i) => !i.complete);
  if (!pending.length) return void idle();
  let left = pending.length;
  let fired = false;
  const fire = () => {
    if (fired) return;
    fired = true;
    idle();
  };
  const one = () => --left <= 0 && fire();
  for (const i of pending) {
    i.addEventListener('load', one, { once: true });
    i.addEventListener('error', one, { once: true });
  }
  setTimeout(fire, 5000);
}

/** 字幕卡實際用的字型家族（英文介面和中文不同）：放一張空卡進去讀 computed style。 */
function probeFamily(el: HTMLElement) {
  const p = document.createElement('p');
  p.className = 'cam-sub';
  p.style.visibility = 'hidden';
  el.appendChild(p);
  const fam = getComputedStyle(p).fontFamily;
  p.remove();
  return fam;
}

function token(el: Element, name: string) {
  return getComputedStyle(el).getPropertyValue(name).trim();
}

/** 一個機位：兩層疊著換（底圖、立牌、前景）。 */
function Stage({
  cam,
  who,
  names,
  on,
  mode,
  frameW,
  turn = false,
  cropTo,
  slot,
  jurors,
  poses,
  standing,
  beside,
}: {
  cam: Cam;
  who: string;
  names: string[];
  on: boolean;
  mode: CamMode;
  frameW: number;
  /** 援引緘默權：立牌換成轉頭的剪影（機位審查 review-v1 第 2 條）。 */
  turn?: boolean;
  /** 另給的裁切框（比例，[x, y, w, h]），蓋過 mode 的預設。 */
  cropTo?: Crop;
  /** 時段（d1-am、verdict-e1-1640…）：立牌輪廓光的顏色照它。 */
  slot?: string;
  /** 陪審席：照座位排的陪審員剪影（juror0 是前排第一位）；沒坐人的位子空著。 */
  jurors?: readonly (JurorLook | undefined)[];
  /** 陪審席：照座位排的姿勢。 */
  poses?: readonly Pose[];
  /** 陪審席：站起來的那一位坐第幾個座位（陪審長宣讀）。 */
  standing?: number;
  /** 辯方席第三張椅子上的人（劇本裡的名字）。 */
  beside?: string;
}) {
  const m = MANIFESTS[`./cam/${cam}.json`];
  // 16:9 的機位圖放進框裡：照裁切框把整張圖往上、往左推（2.39:1 只露出 crop239 那一段，手機插入露整張；眼線在上三分之一，設定集 RD-ART-0406）。
  const crop = cropTo ?? (mode === 'strip' ? m?.crop239 : null) ?? [0, 0, 1, 1];
  const width = frameW / crop[2];
  // 桌機全螢幕照 fullCrop 把整排燈管留在框裡，不用補。
  const tall = cam === 'bench' && mode !== 'full' && crop[2] * 16 < crop[3] * 9;
  const target = resolve(cam, names);
  // 輪廓光照顯示寬度換算：畫面上 1.25px（設計師：1–1.5px，不能是原圖上的寬）。
  // 立牌輪廓光寬照畫面上的立牌寬換算（standeeRim：32px 以下 1px、72px 以上 1.3px）；取 0.5 的倍數，拖拉視窗時不一直重畫。
  const rimFor = (w: number) => {
    const shown = w * width;
    // 全螢幕鏡頭裡的立牌近 400px 寬，1.3px 的光邊看不見：超過 200px 寬就用 2.5px（設計師 steam-1080p）。
    // 陪審席是遠景，十二個人擠在一起：同樣 2.5px 看起來像白色描邊，用 1.4px。
    const px = cam === 'jury' ? 1.4 : 2.5;
    if (shown > BIG_STANDEE) return Math.max(1, Math.round((400 / shown) * px * 4) / 4);
    return shown > 0 ? Math.max(1, Math.round(standeeRim(shown) * 2) / 2) : 8;
  };
  const boxOf = (sd: { x: number; y: number; w: number }): CSSProperties => ({
    left: `${sd.x * 100}%`,
    top: `${sd.y * 100}%`,
    width: `${sd.w * 100}%`,
  });
  // 一個機位裡的人：有 standees 就每人一張（辯方席兩人、檢方席一人），否則是這個機位的那一位（證人、法官）。
  const figures: Figure[] = m
    ? m.standees
      ? Object.entries(m.standees)
          // 陪審席兩排：後排（框比較高）先畫，前排的人擋在後排前面。
          .sort(([, a], [, b]) => (cam === 'jury' ? a.y - b.y : 0))
          .map(([key, sd]): Figure => ({
            key,
            look: seatLook(key, jurors),
            box: boxOf(cam === 'jury' && sd.head ? cardFromHead(sd.head) : sd),
            back: cam === 'jury' && Number(/\d+$/.exec(key)?.[0]) >= JURY_FRONT_ROW,
            seat:
              cam !== 'jury'
                ? undefined
                : key === `juror${standing}`
                  ? 'stand'
                  : seatView(Number(/\d+$/.exec(key)?.[0])),
            pose:
              cam === 'jury' && key !== `juror${standing}`
                ? poses?.[Number(/\d+$/.exec(key)?.[0])]
                : undefined,
            rimUnits: rimFor(cam === 'jury' && sd.head ? cardFromHead(sd.head).w : sd.w),
          }))
          .concat(
            beside && m.beside
              ? {
                  key: beside,
                  look: castLook(beside),
                  box: { ...boxOf(m.beside), clipPath: behindTable(m.beside) },
                  back: false,
                  seat: undefined,
                  extra: true,
                  pose: undefined,
                  rimUnits: rimFor(m.beside.w),
                }
              : [],
          )
      : m.standee
        ? [{ key: who, look: castLook(who), box: boxOf(m.standee), rimUnits: rimFor(m.standee.w) }]
        : []
    : [];
  const rimOf = slot ? m?.rim?.[slot] : undefined;
  // 鏡頭裡的立牌不畫眼神光（立牌規則；設計師 #3 #536 審查）。
  const catchSize = 0;

  // 換狀態：鏡頭正開著才有過場（一刀切過來的那一格直接是新的）；減少動態直接換。
  const [base, setBase] = useState(target);
  const [inc, setInc] = useState<{ layer: Layer; climb?: string } | null>(null);
  const wasOn = useRef(on);
  const root = useRef<HTMLDivElement>(null);
  const shownName = (inc?.layer ?? base)?.name;
  useLayoutEffect(() => {
    const was = wasOn.current;
    wasOn.current = on;
    if (!target || target.name === shownName) return;
    // 上一個過場還沒走完就又換了：先把它定下來，再從它開始。
    const settled = inc?.layer ?? base;
    const how = on && was && settled && !reducedMotion() ? changeOf(cam, settled, target) : null;
    if (!how || !settled) {
      setBase(target);
      setInc(null);
      return;
    }
    setBase(settled);
    setInc({ layer: target, climb: how === 'fade' ? undefined : how.climb });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.name, on]);

  // 過場：--dur-shadow 300ms、--ease-light，進度 p 由 rAF 推；新一層的圖都解碼好才開始，不閃空白。
  useEffect(() => {
    const el = root.current;
    if (!inc || !el) return;
    const layerEl = el.querySelector<HTMLElement>('.cam-layer[data-fx]');
    if (!layerEl) return;
    const dur = parseFloat(token(el, '--dur-shadow')) || 300;
    const ease = easeOf(token(el, '--ease-light'));
    const funcs = Array.from(
      el.querySelectorAll('.cam-defs feFuncR, .cam-defs feFuncG, .cam-defs feFuncB'),
    );
    const apply = (e: number) => {
      if (inc.climb) {
        const c = climbCoef(P_FROM + (P_TO - P_FROM) * e);
        for (const f of funcs) f.setAttribute('intercept', String(c.intercept));
      } else layerEl.style.opacity = String(e);
    };
    let raf = 0;
    let dead = false;
    const warm = [
      ...Array.from(layerEl.querySelectorAll('img')),
      ...(inc.climb ? [Object.assign(new Image(), { src: inc.climb })] : []),
    ].map((i) => (i.decode ? i.decode().catch(() => undefined) : Promise.resolve()));
    const go = () => {
      if (dead) return;
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / dur);
        apply(ease(t));
        if (t < 1) raf = requestAnimationFrame(step);
        else {
          setBase(inc.layer);
          setInc(null);
        }
      };
      raf = requestAnimationFrame(step);
    };
    void Promise.race([Promise.all(warm), new Promise((r) => setTimeout(r, 1000))]).then(go);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
    };
  }, [inc]);

  const layers = [base, inc?.layer].filter((l): l is Layer => !!l);
  if (!m || !layers.length) return null;
  return (
    <div
      ref={root}
      className="cam-stage"
      data-cam={cam}
      data-standing={(cam === 'jury' && (standing ?? -1) >= 0) || undefined}
      data-on={on || undefined}
      data-short={(!tall && crop[1] + crop[3] > 1.001) || undefined}
      style={
        { '--cx': crop[0], '--cy': crop[1], '--cw': crop[2], '--ch': crop[3] } as CSSProperties
      }
    >
      {inc?.climb && <ClimbDefs name={inc.layer.name} src={inc.climb} />}
      {layers.map((l) => (
        <CamLayer
          key={l.name}
          cam={cam}
          layer={l}
          figures={figures}
          turn={turn}
          catchSize={catchSize}
          rimColor={rimOf?.color}
          rimDir={rimOf?.dir}
          tall={tall}
          fx={inc && l === inc.layer ? { mask: inc.climb } : undefined}
        />
      ))}
    </div>
  );
}

export function CourtCamera({
  shot,
  witness,
  state,
  patience,
  scene,
  mode,
  open = true,
  cues = [],
  onJudgeRead,
  onJudgeShown,
  onSaid,
  onShown,
  crop,
  ref,
  slot: slotOver,
  cams = TRIAL_CAMS,
  jurors,
  poses,
  standing,
  beside,
}: {
  shot: Shot;
  /** 證人席上的人（劇本裡的名字，對到剪影組）。 */
  witness: string;
  state: WitnessState;
  patience: number;
  scene: string;
  /** full：桌機法庭，鋪滿整個視窗；strip：2.39:1 鏡頭條；insert：手機頂端的 16:9；tall：手機直式。 */
  mode: CamMode;
  /** 手機插入的鏡頭只在招牌時刻打開。 */
  open?: boolean;
  /** 字幕列（設定集 10.1）：鏡頭裡的人說的話，由筆錄交出來。 */
  cues?: Cue[];
  /** 有收掉時間的字幕（法官的裁定）全部讀完要多久（毫秒）；沒有就是 0。法庭畫面用它撐長法官席那一拍。 */
  onJudgeRead?: (ms: number) => void;
  /** 法官的第一張字幕真的開始出現的那一刻（字幕靠 CSS 計時，瀏覽器忙時會比 JS 計時晚）；法庭畫面用它等字幕讀完才切回。 */
  onJudgeShown?: () => void;
  /** 這一批字幕全部播完是開播後幾毫秒（出示成立那一拍照它停住）。 */
  onSaid?: (ms: number) => void;
  /** 另給的裁切框（16:9 原圖上的比例 [x, y, w, h]）：框的長寬比跟著它，蓋過 mode 的預設裁切。 */
  crop?: Crop;
  /** 這個機位的每一層都解碼好、真的切進畫面的那一刻（判決那一格從這裡開始算停多久）。 */
  onShown?: () => void;
  /** 手機：筆錄要知道鏡頭蓋住它多少（最新那一行捲到鏡頭上面）。 */
  ref?: Ref<HTMLDivElement>;
  /** 時段（場戲自己給的，例如預審）；不給就照 scene 推（courtSlot）。 */
  slot?: string;
  /** 這一場會用到的機位（都先解碼好）；審判場是證人席和法官席。 */
  cams?: readonly Cam[];
  /** 陪審席上的人，照座位排（juror0 起）；不給就是空的陪審席（遴選還沒選出人）。 */
  jurors?: readonly (JurorLook | undefined)[];
  /** 陪審席上每個人的姿勢（同座位順序）；不給就端坐。 */
  poses?: readonly Pose[];
  /** 站起來的陪審員坐第幾個座位。 */
  standing?: number;
  /** 辯方席第三張椅子上的人（劇本裡的名字）。 */
  beside?: string;
}) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const [{ w: width, h: height }, setSize] = useState({ w: 0, h: 0 });
  // 標籤跟著目前的機位走；一刀黑的那一格沿用上一個。
  const [last, setLast] = useState<Cam>('witness');
  const cam: Cam = shot === 'black' ? last : shot;
  if (shot !== 'black' && shot !== last) setLast(shot);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const read = () =>
      setSize((s) =>
        s.w === el.clientWidth && s.h === el.clientHeight
          ? s
          : { w: el.clientWidth, h: el.clientHeight },
      );
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 手機直式：題目、異議窗和陪審刻痕條浮在鏡頭下半。蓋住多高，字幕就停在它上面、底下就壓暗到那裡。
  const [dock, setDock] = useState(0);
  useLayoutEffect(() => {
    const el = frame.current;
    const shell = mode === 'tall' ? el?.closest('.shell') : null;
    const body = shell?.querySelector('.shell-body');
    if (!el || !body || typeof ResizeObserver === 'undefined') return;
    // 陪審團面板點開時比題目高：字幕停到它上面 8px，不蓋住正在說的話（Issue #819）。
    const jury = shell?.querySelector('.jurybox');
    const read = () => {
      const top = (x: Element) => x.getBoundingClientRect().top;
      const over = jury?.matches('.popped') ? top(jury) : Infinity;
      setDock(Math.round(el.getBoundingClientRect().bottom - Math.min(top(body), over)));
    };
    read();
    const ro = new ResizeObserver(read);
    for (const x of [el, body, jury]) if (x) ro.observe(x);
    return () => ro.disconnect();
  }, [mode]);

  const en = useLang((s) => s.lang) === 'en';
  const { slot, witnessNames, benchPick, urls, tight } = shotUrls(
    scene,
    state,
    patience,
    en,
    slotOver,
  );
  // 緊構圖（沒日光的時段）：證人席換狀態時換成較緊的裁切，鏡頭正在證人席就硬切＋一刀黑（減少動態也一樣，設計師裁定）。
  const wm = MANIFESTS['./cam/witness.json'];
  // 全螢幕：每個機位各自以那個機位的人為中心裁。
  const fills = mode === 'full' || mode === 'tall';
  const cropOf = (c: Cam) =>
    crop ??
    (fills && height ? fullCrop(c, width / height, mode === 'tall', benchDesk(height)) : undefined);
  const wBase: Crop = cropOf('witness') ?? (mode === 'strip' ? wm?.crop239 : null) ?? [0, 0, 1, 1];
  // 放大不超過底圖原始像素：框的裝置像素寬 ÷ 底圖寬（1920；桌面版部分時段 2880）＝裁切框寬度的下限。
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const tighter =
    tight && wm
      ? tightCrop(
          wBase,
          state,
          wm.standee ?? { x: 0.5, w: 0 },
          wm.eye,
          width ? (width * dpr) / (wm.wide?.[slot ?? ''] ?? PLATE_W) : 0,
        )
      : undefined;
  // 全螢幕時底圖已經放到原始像素，收不緊就維持原構圖，但換狀態照樣一刀黑（設計師 PR 602 裁定三）。
  const wTight = fills && tighter && tighter[2] > wBase[2] - 0.001 ? undefined : tighter;
  const wKey = wTight?.join(',') ?? (tighter ? state : '');
  const placeholder = MANIFESTS[`./cam/${cam}.json`]?.placeholder;

  // 兩個機位的圖一直先解碼好（異議一開始就載入法官席，在法官席時載入要切回去的證人席）；
  // 切鏡頭時新鏡頭每一層都解碼完才換，在那之前畫面停在舊鏡頭，不出現只剩剪影和字幕的黑格。
  const warmKey = cams.flatMap((c) => urls[c]).join('|');
  useEffect(() => {
    for (const u of warmKey.split('|')) if (u) void warm(u);
  }, [warmKey]);
  const need = shot === 'black' ? [] : urls[shot];
  const ready = need.every((u) => warmedDone.has(u));
  // 進場的第一個機位：圖還沒解碼完就先停在黑，剪影與字幕等圖到了才一起出現。
  const [seen, setSeen] = useState<Shot>(ready ? shot : 'black');
  const [entered, setEntered] = useState(ready);
  if (seen !== shot && ready) setSeen(shot);
  if (!entered && seen === shot) setEntered(true);
  const [wCrop, setWCrop] = useState({ key: wKey, crop: wTight });
  const [flash, setFlash] = useState(false);
  useLayoutEffect(() => {
    if (wCrop.key === wKey) return;
    const cut = () => {
      setWCrop({ key: wKey, crop: wTight });
      setFlash(seen === 'witness');
    };
    cut();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wKey]);
  useEffect(() => {
    if (!flash) return;
    const ms = frame.current ? tokensFrom(frame.current)('cut-black') : 0;
    const id = setTimeout(() => setFlash(false), ms);
    return () => clearTimeout(id);
  }, [flash]);
  const onShownRef = useRef(onShown);
  useLayoutEffect(() => {
    onShownRef.current = onShown;
  });
  const showing = shot !== 'black' && seen === shot;
  useEffect(() => {
    if (showing) onShownRef.current?.();
  }, [showing]);
  useLayoutEffect(() => {
    if (seen === shot || ready) return;
    let dead = false;
    const go = () => !dead && setSeen(shot);
    const all = Promise.all(need.map(warm)).then((r) => r.every(Boolean));
    // 進場（設計師 #285）：沒有舊鏡頭可停，圖沒好就一直黑，好了硬切進來；
    // 約 8 秒還沒好才先出字幕（字幕是無障礙），鏡頭仍黑，不出載了一半的層。
    // 切鏡頭：停在舊鏡頭，最多等 1.5 秒。
    if (!entered) {
      const timer = setTimeout(() => !dead && setEntered(true), ENTRY_CAP);
      void all.then((ok) => ok && go());
      return () => {
        dead = true;
        clearTimeout(timer);
      };
    }
    void Promise.race([all, new Promise((r) => setTimeout(r, 1500))]).then(go);
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot, warmKey]);

  return (
    <div
      ref={ref}
      className={`court-cam ${mode}`}
      data-open={open || undefined}
      data-shot={seen}
      aria-hidden
    >
      {placeholder && (
        <span className="tbd-label">
          <span>{t('待放 3D 機位')}</span>
          <span>{t(LABEL[cam])}</span>
        </span>
      )}
      <div
        className="cam-frame"
        ref={frame}
        data-shot={flash ? 'black' : seen}
        data-wstate={state}
        data-wframe={wCrop.crop ? 'tight' : undefined}
        style={
          crop
            ? { aspectRatio: `${crop[2] * 16} / ${crop[3] * 9}` }
            : mode === 'tall'
              ? ({ '--dock': `${dock}px` } as CSSProperties)
              : undefined
        }
      >
        {cams.includes('witness') && (
          <Stage
            cam="witness"
            who={witness}
            names={witnessNames}
            on={seen === 'witness'}
            mode={mode}
            frameW={width}
            turn={state === 'fifth'}
            cropTo={wCrop.crop ?? cropOf('witness')}
            slot={slot}
          />
        )}
        {cams.includes('bench') && (
          <Stage
            cam="bench"
            who="法官"
            names={benchPick}
            on={seen === 'bench'}
            mode={mode}
            frameW={width}
            cropTo={cropOf('bench')}
            slot={slot}
          />
        )}
        {(['defense', 'prosecution', 'gallery'] as const).map(
          (c) =>
            cams.includes(c) && (
              <Stage
                key={c}
                cam={c}
                who=""
                names={seatNames(c === 'gallery' ? 'prosecution' : c, slot)}
                on={seen === c}
                mode={mode}
                frameW={width}
                cropTo={cropOf(c)}
                slot={slot}
                beside={c === 'defense' ? beside : undefined}
              />
            ),
        )}
        {cams.includes('jury') && (
          <Stage
            cam="jury"
            who=""
            names={juryNames(slot)}
            on={seen === 'jury'}
            mode={mode}
            frameW={width}
            cropTo={cropOf('jury')}
            slot={slot}
            jurors={jurors}
            poses={poses}
            standing={standing}
          />
        )}
        <div className="cam-black" />
        <Subtitles
          cues={entered ? cues : []}
          dock={dock}
          onJudgeRead={onJudgeRead}
          onJudgeShown={onJudgeShown}
          onSaid={onSaid}
          away={shot === 'witness' || (shot === 'black' && last === 'bench')}
        />
      </div>
    </div>
  );
}

/**
 * 字幕列（設定集 10.1、RD-ART-1001）：鏡頭層上的介面，永遠不被調色、不被一刀黑蓋掉。
 * 說話者名 --cine-muted、台詞 Noto Sans TC 500；底框 rgb(6 8 11 / 72%)、6px 圓角、雙層文字陰影。
 * 一批裡的每句疊在同一格：各自在 --at 出現、在下一句的 --at 收掉，時間跟筆錄同一張節拍表，不另開計時器。
 * 被蓋掉的話（異議成立、自紀錄刪除）只剩一條黑條，條裡寫原因（第 1 章「默」：黑條只在字幕列與筆錄）。
 */
/** 立牌上算「頭」的部分：從立牌頂往下這一段（頭、頸），字幕框不能壓。 */
const HEAD_ZONE = 0.4;
/** 立牌頂往下到下巴的這一段（手機直式：整張臉都要露出來）。 */
const CHIN = 0.45;
/** 立牌在畫面上超過這個寬（px）就加粗輪廓光。 */
const BIG_STANDEE = 200;
/** 全螢幕鏡頭的字幕離下緣多遠（px）：有操作區時＝操作區高＋這個數（操作區離下緣 24，再空 16）；沒有時；切到法官席時。 */
const SUB_DOCK_GAP = 40;
const SUB_BOTTOM = 96;
const SUB_BENCH = 64;
/** 機位底圖一般的原始寬度（px）。 */
const PLATE_W = 1920;

/** 避頭的結果：停在頭的左或右（gap = 框外緣到字幕列內緣的距離，可能縮窄成 em）、移到上面（top），或放不下（miss）。 */
type Place = { em?: number; side?: 'l' | 'r'; gap?: number; top?: number; miss?: boolean };
const NO_PLACE: Record<string, Place> = {};

/** 縮窄後的字幕卡是否乾淨：每張最多兩行、中文換行落在換行單位的邊界、每行寬度放得進。 */
function splitsClean(
  text: string,
  o: {
    /** 張數上限（一句一張，不因縮窄多出一張）；每張行數上限（框頂不碰燈管）。 */
    cards: number;
    rows: number;
    em: number;
    judge: boolean;
    lines: number;
    meas?: (t: string) => number;
    maxPx: number;
    px: number;
  },
) {
  if (!text) return false;
  const parts = o.judge
    ? judgeCards(text, o.em, null, o.meas)
    : splitCards(text, o.em, o.lines, o.meas);
  if (parts.length > o.cards) return false;
  return parts.every((p) => {
    const lines = p.lines ?? [p.text];
    if (lines.length > Math.min(o.rows, o.judge ? 2 : o.lines)) return false;
    if (o.meas) return true;
    if (lines.some((l) => [...l].length * o.px > o.maxPx)) return false;
    const marks = new Set<number>();
    let pos = 0;
    for (const u of proseUnits(lines.join(''), false)) marks.add((pos += u.length));
    let at = 0;
    return lines.slice(0, -1).every((l) => marks.has((at += l.length)));
  });
}

function placeStyle(p: Place | undefined): CSSProperties {
  if (!p || p.miss) return {};
  if (p.top !== undefined) return { alignSelf: 'start', marginTop: p.top };
  return p.side === 'r'
    ? { justifySelf: 'start', marginLeft: p.gap }
    : { justifySelf: 'end', marginRight: p.gap };
}

function Subtitles({
  cues,
  dock: covered,
  onJudgeRead,
  onJudgeShown,
  onSaid,
  away,
}: {
  cues: Cue[];
  /** 手機直式：鏡頭下半被操作蓋住多高（px）。 */
  dock: number;
  onJudgeRead?: (ms: number) => void;
  /** 這一批鏡頭裡的話（字幕）全部播完是開播後幾毫秒；出示成立那一拍照它停住。 */
  onSaid?: (ms: number) => void;
  onJudgeShown?: () => void;
  /** 鏡頭已不在法官席（切回證人）：有收掉時間的句子（法官的裁定）跟著鏡頭同一格收，不等自己的計時。 */
  away?: boolean;
}) {
  const t = useT();
  const scope = useScope();
  const box = useRef<HTMLDivElement>(null);
  // 設定裡的「字幕」字級（1／1.25／1.5）與底框，跟畫外字幕同一組。
  const voScale = useSettings((s) => s.voScale);
  const voBox = useSettings((s) => s.voBox);
  // 一行放得下幾 em、一張放得下幾行：量框寬與實際字級；行數看「下巴線到框底」放得下幾行（最少 1、最多 2，設計師 #257）。
  const [fit, setFit] = useState({
    em: 30,
    emRaw: 32,
    lines: 2,
    insert: false,
    font: '',
    px: 19,
    who: 19.6,
    h: 0,
    headLimit: 0,
    tubesBottom: 0,
    clockLeft: 0,
    clockBottom: 0,
    frameW: 0,
    full: false,
    tall: false,
    hBench: 0,
    bottom: 10,
    third: 0,
  });
  const shown = cues.length > 0;
  // 避頭（court-cams-system §6，U1）：量到字幕框壓到頭的那句，改停在頭旁邊（必要時縮窄）或移到上面。
  // 每句只量一次；鏡頭條大小或字級一變（fit 換了）就全部重量。
  const [placed, setPlaced] = useState<{ fit: typeof fit | null; map: Record<string, Place> }>({
    fit: null,
    map: {},
  });
  const place = placed.fit === fit ? placed.map : NO_PLACE;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const frame = el.offsetParent as HTMLElement | null;
    const measure = () => {
      const insert = !!el.closest('.court-cam.insert');
      const tall = !!el.closest('.court-cam.tall');
      const full = tall || !!el.closest('.court-cam.full');
      // 字幕字級：桌機 19px、手機特寫 17px，說話者名 14／13px，再乘設定裡的倍率（court.css 同一組數字）。
      // 全螢幕照視窗寬放大：1920 寬 27px，最小 20px，更大的視窗跟著介面倍率；算好寫進 --sub-px。
      const ui = full && !tall ? stageScale() : 1;
      const base = tall
        ? 17
        : full
          ? Math.round(Math.min(27 * ui, Math.max(20, ((frame?.clientWidth ?? 0) * 27) / 1920)))
          : insert
            ? 17
            : 19;
      const px = base * voScale;
      const who = (full ? base * 0.7 : insert ? 13 : 14) * 1.4 * voScale;
      // 下巴線約在鏡頭條高度的 47%；手機插入 70%（法官席立牌頭底在 69%，設定集第 10 章 :12 字幕在下三分之一），框底留 10px。
      const frameH = frame?.clientHeight ?? 0;
      // 全螢幕：字幕停在中下操作區的上面；沒有操作區時離下緣 96px；法官席那一格操作區收起，落到 64px。
      // h 是「字幕框底＋10」的位置，下面所有「框底留 10px」的算式照用。
      const dock = full
        ? (el.closest('.stage')?.querySelector<HTMLElement>('.stage-dock')?.offsetHeight ?? 0)
        : 0;
      const bottom = tall
        ? covered + 10
        : !full
          ? 10
          : (dock ? dock + SUB_DOCK_GAP : SUB_BOTTOM) * ui;
      const h = frameH ? frameH - bottom + 10 : 0;
      const hBench = full && !tall && frameH ? frameH - SUB_BENCH * ui + 10 : h;
      const room = h - 10 - h * (insert ? 0.7 : 0.47) - who - 10;
      // 手機插入鏡頭一律一行（設定集第 10 章 :12）；鏡頭還沒打開量不到高度時也不退回兩行（關卡二 #6）。
      // 手機直式：異議窗開著、矮手機上證人的頭下面放不下兩行，就一行一張。
      const wm = MANIFESTS['./cam/witness.json']?.standee;
      const chin = wm ? frameH * (wm.y + wm.w * (16 / 9) * 1.25 * CHIN - TALL_WITNESS_Y) : 0;
      const lines = full
        ? tall && h - 20 - who - 10 - px * 3 < chin
          ? 1
          : 2
        : insert
          ? 1
          : h
            ? Math.max(1, Math.min(2, Math.floor(room / (px * 1.5))))
            : 2;
      // 法官立牌的頭（立牌頂往下 HEAD_ZONE）下緣：法官的字幕框頂要在它下面（設定集第 10 章，頭在上三分之一）。
      const sd = frame?.querySelector('.cam-stage[data-cam="bench"] .cam-standee');
      let headLimit = 0;
      if (frame && sd) {
        const fr = frame.getBoundingClientRect();
        const sr = sd.getBoundingClientRect();
        headLimit = sr.top - fr.top + sr.height * HEAD_ZONE + 4;
      }
      // 燈管（連發光）下緣：字幕框頂不能蓋到（manifest 的 inView，換算成這個框裡的位置）。
      const bm = MANIFESTS['./cam/bench.json'];
      let tubesBottom = 0;
      let clockLeft = 0;
      let clockBottom = 0;
      if (bm?.inView) {
        const fw = frame?.clientWidth ?? 0;
        const c =
          (full && frameH ? fullCrop('bench', fw / frameH, tall, benchDesk(frameH)) : null) ??
          (insert ? [0, 0, 1, 1] : bm.crop239);
        const ph = ((frame?.clientWidth ?? 0) / c[2]) * (9 / 16);
        tubesBottom = ph * (bm.inView.tubes[1] + bm.inView.tubes[3] - c[1]) + 4;
        const { clock } = bm.inView;
        if (clock) {
          clockLeft = ph * (16 / 9) * (clock[0] - c[0]) - 4;
          clockBottom = ph * (clock[1] + clock[3] - c[1]) + 4;
        }
      }
      const w = el.clientWidth;
      setFit({
        em: subEm(w, px),
        emRaw: Math.floor((Math.min(w - 32, 36 * px) - 24) / px),
        lines,
        insert,
        font: `500 ${px}px ${probeFamily(el)}`,
        px,
        who,
        h,
        headLimit,
        tubesBottom,
        clockLeft,
        clockBottom,
        frameW: frame?.clientWidth ?? 0,
        full,
        tall,
        hBench,
        bottom,
        third: frameH / 3,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (frame) ro.observe(frame);
    const dock = el.closest('.stage')?.querySelector('.stage-dock');
    if (dock) ro.observe(dock);
    return () => ro.disconnect();
  }, [shown, voScale, covered]);
  const cards = useMemo(() => {
    const flat: {
      key: string;
      who: string;
      text?: string;
      lines?: string[];
      blank?: boolean;
      soft?: boolean;
      redact?: Cue['redact'];
      at: string;
      cue: string;
      next?: string;
      until?: string;
      units?: number;
      compact?: boolean;
      shift?: number;
      place?: Place;
    }[] = [];
    for (const c of cues) {
      if (c.blank) {
        flat.push({ key: c.key, who: '', blank: true, soft: c.soft, at: c.at, cue: c.key });
        continue;
      }
      if (c.redact) {
        flat.push({ key: c.key, who: c.who, redact: c.redact, at: c.at, cue: c.key });
        continue;
      }
      // 英文用實際字型量過整行寬度，行寬不必再留估算用的餘裕：一行放得下就不切。
      // 法官的話（切到法官席時出現）桌機也只放一行，字幕框才不蓋住法官的頭（關卡二 #1）。
      const latin = !/[\p{Script=Han}]/u.test(c.text);
      const judge = c.who === JUDGE;
      // 法官的話：一句一張、最多兩行；一行的框頂會碰到頭、併成一行（框貼低 4px）就碰不到時，併行（設計師 #290）。
      const pl = place[c.key]?.miss ? undefined : place[c.key];
      const em = pl?.em ?? (latin ? fit.emRaw : fit.em);
      // 框頂（相對鏡頭條）：一般 = 下緣 - 名字一行 - 文字 n 行 - 內距。碰到頭或蓋到燈管就把名字併進第一行（少一行）；
      // 頭的重疊量放在 README（設計師裁定可接受），燈管與鐘不能蓋。名字佔的寬度：中文每字一個字級，英文約 0.55。
      // 全螢幕：切到法官席才出現的裁定（有收掉時間的）停得比較低。
      const base = c.until ? fit.hBench : fit.h;
      const boxTop = (rows: number) => base - 10 - (fit.who + fit.px * 1.5 * rows + 10);
      const whoName = t(c.who, scope);
      const whoPx = fit.who / 1.4;
      const nameW =
        [...whoName].reduce((n, ch) => n + (/\p{Script=Han}/u.test(ch) ? 1 : 0.55), 0) * whoPx;
      const compact =
        fit.headLimit > 0
          ? {
              lead: Math.ceil(((nameW + 0.6 * whoPx) / fit.px) * 2) / 2,
              when: (rows: number) => boxTop(rows) < Math.max(fit.headLimit, fit.tubesBottom),
              // 鐘靠框寬收窄閃開（下面），不算蓋住。
              hits: (rows: number) => boxTop(rows) < fit.tubesBottom,
            }
          : null;
      const meas = latin ? measureOf(fit.font) : undefined;
      let parts: (Card & { compact?: boolean })[] = judge
        ? judgeCards(c.text, em, pl?.em ? null : compact, meas)
        : splitCards(c.text, em, fit.lines, meas);
      // 手機直式：兩行的斷點自己排（標點後面優先，不把詞切開），不交給瀏覽器勻。
      if (fit.tall && !judge && !latin && fit.lines > 1)
        parts = parts.map((p) => (p.lines ? p : { ...p, lines: twoLines(p.text, em) }));
      // 兩行的框頂會落進鐘的高度：框右緣收到鐘的左邊（框往左靠、寬度收窄，左緣仍留 16px），這句重排（鐘不能蓋，設計師 #290 第三輪）。
      let shift = 0;
      if (judge && fit.clockLeft > 0 && !pl && !fit.full) {
        const topOf = (p: Card & { compact?: boolean }) => {
          const rows = p.lines?.length ?? 1;
          return p.compact ? base - 6 - (fit.px * 1.5 * rows + 10) : boxTop(rows);
        };
        if (parts.some((p) => topOf(p) < fit.clockBottom)) {
          shift = Math.max(0, fit.frameW - 16 - fit.clockLeft);
          const narrow = Math.max(
            8,
            Math.floor(((fit.clockLeft - 16 - 24) / fit.px) * (latin ? 1 : 0.92)),
          );
          if (narrow < em) parts = judgeCards(c.text, narrow, compact, meas);
        }
      }
      // 每張讀得完才換下一張：漢字 1 單位、其他 0.35，至少 10 單位；從這句出現的時間累計（字幕比筆錄慢，不閃過）。
      let read = 0;
      parts.forEach((p, k) => {
        flat.push({
          key: `${c.key}.${k}`,
          who: c.who,
          text: p.text,
          lines: p.lines,
          cue: c.key,
          until: c.until,
          units: Math.max(SUB_MIN_UNITS, readUnits(p.text)),
          compact: !!p.compact,
          shift,
          place: place[c.key],
          at: read > 0 ? `calc(${c.at} + ${read} * var(--dur-sub-unit))` : c.at,
        });
        read += Math.max(SUB_MIN_UNITS, readUnits(p.text));
      });
    }
    // 每張收在下一張出現時；下一句（別的人）先到，就在那一刻收，不讓長句的後幾張壓在新的一句上。
    // 旁白（soft）不算下一句：不收字幕，前一句照讀秒播完。
    flat.forEach((c, i) => {
      const rest = flat.slice(i + 1).filter((x) => !x.soft);
      const nextCard = rest[0];
      if (nextCard) {
        const nextCue = rest.find((x) => x.cue !== c.cue);
        c.next =
          nextCard.cue === c.cue && nextCue ? `min(${nextCard.at}, ${nextCue.at})` : nextCard.at;
      }
      // 有收掉時間的句子（異議裁定：切回證人就收）：到時間就收，不留在證人的畫面上（關卡二 #8）。
      if (c.until) c.next = c.next ? `min(${c.next}, ${c.until})` : c.until;
    });
    return flat;
  }, [cues, fit, scope, t, place]);
  useLayoutEffect(() => {
    const el = box.current;
    const frame = el?.offsetParent as HTMLElement | null;
    if (!el || !frame || !fit.h) return;
    const fr = frame.getBoundingClientRect();
    const W = frame.clientWidth;
    // 頭框（立牌頂往下 HEAD_ZONE，四周留 6px），換成鏡頭條裡的座標。
    const headOf = (cam: Cam) => {
      const st = frame.querySelector(`.cam-stage[data-cam="${cam}"]`);
      const sd =
        st?.querySelector('.cam-pose[data-on] .cam-standee') ?? st?.querySelector('.cam-standee');
      const r = sd?.getBoundingClientRect();
      if (!r?.width) return null;
      return {
        l: r.left - fr.left - 6,
        r: r.right - fr.left + 6,
        t: r.top - fr.top - 6,
        b: r.top - fr.top + r.height * HEAD_ZONE + 6,
      };
    };
    const heads = { bench: headOf('bench'), witness: headOf('witness') };
    const add: Record<string, Place> = {};
    // 同一句可能分成幾張：一起量（最寬的那張決定放不放得下）。
    const groups = new Map<string, HTMLElement[]>();
    for (const p of el.querySelectorAll<HTMLElement>('.cam-sub[data-cue]'))
      groups.set(p.dataset.cue!, [...(groups.get(p.dataset.cue!) ?? []), p]);
    for (const [cue, ps] of groups) {
      const p = ps[0];
      // 法官的話在法官席，其他人的話在證人席（證人在畫面上）。
      const judge = p.dataset.judge !== undefined;
      const head = judge ? heads.bench : heads.witness;
      if (!head) continue;
      // 左右可用的範圍：框距鏡頭條邊 16px；法官席右邊不過掛鐘。
      const lo = 16;
      const hi = judge && fit.clockLeft > 0 ? Math.min(W - 16, fit.clockLeft) : W - 16;
      const boxes = ps.map((q) => {
        const r = q.getBoundingClientRect();
        return {
          l: r.left - fr.left,
          r: r.right - fr.left,
          t: r.top - fr.top,
          b: r.bottom - fr.top,
        };
      });
      // 交集超過 1px 才算壓到（換位置後框緣正好貼著頭框，量到的小數不算）。
      const hits = boxes.some(
        (box) =>
          box.l < head.r - 1 && box.r > head.l + 1 && box.t < head.b - 1 && box.b > head.t + 1,
      );
      const box = boxes.reduce((a, b) => (b.r - b.l > a.r - a.l ? b : a));
      // 超出左右範圍，或（法官席）框頂高過燈管下緣。
      const out = boxes.some(
        (b) => b.l < lo - 1 || b.r > hi + 1 || (judge && b.t < fit.tubesBottom - 1),
      );
      const done = place[cue];
      if (done) {
        // 換好位置之後再量一次：還壓到頭、或超出可用範圍（實際字寬和估算不同），就放棄、留在原位。
        if (done.side && (hits || out)) add[cue] = { miss: true };
        continue;
      }
      if (!hits) continue;
      // 全螢幕的字幕在畫面下緣，離頭很遠；字級放到最大真的碰到時留在原位，不往旁邊的面板擠。
      if (fit.full) {
        add[cue] = { miss: true };
        continue;
      }
      const room = { r: hi - head.r, l: head.l - lo };
      const side: 'l' | 'r' = room.r >= room.l ? 'r' : 'l';
      const w = box.r - box.l;
      const latin = p.dataset.latin !== undefined;
      // 停在頭旁邊；放不下整個框就縮窄（至少原本的 60% 寬），照斷句規則重排。
      // 縮窄後要乾淨（每張最多兩行、中文不斷在詞中間、每行放得進），做不到就往下一步。
      const text = cues.find((x) => x.key === cue)?.text ?? '';
      // 框頂不能高過燈管下緣（法官席）：框高 = 名字一行 + 文字 n 行 + 內距。
      const rows = judge
        ? Math.floor((fit.h - 20 - fit.who - fit.tubesBottom) / (fit.px * 1.5))
        : fit.lines;
      const clean = (em: number) =>
        splitsClean(text, {
          cards: ps.length,
          rows,
          em,
          judge,
          lines: fit.lines,
          meas: latin ? measureOf(fit.font) : undefined,
          maxPx: room[side] - 24,
          px: fit.px,
        });
      let narrow: number | undefined;
      if (w > room[side] && room[side] >= w * 0.6)
        for (let em = Math.floor((room[side] - 24) / fit.px); em >= 4 && !narrow; em--)
          if (clean(em)) narrow = em;
      const fits = w <= room[side] || narrow !== undefined;
      if (fits) {
        add[cue] = {
          em: narrow,
          side,
          gap: side === 'r' ? Math.max(0, head.r - lo) : Math.max(0, W - 16 - head.l),
        };
        continue;
      }
      // 縮了也放不下：整個移到上三分之一（燈管下緣以下、不壓頭、不壓鐘）。
      const top = judge ? fit.tubesBottom : 8;
      const bottom = top + (box.b - box.t);
      const clock = judge && fit.clockLeft > 0 && box.r > fit.clockLeft && top < fit.clockBottom;
      const overHead = box.l < head.r && box.r > head.l && top < head.b && bottom > head.t;
      if (bottom <= fit.third + 1 && !clock && !overHead) add[cue] = { top };
      // 都放不下：留在下三分之一（設計師裁定：只避說話的人的頭，其他人的頭可壓；這裡已是說話的人，記下來給 e2e 看）。
      else add[cue] = { miss: true };
    }
    // 量完才知道要不要換位置：換了就在畫面畫出來之前再排一次（layout effect，不閃）。
    const commit = () => setPlaced({ fit, map: { ...place, ...add } });
    if (Object.keys(add).length) commit();
  }, [cards, cues, fit, place]);
  // 有收掉時間的句子（法官的裁定）所有張數讀完要幾個單位；量完回報，法庭畫面照這個撐長法官席那一拍。
  const judgeUnits = cards.reduce((n, c) => (c.until ? n + (c.units ?? 0) : n), 0);
  useEffect(() => {
    if (!onJudgeRead) return;
    const unit = box.current ? tokensFrom(box.current)('sub-unit') : 0;
    onJudgeRead(judgeUnits * unit);
  }, [judgeUnits, onJudgeRead]);
  // 最後一張字幕收掉（或讀完）的時間：CSS 算式交給瀏覽器換算（transition-delay 的計算值是秒）。
  const spoken = cards.filter((c) => !c.blank);
  const tail = spoken[spoken.length - 1];
  const said = tail
    ? (tail.next ?? `calc(${tail.at} + ${tail.units ?? 0} * var(--dur-sub-unit))`)
    : '';
  useEffect(() => {
    const el = box.current;
    if (!onSaid) return;
    // 這一批鏡頭裡沒人開口：回報 0，旁白不用等。
    if (!el || !said) return onSaid(0);
    const probe = document.createElement('i');
    probe.hidden = true;
    probe.style.transitionDelay = said;
    el.append(probe);
    const ms = parseFloat(getComputedStyle(probe).transitionDelay) * 1000;
    probe.remove();
    if (Number.isFinite(ms)) onSaid(ms);
  }, [said, onSaid]);
  if (!cues.length) return null;
  return (
    <div
      className="cam-subs"
      ref={box}
      data-subbox={voBox ? 'on' : undefined}
      style={
        {
          '--sub-scale': voScale,
          ...(fit.full ? { '--sub-px': `${fit.px / voScale}px`, bottom: fit.bottom } : {}),
        } as CSSProperties
      }
    >
      {cards.map((c) =>
        c.blank ? null : (
          <p
            key={c.key}
            className="cam-sub"
            style={
              {
                '--at': c.at,
                '--next': c.next,
                ...(c.shift ? { marginRight: c.shift } : {}),
                ...placeStyle(c.place),
                ...(fit.full && c.until ? { top: fit.hBench - fit.h } : {}),
              } as CSSProperties
            }
            data-cue={c.cue}
            data-judge={c.who === JUDGE || undefined}
            data-latin={(c.text && !/[\p{Script=Han}]/u.test(c.text)) || undefined}
            data-place={
              c.place
                ? c.place.miss
                  ? 'miss'
                  : c.place.top !== undefined
                    ? 'top'
                    : c.place.side
                : undefined
            }
            data-compact={c.compact || undefined}
            data-last={!c.next || undefined}
            data-gone={(away && c.until) || undefined}
            onAnimationStart={
              c === cards.find((x) => x.until || x.who === JUDGE)
                ? (e) =>
                    (e.animationName === 'sub-show' || e.animationName === 'sub-fade-in') &&
                    onJudgeShown?.()
                : undefined
            }
          >
            <span className="who">{t(c.who, scope)}</span>
            {c.redact ? (
              <span className="sub-bar">
                <small>{t(c.redact)}</small>
              </span>
            ) : (
              <span className="tx">
                {c.lines
                  ? c.lines.map((l) => (
                      <span key={l} className="ln">
                        {l}
                      </span>
                    ))
                  : c.text}
              </span>
            )}
          </p>
        ),
      )}
    </div>
  );
}
