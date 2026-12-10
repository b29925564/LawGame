import { beforeAll, describe, expect, it } from 'vitest';
import { episodes, loadAllEpisodes } from '../../content';
import bench from './cam/bench.json';
import { courtSlot, slotForDay } from './courtSlot';

beforeAll(() => loadAllEpisodes());

describe('法庭鏡頭時段（照開庭第幾天）', () => {
  it('第一天上午、第二天下午、第三天陰天；場景寫了 slot 就用它', () => {
    expect(slotForDay('第一天')).toBe('d1-am');
    expect(slotForDay('第二天')).toBe('d2-pm');
    expect(slotForDay('第三天')).toBe('d3-ov');
    expect(slotForDay('第二天', 'd1-am')).toBe('d1-am');
    expect(courtSlot('verdict-e1-1640')).toBe('verdict-e1-1640');
  });
  it('每一場審判都落在有圖的時段', () => {
    const trials = Object.values(episodes).flatMap((ep) =>
      ep.scenes.filter((s) => s.type === 'trial'),
    );
    expect(trials.length).toBeGreaterThan(0);
    for (const s of trials) expect(bench.slots_available).toContain(courtSlot(s.id));
    expect(courtSlot('court-kowalski')).toBe('d1-am');
    expect(courtSlot('court-sophie')).toBe('d2-pm');
    expect(courtSlot('court-fisher')).toBe('d2-pm');
  });
});
