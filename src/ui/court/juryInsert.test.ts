import { describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import type { TrialScene } from '../../engine/episode/schema';
import * as trial from '../../engine/episode/trial';
import { juryReacts } from './juryInsert';

describe('陪審反應插 B 的條件', () => {
  it('越過門檻（換邊）的陪審員 2 位以上才插', () => {
    // a、b 從 65 → 72 越過 70；c 從 40 → 48 沒越過。
    expect(juryReacts({ a: 72, b: 72, c: 48 }, { a: 7, b: 7, c: 8 }, 70)).toBe(true);
    expect(juryReacts({ a: 72, b: 69, c: 48 }, { a: 7, b: 4, c: 8 }, 70)).toBe(false);
  });
  it('往回越過也算；變化很大但都沒換邊不算', () => {
    expect(juryReacts({ a: 60, b: 65 }, { a: -12, b: -6 }, 70)).toBe(true);
    expect(juryReacts({ a: 20, b: 30, c: 90 }, { a: -20, b: -20, c: 15 }, 70)).toBe(false);
  });
});

describe('第一集三場主詰問全部放過：插 B 的次數鎖住（遊戲系統 #2 12-10）', () => {
  // 調陪審數值會改插拍頻率：改了這裡就要回頭看插拍是不是還像「一拍」。
  const want: Record<string, number> = {
    'court-kowalski': 4,
    'court-sophie': 3,
    'court-rachel': 3,
  };
  for (const [id, n] of Object.entries(want))
    it(`${id}：${n} 次`, () => {
      const court = episodes.ep1.scenes.find((s) => s.id === id) as TrialScene;
      let st = trial.startTrial(court);
      let hits = 0;
      for (let i = 0; i < 20 && st.stage === 'direct'; i++) {
        st = trial.letPass(court, trial.nextQuestion(court, st));
        if (juryReacts(st.jury, st.deltas, court.threshold)) hits++;
      }
      expect(hits).toBe(n);
    });
});
