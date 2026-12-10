import { describe, expect, it } from 'vitest';
import { tightCrop } from './camNames';

const base = [0, 0.0852, 1, 0.7435] as const;
const standee = { x: 0.4271, w: 0.1863 };

describe('證人席緊構圖', () => {
  it('對質是 60% 的框，長寬比不變、不超出原圖', () => {
    const c = tightCrop(base, 'confront', standee, 0.3333)!;
    expect(c[2]).toBeCloseTo(0.6);
    expect(c[2] / c[3]).toBeCloseTo(base[2] / base[3]);
    expect(c[0]).toBeGreaterThanOrEqual(0);
    expect(c[0] + c[2]).toBeLessThanOrEqual(1);
    expect(c[1] + c[3]).toBeLessThanOrEqual(1);
  });
  it('放大會超過底圖原始像素時，框收到剛好 1.0', () => {
    // 框 1400 裝置像素寬：60% 會放大到 1400 / (0.6 × 1920) ≈ 1.22，收到 1400 / 1920。
    const c = tightCrop(base, 'confront', standee, 0.3333, 1400 / 1920)!;
    expect(c[2]).toBeCloseTo(1400 / 1920);
  });
  it('default、fifth 不換構圖', () => {
    expect(tightCrop(base, 'default', standee, 0.3333)).toBeUndefined();
    expect(tightCrop(base, 'fifth', standee, 0.3333)).toBeUndefined();
  });
});
