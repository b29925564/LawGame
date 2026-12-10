import { beforeAll, describe, expect, it } from 'vitest';
import { episodes, loadAllEpisodes } from '../../content';
import type { Episode } from '../../engine/episode/schema';
import { opensCourt } from './opensCourt';

/** 每一集審判場的開場鈕：哪幾場寫「開庭」。 */
function opening(ep: Episode) {
  return ep.scenes.flatMap((s, i) =>
    s.type === 'trial' && opensCourt(ep.scenes, i) ? [s.id] : [],
  );
}

beforeAll(() => loadAllEpisodes());

describe('opensCourt', () => {
  it('第一集：只有第二天第一位證人開庭（第一天遴選、開場陳述已經在庭上）', () => {
    expect(opening(episodes.ep1)).toEqual(['court-sophie']);
  });
  it('第二集：換天的那一場開庭，同一天接著的不開', () => {
    expect(opening(episodes.ep2)).toEqual(['court-fisher']);
  });
});
