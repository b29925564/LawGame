import { describe, expect, it } from 'vitest';
import cast from './cast.json';
import { cardOf } from './card';
import { drawn, drawnSheet } from './drawn';
import './seated';
import jurors from './jurors.json';
import { svg, type JurorLook } from './silhouette';

const all = [...cast.main, ...cast.secondary, ...jurors.ep1, ...jurors.ep2] as JurorLook[];

describe('法庭鏡頭的人物輪廓', () => {
  // 髮型、體型改了 cast.json／jurors.json 就要重跑 tools/standee/human/bust.py 和 cards.py
  it.each(all.map((p) => [`${p.id}/${p.hair}`, p] as const))('%s 有輪廓，頭在卡面裡', (_, p) => {
    const pts = drawn(p)!.flat();
    const top = Math.min(...pts.map(([, y]) => y));
    expect(top).toBeGreaterThan(p.id === 'lucas' ? 10 : 20); // 盧卡斯的耳朵比頭頂高
    expect(top).toBeLessThan(110);
    expect(Math.max(...pts.map(([, y]) => y))).toBeGreaterThan(820); // 軀幹補得到前板後面
  });

  it('卡片和鏡頭裡的立牌是同一個輪廓；卡片裁在卡面裡、有卡底', () => {
    const p = all.find((x) => x.id === 'ray')!;
    const [cam, card] = [svg(p, { look: 'standee', bg: false }), svg(p, { look: 'standee' })];
    for (const s of [cam, card]) expect(s).toContain('data-drawn');
    expect(cam).toContain('overflow="visible"');
    expect(card).not.toContain('overflow="visible"');
    expect(card).toContain('url(#hair-');
    expect(cam).not.toContain('url(#hair-');
  });

  // 盧卡斯的小卡是他的肖像（src/ui/cast/lucas），不用剪影小卡
  it.each(all.filter((p) => p.id !== 'lucas').map((p) => [`${p.id}/${p.hair}`, p] as const))(
    '%s 有小卡的分塊（髮、臉、服裝）',
    (_, p) => {
      const c = cardOf(p)!;
      expect(c.head.length).toBeGreaterThan(0);
      expect(c.eye[1] - c.eye[0], '眼睛高度上看得到臉').toBeGreaterThan(30);
      expect(svg(p, { look: 'standee' })).not.toContain('NaN');
    },
  );

  it('瑞秋援引緘默權時有轉開臉的輪廓', () => {
    const p = all.find((x) => x.id === 'rachel')!;
    expect(drawn(p, true)).not.toEqual(drawn(p));
  });

  it('陪審員都有陪審席鏡頭的兩個坐姿角度', () => {
    for (const p of [...jurors.ep1, ...jurors.ep2] as JurorLook[]) {
      const [front, near, far] = [drawn(p), drawn(p, false, 'near'), drawn(p, false, 'far')];
      expect(near, p.id).not.toEqual(front);
      expect(far, p.id).not.toEqual(near);
    }
  });

  it('陪審員都有站起來宣讀的輪廓：比坐著高，手上有一張紙', () => {
    const top = (q: ReturnType<typeof drawn>) => Math.min(...q!.flat().map(([, y]) => y));
    for (const p of [...jurors.ep1, ...jurors.ep2] as JurorLook[]) {
      expect(top(drawn(p, false, 'stand')), p.id).toBeLessThan(top(drawn(p, false, 'near')) - 100);
      expect(drawnSheet(p), p.id).toHaveLength(1);
    }
  });

  it('兩集共用 id 的陪審員各用自己的髮型', () => {
    const [a, b] = all.filter((x) => x.id === 'c-nurse');
    expect(drawn(a)).not.toEqual(drawn(b));
  });
});
