/** 法官席底圖的檔名候選（先找到的先用）：時段＋耐心；背牆的字跟介面語言，英文先找 -en，找不到退回中文版。 */
export const BENCH_FALLBACK_SLOT = 'd2-pm';

export function benchNames(slot: string | undefined, patience: number, en: boolean) {
  const p = Math.max(0, Math.min(5, Math.round(patience)));
  const slots =
    slot && slot !== BENCH_FALLBACK_SLOT ? [slot, BENCH_FALLBACK_SLOT] : [BENCH_FALLBACK_SLOT];
  return slots.flatMap((s) => {
    const base = `bench-${s}-p${p}`;
    return en ? [`${base}-en`, base] : [base];
  });
}

/**
 * 受光圖（rim）、前景（front）的檔名候選。背牆的字只在底圖上，英文版底圖（-en）的 rim／front 和中文版逐像素相同，
 * 所以只放一份（中文名），-en 的底圖退回去用它（試玩打包有檔數上限）。
 */
export function layerNames(plateName: string, layer: 'rim' | 'front' | 'front-back') {
  const shared = plateName.replace(/-en$/, '');
  return shared === plateName
    ? [`${plateName}-${layer}`]
    : [`${plateName}-${layer}`, `${shared}-${layer}`];
}

/** 判決格的結果（Closing 的 VerdictKind 再分兩集）。 */
export type VerdictOutcome = '無罪' | '有罪' | '無責' | '有責' | '陪審團僵局';

/**
 * 判決那一格法官席（判決窗光 A）：時刻跟著結果走，兩集各三組。鐘不在畫面裡，時刻寫在場記上（verdictTime）。
 * 檔名 bench-verdict-<格>-p<n>，格見 art-bible/scenes/court-cams/verdict-A/README.md。
 */
const VERDICT_SLOTS: Record<'ep1' | 'ep2', Partial<Record<VerdictOutcome, string>>> = {
  ep1: { 無罪: 'verdict-e1-1640', 有罪: 'verdict-e1-164845', 陪審團僵局: 'verdict-e1-1701' },
  ep2: { 無責: 'verdict-e2-1610', 有責: 'verdict-e2-1640', 陪審團僵局: 'verdict-e2-1734' },
};

export function verdictSlot(episode: string, outcome: VerdictOutcome) {
  const ep = episode === 'ep2' ? 'ep2' : 'ep1';
  // 第一集是刑事（無罪／有罪），第二集是民事（無責／有責）；萬一對不上，照同一邊的結果找。
  const same: Record<VerdictOutcome, VerdictOutcome> =
    ep === 'ep1'
      ? { 無罪: '無罪', 無責: '無罪', 有罪: '有罪', 有責: '有罪', 陪審團僵局: '陪審團僵局' }
      : { 無罪: '無責', 無責: '無責', 有罪: '有責', 有責: '有責', 陪審團僵局: '陪審團僵局' };
  return VERDICT_SLOTS[ep][same[outcome]]!;
}

/** 判決那一格的時刻，場記用：'verdict-e1-164845' → '16:48'。 */
export function verdictTime(slot: string) {
  const [, h, m] = /-(\d\d)(\d\d)(?:\d\d)?$/.exec(slot)!;
  return `${h}:${m}`;
}

/**
 * 沒有直射日光的時段（第一天上午、第三天陰天、預審）：證人席的鎖定／鋪陳／對質做不出光的變化（設計師 #3 裁定 t2），
 * 這幾個時段證人席只有 default 一張，狀態改用同機位較緊的構圖（硬切＋一刀黑，不推鏡）。
 */
export const NO_SUN_SLOTS: readonly string[] = ['d1-am', 'd3-ov', 'prelim'];

/** 證人席底圖的檔名候選：有日光的時段照狀態找；沒日光的時段只用那個時段的 default（還沒交圖就退回現有的 default）。 */
export function witnessNames(slot: string | undefined, state: string) {
  if (slot && NO_SUN_SLOTS.includes(slot)) return [`witness-${slot}-default`, 'witness-default'];
  return [`witness-${state}`, 'witness-default'];
}

/** 緊構圖：裁切框照狀態縮小（長寬比不變），以立牌中線、眼線在上三分之一為準，不超出 16:9 原圖。 */
const TIGHT: Record<string, number> = { lock: 0.85, build: 0.72, confront: 0.6 };

export function tightCrop(
  base: readonly [number, number, number, number],
  state: string,
  standee: { x: number; w: number },
  eye: number,
  /** 裁切框寬度下限（原圖比例）：放大不超過底圖原始像素（設計師 #3：最緊那格收到剛好 1.0）。 */
  minW = 0,
): [number, number, number, number] | undefined {
  const k = TIGHT[state];
  if (!k) return undefined;
  const w = Math.min(base[2], Math.max(base[2] * k, minW));
  const h = (base[3] * w) / base[2];
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const x = clamp(standee.x + standee.w / 2 - w / 2, 0, 1 - w);
  const y = clamp(eye - h / 3, 0, 1 - h);
  return [x, y, w, h];
}

/** 辯方席、檢方席底圖的檔名候選：只有 default，照時段找（檢方席只有預審一格；沒有那一格就不畫這個機位）。 */
export function seatNames(cam: 'defense' | 'prosecution', slot: string | undefined) {
  return slot ? [`${cam}-${slot}-default`] : [];
}

/** 陪審席底圖的檔名候選：只有 default，照時段找；那個時段還沒交圖就退回第二天下午（court-cams-system §4）。 */
export const JURY_FALLBACK_SLOT = 'd2-pm';
export function juryNames(slot: string | undefined) {
  // 預審的早上和第一天早上同一種光（場景光影 #5，Issue #734）。
  if (slot === 'prelim') slot = 'd1-am';
  const fb = `jury-${JURY_FALLBACK_SLOT}-default`;
  return slot && slot !== JURY_FALLBACK_SLOT ? [`jury-${slot}-default`, fb] : [fb];
}

/** 全螢幕鏡頭裡一定要看得見的東西四周留的邊（原圖比例）。 */
const KEEP_PAD = 0.006;

/**
 * 全螢幕鏡頭（桌機法庭）：16:9 的機位圖鋪滿整個視窗，裁掉的部分以人為中心、眼線在上三分之一。
 * keep：一定要看得見的框（法官席的燈管加時鐘）。視窗比 16:9 窄、寬度放不下它時，寬度照它、圖貼上緣，
 * 這時高會大於 1（圖蓋不到最底下那一段，由 .cam-stage 的下緣漸層收成黑）。
 */
export function coverCrop(
  aspect: number,
  focus: { x: number; eye: number },
  keep?: readonly [number, number, number, number],
): [number, number, number, number] {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const r = aspect / (16 / 9);
  if (r >= 1) {
    const h = 1 / r;
    const y = clamp(focus.eye - h / 3, 0, 1 - h);
    return [0, keep ? clamp(Math.min(y, keep[1] - KEEP_PAD), 0, 1 - h) : y, 1, h];
  }
  const need = keep ? Math.min(1, keep[2] + 2 * KEEP_PAD) : 0;
  const w = Math.max(r, need);
  let x = clamp(focus.x - w / 2, 0, 1 - w);
  if (keep) x = clamp(clamp(x, keep[0] + keep[2] + KEEP_PAD - w, keep[0] - KEEP_PAD), 0, 1 - w);
  return [x, 0, w, w / r];
}
