import { camManifest } from './CourtCamera';
import { plateCrop } from './CourtPlate';

/** 標頭和選單鈕的高：最後一排的頭不躲到它們後面。 */
export const HEAD_ROOM = 56;

/** 手機直拿：把陪審席縮放、往上移，畫面裡每顆頭都在 floor（借據那一疊的上緣）上面、標頭下面。 */
export function aboveFloor(floor: number, view: { w: number; h: number; phone: boolean }) {
  const all = Object.values(camManifest('jury')?.standees ?? {}).flatMap((s) =>
    s.head ? [s.head] : [],
  );
  const span = (height: number) => {
    const [x, , w] = plateCrop('jury', { ...view, h: height });
    const heads = all.filter(([l, , hw]) => l + hw > x && l < x + w);
    return [
      Math.min(...heads.map(([, y]) => y)),
      Math.max(...heads.map(([, y, , h]) => y + h)),
    ] as const;
  };
  const room = Math.max(80, floor - 12 - HEAD_ROOM);
  let height = view.h;
  // 圖縮小，框裡露出的人就變多，頭的範圍跟著變：量幾次就穩了。
  for (let i = 0; i < 6; i++) {
    const [t, b] = span(height);
    height = Math.min(height, room / (b - t));
  }
  return { height, top: Math.min(0, floor - 12 - span(height)[1] * height) };
}
