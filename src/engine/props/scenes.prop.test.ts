import { describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import * as closing from '../episode/closing';
import * as depo from '../episode/deposition';
import * as interview from '../episode/interview';
import * as nego from '../episode/negotiation';
import * as theory from '../episode/theory';
import * as vd from '../episode/voirdire';
import type {
  ClosingScene,
  DepositionScene,
  Episode,
  InterviewScene,
  NegotiationScene,
  OpeningScene,
  Scene,
  TheoryScene,
  VoirDireScene,
} from '../episode/schema';
import { reach, stuck, subsets, type Edge } from './reach';

/**
 * 小場景的證明：這些場景的狀態有限，把真正的引擎函式從起點走到走不出新狀態為止，
 * 每一個走得到的狀態都檢查。結論只對現在這兩集的劇本成立；劇本改了，CI 會重新證明一次。
 */
const all = Object.entries(episodes) as [string, Episode][];
const of = <T extends Scene['type']>(type: T) =>
  all.flatMap(([ep, e]) =>
    e.scenes
      .filter((s): s is Extract<Scene, { type: T }> => s.type === type)
      .map((s) => [`${ep}/${s.id}`, s, e] as const),
  );
const argsOf = (e: Episode) =>
  e.scenes.flatMap((s) => (s.type === 'desk' ? s.questions.map((q) => q.argument) : []));
const uniq = <T>(xs: T[]) => [...new Set(xs)];
const sorted = (xs: readonly string[] = []) => [...xs].sort().join(',');

describe('訪談', () => {
  const rows = of('interview') as (readonly [string, InterviewScene, Episode])[];
  it.each(rows)('證明 %s：戒心不出界、安撫不超支、不會卡在問不完', (_n, s) => {
    const needs = uniq([...s.topics.flatMap((t) => t.needs), ...s.press.map((p) => p.needs)]);
    // 手上原本有哪些卡都試（同一張卡也可能是這場問出來的）。
    for (const held of subsets(needs)) {
      const next = (st: interview.InterviewState): Edge<interview.InterviewState>[] =>
        interview.canFinish(s, st) && st.over
          ? []
          : [
              ...interview
                .openTopics(s, st, held)
                .map((t) => ({ label: `問 ${t.id}`, to: interview.ask(s, st, t.id) })),
              ...s.press.map((p) => ({
                label: `壓 ${p.id}`,
                to: interview.press(s, st, p.id, held),
              })),
              { label: '安撫', to: interview.calm(s, st) },
            ];
      // 丟掉 log：只給畫面看，沒有規則讀它。
      const key = (st: interview.InterviewState) =>
        [st.guard, st.calms, sorted(st.asked), sorted(st.pressed), sorted(st.gained), st.over].join(
          '|',
        );
      const g = reach([interview.startInterview(s)], next, key, (st) => {
        expect(st.guard).toBeGreaterThanOrEqual(0);
        expect(st.guard).toBeLessThanOrEqual(s.meter.max);
        expect(st.over).toBe(st.guard >= s.meter.max);
        expect(st.calms).toBeGreaterThanOrEqual(0);
        expect(new Set(st.asked).size).toBe(st.asked.length);
        // #105：玩家選的問題本身要在筆錄裡。
        for (const id of st.asked) {
          const label = s.topics.find((t) => t.id === id)!.label;
          expect(st.log.some((l) => l.text === label)).toBe(true);
        }
      });
      expect(stuck(g, key, (st) => interview.canFinish(s, st))).toEqual([]);
    }
  });
});

describe('證詞錄取', () => {
  const rows = of('deposition') as (readonly [string, DepositionScene, Episode])[];
  const ours = rows.filter(([, s]) => s.side !== 'theirs');
  const theirs = rows.filter(([, s]) => s.side === 'theirs');

  it.each(ours)(
    '證明 %s：額度守恆，定錨、卡片、洩底只看問了哪幾題，跟順序無關',
    (_n, s) => {
      const qs = s.topics.flatMap((t) => t.questions);
      const key = (st: depo.DepoState) => sorted(st.asked);
      // key 只有「問了哪幾題」。check 證明其餘欄位真的由它決定，走訪才沒有漏掉狀態。
      const fields = (x: Pick<depo.DepoState, 'anchored' | 'gained' | 'exposed'>) =>
        [x.anchored, x.gained, x.exposed].map(sorted).join('|');
      const want = new Map<string, string>();
      const wanted = (x: depo.DepoState) => {
        const k = key(x);
        if (!want.has(k)) {
          const asked = qs.filter((q) => x.asked.includes(q.id));
          want.set(
            k,
            fields({
              anchored: uniq(asked.flatMap((q) => q.anchors ?? [])),
              gained: uniq(asked.flatMap((q) => q.gives)),
              exposed: uniq(asked.flatMap((q) => q.tips)),
            }),
          );
        }
        return want.get(k);
      };
      reach(
        [depo.startDeposition(s)],
        (st) =>
          st.over
            ? []
            : qs
                .filter((q) => depo.canAsk(st, q.id))
                .map((q) => ({ label: q.id, to: depo.ask(s, { ...st, log: [] }, q.id) })),
        key,
        (st, edges) => {
          if (st.left + st.asked.length !== s.budget) throw new Error('額度不守恆');
          if (st.over !== (st.left === 0)) throw new Error('額度用完和結束對不上');
          for (const { to } of edges)
            if (fields(to) !== wanted(to)) throw new Error(`問的順序改變了結果：${to.asked}`);
        },
      );
    },
    60_000,
  );

  it.each(theirs)('證明 %s：每題剛好答一次就結束；錯的異議才記帳；擋不住的才漏', (_n, s) => {
    const reasons = [null, ...depo.DEPO_OBJECTIONS];
    // 這種錄取是一直線：第 i 題的結果只加到各欄位上，所以每題 × 每種理由各看一步就涵蓋所有走法。
    let st = depo.startDeposition(s);
    s.script.forEach((q, i) => {
      expect(st.i).toBe(i);
      for (const r of reasons) {
        const x = depo.defend(s, st, r);
        const right = r !== null && r === q.objection;
        expect(x.i).toBe(i + 1);
        expect(x.asked.at(-1)).toBe(q.id);
        expect(x.over).toBe(i + 1 === s.script.length);
        expect(x.wrong! - st.wrong!).toBe(r !== null && !right ? 1 : 0);
        expect(x.slipped!.includes(q.id)).toBe(!!q.objection && !right);
        // 特權擋對了，證人沒有回答：不會多定錨，也不會多給卡片。
        if (right && r === '特權') {
          expect(x.anchored).toEqual(st.anchored);
          expect(x.gained).toEqual(st.gained);
        }
      }
      st = depo.defend(s, st, null);
    });
    expect(depo.done(st)).toBe(true);
    for (const r of reasons) expect(depo.defend(s, st, r)).toBe(st);
  });
});

describe('談判', () => {
  const rows = of('negotiation') as (readonly [string, NegotiationScene, Episode])[];
  /** 前面的選擇會改起始信心與信任：每一種 effects 組合都從那個起點走一遍。 */
  const starts = (s: NegotiationScene, e: Episode) => {
    const fx = e.effects.filter((x) => x.confidence || x.trust);
    return subsets(fx).map((on) =>
      nego.startNegotiation({
        ...s,
        confidence: Math.max(
          0,
          Math.min(100, s.confidence + on.reduce((n, x) => n + x.confidence, 0)),
        ),
        client: {
          ...s.client,
          trust: Math.max(0, Math.min(5, s.client.trust + on.reduce((n, x) => n + x.trust, 0))),
        },
      }),
    );
  };
  const key = (st: nego.NegoState) =>
    [
      st.confidence,
      st.rounds,
      st.credit,
      sorted(st.played),
      sorted(st.bluffed),
      st.trust,
      st.outcome,
      st.dealId,
      st.cap,
      st.calls,
      st.termsOk,
    ].join('|');
  const walk = (
    s: NegotiationScene,
    e: Episode,
    check: (st: nego.NegoState, edges: Edge<nego.NegoState>[]) => void,
  ) => {
    const args = argsOf(e).filter((a) => !a.motionOnly);
    // 同樣強度的論點對談判沒有差別，但「亮過的不能再亮」要分得出來，所以照實列。
    return reach(
      starts(s, e),
      (prev) => {
        if (prev.outcome) return [];
        // 筆錄只給畫面看，沒有規則讀它：清掉省記憶體。
        const st = { ...prev, log: [] };
        return [
          ...args.map((a) => ({
            label: `亮 ${a.id}`,
            to: nego.reveal(s, st, a.id, a.strength, a.name),
          })),
          // 手上有沒有證據撐腰，兩種都走。
          ...s.bluffs.flatMap((b) => [
            { label: `虛張 ${b.id}（有證據）`, to: nego.bluff(s, st, b.id, b.needs) },
            ...(b.needs.length
              ? [{ label: `虛張 ${b.id}（沒證據）`, to: nego.bluff(s, st, b.id, []) }]
              : []),
          ]),
          { label: '請示', to: nego.call(s, st) },
          { label: '勸接受', to: nego.advise(s, st, true) },
          { label: '勸撐住', to: nego.advise(s, st, false) },
          { label: '離席', to: nego.walk(s, st) },
        ];
      },
      key,
      check,
    );
  };
  const ladder = (s: NegotiationScene) => [...s.offers].sort((a, b) => b.min - a.min);

  it.each(rows)(
    '證明 %s：信心只降不升、條件只會變好、回合不透支、永遠離得了席',
    (_n, s, e) => {
      const g = walk(s, e, (st, edges) => {
        expect(st.rounds).toBeGreaterThanOrEqual(0);
        expect(st.confidence).toBeGreaterThanOrEqual(0);
        expect(st.trust).toBeGreaterThanOrEqual(0);
        // #187：每一通電話都有寫好的回應。
        expect(st.calls ?? 0).toBeLessThanOrEqual(s.authority?.calls.length ?? 0);
        const at = (x: nego.NegoState) => ladder(s).indexOf(nego.offerOf(s, x));
        for (const { to } of edges) {
          expect(to.confidence).toBeLessThanOrEqual(st.confidence);
          expect(at(to)).toBeGreaterThanOrEqual(at(st));
          expect(to.rounds === st.rounds || to.rounds === st.rounds - 1).toBe(true);
        }
        // #97：回合用完不算結束，最後談到的條件還接受得了（授權範圍內的話）。
        if (!st.outcome && nego.authorized(s, st))
          expect(nego.advise(s, st, true).outcome).toBe('deal');
        if (!st.outcome) expect(nego.walk(s, st).outcome).toBe('walk');
      });
      expect(stuck(g, key, nego.done)).toEqual([]);
    },
    60_000,
  );

  it.each(rows)(
    '證明 %s（#84）：成交的條件一定在委託人授權的範圍內',
    (_n, s, e) => {
      walk(s, e, (st) => {
        if (st.outcome !== 'deal') return;
        const o = s.offers.find((x) => x.id === st.dealId)!;
        expect(nego.authorized(s, st, o), `成交 ${o.label}，授權上限 ${st.cap}`).toBe(true);
      });
    },
    60_000,
  );

  it.each(rows)(
    '證明 %s（#98）：每一種條件都開得出來',
    (_n, s, e) => {
      const seen = new Set<string>();
      walk(s, e, (st) => void seen.add(nego.offerOf(s, st).id));
      expect(sorted([...seen])).toBe(sorted(s.offers.map((o) => o.id)));
    },
    60_000,
  );
});

describe('遴選陪審團', () => {
  const rows = of('voirdire') as (readonly [string, VoirDireScene, Episode])[];
  it.each(rows)(
    '證明 %s（#51）：怎麼迴避都坐得滿，入席名單沒有被剔除的人',
    (_n, s) => {
      const causes = s.candidates.filter((c) => c.cause).map((c) => c.id);
      // 提問只會「多開放」有因迴避，不會少掉任何操作；問得完所有有偏見的人（下一行），
      // 所以直接從「他們都問過了」出發，走到的剔除組合只多不少。
      expect(causes.length).toBeLessThanOrEqual(s.questions);
      const start = { ...vd.startVoirDire(s), asked: causes, left: s.questions - causes.length };
      // 只看剔除了誰：提問次數、駁回紀錄不影響候選席。
      const key = (st: vd.VoirDireState) =>
        [sorted(st.struck), sorted(st.theirs), sorted(st.excused)].join('|');
      let seatings = 0;
      reach(
        [start],
        (st) => [
          ...s.candidates
            .filter((c) => vd.canStrike(s, st, c.id))
            .map((c) => ({ label: `無因 ${c.id}`, to: vd.strike(s, st, c.id) })),
          ...causes
            .filter((id) => vd.canChallenge(st, id))
            .map((id) => ({ label: `有因 ${id}`, to: vd.challenge(s, st, id) })),
        ],
        key,
        (st) => {
          const left = vd.pool(s, st).length;
          const gone = [...st.struck, ...st.theirs, ...st.excused];
          if (new Set(gone).size !== gone.length) throw new Error(`同一人被剔除兩次：${gone}`);
          if (left + gone.length !== s.candidates.length) throw new Error('人數不守恆');
          if (!vd.canSeat(s, st)) throw new Error(`坐不滿：只剩 ${left} 位`);
          if (st.struck.length > s.peremptories || st.theirs.length > s.peremptories)
            throw new Error('無因迴避超過次數');
          const done = vd.seat(s, st);
          const seated = done.seated!;
          if (seated.length !== s.seats || new Set(seated).size !== s.seats)
            throw new Error(`入席 ${seated.length} 位`);
          const out = [...gone, ...(done.theirCause ?? [])];
          if (seated.some((id) => out.includes(id))) throw new Error('被剔除的人入席了');
          const chiefs = vd.panel(s, done).filter((j) => j.foreperson);
          if (chiefs.length !== 1) throw new Error(`陪審長 ${chiefs.length} 位`);
          seatings++;
        },
      );
      expect(seatings).toBeGreaterThan(1);
    },
    60_000,
  );

  it.each(rows)('證明 %s（#386）：沒有新的提問，同一個人的有因迴避只會被記一次', (_n, s) => {
    for (const c of s.candidates) {
      const once = vd.challenge(s, vd.startVoirDire(s), c.id);
      expect(once.wrong).toBe(1);
      expect(vd.challenge(s, once, c.id)).toBe(once);
      // 問過之後可以再聲請一次；還是沒有根據就再記一筆，之後不能再聲請。
      const again = vd.challenge(s, vd.ask(s, once, c.id), c.id);
      expect(again.wrong).toBe(c.cause ? 1 : 2);
      expect(vd.challenge(s, again, c.id)).toBe(again);
    }
  });
});

describe('案件理論、開場、結辯', () => {
  it.each(of('theory') as (readonly [string, TheoryScene, Episode])[])(
    '證明 %s：手上不管有哪些論點，剛好有一條路走得下去（選理論，或一個都選不了才能跳過）',
    (_n, s) => {
      for (const held of subsets(uniq(s.theories.flatMap((t) => t.needs)))) {
        const st = theory.startTheory();
        const picks = s.theories.filter((t) => theory.choose(s, st, t.id, held).chosen === t.id);
        const skipped = theory.skip(s, st, held).skipped;
        expect(picks.length > 0).toBe(!skipped);
        for (const t of picks) {
          const done = theory.choose(s, st, t.id, held);
          for (const o of s.theories) expect(theory.choose(s, done, o.id, held)).toBe(done);
          expect(theory.skip(s, done, held)).toBe(done);
        }
      }
    },
  );

  it.each(of('opening') as (readonly [string, OpeningScene, Episode])[])(
    '證明 %s：承諾不超過上限、不重複、都屬於選定的理論；開場後不能再改',
    (_n, s, e) => {
      const ts = e.scenes.filter((x): x is TheoryScene => x.type === 'theory');
      for (const t of [null, ...ts.flatMap((x) => x.theories)]) {
        const ids = ts.flatMap((x) => x.theories.flatMap((y) => y.promises.map((p) => p.id)));
        reach(
          [theory.startOpening()],
          (st) => [
            ...ids.map((id) => ({
              label: id,
              to: theory.togglePromise(
                s,
                t,
                st,
                id,
                argsOf(e).map((a) => a.id),
              ),
            })),
            { label: '開場', to: theory.deliver(st) },
          ],
          (st) => `${st.promises.join(',')}|${st.delivered}`,
          (st, edges) => {
            expect(st.promises.length).toBeLessThanOrEqual(s.picks);
            expect(new Set(st.promises).size).toBe(st.promises.length);
            for (const id of st.promises) expect(t?.promises.some((p) => p.id === id)).toBe(true);
            if (st.delivered) for (const x of edges) expect(x.to).toBe(st);
          },
        );
      }
    },
  );

  it.each(of('closing') as (readonly [string, ClosingScene, Episode])[])(
    '證明 %s（#7、#36、#39）：手上有幾個論點都結得了辯，挑的不超過上限',
    (_n, s, e) => {
      const ids = argsOf(e)
        .filter((a) => !a.motionOnly)
        .map((a) => a.id);
      // 能不能交出結辯只看「有幾個論點可挑」，跟是哪幾個無關，所以每種數量各走一次。
      for (let n = 0; n <= ids.length; n++) {
        const mine = ids.slice(0, n);
        const g = reach(
          [closing.startClosing({})],
          (st) => [
            ...mine.map((id) => ({ label: id, to: closing.togglePick(s, st, id) })),
            ...s.tones.map((t) => ({ label: t.id, to: closing.setTone(s, st, t.id) })),
          ],
          (st) => `${sorted(st.picked)}|${st.tone}`,
          (st) => {
            if (st.picked.length > s.picks) throw new Error('挑超過上限');
            if (new Set(st.picked).size !== st.picked.length) throw new Error('同一個論點挑兩次');
          },
        );
        const key = (st: closing.ClosingState) => `${sorted(st.picked)}|${st.tone}`;
        expect(stuck(g, key, (st) => closing.canDeliver(s, st, n))).toEqual([]);
      }
    },
  );
});
