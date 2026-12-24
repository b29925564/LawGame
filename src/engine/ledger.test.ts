import { describe, expect, it } from 'vitest';
import hung from '../../e2e/fixtures/hung-jury.json';
import { episodes } from '../content';
import { courtScene } from './game';
import { credits, ledger, theoryOutlook } from './ledger';
import type { Progress } from './save';

const base = { episode: 'ep2', scene: 0, step: 0, choices: {}, cards: [], scenes: {} };

describe('理論卡的「若判有責」金額區間', () => {
  it('第 2 集三個理論：過失比例加減浮動 5', () => {
    expect(theoryOutlook({ ...base, flags: [] }, 'own-choice')).toMatchObject({
      low: 4_550_000,
      high: 5_200_000,
      punitive: false,
    });
    expect(theoryOutlook({ ...base, flags: [] }, 'shared')).toMatchObject({
      low: 3_575_000,
      high: 4_225_000,
    });
  });

  it('懲罰性賠償會進入評議時一併告訴畫面，倍數一比一', () => {
    const o = theoryOutlook({ ...base, flags: ['discovery:rq-chat:produced'] }, 'warned');
    expect(o).toMatchObject({ punitive: true, ratio: 1 });
  });

  it('沒有金額設定（第 1 集）就沒有區間', () => {
    expect(theoryOutlook({ ...base, episode: 'ep1', flags: [] }, 'ethan')).toBeNull();
  });
});

describe('這一案的帳', () => {
  it('還沒判決時是空的', () => {
    expect(ledger({ ...base, flags: [] })).toEqual([]);
  });

  // 第二道關卡 2e7e99e：三句只拆一句，同一頁寫「沒有被彈劾」又寫「被你彈劾了」。
  for (const ep of ['ep1', 'ep2'] as const)
    for (const s of episodes[ep].scenes) {
      if (s.type !== 'trial') continue;
      it(`${ep} ${s.id}：彈劾幾句，兩欄說的是同一個數`, () => {
        const base = structuredClone(hung[ep]) as unknown as Progress;
        const [from] = Object.keys(base.scenes).filter((id) => id.startsWith('court-'));
        const { [from]: state, ...rest } = base.scenes as Record<string, { jury: object }>;
        const at = (result: (i: number) => string): Progress => {
          const claims = courtScene(base, s).witness.claims.map((c, i) => [
            c.id,
            { lock: 'strong', setup: true, result: result(i) },
          ]);
          const jury = Object.fromEntries(Object.keys(state.jury).map((j) => [j, 50]));
          const before = Object.fromEntries(Object.keys(state.jury).map((j) => [j, 60]));
          const court = { ...state, jury, directEnd: before, claims: Object.fromEntries(claims) };
          return { ...base, scenes: { ...rest, [s.id]: court } } as unknown as Progress;
        };
        const all = courtScene(base, s).witness.claims.length;
        for (let n = 0; n <= all; n++) {
          const p = at((i) => (i < n ? 'impeached' : 'none'));
          const bad = ledger(p).find((x) => x.kind === 'unimpeached');
          const good = credits(p).find((x) => x.kind === 'impeached');
          if (n > 0) expect(good?.claims).toEqual({ impeached: n, all });
          else expect(good).toBeUndefined();
          if (n < all) expect(bad?.claims).toEqual({ impeached: n, all });
          else expect(bad).toBeUndefined();
        }
        // 論點早就洩漏、鎖得太鬆的不算彈劾成功，也不能讓「被你彈劾了」說成全部。
        if (all > 1) {
          const p = at((i) => (i ? 'softened' : 'impeached'));
          const good = credits(p).find((x) => x.kind === 'impeached');
          expect(good?.claims).toEqual({ impeached: 1, all });
        }
      });
    }
});
