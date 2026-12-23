import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import * as desk from '../episode/desk';
import * as discovery from '../episode/discovery';
import type { DeskScene } from '../episode/schema';
import { relations } from '../constants';
import { subsets } from './reach';
import { check } from './check';

/**
 * 調查桌的性質。桌面的狀態太多，走不完；所以單一步驟的規則（連線、聲請、開示）窮舉證明，
 * 跨很多步的（工時帳）用亂數操作序列抽樣。
 */
const desks = Object.entries(episodes).flatMap(([ep, e]) =>
  e.scenes
    .filter((s): s is DeskScene => s.type === 'desk')
    .map((s) => {
      const args = e.scenes.flatMap((x) =>
        x.type === 'desk' ? x.questions.map((q) => q.argument.id) : [],
      );
      return [
        `${ep}/${s.id}`,
        s,
        [...new Set([...s.cards.map((c) => c.id), ...args])] as string[],
      ] as const;
    }),
);
const pairs = (xs: readonly string[]) => xs.flatMap((a, i) => xs.slice(i + 1).map((b) => [a, b]));

describe('連線（推理第一步）', () => {
  it.each(desks)(
    '證明 %s（#12、#75、#368、#486）：每一組兩張卡 × 五種關係，成立與否、扣不扣工時、錯在哪都一致，而且和挑卡的先後無關',
    (_n, s, cards) => {
      const start = desk.startDesk(s);
      for (const [a, b] of pairs(cards))
        for (const relation of relations) {
          const put = (x: string, y: string) =>
            desk.connect(s, { ...start, link: { cards: [x, y], relation } }, cards);
          const st = put(a, b);
          const back = put(b, a);
          const why = `${a}＋${b}（${relation}）`;
          if (
            JSON.stringify([st.found, st.hours, st.linkMiss, st.linkNote, st.badTried]) !==
            JSON.stringify([back.found, back.hours, back.linkMiss, back.linkNote, back.badTried])
          )
            throw new Error(`${why}：挑卡的先後改變了結果`);
          const fit = s.links.filter((l) => desk.fits(l.cards, l.accept, [a, b]));
          const hit = fit.some((l) => l.relation === relation || l.also?.includes(relation));
          if (st.found.length !== (hit ? 1 : 0)) throw new Error(`${why}：成立與否不對`);
          if (st.hours !== s.hours - (hit ? 0 : 1)) throw new Error(`${why}：工時不對`);
          if (st.linkMiss !== (hit ? null : fit.length ? 'relation' : 'cards'))
            throw new Error(`${why}：說錯了錯在哪（${st.linkMiss}）`);
          // 連錯過的同一組再按一次，什麼都不會發生（不再扣工時）。
          if (!hit) {
            const again = { ...st, link: { cards: [b, a], relation } };
            if (desk.canConnect(again) || desk.connect(s, again, cards) !== again)
              throw new Error(`${why}：同一組連錯兩次又扣了一次`);
          }
        }
    },
  );

  it.each(desks)('證明 %s：同一組卡和關係最多對到一條發現，不會看劇本順序決定', (_n, s, cards) => {
    for (const p of pairs(cards))
      for (const r of relations) {
        const hit = s.links.filter(
          (l) => (l.relation === r || l.also?.includes(r)) && desk.fits(l.cards, l.accept, p),
        );
        if (hit.length > 1) throw new Error(`${p.join('＋')}（${r}）：${hit.map((l) => l.id)}`);
      }
  });

  it('抽樣：fits 就是「存在一對一的配法」，和順序無關', async () => {
    const card = fc.constantFrom<string>('a', 'b', 'c', 'd', 'e');
    const permute = (xs: string[]): string[][] =>
      xs.length
        ? xs.flatMap((x, i) => permute(xs.filter((_, j) => j !== i)).map((r) => [x, ...r]))
        : [[]];
    await check(
      fc.property(
        fc.uniqueArray(card, { minLength: 1, maxLength: 3 }),
        fc.dictionary(card, fc.array(card, { maxLength: 3 })),
        fc.array(card, { maxLength: 4 }),
        (answer, accept, picked) => {
          const want =
            picked.length === answer.length &&
            new Set(picked).size === picked.length &&
            permute(picked).some((p) =>
              p.every((c, i) => c === answer[i] || (accept[answer[i]] ?? []).includes(c)),
            );
          expect(desk.fits(answer, accept, picked)).toBe(want);
        },
      ),
      2000,
    );
  });
});

describe('工時', () => {
  it.each(desks)('證明 %s：不會卡在「還有工時、卻什麼都不能做」', (_n, s) => {
    // 進場就拿得到、不花工時的卡片（卷宗附的、標記得到的、一開始就在收件匣的）。
    const free = new Set([
      ...s.cards.filter((c) => c.held).map((c) => c.id),
      ...s.docs.flatMap((d) => d.lines.flatMap((l) => l.fact ?? [])),
      ...s.mail.filter((m) => m.afterHours === 0).flatMap((m) => m.gives),
    ]);
    // 連錯一組扣 1 工時、同一組不能重複。只要連錯的組合比工時多，剩下的工時一定花得完，
    // 花完就能往下走（desk.done）。
    let wrong = 0;
    for (const p of pairs([...free]))
      for (const r of relations)
        if (
          !s.links.some(
            (l) => (l.relation === r || l.also?.includes(r)) && desk.fits(l.cards, l.accept, p),
          )
        )
          wrong++;
    expect(wrong).toBeGreaterThanOrEqual(s.hours);
  });

  /** 一步操作：數字對應到這張桌子上的第幾個東西。 */
  type Op = [kind: number, a: number, b: number, c: number];
  const act = (s: DeskScene, st: desk.DeskState, cards: string[], [k, a, b, c]: Op) => {
    const at = <T>(xs: readonly T[], i: number): T | undefined => xs[i % Math.max(1, xs.length)];
    const held = desk.heldCards(s, st, []);
    const q = at(s.questions, a);
    const m = at(s.motions, a);
    switch (k % 8) {
      case 0:
        return desk.mark(s, st, at(cards, a)!);
      case 1:
        return s.jobs.length ? desk.commission(s, st, at(s.jobs, a)!.id) : st;
      case 2: {
        const [x, y] = [at(held, a), at(held, b)];
        if (!x || !y || x === y) return st;
        return desk.connect(s, { ...st, link: { cards: [x, y], relation: at(relations, c)! } });
      }
      case 3:
        return q ? desk.toggleCard(s, st, q.id, at([...st.found, ...held], b) ?? '') : st;
      case 4:
        return q ? desk.submit(s, st, q.id) : st;
      case 5:
        return m ? desk.toggleSupport(s, st, m.id, at(held, b) ?? '') : st;
      case 6:
        return m
          ? desk.pickRequest(desk.pickBasis(st, m.id, at(m.bases, b)!), m.id, at(m.requests, c)!)
          : st;
      default:
        return m ? desk.file(s, st, m.id) : st;
    }
  };
  const ops = fc.array(fc.tuple(fc.nat(7), fc.nat(60), fc.nat(60), fc.nat(60)), { maxLength: 150 });

  it.each(desks)(
    '抽樣 %s（#350、#358）：工時守恆、不為負；發現、確認、卡片只增不減；錯的組合只扣一次',
    async (_n, s, cards) => {
      await check(
        fc.property(ops, (list) => {
          let st = desk.startDesk(s);
          for (const op of list) {
            const next = act(s, st, cards, op as Op);
            expect(next.hours).toBeGreaterThanOrEqual(0);
            expect(next.hours + next.spent).toBe(s.hours);
            for (const f of ['found', 'confirmed', 'marked', 'jobs', 'mail', 'flags'] as const) {
              expect(next[f].slice(0, st[f].length)).toEqual(st[f]);
              expect(new Set(next[f]).size).toBe(next[f].length);
            }
            const after = desk.heldCards(s, next);
            expect(desk.heldCards(s, st).every((c) => after.includes(c))).toBe(true);
            // 每一筆花費都有出處：連錯、提交、委託、聲請。
            expect(new Set(next.badTried).size).toBe(next.badLinks);
            for (const t of Object.values(next.tried ?? {})) {
              const keys = t.map((x) => [...x].sort().join());
              expect(new Set(keys).size).toBe(keys.length);
            }
            expect(next.submissions).toBe(next.confirmed.length + next.wrong);
            for (const [qid, a] of Object.entries(next.attempts))
              expect(a.cards.length).toBeLessThanOrEqual(
                s.questions.find((x) => x.id === qid)!.answer.length,
              );
            st = next;
          }
        }),
        60,
      );
    },
    60_000,
  );

  it('抽樣（#60、#172）：挑卡：再點一次取消；滿了換掉最早挑的那張，永遠留下最後點的', async () => {
    const card = fc.constantFrom('a', 'b', 'c', 'd');
    const s = desks[0][1];
    await check(
      fc.property(fc.array(card, { maxLength: 12 }), (clicks) => {
        let model: string[] = [];
        let st = desk.startDesk(s);
        for (const c of clicks) {
          st = desk.toggleLinkCard(st, c);
          model = model.includes(c) ? model.filter((x) => x !== c) : [...model, c].slice(-2);
          expect(st.link.cards).toEqual(model);
        }
      }),
    );
  });
});

const motions = desks.flatMap(([n, s, cards]) =>
  s.motions.map((m) => [`${n}/${m.id}`, s, m, cards] as const),
);

describe('聲請', () => {
  it.each(motions)(
    '證明 %s（#36、#599）：三樣全對才准；駁回說的是第一個錯的地方；工時照扣；准了就不能再送',
    (_n, s, m, cards) => {
      // 一次給齊所有卡片，只看「填什麼、得到什麼」。
      const size = m.support.length;
      const right = [...m.support, ...Object.values(m.accept).flat()];
      const some = [...new Set([...right, ...m.lures, ...cards.slice(0, 2)])];
      const picks = subsets(some).filter((x) => x.length === size);
      for (const basis of m.bases)
        for (const request of m.requests)
          for (const support of picks) {
            const st: desk.DeskState = {
              ...desk.startDesk(s),
              motions: { [m.id]: { basis, request, support, ruling: null, twist: null } },
            };
            const x = desk.file(s, st, m.id, cards);
            const a = x.motions[m.id];
            const want =
              basis !== m.basis
                ? 'basis'
                : request !== m.request
                  ? 'request'
                  : desk.fits(m.support, m.accept, support)
                    ? undefined
                    : 'support';
            if (a.fault !== want || a.ruling !== (want ? 'denied' : 'granted'))
              throw new Error(`${basis}／${request}／${support}：${a.ruling} ${a.fault}`);
            if (x.hours !== s.hours - m.cost) throw new Error('工時沒照扣');
            if (x.flags.includes('motion-denied') !== !!want) throw new Error('駁回的旗標不對');
            if (desk.canFile(s, x, m.id, cards) !== (!!want && x.hours >= m.cost))
              throw new Error('重送的條件不對');
          }
    },
  );

  it.each(motions)('證明 %s：准了之後，狀紙上的依據、請求、證物都不能再改', (_n, s, m) => {
    const st: desk.DeskState = {
      ...desk.startDesk(s),
      motions: {
        [m.id]: {
          basis: m.basis,
          request: m.request,
          support: m.support,
          ruling: 'granted',
          twist: null,
        },
      },
    };
    for (const b of m.bases) expect(desk.pickBasis(st, m.id, b).motions).toEqual(st.motions);
    for (const r of m.requests) expect(desk.pickRequest(st, m.id, r).motions).toEqual(st.motions);
    for (const c of m.lures) expect(desk.toggleSupport(s, st, m.id, c).motions).toEqual(st.motions);
  });

  it.each(motions)(
    '抽樣 %s（#101、#179）：證物格列得出手上每一張正解，只列手上有的，順序照證據欄',
    async (_n, s, m, cards) => {
      const answers = [...m.support, ...Object.values(m.accept).flat()];
      await check(
        fc.property(fc.subarray([...cards]), fc.subarray([...cards]), (held, placed) => {
          const st: desk.DeskState = {
            ...desk.startDesk(s),
            motions: {
              [m.id]: { basis: null, request: null, support: placed, ruling: null, twist: null },
            },
          };
          const pool = desk.supportPool(s, st, m.id, held);
          expect(pool).toEqual(held.filter((x) => pool.includes(x)));
          for (const a of answers) if (held.includes(a)) expect(pool).toContain(a);
          for (const c of placed) if (held.includes(c)) expect(pool).toContain(c);
        }),
      );
    },
  );
});

describe('開示與收工', () => {
  it.each(desks)(
    '證明 %s（#384）：看得到的請求沒全部回應，工時用完也走不了；回應完一定走得了；回應送出就不能改',
    (_n, s, cards) => {
      const responses = ['produce', 'privilege', 'overbroad'] as const;
      const walk = (st: desk.DeskState, carried: string[]) => {
        const open = discovery.openRequests(s, st, carried);
        const left = open.filter((r) => !discovery.answered(st)[r.id]);
        expect(desk.done(s, st, carried)).toBe(left.length === 0);
        expect(desk.canWrap(s, { ...st, confirmed: [s.goal] }, carried)).toBe(left.length === 0);
        for (const r of open)
          for (const x of responses) {
            const next = discovery.respond(s, st, r.id, x, carried);
            if (discovery.answered(st)[r.id]) expect(next).toBe(st);
            else {
              expect(next.hours).toBe(st.hours);
              walk(next, carried);
            }
          }
      };
      // 會影響請求出不出現的卡片，有沒有都試。
      const keys = [...new Set(s.discovery.flatMap((r) => r.unlock))];
      const starts = keys.length ? subsets(keys) : [[], [...cards]];
      if (s.discovery.length <= 4)
        for (const has of starts)
          walk({ ...desk.startDesk(s), hours: 0, spent: s.hours, found: has }, has);
    },
  );

  it.each(desks)('證明 %s：對方聲請撤銷、玩家還沒決定時，不能進下一幕', (_n, s) => {
    for (const m of s.motions.filter((x) => x.twist)) {
      const st: desk.DeskState = {
        ...desk.startDesk(s),
        hours: 0,
        confirmed: [s.goal],
        motions: {
          [m.id]: {
            basis: m.basis,
            request: m.request,
            support: m.support,
            ruling: 'granted',
            twist: null,
          },
        },
      };
      expect(desk.pendingTwist(s, st)?.id).toBe(m.id);
      expect(desk.done(s, st)).toBe(false);
    }
  });
});

describe('時間線', () => {
  const timed = desks.flatMap(([, s]) => s.cards.filter((c) => c.time));
  it('證明（現有卡片）：每張有時間的卡都寫了週幾，同一張桌子的時間落在同一週內', () => {
    for (const c of timed) {
      expect(c.date, c.id).toMatch(/^週[一二三四五六日]$/);
      expect(c.time, c.id).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
    }
  });

  it('抽樣：照先後排就是對的，任何兩張不同時刻的卡對調就是錯的，不在牌庫的卡不影響', async () => {
    const day = '一二三四五六日';
    await check(
      fc.property(
        fc.array(fc.tuple(fc.nat(6), fc.nat(23), fc.nat(59)), { minLength: 1, maxLength: 8 }),
        fc.nat(),
        fc.nat(),
        (raw, x, y) => {
          const two = (n: number) => String(n).padStart(2, '0');
          const cards = [...raw]
            .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
            .map(([d, h, m], i) => ({
              id: `c${i}`,
              date: `週${day[d]}`,
              time: `${two(h)}:${two(m)}`,
            }));
          const order = cards.map((c) => c.id);
          expect(desk.inOrder(cards, order)).toBe(true);
          expect(desk.inOrder(cards, ['沒有這張', ...order])).toBe(true);
          const [i, j] = [x % order.length, y % order.length];
          const swap = [...order];
          [swap[i], swap[j]] = [swap[j], swap[i]];
          const same = cards[i].date + cards[i].time === cards[j].date + cards[j].time;
          expect(desk.inOrder(cards, swap)).toBe(same);
        },
      ),
    );
  });
});
