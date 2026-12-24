import { describe, expect, it } from 'vitest';
import { EXPR, lucas, lucasSet } from './cast';

describe('盧卡斯的頭像', () => {
  it('每個 mood 兩種尺寸都有圖，各用自己的表情', () => {
    for (const [mood, expr] of Object.entries(EXPR))
      for (const size of [144, 512] as const)
        expect(lucas(mood, size), `${mood} ${size}`).toContain(`${expr}-${size}`);
  });

  it('沒寫 mood 就用平', () => {
    expect(lucas(undefined, 144)).toBe(lucas('平', 144));
    expect(lucasSet()).toBe(`${lucas('平', 144)} 144w, ${lucas('平', 512)} 512w`);
  });
});
