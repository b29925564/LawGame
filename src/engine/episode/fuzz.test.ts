/**
 * 隨機玩家：在引擎層（不經瀏覽器）用亂數把第 1 集從頭玩到尾，專抓
 * 卡關（還沒結束卻沒有能推進的操作）、例外錯誤、數值越界、走不到「本集完」。
 *
 * 每一步只從「畫面上此刻按得到的按鈕」裡挑一個：可推進的判斷照抄 UI
 * （例如桌面要 desk.done、法庭要 stage === 'done' 才有「繼續」）。
 *
 * CI 跑少量種子；本地要大量跑：FUZZ_SEEDS=500 npx vitest run src/engine/episode/fuzz
 */
import { afterEach, describe, expect, it } from 'vitest';
import { courtScene, sceneOf, trialState, useEpisode } from '../game';
import { closingReplay, credits, ledger } from '../ledger';
import { actions, rng } from '../props/player';
import { migrate, SAVE_VERSION, type Progress } from '../save';
import * as closing from './closing';

const SEEDS = Number(process.env.FUZZ_SEEDS ?? 40);
/** 同一個畫面連續這麼多步都沒推進，就算卡關。 */
const STALL = 4000;
/** 數值不該越界：工時不為負、陪審員心證在 0–100。 */
function checkInvariants(p: Progress) {
  for (const [id, st] of Object.entries(p.scenes ?? {})) {
    const x = st as { hours?: number; jury?: Record<string, number> };
    if (typeof x.hours === 'number' && x.hours < 0) throw new Error(`${id} 工時為負：${x.hours}`);
    for (const [j, v] of Object.entries(x.jury ?? {}))
      if (!(v >= 0 && v <= 100)) throw new Error(`${id} 陪審員 ${j} 心證越界：${v}`);
  }
  checkLedger(p);
}

/** 判決頁的帳：重播出來的結辯要跟真的那一次一模一樣，每一筆都是有限的正數、由重到輕。 */
function checkLedger(p: Progress) {
  const r = closingReplay(p);
  if (!r) return;
  const again = closing.speak(r.cs, r.begin, r.rules, r.held, r.exposed, r.hasTheory);
  for (const [id, v] of Object.entries(r.st.spoken ?? {}))
    if (Math.abs((again[id] ?? NaN) - v) > 1e-9)
      throw new Error(`帳目重播的結辯跟實際不同：${id} ${again[id]} ≠ ${v}`);
  const good = credits(p);
  good.forEach((x, i) => {
    if (!(x.amount > 0) || (i > 0 && good[i - 1].amount < x.amount))
      throw new Error(`幫到你的那一欄不對：${JSON.stringify(good)}`);
  });
  const items = ledger(p).filter((x) => x.kind !== 'punitive');
  // 沒彈劾的關鍵證詞一定要上帳（陪審團還沒完全站到我們這邊時）。
  for (const s of r.ep.scenes) {
    if (s.type !== 'trial') continue;
    const ts = p.scenes[s.id] as ReturnType<typeof trialState> | undefined;
    if (!ts || ts.pleaded || ts.stricken || ts.stage !== 'done') continue;
    const seated = courtScene(p, s).jurors;
    const lean = seated.reduce((n, j) => n + ts.jury[j.id], 0) / seated.length;
    for (const c of s.witness.claims)
      if (
        ts.claims[c.id]?.result === 'none' &&
        lean >= 20 &&
        !items.some((x) => x.kind === 'unimpeached' && x.refs.includes(c.id))
      )
        throw new Error(`沒彈劾的 ${s.id}/${c.id} 沒有上帳`);
  }
  // 同一位證人只列一筆。
  const witnesses = items.filter((x) => x.kind === 'unimpeached').map((x) => x.refs[0]);
  if (new Set(witnesses).size !== witnesses.length) throw new Error('同一位證人的沒彈劾列了兩筆');
  // 同一位證人兩欄都有時，一定是拆掉一部分，而且兩邊的數字一樣。
  for (const g of good.filter((x) => x.kind === 'impeached')) {
    const b = items.find((x) => x.kind === 'unimpeached' && x.refs[0] === g.refs[0])?.claims;
    if (b && (b.impeached !== g.claims?.impeached || b.impeached >= b.all))
      throw new Error(`${g.refs[0]} 兩欄對不起來：${JSON.stringify([b, g.claims])}`);
  }
  for (const [i, x] of items.entries()) {
    if (!(x.amount > 0 && Number.isFinite(x.amount)))
      throw new Error(`帳目 ${x.kind} 數值不對：${x.amount}`);
    if (i && items[i - 1].amount < x.amount) throw new Error('帳目沒有由重到輕排序');
  }
}

/** 每換一場存一次檔再讀回來：真正玩出來的進度不能被讀檔檢查當成壞檔，也不能被改動。 */
function roundTrip(p: Progress) {
  const raw = JSON.parse(
    JSON.stringify({ version: SAVE_VERSION, savedAt: 1, label: 'x', progress: p }),
  );
  const back = migrate(raw)?.progress;
  if (!back) throw new Error('玩出來的進度讀檔時被當成壞檔');
  if (JSON.stringify(back) !== JSON.stringify(raw.progress))
    throw new Error('玩出來的進度讀檔後被改動了');
}

interface Run {
  seed: number;
  steps: number;
  scenes: string[];
  error?: string;
  trace: string[];
}

function play(seed: number, episode = 'ep1'): Run {
  const r = rng(seed);
  useEpisode.getState().newGame(episode);
  const run: Run = { seed, steps: 0, scenes: [], trace: [] };
  let stall = 0;
  let where = '';
  // 推進的機率每局不同：有的玩家急著往下走，有的把每顆按鈕都按過。
  const eager = 0.05 + r() * 0.6;
  try {
    for (;;) {
      const p = useEpisode.getState().progress;
      const s = sceneOf(p);
      if (!s) return run;
      const here = `${s.id}#${p.step}`;
      if (here !== where) {
        if (run.scenes.at(-1) !== s.id) {
          run.scenes.push(s.id);
          roundTrip(p);
        }
        where = here;
        stall = 0;
      }
      const { go, rest } = actions(p);
      if (!go && rest.length === 0) throw new Error(`卡關：${here} 沒有任何可以按的操作`);
      const pick =
        go && (rest.length === 0 || r() < eager) ? go : rest[Math.floor(r() * rest.length)];
      run.trace.push(`${here} ${pick[0]}`);
      if (run.trace.length > 30) run.trace.shift();
      pick[1]();
      run.steps++;
      checkInvariants(useEpisode.getState().progress);
      if (++stall > STALL) throw new Error(`卡關：${here} 連續 ${STALL} 步都沒推進`);
    }
  } catch (e) {
    run.error = e instanceof Error ? e.message : String(e);
    return run;
  }
}

afterEach(() => useEpisode.getState().toTitle());

describe('隨機玩家', () => {
  it(`${SEEDS} 局隨機選擇都能走到本集完`, () => {
    const runs = Array.from({ length: SEEDS }, (_v, i) => play(1000 + i));
    const bad = runs.filter((x) => x.error || x.scenes.at(-1) !== 'slice-end');
    const report = bad.map(
      (x) =>
        `種子 ${x.seed}：${x.error ?? `停在 ${x.scenes.at(-1)}`}\n  最後幾步：\n    ${x.trace.slice(-8).join('\n    ')}`,
    );
    if (process.env.FUZZ_REPORT) {
      // 每局走過的尾聲組合，看看哪些結局真的走得到。
      const tally = new Map<string, number>();
      for (const x of runs) {
        const k = x.scenes.filter((id) => id.startsWith('epilogue')).join(' ') || '（沒有尾聲）';
        tally.set(k, (tally.get(k) ?? 0) + 1);
      }
      console.log(
        [...tally]
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => `${n}\t${k}`)
          .join('\n'),
      );
    }
    expect(report).toEqual([]);
  }, 600_000);
});

describe('隨機玩家（第 2 集）', () => {
  it(`${Math.ceil(SEEDS / 2)} 局隨機選擇都能走到本集完，判決頁的帳算得出來`, () => {
    const runs = Array.from({ length: Math.ceil(SEEDS / 2) }, (_v, i) => play(2000 + i, 'ep2'));
    const bad = runs.filter((x) => x.error || x.scenes.at(-1) !== 'epilogue-father');
    expect(
      bad.map(
        (x) =>
          `種子 ${x.seed}：${x.error ?? `停在 ${x.scenes.at(-1)}`}\n    ${x.trace.slice(-8).join('\n    ')}`,
      ),
    ).toEqual([]);
  }, 600_000);
});
