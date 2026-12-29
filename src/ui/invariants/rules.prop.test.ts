import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import { batesAt, PAGES, pagesOf, totalPages } from '../../engine/bates';
import { custodyRows, type Bag } from '../../engine/episode/custody';
import { newGameEpisodes } from '../../engine/game';
import { evictable } from '../../engine/sound';
import { check } from '../../engine/props/check';
import { install, money, reset, setLang, t, translate, useLang } from '../../i18n';
import { AnnounceQueue } from '../announce';
import { msOf, objectionBeat, plus, type Tok } from '../court/beat';
import { climbWeight, easeOf } from '../court/climb';
import { courtSlot } from '../court/courtSlot';
import { pen } from '../court/hand';
import { juryReacts } from '../court/juryInsert';
import { opensCourt } from '../court/opensCourt';
import { speakerCam } from '../court/speakerCam';
import { beatsOf, landingAt, type Tokens, type Verdict } from '../court/verdictBeats';
import { claimHand, handOrder, topHand, useHandStore } from '../hand';
import { ID } from '../jury/cast';
import { MAX_TYPE_MS, voTiming } from '../voTiming';
import { anyZh, ZH } from './corpus';

/** 介面邏輯裡沒有畫面的那一半：規則、時間表、編號。「證明」「抽樣」的意思和 src/engine/props 一樣。 */
const eps = Object.values(episodes);

describe('語言（#113、#125、#127、#142、#150、#389）', () => {
  afterAll(() => {
    reset();
    useLang.setState({ lang: 'zh' });
  });
  it('抽樣：連按語言鈕，不管英文表什麼時候載完，最後停在最後按的那一個', () => {
    const lang = fc.constantFrom('zh' as const, 'en' as const);
    return check(
      fc.property(fc.array(fc.tuple(lang, fc.boolean()), { minLength: 1 }), async (taps) => {
        reset();
        useLang.setState({ lang: 'zh' });
        const all: Promise<void>[] = [];
        for (const [l, wait] of taps) {
          const p = setLang(l);
          all.push(p);
          if (wait) await p;
        }
        await Promise.all(all);
        expect(useLang.getState().lang).toBe(taps[taps.length - 1][0]);
      }),
      100,
    );
  });
  it('抽樣：代入的值原樣出現在英文句子裡，不留大括號', () => {
    reset();
    install({ '由{who}詰問{n}位': '{who} examines {n} {n:witness|witnesses}' });
    useLang.setState({ lang: 'en' });
    return check(
      fc.property(fc.stringMatching(/^[A-Za-z$&. ]{1,20}$/), fc.nat(99), (who, n) => {
        expect(t('由{who}詰問{n}位', { who, n })).toBe(
          `${who} examines ${n} ${n === 1 ? 'witness' : 'witnesses'}`,
        );
      }),
    );
  });
  it('抽樣（#113、#125）：緊貼的樣板不吃別的句子；人名裡有「・」時，照最長的名字切開', () => {
    reset();
    install({
      '{verb}{name}': '{verb} {name}',
      '華特・班奈特': 'Walter Bennett',
      退休警察: 'Retired officer',
    });
    return check(
      fc.property(fc.oneof(anyZh, fc.constantFrom(...ZH)), (s) => {
        fc.pre(!s.includes('・'));
        expect(translate(s)).toBe(s);
        expect(translate('華特・班奈特・退休警察')).toBe('Walter Bennett · Retired officer');
      }),
    );
  });
  it('證明：遊戲裡的每一個金額，中文和英文寫的是同一個數字', () => {
    const amounts = new Set<number>();
    const walk = (n: unknown, k = ''): void => {
      if (typeof n === 'number' && /amount|cap|raise|low|high|damages/.test(k) && n >= 10_000)
        amounts.add(n);
      else if (n && typeof n === 'object') for (const [a, b] of Object.entries(n)) walk(b, a);
    };
    eps.forEach((e) => walk(e));
    expect(amounts.size).toBeGreaterThan(3);
    for (const n of amounts) {
      const en = money(n, 'en');
      const num = parseFloat(en.replace(/[$,]/g, ''));
      expect(Math.round(en.includes('million') ? num * 1e6 : num)).toBe(n);
      expect(Math.round(parseFloat(money(n, 'zh')) * 1e4)).toBe(n);
    }
  });
  it('抽樣：引擎算得出來的金額（以千元為單位），兩種語言也都不四捨五入', () =>
    check(
      fc.property(fc.integer({ min: 10, max: 99_999 }), (k) => {
        const n = k * 1000;
        const en = money(n, 'en');
        const num = parseFloat(en.replace(/[$,]/g, ''));
        expect(Math.round(en.includes('million') ? num * 1e6 : num)).toBe(n);
        expect(Math.round(parseFloat(money(n, 'zh')) * 1e4)).toBe(n);
      }),
    ));
});

describe('新遊戲的集數（#442）', () => {
  it('證明：第 1 集沒走到集尾、也沒有第 2 集的存檔，就不列第 2 集；第 1 集永遠列得出來', () => {
    const wins: Record<string, boolean>[] = [
      {},
      { ep1: true },
      { ep2: true },
      { ep1: true, ep2: true },
    ];
    for (const cleared of wins)
      for (const saved of [[], ['ep1'], ['ep2'], ['ep1', 'ep2']]) {
        const list = newGameEpisodes(cleared, saved);
        expect(list).toContain('ep1');
        if (!cleared.ep1 && !cleared.ep2 && !saved.includes('ep2')) expect(list).toEqual(['ep1']);
      }
  });
});

describe('本所頁碼（#244）', () => {
  it('證明：每一集的頁段首尾相接、不重疊，最後一頁等於「本集共製作 N 頁」', () => {
    for (const ep of eps) {
      let next = 1;
      ep.scenes.forEach((s, i) => {
        expect(pagesOf(ep, i)).toEqual({ first: next, count: PAGES[s.type] });
        next += PAGES[s.type];
      });
      expect(totalPages(ep)).toBe(next - 1);
    }
  });
  it('抽樣：不管第幾張紙，號碼都在這一場的頁段裡', () =>
    check(
      fc.property(fc.constantFrom(...eps), fc.nat(), fc.integer(), (ep, k, sheet) => {
        const at = k % ep.scenes.length;
        const page = Number(batesAt(ep, at, sheet).split('-')[2]);
        const { first, count } = pagesOf(ep, at);
        expect(page).toBeGreaterThanOrEqual(first);
        expect(page).toBeLessThan(first + count);
      }),
    ));
});

describe('證物保管鏈（#233）', () => {
  it('抽樣：發生過的一定排在前面，中間不會斷一手', () =>
    check(
      fc.property(
        fc.array(fc.constantFrom('a', 'b', 'c', null)),
        fc.subarray(['a', 'b', 'c']),
        (whens, flags) => {
          const bag = { custody: whens.map((f) => ({ when: f ? { flags: [f] } : undefined })) };
          const ctx = { flags, choices: {} } as unknown as Parameters<typeof custodyRows>[1];
          const rows = custodyRows(bag as unknown as Bag, ctx);
          expect(rows.length).toBe(whens.length);
          const first = rows.findIndex((r) => !r.done);
          if (first >= 0) expect(rows.slice(first).every((r) => !r.done)).toBe(true);
          expect(first).toBe(whens.findIndex((f) => f && !flags.includes(f)));
        },
      ),
    ));
});

describe('法庭鏡頭（#534、#542、#544、#550、#554、#531）', () => {
  it('證明：每一個說話的人 × 每一位證人都有機位；證人自己說話一定是證人席，法官一定是法官席', () => {
    const names = [...Object.keys(ID), '盧卡斯', '旁白', '沒聽過的人', undefined];
    for (const who of names)
      for (const w of Object.keys(ID)) {
        const cam = speakerCam(who, w);
        expect(['witness', 'bench', 'defense', 'prosecution', 'gallery', 'jury']).toContain(cam);
        if (who === w && ID[w] !== 'augustus') expect(cam).toBe('witness');
        if (who && ID[who] === 'augustus') expect(cam).toBe('bench');
      }
  });
  it('證明：每一場在法庭裡的戲都查得到時段；同一天的兩場不會都寫「開庭」', () => {
    for (const ep of eps) {
      const opened: string[] = [];
      ep.scenes.forEach((s, i) => {
        const inCourt = 'rig' in s && String(s.rig).startsWith('court-');
        if ((s.type === 'voirdire' || s.type === 'opening') && inCourt)
          expect(courtSlot(s.id), s.id).toBeTruthy();
        if (s.type !== 'trial' && s.type !== 'defense') return;
        expect(courtSlot(s.id), s.id).toBeTruthy();
        if (opensCourt(ep.scenes, i) && s.day) opened.push(s.day);
      });
      expect(new Set(opened).size).toBe(opened.length);
    }
  });
  it('抽樣：越過門檻的陪審員有兩位以上才插陪審席', () =>
    check(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 })), {
          maxLength: 12,
        }),
        fc.integer({ min: 1, max: 99 }),
        (js, cut) => {
          const now = Object.fromEntries(js.map(([, b], i) => [i, b]));
          const deltas = Object.fromEntries(js.map(([a, b], i) => [i, b - a]));
          const crossed = js.filter(([a, b]) => a >= cut !== b >= cut).length;
          expect(juryReacts(now, deltas, cut)).toBe(crossed >= 2);
        },
      ),
    ));
});

describe('節拍（#247、#249、#253、#281、#290）', () => {
  const ms = fc.integer({ min: 0, max: 5000 });
  it('抽樣：異議那一拍的每個時間點依序發生，權杖怎麼調都不會倒過來', () =>
    check(
      fc.property(
        fc.boolean(),
        fc.record({ objection: fc.nat(6), judge: fc.nat(12), rest: fc.nat(30) }),
        fc.func(ms),
        (ok, rows, read) => {
          const b = objectionBeat(ok, rows);
          const order = [b.bar, b.black, b.bench, b.stamp, b.judge];
          if (b.unbar) order.push(b.unbar);
          order.push(b.back, b.rest, b.end);
          const at = order.map((x) => msOf(x, (k: Tok) => read(k)));
          expect(at).toEqual([...at].sort((x, y) => x - y));
          expect(!!b.unbar).toBe(!ok);
          expect(plus(b.bar, {})).toEqual(b.bar);
        },
      ),
    ));
  it('抽樣：判決四拍依序發生；下一拍永遠等最後一筆寫完', () => {
    const tokens: fc.Arbitrary<Tokens> = fc.record({
      ...{ lead: ms, hand: ms, lift: ms, settle: ms, cutBlack: ms },
      ...{ redactOut: ms, redactIn: ms, turn: ms, lightMove: ms, frame: ms },
    });
    return check(
      fc.property(
        fc.constantFrom<Verdict>('無罪', '有罪', '陪審團僵局'),
        fc.array(fc.integer({ min: 1, max: 9 }), { maxLength: 6 }),
        tokens,
        (v, strokes, k) => {
          const p = pen();
          strokes.forEach((u) => p(u));
          const end = p.end();
          const b = beatsOf(v, end, k);
          const wrote = strokes.length
            ? k.lead + strokes.reduce((a, u) => a + u, 0) * k.hand + (strokes.length - 1) * k.lift
            : 0;
          const at = [wrote, b.black, b.record, b.pull, b.pullEnd, ...(b.recover ?? [])];
          at.push(...b.card, b.light, b.lightLanded, b.done);
          expect(at).toEqual([...at].sort((x, y) => x - y));
          expect(!!b.recover).toBe(v === '有罪');
        },
      ),
    );
  });
  it('證明：兩集三種判決的窗光落點都在法庭裡，而且三個都不同', () => {
    for (const ep of ['ep1', 'ep2']) {
      const xs = (['無罪', '有罪', '陪審團僵局'] as const).map((v) => landingAt(v, ep));
      expect(xs.every((x) => x > 0 && x < 1)).toBe(true);
      expect(new Set(xs).size).toBe(3);
    }
  });
  it('抽樣：影子往上爬只進不退，頭尾是全舊、全新', () =>
    check(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (m, a, b) => {
          const ease = easeOf('cubic-bezier(0.22, 0.61, 0.36, 1)');
          const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
          expect(climbWeight(m, lo)).toBeLessThanOrEqual(climbWeight(m, hi));
          expect(ease(lo)).toBeLessThanOrEqual(ease(hi) + 1e-4);
          expect(climbWeight(m, -0.03)).toBeCloseTo(0, 9);
          expect(climbWeight(m, 1.03)).toBeCloseTo(1, 9);
        },
      ),
    ));
  it('證明：每一句台詞的出字時間不倒退、不超過上限，停留在 1.8 到 7 秒', () => {
    for (const s of ZH) voOk(s);
  });
  it('抽樣：隨機句子的出字時間也一樣', () => check(fc.property(anyZh, voOk)));
});

function voOk(s: string) {
  const v = voTiming(s);
  expect(v.starts.length).toBe([...s.replace(/｜/g, '')].length);
  expect(v.starts.every((x, i) => i === 0 || x >= v.starts[i - 1])).toBe(true);
  expect(v.type).toBeLessThanOrEqual(MAX_TYPE_MS);
  expect(v.starts[v.starts.length - 1] ?? 0).toBeLessThanOrEqual(v.type);
  expect(v.hold).toBeGreaterThanOrEqual(1800);
  expect(v.hold).toBeLessThanOrEqual(7000);
}

describe('一次一個重點與報讀（#62、#246、#264、#390）', () => {
  it('抽樣：重點只給優先序最高、還在畫面上的那一個；全部收掉就沒有', () =>
    check(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom(...handOrder), fc.nat(20), fc.boolean())),
        (ops) => {
          useHandStore.setState({ claims: {} });
          const live: { h: (typeof handOrder)[number]; off: () => void }[] = [];
          for (const [h, k, on] of ops) {
            if (on || !live.length) live.push({ h, off: claimHand(h) });
            else {
              const [x] = live.splice(k % live.length, 1);
              x.off();
              x.off(); // 重複收掉不能多扣一次
            }
            const want = handOrder.find((o) => live.some((l) => l.h === o));
            expect(topHand(useHandStore.getState().claims)).toBe(want);
          }
          live.forEach((l) => l.off());
          expect(topHand(useHandStore.getState().claims)).toBeUndefined();
        },
      ),
    ));
  it('抽樣：畫外字幕在播的時候不插報讀；字幕收掉後，每個記號都報得到', () =>
    check(
      fc.property(
        fc.array(fc.constantFrom('mark', 'tick', 'voice', 'end'), { maxLength: 40 }),
        (ops) => {
          const said: string[] = [];
          let fire: (() => void) | null = null;
          const q = new AnnounceQueue((s) => said.push(s), {
            set: (fn) => ((fire = fn), 1),
            clear: () => (fire = null),
          });
          const tick = () => {
            const f = fire;
            fire = null;
            f?.();
          };
          let n = 0;
          let vo = false;
          for (const op of ops) {
            const before = said.length;
            if (op === 'mark') q.mark({ from: `m${n}`, text: `【${n++}】` } as never);
            if (op === 'tick') tick();
            if (op === 'voice') q.voice('……');
            if (op === 'end') q.voiceEnd();
            if (vo && (op === 'mark' || op === 'tick')) expect(said.length).toBe(before);
            if (op === 'voice') vo = true;
            if (op === 'end') vo = false;
          }
          tick();
          q.voiceEnd();
          for (let i = 0; i < n; i++)
            expect(said.filter((s) => s.includes(`【${i}】`)).length).toBe(1);
        },
      ),
    ));
  it('抽樣：正在播的音檔和短音效絕不釋放', () =>
    check(
      fc.property(fc.array(fc.constantFrom<string>('mus_a', 'amb_b', 'sfx_c')), (playing) => {
        for (const n of ['mus_a', 'amb_b', 'sfx_c'])
          expect(evictable(n, playing)).toBe(n !== 'sfx_c' && !playing.includes(n));
      }),
    ));
});
