import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyImpact,
  deliberate,
  reaction,
  shiftAll,
  traitMultiplier,
  verdict,
  type Jury,
  type JuryRules,
} from '../jury';
import { episodes } from '../../content';
import type { Juror, Tag } from '../schema';
import { check } from './check';

/**
 * 陪審團規則的性質。標「證明」的是把整個有限定義域跑完（心證是 0–100 的整數），
 * 標「抽樣」的是亂數測試，沒找到反例不等於證明。
 */
const TAGS: Tag[] = ['邏輯', '情感', '權威', '程序'];
const VALUES = Array.from({ length: 101 }, (_, i) => i);
const LEANS: Tag[][] = [['邏輯'], ['情感'], ['邏輯', '情感'], ['程序', '權威']];

const juror = (id: string, leans: Tag[] = ['邏輯'], foreperson = false): Juror => ({
  id,
  label: id,
  leans,
  start: 50,
  foreperson,
});

const rulesArb = (min = 1, low = 1, high = 100): fc.Arbitrary<{ c: JuryRules; jury: Jury }> =>
  fc
    .record({
      jurors: fc.array(
        fc.record({
          v: fc.integer({ min: 0, max: 100 }),
          leans: fc.subarray(TAGS, { minLength: 1, maxLength: 2 }),
        }),
        { minLength: min, maxLength: 12 },
      ),
      fore: fc.nat(),
      threshold: fc.integer({ min: low, max: high }),
      civil: fc.boolean(),
      extra: fc.nat(),
    })
    .map(({ jurors, fore, threshold, civil, extra }) => {
      const n = jurors.length;
      // 法定人數一定過半（劇本驗證器擋掉不過半的）。
      const least = Math.floor(n / 2) + 1;
      return {
        c: {
          jurors: jurors.map((j, i) => juror(`j${i}`, j.leans, i === fore % n)),
          threshold,
          burden: civil ? 'civil' : 'criminal',
          quorum: civil ? least + (extra % (n - least + 1)) : undefined,
        },
        jury: Object.fromEntries(jurors.map((j, i) => [`j${i}`, j.v])),
      };
    });

describe('心證的變動', () => {
  it('抽樣：不管衝擊多大、方向為何，心證都是 0–100 的整數，deltas 等於前後差', async () => {
    await check(
      fc.property(
        rulesArb(),
        fc.double({ min: -1000, max: 1000, noNaN: true }),
        fc.subarray(TAGS),
        fc.double({ min: 0, max: 5, noNaN: true }),
        ({ c, jury }, impact, tags, mod) => {
          const r = applyImpact(c, jury, impact, tags, mod);
          for (const j of c.jurors) {
            expect(Number.isInteger(r.jury[j.id])).toBe(true);
            expect(r.jury[j.id]).toBeGreaterThanOrEqual(0);
            expect(r.jury[j.id]).toBeLessThanOrEqual(100);
            expect(r.deltas[j.id]).toBe(r.jury[j.id] - jury[j.id]);
          }
        },
      ),
    );
  });

  it('證明（0–100 全部跑完）：往辯方的衝擊不會讓任何人更偏檢方，反之亦然；越強的論點推得越多', () => {
    // 劇本裡論點強度與主詰問衝擊都是整數，倍率只有這些組合。
    const mods = [0.25, 0.3, 0.5, 0.75, 1, 1.5];
    for (const leans of LEANS)
      for (const v of VALUES)
        for (const mod of mods) {
          const c = { jurors: [juror('a', leans)], threshold: 70 };
          let last = v;
          for (let impact = 0; impact <= 100; impact += 1) {
            const now = applyImpact(c, { a: v }, impact, ['邏輯'], mod).jury.a;
            if (now > last) throw new Error(`v=${v} impact=${impact} mod=${mod}：${last} → ${now}`);
            last = now;
            if (applyImpact(c, { a: v }, -impact, ['邏輯'], mod).jury.a < v)
              throw new Error(`v=${v} impact=-${impact} 反而往辯方移`);
          }
        }
  });

  it('證明：取向倍率只有 1.5／1／0.5，說中取向一定不輸給沒說中', () => {
    for (const leans of [...LEANS, ...TAGS.map((t) => [t])])
      for (const t of TAGS) {
        const m = traitMultiplier(juror('a', leans), [t]);
        expect([0.5, 1, 1.5]).toContain(m);
        if (leans.includes(t)) expect(m).toBe(1.5);
        else expect(m).toBeLessThan(1.5);
      }
  });

  it('證明（0–100 × 位移 −100…100）：整體位移同方向、夾在範圍內，only 只動有那個取向的人', () => {
    const c = { jurors: [juror('a', ['邏輯']), juror('b', ['情感'])], threshold: 70 };
    for (const v of VALUES)
      for (let d = -100; d <= 100; d++) {
        const r = shiftAll(c, { a: v, b: v }, d, '情感');
        if (r.jury.a !== v) throw new Error('沒有那個取向的人被移動了');
        if (r.jury.b !== Math.max(0, Math.min(100, v + d))) throw new Error(`v=${v} d=${d}`);
      }
  });

  it('證明：反應分級跟著變動的方向走，沒動就沒有反應', () => {
    for (let d = -100; d <= 100; d++) {
      const r = reaction(d);
      if (d > 0) expect(['皺眉', '看向被告']).toContain(r);
      if (d < 0) expect(['點頭', '抄筆記', '']).toContain(r);
      if (d === 0) expect(r).toBe('');
    }
  });
});

describe('評議', () => {
  /**
   * 一輪評議對每個人的規則只看：自己的值 v、門檻 t、多數方向 dir、陪審長方向，以及他是不是陪審長。
   * 這幾項都是有限的，所以把「一個人」的所有情況跑完，就涵蓋任何人數、任何組合的陪審團。
   *
   * 引理：多數那一方的人，這一輪結束時不會換到少數方。
   * 推論（對輪數歸納）：過半的一方評議後不會變少，所以評議不會把過半的一方翻盤；
   * 全體一致的陪審團評議後仍然一致。
   *
   * 為了用真正的 deliberate（不另寫一份模型），每種情況湊一個 dir 與陪審長方向都固定的陪審團：
   * 受測者 x，加上夠多的同向陪審員，第一輪的結果就是引理要看的那一步。
   */
  /** 這個門檻下，有沒有人會從多數方被陪審長拉到少數方。 */
  const holds = (t: number) =>
    VALUES.every((v) =>
      [true, false].every((foreSide) => {
        const guilty = v >= t;
        const same = guilty ? 100 : 0;
        const other = guilty ? 0 : 100;
        const crowd = (fore: string, j: Jury) =>
          deliberate(
            { jurors: Object.keys(j).map((id) => juror(id, ['邏輯'], id === fore)), threshold: t },
            j,
          )[0].jury.x >= t;
        // 受測者是一般陪審員（陪審長站在多數或少數方），以及受測者自己是陪審長。
        return (
          crowd('f', { x: v, f: foreSide ? same : other, a: same, b: same }) === guilty &&
          crowd('x', { x: v, a: same, b: same }) === guilty
        );
      }),
    );

  it('證明：門檻 3–98 時引理成立；兩集用的門檻都在這個範圍', () => {
    const bad = Array.from({ length: 100 }, (_, i) => i + 1).filter((t) => !holds(t));
    // 反例：門檻貼著量表兩端時，多數的 ±5 被量表盡頭擋掉，陪審長的 ±2 就把人拉過線。
    expect(bad).toEqual([1, 2, 99, 100]);
    for (const e of Object.values(episodes))
      for (const s of e.scenes)
        if (s.type === 'trial')
          expect(holds(s.threshold), `${s.id} 門檻 ${s.threshold}`).toBe(true);
  });

  it('抽樣：整個陪審團三輪下來，過半的一方人數不減，值都在範圍內', async () => {
    await check(
      fc.property(rulesArb(1, 3, 98), ({ c, jury }) => {
        const n = c.jurors.length;
        const count = (j: Jury) => c.jurors.filter((x) => j[x.id] >= c.threshold).length;
        let yes = count(jury);
        for (const r of deliberate(c, jury)) {
          const now = count(r.jury);
          if (yes * 2 > n) expect(now).toBeGreaterThanOrEqual(yes);
          if (yes * 2 < n) expect(now).toBeLessThanOrEqual(yes);
          yes = now;
          for (const v of Object.values(r.jury)) expect(v >= 0 && v <= 100).toBe(true);
        }
      }),
      1000,
    );
  });

  it('抽樣（#139、#150、#187）：每輪寫的票數、「改變立場」和「沒有人換邊」都跟那一輪的心證對得上', async () => {
    await check(
      fc.property(rulesArb(), ({ c, jury }) => {
        let cur = jury;
        for (const r of deliberate(c, jury)) {
          const yes = c.jurors.filter((j) => r.jury[j.id] >= c.threshold).length;
          const changed = c.jurors.filter(
            (j) => cur[j.id] >= c.threshold !== r.jury[j.id] >= c.threshold,
          );
          expect(r.moves.at(-1)).toMatch(
            new RegExp(`^表決：${yes} 票.+，${c.jurors.length - yes} 票`),
          );
          const said = r.moves.filter((m) => m.endsWith('改變了立場。'));
          expect(said).toHaveLength(changed.length);
          for (const j of changed) expect(said.some((m) => m.startsWith(j.label))).toBe(true);
          cur = r.jury;
        }
      }),
      1000,
    );
  });
});

describe('判決', () => {
  it('證明（1–12 人 × 每種過半法定人數 × 每種票數）：三種判決剛好一種，有罪與無罪不會同時成立', () => {
    for (let n = 1; n <= 12; n++)
      for (let need = Math.floor(n / 2) + 1; need <= n; need++)
        for (let yes = 0; yes <= n; yes++) {
          const jurors = Array.from({ length: n }, (_, i) => juror(`j${i}`));
          const jury = Object.fromEntries(jurors.map((j, i) => [j.id, i < yes ? 100 : 0]));
          const c: JuryRules = { jurors, threshold: 50, quorum: need, burden: 'civil' };
          const flip = Object.fromEntries(jurors.map((j, i) => [j.id, i < yes ? 0 : 100]));
          const v = verdict(c, jury);
          expect(v).toBe(yes >= need ? '有責' : n - yes >= need ? '無責' : '陪審團僵局');
          // 兩邊對調，判決也對調：法定人數對兩造一樣。
          const back = { 有責: '無責', 無責: '有責', 陪審團僵局: '陪審團僵局' } as const;
          expect(verdict(c, flip)).toBe(back[v as keyof typeof back]);
        }
  });

  it('抽樣（#79、#130）：心證更偏檢方，判決不會反而對辯方更好', async () => {
    const rank = { 無罪: 0, 無責: 0, 陪審團僵局: 1, 有罪: 2, 有責: 2 };
    await check(
      fc.property(rulesArb(), fc.integer({ min: 0, max: 100 }), ({ c, jury }, d) => {
        const worse = shiftAll(c, jury, d).jury;
        expect(rank[verdict(c, worse)]).toBeGreaterThanOrEqual(rank[verdict(c, jury)]);
      }),
    );
  });
});
