import { describe, expect, it } from 'vitest';
import { episodes } from '.';

/** 開庭前說「不傳某證人」，後面就不能有人傳他；只說「檢方不傳」時，辯方仍可傳（v99 gate 2）。 */
describe('不傳的證人不會出庭', () => {
  for (const [id, ep] of Object.entries(episodes)) {
    it(id, () => {
      const text = (v: unknown): string[] =>
        typeof v === 'string'
          ? [v]
          : v && typeof v === 'object'
            ? Object.values(v).flatMap(text)
            : [];
      const called = ep.scenes
        .filter((s) => s.type === 'defense')
        .map((s) => (s as { witness: { name: string } }).witness.name.split('・').pop()!);
      const bad = ep.scenes.flatMap((s) =>
        text(s).filter((t) => called.some((n) => new RegExp(`(?<!檢方|辯方)不傳${n}`).test(t))),
      );
      expect(bad).toEqual([]);
    });
  }
});
