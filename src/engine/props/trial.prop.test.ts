import { describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import * as defense from '../episode/defense';
import type { DefenseScene, TrialScene } from '../episode/schema';
import * as trial from '../episode/trial';
import type { Jury, JuryRules } from '../jury';
import type { Tag } from '../schema';
import { reach, stuck, type Edge } from './reach';

/**
 * 庭審與辯方證人的證明。庭審的狀態拿掉心證與筆錄文字後是有限的：
 * 流程（能問什麼、耐心、鎖定、對質結果、怎麼結束）不讀心證，也不讀筆錄內容，
 * 「心證不影響流程」本身在走訪時逐步對照（同一步換成 0 與 100 相間的陪審團再做一次）。
 */
const all = Object.entries(episodes);
const trials = all.flatMap(([ep, e]) =>
  e.scenes
    .filter((s): s is TrialScene => s.type === 'trial')
    .flatMap((s) => {
      // 條件式的證詞：全部都在、和都不在（條件不符）兩種極端；預審筆錄有、沒有也各走一次。
      const w = s.witness;
      const lean = w.claims.filter((c) => !c.when).map((c) => ({ ...c, prior: undefined }));
      const cut = lean.length !== w.claims.length || w.claims.some((c) => c.prior);
      return [
        [`${ep}/${s.id}`, s] as const,
        ...(cut
          ? [
              [
                `${ep}/${s.id}（沒有預審那幾項）`,
                { ...s, witness: { ...w, claims: lean } },
              ] as const,
            ]
          : []),
      ];
    }),
);
const REASONS: trial.Objection[] = [...trial.OBJECTIONS, '違反裁定'];

const key = (st: trial.TrialState) =>
  [
    st.stage,
    // 主詰問結束後，沒有規則再讀「問到第幾題」。
    st.stage === 'direct' ? st.i : '-',
    st.window,
    st.patience,
    ...Object.values(st.claims).map((c) => `${c.lock[0]}${c.setup ? 1 : 0}${c.result[0]}`),
    [...new Set(st.asked)].sort().join(','),
    st.rebuked,
    st.pleaded,
    st.stricken,
    (st.redirect ?? []).length > 0,
  ].join('|');

const flat = (s: TrialScene, v: number): Jury => Object.fromEntries(s.jurors.map((j) => [j.id, v]));

/** 對質時會走到不同分支的出示方式。 */
function shows(s: TrialScene, c: TrialScene['witness']['claims'][number]) {
  const wrong = '不相干的論點';
  const ids = [...new Set([c.argument, ...c.near.slice(0, 1), wrong])];
  return ids.flatMap((id) =>
    // 理論只在出示緘默權那個論點時才有差。
    (s.fifth?.argument === id ? [s.fifth.theory ?? null, '別的理論'] : [null]).flatMap((theory) =>
      (id === c.argument ? [0, 1, 2] : [0]).map((leak) => ({
        id,
        theory,
        exposed: leak > 0,
        cards: leak === 1 && c.counter ? [c.counter.needs] : [],
      })),
    ),
  );
}

function steps(s: TrialScene, st: trial.TrialState): Edge<trial.TrialState>[] {
  if (st.stage === 'done') return [];
  if (st.stage === 'direct')
    return st.window
      ? [
          { label: '不異議', to: trial.letPass(s, st) },
          ...REASONS.map((r) => ({ label: `異議 ${r}`, to: trial.object(s, st, r) })),
        ]
      : [
          { label: '下一題', to: trial.nextQuestion(s, st) },
          { label: '換交互詰問', to: trial.toCross(s, st) },
        ];
  return [
    ...s.witness.claims.flatMap((c) => [
      { label: `強鎖 ${c.id}`, to: trial.lock(s, st, c.id, 'strong') },
      { label: `弱鎖 ${c.id}`, to: trial.lock(s, st, c.id, 'weak') },
      { label: `鋪陳 ${c.id}`, to: trial.setup(s, st, c.id) },
      ...shows(s, c).map((a) => ({
        label: `對質 ${c.id} ${a.id}${a.exposed ? '（洩漏過）' : ''}`,
        to: trial.confront(s, st, c.id, 20, ['邏輯'], a),
      })),
    ]),
    ...s.witness.irrelevant.map((_q, i) => ({ label: `糾纏 ${i}`, to: trial.badger(s, st, i) })),
    { label: '詰問完畢', to: trial.finish(st) },
  ];
}

describe('庭審', () => {
  it.each(trials)(
    '證明 %s：流程不變量在每一個走得到的狀態都成立，而且一定結束得了',
    (_n, s) => {
      const lean = (st: trial.TrialState): trial.TrialState => ({
        ...st,
        // 只留最後一句：異議成立會把它畫掉，其他規則不讀筆錄。心證固定，因為流程不讀它（下面對照）。
        log: st.log.slice(-1),
        said: 1,
        jury: flat(s, 50),
        directEnd: undefined,
      });
      // 開庭時的耐心可能因為審前的代價變少，最低 1。
      const starts = Array.from({ length: s.patience }, (_, i) => ({
        ...trial.startTrial(s),
        patience: i + 1,
      }));
      const g = reach(
        starts,
        (st) => steps(s, lean(st)),
        key,
        (st, edges) => {
          const fail = (why: string) => {
            throw new Error(why);
          };
          const claims = Object.values(st.claims);
          if (st.patience < 0 || st.patience > s.patience) fail(`耐心 ${st.patience}`);
          if ((st.patience === 0) !== st.rebuked) fail('耐心歸零和斥責對不上');
          // #386、#393：斥責後異議窗要關上，詰問已經結束。
          if (st.rebuked && (st.stage !== 'done' || st.window)) fail('斥責後還能操作');
          if (st.window && st.stage !== 'direct') fail('主詰問以外開著異議窗');
          if (st.window && !s.witness.direct[st.i]) fail('異議窗開著卻沒有題目');
          if (st.impeachments !== claims.filter((c) => c.result === 'impeached').length)
            fail('彈劾次數和證詞狀態對不上');
          for (const c of claims)
            if (c.result !== 'none' && (c.lock === 'none' || !c.setup))
              fail('沒鎖定或沒鋪陳就有結果');
          for (const c of claims)
            if (c.result === 'impeached' && c.lock !== 'strong') fail('弱鎖卻彈劾成功');
          if (st.pleaded && st.stricken) fail('撤訴和刪除證詞同時成立');
          if ((st.pleaded || st.stricken) && st.stage !== 'done') fail('援引緘默權後詰問還在繼續');
          // #151：再主詰問要在詰問結束時問完，不能留著。
          if (st.stage === 'done' && st.redirect?.length) fail('結束了，再主詰問還沒問');
          for (const { label, to } of edges) {
            if (st.patience - to.patience > 1 || to.patience > st.patience)
              fail(`${label}：耐心 ${st.patience} → ${to.patience}`);
            for (const [id, c] of Object.entries(st.claims)) {
              const n = to.claims[id];
              if (c.lock !== 'none' && n.lock !== c.lock) fail(`${label}：鎖定被改掉`);
              if (c.setup && !n.setup) fail(`${label}：鋪陳不見了`);
              if (c.result !== 'none' && n.result !== c.result) fail(`${label}：對質結果被改掉`);
            }
          }
          // 心證不影響流程：同一個狀態換成極端的陪審團，每一步走到的地方一樣。
          const extreme = Object.fromEntries(s.jurors.map((j, i) => [j.id, i % 2 ? 100 : 0]));
          steps(s, { ...lean(st), jury: extreme }).forEach((e, i) => {
            if (key(e.to) !== key(edges[i].to)) fail(`${e.label}：流程跟著心證變了`);
          });
          // 結束就是結束：任何操作都不再改變狀態。
          if (st.stage === 'done') {
            const again = [
              trial.nextQuestion(s, st),
              trial.letPass(s, st),
              trial.toCross(s, st),
              ...REASONS.map((r) => trial.object(s, st, r)),
              ...s.witness.irrelevant.map((_q, i) => trial.badger(s, st, i)),
              ...s.witness.claims.flatMap((c) => [
                trial.lock(s, st, c.id, 'strong'),
                trial.setup(s, st, c.id),
                trial.confront(s, st, c.id, 20, ['邏輯'], { id: c.argument }),
              ]),
            ];
            if (again.some((x) => x !== st)) fail('詰問結束後還改得了狀態');
          }
        },
      );
      expect(stuck(g, key, (st) => st.stage === 'done')).toEqual([]);
    },
    60_000,
  );

  it.each(trials)(
    '證明 %s（#570、#584）：對的論點不罰，有關的不罰，不相干的扣一點，證詞都還能再試',
    (_n, s) => {
      const base = trial.toCross(s, trial.startTrial(s));
      for (const c of s.witness.claims) {
        const ready = trial.setup(s, trial.lock(s, base, c.id, 'strong'), c.id);
        const show = (id: string) => trial.confront(s, ready, c.id, 20, ['邏輯'], { id });
        expect(show(c.argument).patience).toBe(ready.patience);
        expect(show(c.argument).claims[c.id].result).toBe('impeached');
        for (const n of c.near) {
          expect(show(n).patience, `${c.id} 出示 ${n}`).toBe(ready.patience);
          expect(show(n).claims[c.id].result).toBe('none');
        }
        expect(show('不相干').patience).toBe(ready.patience - 1);
        expect(show('不相干').claims[c.id].result).toBe('none');
      }
    },
  );

  it.each(trials)(
    '證明 %s：每一題異議，喊對了證詞不進心證，喊錯或放過一定不會幫到辯方',
    (_n, s) => {
      // 101 位陪審員各站一個心證值，一次涵蓋 0–100。
      const crowd = everyone(s.jurors.map((j) => j.leans));
      const t = { ...s, jurors: crowd.jurors } as TrialScene;
      s.witness.direct.forEach((q, i) => {
        const st: trial.TrialState = { ...trial.startTrial(t), i, window: true, jury: crowd.jury };
        const right = [q.objection, ...q.also].filter(Boolean);
        for (const r of REASONS) {
          const x = trial.object(t, st, r);
          if (right.includes(r)) {
            expect(x.jury).toEqual(st.jury);
            expect(x.patience).toBe(st.patience);
            expect(x.struck).toBe(st.struck + 1);
          } else {
            expect(x.patience).toBe(st.patience - 1);
            if (q.impact >= 0)
              for (const id of Object.keys(st.jury))
                if (x.jury[id] < st.jury[id]) throw new Error(`${q.q} 喊錯反而幫到辯方`);
          }
        }
      });
    },
  );
});

/** 每一種取向組合 × 每一個心證值各一位陪審員：對「每位陪審員各自計算」的規則，這就是全部的情況。 */
function everyone(kinds: Tag[][]): { jurors: JuryRules['jurors']; jury: Jury } {
  const uniq = [...new Map(kinds.map((k) => [k.join(), k])).values()];
  const jurors = uniq.flatMap((leans, k) =>
    Array.from({ length: 101 }, (_, v) => ({
      id: `k${k}v${v}`,
      label: `k${k}v${v}`,
      leans,
      start: 50,
      foreperson: k === 0 && v === 0,
    })),
  );
  return {
    jurors,
    jury: Object.fromEntries(jurors.map((j) => [j.id, Number(j.id.split('v')[1])])),
  };
}

const witnesses = all.flatMap(([ep, e]) =>
  e.scenes
    .filter((s): s is DefenseScene => s.type === 'defense')
    .map((s) => [`${ep}/${s.id}`, s, e] as const),
);

describe('辯方證人', () => {
  it.each(witnesses)(
    '證明 %s：問的題數不超過上限；反詰問不會幫到辯方；教過又問了教過的措辭才露餡',
    (_n, s) => {
      const { jurors, jury } = everyone([['邏輯'], ['情感'], ['邏輯', '情感'], ['程序', '權威']]);
      const rules: JuryRules = { jurors, threshold: 70 };
      const held = s.questions.flatMap((q) => q.needs ?? []);
      for (const o of s.prep.options) {
        const start = defense.prepare(s, defense.startDefense(jury), o.id);
        const walk = (st: defense.DefenseState) => {
          expect(st.asked.length).toBeLessThanOrEqual(s.asks);
          const end = defense.finish(s, st, rules);
          const rehearsed = st.asked.some((id) => s.questions.find((q) => q.id === id)?.rehearsed);
          expect(end.leaked).toBe(!!o.coached && rehearsed);
          for (const id of Object.keys(end.jury)) {
            const v = end.jury[id];
            if (!Number.isInteger(v) || v < 0 || v > 100) throw new Error(`心證 ${v}`);
            if (v < st.jury[id]) throw new Error('反詰問反而幫到辯方');
          }
          expect(defense.finish(s, end, rules)).toBe(end);
          for (const q of s.questions) {
            const next = defense.ask(s, st, rules, q.id, held);
            if (next !== st) walk(next);
          }
        };
        walk(start);
      }
    },
  );

  it.each(all)('證明 %s（#565）：準備工時怎麼分配都不透支，每位證人永遠有得選', (_ep, e) => {
    if (e.prepHours === undefined) return;
    const scenes = e.scenes.filter((s): s is DefenseScene => s.type === 'defense');
    // 哪幾位會上場看前面的選擇：每一種名單、每一種選法都走。
    const walk = (i: number, left: number) => {
      if (left < 0) throw new Error('工時透支');
      if (i === scenes.length) return;
      walk(i + 1, left);
      const s = scenes[i];
      const cost = (o: DefenseScene['prep']['options'][number]) => (o.skip ? 0 : s.prep.hours);
      const open = s.prep.options.filter((o) => !o.when && cost(o) <= left);
      if (!open.length) throw new Error(`${s.id} 剩 ${left} 工時時沒有東西可選`);
      for (const o of open) walk(i + 1, left - cost(o));
    };
    walk(0, e.prepHours);
  });
});
