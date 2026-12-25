import { describe, expect, it } from 'vitest';
import { camManifest } from './CourtCamera';
import { plateCrop } from './CourtPlate';
import { aboveFloor, HEAD_ROOM } from './juryFloor';

describe('手機直拿的開場陳述（設計師 PR 827）', () => {
  const heads = Object.values(camManifest('jury')!.standees!).map((s) => s.head!);
  for (const [w, h, floor] of [
    [390, 844, 500],
    [390, 844, 440],
    [320, 568, 200],
    [360, 640, 260],
    [430, 932, 600],
  ] as const)
    it(`${w}×${h}、借據從 ${floor} 開始：露出來的每顆頭都在標頭和借據之間`, () => {
      const { height, top } = aboveFloor(floor, { w, h, phone: true });
      const [x, , cw] = plateCrop('jury', { w, h: height, phone: true });
      const seen = heads.filter(([l, , hw]) => l + hw > x && l < x + cw);
      expect(seen.length).toBeGreaterThan(2);
      for (const [, y, , hh] of seen) {
        expect(top + y * height).toBeGreaterThanOrEqual(HEAD_ROOM - 1);
        expect(top + (y + hh) * height).toBeLessThanOrEqual(floor - 11);
      }
    });
});
