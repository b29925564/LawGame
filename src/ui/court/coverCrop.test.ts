import { describe, expect, it } from 'vitest';
import { coverCrop } from './camNames';
import bench from './cam/bench.json';
import witness from './cam/witness.json';

const keep = bench.inView.tubes as unknown as readonly [number, number, number, number];
const SIZES = [
  [1920, 1080],
  [1366, 768],
  [1280, 800],
  [1024, 768],
  [2560, 1080],
  [3440, 1440],
];

describe('全螢幕鏡頭的裁切', () => {
  it.each(SIZES)('%i×%i：法官席的燈管整排在畫面裡，圖不變形', (w, h) => {
    const [x, y, cw, ch] = coverCrop(
      w / h,
      { x: bench.standee.x + bench.standee.w / 2, eye: bench.eye },
      keep,
    );
    expect(x).toBeLessThanOrEqual(keep[0]);
    expect(x + cw).toBeGreaterThanOrEqual(keep[0] + keep[2]);
    expect(y).toBeLessThanOrEqual(keep[1]);
    expect(y + ch).toBeGreaterThanOrEqual(keep[1] + keep[3]);
    expect((cw * 16) / (ch * 9)).toBeCloseTo(w / h, 5);
  });

  it.each(SIZES)('%i×%i：證人席鋪滿不留黑邊，整個人在框裡', (w, h) => {
    const sd = witness.standee;
    const [x, y, cw, ch] = coverCrop(w / h, { x: sd.x + sd.w / 2, eye: witness.eye });
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + cw).toBeLessThanOrEqual(1.000001);
    expect(ch).toBeLessThanOrEqual(1.000001);
    expect(y).toBeLessThanOrEqual(sd.y);
    expect(x).toBeLessThan(sd.x);
    expect(x + cw).toBeGreaterThan(sd.x + sd.w);
  });
});
