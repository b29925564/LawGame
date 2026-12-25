import type { Verdict } from './verdictBeats';

/**
 * 判決窗光 ④ 的畫面（設定集 10.5，10-17 定稿的判決窗光 A；人是立牌，Issue #354）。
 * - `vl-e1-1640.webp`：16:40，光落在被告席（無罪就停在這一格；有罪、僵局從這一格開始）。
 * - `vl-e1-g01…g10`：有罪，太陽從 16:40 走到 16:48:45（光到桌角）。`vl-e1-h01…h10`：僵局，走到 17:01（光到走道）。
 * - 10 格照 24 fps 排在 --dur-lightmove（400 ms）裡，--ease-light 已經算進每一格的太陽位置，播的時候等間隔。
 * - 第二集（2026-06-04，民事，Issue #433）：`vl-e2-1610` 光在被告席；`vl-e2-g01…g10` 走到 16:40，`vl-e2-h01…h10` 走到 17:34。
 * 算圖：art-bible/scenes/verdict-light/standee-v1/（第一集）、ep2-standee/（第二集）（vt2.py、vt2post.py）。
 */
const FILES = import.meta.glob('./vlight/*.{webp,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export const MOVE_FRAMES = 10;
const MOVE: Partial<Record<Verdict, string>> = { 有罪: 'g', 陪審團僵局: 'h' };

const url = (name: string) => FILES[`./vlight/${name}.avif`] ?? FILES[`./vlight/${name}.webp`];

const START: Record<string, string> = { ep1: 'e1-1640', ep2: 'e2-1610' };

/** 這個結果要播的畫面：第 0 格是光在被告席（第一集 16:40、第二集 16:10），之後是移動的 10 格；無罪只有第 0 格。缺檔或沒有的集數回傳空陣列。 */
export function lightFrames(v: Verdict, episode = 'ep1'): string[] {
  const start = START[episode];
  if (!start) return [];
  const e = start.slice(0, 2);
  const k = MOVE[v];
  const names = [`vl-${start}`];
  if (k)
    for (let i = 1; i <= MOVE_FRAMES; i++) names.push(`vl-${e}-${k}${String(i).padStart(2, '0')}`);
  const urls = names.map(url);
  return urls.every(Boolean) ? (urls as string[]) : [];
}
