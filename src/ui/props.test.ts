import { describe, expect, it } from 'vitest';
import { hasProp, propSources } from './props';

describe('關鍵證物道具縮圖', () => {
  it('第一集 F1–F3 三張都有中英兩版、兩種寬度', () => {
    for (const id of ['ride-receipt', 'watch-notice', 'heart-rate']) {
      expect(hasProp(id)).toBe(true);
      for (const lang of ['zh', 'en'] as const) {
        const list = propSources(id, lang)!;
        expect(list.map((p) => p.w)).toEqual([400, 800]);
        expect(list.every((p) => p.url.includes('.en-') === (lang === 'en'))).toBe(true);
      }
    }
  });
  it('沒有道具圖的卡不畫', () => {
    expect(hasProp('blood-report')).toBe(false);
    expect(propSources('blood-report', 'zh')).toBeUndefined();
  });
});
