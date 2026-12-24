import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import * as branch from '../episode/branch';
import type { DefenseState } from '../episode/defense';
import {
  canCommission,
  heldCards,
  openQuestions,
  pendingTwist,
  type DeskState,
} from '../episode/desk';
import { objectionsFor, type TrialState } from '../episode/trial';
import type { Verdict } from '../jury';
import {
  branchContext,
  brokenPromises,
  carryOver,
  caseClosed,
  closingArgs,
  courtArgs,
  courtScene,
  deskState,
  episodeOf,
  evidence,
  exposedArgs,
  heldArgs,
  keptPromises,
  presentedArgs,
  promisesOf,
  rulingsIn,
  sceneOf,
  seatedJurors,
  trialState,
  useEpisode,
} from '../game';
import type { Progress } from '../save';
import type { Tag } from '../schema';
import { actions, rng, type Act } from './player';

/**
 * 整局的不變量（抽樣）：隨機玩家從頭玩到尾，每一步都檢查。
 * 整局的狀態空間走不完，這裡沒找到反例不等於證明；單一場景的證明在 scenes／trial／desk 三份。
 *
 * 要多跑：PROP_GAMES=300 npx vitest run src/engine/props/play
 */
const GAMES = Number(process.env.PROP_GAMES ?? 12);
const SEED = Number(process.env.PROP_SEED ?? 7000);

/** 凍起來之後，任何就地修改都會丟錯：規則函式都該是純函式。已經凍過的整棵跳過。 */
function freeze<T>(x: T): T {
  if (!x || typeof x !== 'object' || Object.isFrozen(x)) return x;
  Object.freeze(x);
  Object.values(x).forEach(freeze);
  return x;
}

const grows = (a: readonly string[] = [], b: readonly string[] = []) =>
  a.every((x) => b.includes(x));

function everyStep(was: Progress, p: Progress) {
  const fail = (why: string) => {
    throw new Error(why);
  };
  const ep = episodeOf(p);
  // 手上的卡、旗標、倫理紀錄只增不減，也不重複。
  if (!grows(was.cards, p.cards)) fail('手上的卡不見了');
  if (!grows(was.flags, p.flags)) fail('旗標不見了');
  if (!grows(was.ethics, p.ethics)) fail('倫理紀錄不見了');
  if (new Set(p.cards).size !== p.cards.length) fail('同一張卡拿了兩次');
  // 一步最多動一個場景的狀態，而且只能是當下那一場。
  for (const id of new Set([...Object.keys(was.scenes), ...Object.keys(p.scenes)]))
    if (was.scenes[id] !== p.scenes[id] && id !== sceneOf(was)?.id) fail(`動到別場的狀態：${id}`);

  if (p.scene !== was.scene) {
    if (p.scene < was.scene) fail('場景倒退');
    if (p.step !== 0) fail('換場沒有從第一步開始');
    const s = sceneOf(p);
    // #32、#97：條件不符的場景不會演到。
    if (s && 'when' in s && !branch.matches(s.when, branchContext(p)))
      fail(`${s.id} 條件不符卻演了`);
    // #43、#45：提前收場之後只剩尾聲。
    if (s && caseClosed(p) && !('epilogue' in s && s.epilogue)) fail(`已經收場，還演了 ${s.id}`);
  }

  // 陪審員：坐上去之後，每一場的心證都是這 12（6）位，不多不少。
  const seated = seatedJurors(p);
  const s = sceneOf(p);
  if (s?.type === 'trial') {
    const court = courtScene(p, s);
    if (court.patience < 1) fail('一開庭耐心就用完');
    if (seated.length && court.jurors.map((j) => j.id).join() !== seated.join())
      fail('上場的陪審員不是遴選留下的那幾位');
    const st = p.scenes[s.id] as TrialState | undefined;
    if (st) {
      if (
        Object.keys(st.jury).sort().join() !==
        court.jurors
          .map((j) => j.id)
          .sort()
          .join()
      )
        fail('心證記的不是在場的陪審員');
      // #147：休庭畫面要放的那一段，不能比筆錄還長。
      if ((st.turn ?? 0) > st.log.length) fail('這一段比整份筆錄還長');
      if ((st.said ?? 0) < st.log.length) fail('說過的句數比筆錄少');
      if (st.struck > (st.said ?? 0)) fail('刪掉的比說過的多');
      // #126、#139：每一題正確的異議，按鈕上都找得到。
      const buttons = objectionsFor(court, rulingsIn(p));
      for (const q of court.witness.direct)
        if (q.objection && !buttons.includes(q.objection)) fail(`沒有「${q.objection}」這顆按鈕`);
      // #385：法庭上列的證詞，狀態裡都有。
      for (const c of court.witness.claims) if (!st.claims[c.id]) fail(`證詞 ${c.id} 沒有狀態`);
    }
  }
  for (const x of ep.scenes) {
    const st = p.scenes[x.id];
    if (!st) continue;
    if (x.type === 'desk') {
      const d = st as DeskState;
      if (d.hours < 0 || d.hours + d.spent !== x.hours) fail(`${x.id} 工時不守恆`);
      if (!d.found.every((id) => x.links.some((l) => l.id === id))) fail('連出不存在的發現');
    }
    if (x.type === 'defense' && (st as DefenseState).asked.length > x.asks) fail('問超過題數');
  }

  // 承諾：兌現和食言剛好分成兩半。
  const mine = promisesOf(p).promises.map((x) => x.id);
  const kept = keptPromises(p);
  if (!grows(kept, mine)) fail('兌現了沒許過的承諾');
  if ([...kept, ...brokenPromises(p)].sort().join() !== [...mine].sort().join()) fail('承諾對不上');

  // 論點：結辯能用的都在庭上能出示的裡面（#38、#97、#105），都是手上有的；洩漏、呈現過的都真的存在。
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  if (!grows(ids(closingArgs(p)), ids(courtArgs(p)))) fail('結辯能用、庭上卻不能出示');
  if (!grows(ids(courtArgs(p)), ids(heldArgs(p)))) fail('庭上能出示手上沒有的論點');
  const all = ep.scenes.flatMap((x) =>
    x.type === 'desk' ? x.questions.map((q) => q.argument.id) : [],
  );
  if (!grows([...exposedArgs(p), ...presentedArgs(p)], all)) fail('洩漏或出示了不存在的論點');

  // 證據抽屜：手上每一張卡都列得出來，剛好一次。
  const shown = evidence(p).map((x) => x.id);
  if ([...shown].sort().join() !== [...p.cards].sort().join())
    fail(`抽屜和手上的卡對不上：${p.cards.filter((c) => !shown.includes(c))}`);
}

/**
 * 會玩的玩家此刻會做的事：亂按幾乎連不出發現、准不了聲請、拆不了證詞，
 * 後半場的規則就走不到。這裡照劇本的正解挑一件還沒做的；沒有就回傳 null，由隨機玩家接手。
 */
function skilled(p: Progress): (() => void) | null {
  const g = useEpisode.getState();
  const raw = sceneOf(p);
  if (raw?.type === 'desk') {
    const s = raw;
    const st = deskState(p, s);
    if (st.report.length || pendingTwist(s, st) || st.wrapped) return null;
    const held = heldCards(s, st, p.cards);
    const fact = s.docs.flatMap((d) => d.lines).find((l) => l.fact && !st.marked.includes(l.fact));
    if (fact) return () => g.mark(fact.fact!);
    const job = s.jobs.find((j) => canCommission(s, st, j.id, p.cards));
    if (job) return () => g.commission(job.id);
    const link = s.links.find(
      (l) => !st.found.includes(l.id) && l.cards.every((c) => held.includes(c)),
    );
    if (link && st.hours > 0)
      return () => {
        g.clearLink();
        link.cards.forEach((c) => g.toggleLinkCard(c));
        g.setLinkRelation(link.relation);
        g.connect();
      };
    const q = openQuestions(s, st, p.cards).find(
      (x) =>
        !st.confirmed.includes(x.id) &&
        x.answer.every((c) => held.includes(c) || st.found.includes(c)),
    );
    if (q && st.hours > 0)
      return () => {
        for (const c of st.attempts[q.id]?.cards ?? []) g.toggleCard(q.id, c);
        q.answer.forEach((c) => g.toggleCard(q.id, c));
        g.submit(q.id);
      };
    const m = s.motions.find(
      (x) =>
        st.motions[x.id]?.ruling !== 'granted' &&
        st.hours >= x.cost &&
        [...x.needs, ...x.support].every((c) => held.includes(c)),
    );
    if (m)
      return () => {
        g.pickBasis(m.id, m.basis);
        g.pickRequest(m.id, m.request);
        for (const c of st.motions[m.id]?.support ?? []) g.toggleSupport(m.id, c);
        m.support.forEach((c) => g.toggleSupport(m.id, c));
        g.fileMotion(m.id);
      };
  }
  if (raw?.type === 'trial') {
    const s = courtScene(p, raw);
    const st = trialState(p, s);
    if (st.stage === 'direct') {
      const right = s.witness.direct[st.i]?.objection;
      return st.window && right ? () => g.object(right) : null;
    }
    if (st.stage === 'cross')
      for (const c of s.witness.claims) {
        const a = courtArgs(p).find((x) => x.id === c.argument);
        const cs = st.claims[c.id];
        if (!a || cs.result !== 'none') continue;
        if (cs.lock === 'none') return () => g.lock(c.id, 'strong');
        if (!cs.setup) return () => g.setup(c.id);
        return () => g.confront(c.id, a.strength, a.tags as Tag[], a.id);
      }
  }
  return null;
}

const ENDS: Verdict[] = ['無罪', '有罪', '有責', '無責', '陪審團僵局'];

describe.each(['ep1', 'ep2'] as const)('整局走訪 %s', (id) => {
  beforeAll(() => void freeze(episodes[id]));
  afterEach(() => useEpisode.getState().toTitle());

  it(`抽樣：${GAMES} 局，每一步都守住不變量，而且規則不會就地改資料`, () => {
    for (let n = 0; n < GAMES; n++) {
      const r = rng(SEED + n);
      void useEpisode.getState().newGame(id);
      const eager = 0.05 + r() * 0.6;
      // 三種玩家輪流：亂按的、偶爾做對的、多半做對的。
      const skill = [0, 0.4, 0.9][n % 3];
      const trace: string[] = [];
      for (let i = 0; i < 60_000; i++) {
        const p = freeze(useEpisode.getState().progress);
        const s = sceneOf(p);
        if (!s) break;
        const { go, rest } = actions(p);
        const good = r() < skill ? skilled(p) : null;
        const pick: Act = good
          ? ['做對的事', good]
          : go && (!rest.length || r() < eager)
            ? go
            : rest[Math.floor(r() * rest.length)];
        trace.push(`${s.id}#${p.step} ${pick[0]}`);
        try {
          pick[1]();
          everyStep(p, useEpisode.getState().progress);
        } catch (e) {
          throw new Error(
            `種子 ${SEED + n}：${e instanceof Error ? e.message : e}\n  ${trace.slice(-8).join('\n  ')}`,
            { cause: e },
          );
        }
      }
      const end = useEpisode.getState().progress;
      expect(sceneOf(end), `種子 ${SEED + n} 沒走完`).toBeNull();
      // 每一局都有交代：判決，或提前收場，剛好一種。
      const c = branchContext(end);
      expect(Number(c.verdict !== null) + Number(c.outcome !== null)).toBe(1);
      if (c.verdict) expect(ENDS).toContain(c.verdict);
      // 接下一集：旗標和倫理紀錄全帶著走，其他歸零。
      const next = carryOver(end, 'ep2');
      expect(grows(end.flags, next.flags)).toBe(true);
      expect(next.ethics).toEqual(end.ethics);
      expect([next.scene, next.step, next.cards, next.scenes]).toEqual([0, 0, [], {}]);
    }
  }, 120_000);
});
