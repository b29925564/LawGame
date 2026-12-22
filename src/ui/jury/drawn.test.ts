import { describe, expect, it } from 'vitest';
import cast from './cast.json';
import { drawn } from './drawn';
import jurors from './jurors.json';
import { svg, type JurorLook } from './silhouette';

const all = [...cast.main, ...cast.secondary, ...jurors.ep1, ...jurors.ep2] as JurorLook[];

describe('法庭鏡頭的手畫輪廓', () => {
  // 髮型、體型改了 cast.json／jurors.json 就要重跑 tools/standee/bust.py
  it.each([...new Set(all.map((p) => p.id))])('%s 有手畫輪廓，頭在卡面裡', (id) => {
    const pts = drawn(id)!.flat();
    const top = Math.min(...pts.map(([, y]) => y));
    expect(top).toBeGreaterThan(20);
    expect(top).toBeLessThan(110);
    expect(Math.max(...pts.map(([, y]) => y))).toBeGreaterThan(820); // 軀幹補得到前板後面
  });

  it('只有不畫卡底的立牌用它；頭像卡照舊', () => {
    const p = all.find((x) => x.id === 'ray')!;
    expect(svg(p, { look: 'standee', bg: false })).toContain('data-drawn');
    expect(svg(p, { look: 'standee' })).not.toContain('data-drawn');
  });

  it('瑞秋援引緘默權時有轉開臉的輪廓', () => {
    expect(drawn('rachel', true)).not.toEqual(drawn('rachel'));
  });
});
