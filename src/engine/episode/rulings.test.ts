import { describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import { courtScene, prepBudget, prepCost, useEpisode, type Mode } from '../game';
import type { Progress } from '../save';
import * as depo from './deposition';
import * as desk from './desk';
import type { DefenseScene, DepositionScene, DeskScene, DialogueScene, TrialScene } from './schema';
import * as trial from './trial';
import { validateEpisode } from './validate';

const ep = episodes.ep1;
const scene = <T>(id: string) => ep.scenes.find((s) => s.id === id) as T;
const kowalski = scene<TrialScene>('court-kowalski');
const at = (id: string, over: Partial<Progress> = {}): Progress => ({
  episode: 'ep1',
  scene: ep.scenes.findIndex((s) => s.id === id),
  step: 0,
  choices: {},
  cards: [],
  flags: [],
  ethics: [],
  scenes: {},
  ...over,
});

describe('異議的裁定', () => {
  /** 問到指定那一題、異議窗開著。 */
  const asked = (s: TrialScene, id: string) => {
    let st = trial.startTrial(s);
    while (s.witness.direct[st.i].id !== id) st = trial.letPass(s, trial.nextQuestion(s, st));
    return trial.nextQuestion(s, st);
  };
  const ruling = (st: trial.TrialState) => st.log.filter((l) => l.who === trial.JUDGE).at(-1)!.text;

  it('喊錯理由：法官說的是那個理由為什麼不適用，耐心 −1', () => {
    const st = trial.object(kowalski, asked(kowalski, 'd2'), '推測');
    expect(ruling(st)).toBe(trial.OVERRULED['推測']);
    expect(st.patience).toBe(kowalski.patience - 1);
  });

  it('題目寫了專用的駁回台詞就用那一句：被告自己的話不是傳聞', () => {
    const st = trial.object(kowalski, asked(kowalski, 'd6'), '傳聞');
    expect(ruling(st)).toContain('被告自己說過的話');
  });

  it('同時也算誘導的題目，喊誘導也成立，不扣耐心，法官講的是誘導', () => {
    const st = trial.object(kowalski, asked(kowalski, 'd3'), '誘導');
    expect(st.struck).toBe(1);
    expect(st.patience).toBe(kowalski.patience);
    expect(ruling(st)).toContain('不要把答案放進問題裡');
  });
});

describe('對質要對題', () => {
  it('論點和證詞無關：檢方異議、耐心 −1，那項證詞還能再打', () => {
    const c = kowalski.witness.claims[0];
    let st = trial.toCross(kowalski, trial.startTrial(kowalski));
    st = trial.setup(kowalski, trial.lock(kowalski, st, c.id, 'strong'), c.id);
    const off = trial.confront(kowalski, st, c.id, 10, ['邏輯'], { id: 'arg-i' });
    expect(off.patience).toBe(st.patience - 1);
    expect(off.claims[c.id].result).toBe('none');
    expect(off.jury).toEqual(st.jury);
    const on = trial.confront(kowalski, off, c.id, 8, ['邏輯'], { id: c.argument });
    expect(on.claims[c.id].result).toBe('impeached');
  });

  it('對質時筆錄先記辯方出示了什麼，成立、閃開、不對題都記，剛好一次（#587）', () => {
    for (const ep of Object.values(episodes))
      for (const s of ep.scenes) {
        if (s.type !== 'trial') continue;
        for (const c of s.witness.claims) {
          let st = trial.toCross(s, trial.startTrial(s));
          st = trial.setup(s, trial.lock(s, st, c.id, 'strong'), c.id);
          for (const id of [c.argument, ...c.near, 'arg-none']) {
            const out = trial.confront(s, st, c.id, 10, ['邏輯'], { id, name: '論點 X' });
            const fresh = out.log.slice(-((out.said ?? 0) - (st.said ?? 0)));
            expect(fresh[0], `${c.id} × ${id}`).toEqual({
              who: '旁白',
              text: trial.presented('論點 X'),
            });
            expect(fresh.length).toBeGreaterThan(1);
            expect(fresh.filter((l) => l.text === fresh[0].text)).toHaveLength(1);
          }
        }
      }
  });

  it('論點有關但釘不死（near，#584）：證人閃開，不罰耐心、不動陪審團，那項證詞還能再打', () => {
    for (const ep of Object.values(episodes))
      for (const s of ep.scenes) {
        if (s.type !== 'trial') continue;
        for (const c of s.witness.claims)
          for (const id of c.near) {
            let st = trial.toCross(s, trial.startTrial(s));
            st = trial.setup(s, trial.lock(s, st, c.id, 'strong'), c.id);
            const near = trial.confront(s, st, c.id, 10, ['邏輯'], { id });
            expect(near.patience, `${c.id} × ${id}`).toBe(st.patience);
            expect(near.jury).toEqual(st.jury);
            expect(near.claims[c.id].result).toBe('none');
            expect(near.log.at(-1)).toMatchObject({
              who: s.witness.name,
              text: c.dodge[id] ?? trial.NEAR_MISS,
            });
          }
      }
    // 「檢查了所有證據」：手錶、死者的電腦、附件三也都是警方沒查的東西。
    expect(kowalski.witness.claims[0].near).toEqual(
      expect.arrayContaining(['arg-b', 'arg-c', 'arg-d']),
    );
    // 他得說得出這些為什麼打不中，不能只說「那是另一件事」（#770）。
    const c = kowalski.witness.claims[0];
    expect(Object.keys(c.dodge).sort()).toEqual([...c.near].sort());
  });

  it('出示過但沒成的，記下試過（#701）；沒出示就沒有', () => {
    const c = kowalski.witness.claims[0];
    const cross = trial.toCross(kowalski, trial.startTrial(kowalski));
    const ready = trial.setup(kowalski, trial.lock(kowalski, cross, c.id, 'strong'), c.id);
    expect(ready.claims[c.id].tried).toBeUndefined();
    for (const [st, id] of [
      [cross, c.argument], // 沒鋪陳就出示
      [ready, 'arg-i'], // 不對題
      [ready, c.near[0]], // 有關但釘不死
    ] as const) {
      const next = trial.confront(kowalski, st, c.id, 10, ['邏輯'], { id });
      expect(next.claims[c.id]).toMatchObject({ result: 'none', tried: true });
    }
  });

  it('沒查出能拆這句的論點：鋪陳之後證人反問一句，不點名缺哪個論點（#704）', () => {
    for (const ep of Object.values(episodes)) {
      const desk = ep.scenes.find((s) => s.type === 'desk')!;
      // 過關疑問的論點一定有，不必寫。
      const sure = desk.questions.find((q) => q.id === desk.goal)!.argument.id;
      for (const s of ep.scenes) {
        if (s.type !== 'trial') continue;
        for (const c of s.witness.claims) {
          if (c.argument === sure) continue;
          expect(c.unready, c.id).toBeTruthy();
          expect(c.unready).not.toMatch(/論點|對質|證據板/);
          const st = trial.toCross(s, trial.startTrial(s));
          expect(trial.setup(s, st, c.id, []).log.at(-1)).toEqual({
            who: s.witness.name,
            text: c.unready,
          });
          expect(trial.setup(s, st, c.id, [c.argument]).log.at(-1)?.text).toBe(c.setup.a);
        }
      }
    }
  });
});

describe('預審的答案帶到開庭（#563）', () => {
  const claims = (flags: string[], scenes: Progress['scenes'] = {}) =>
    courtScene(at('court-kowalski', { flags, scenes }), kowalski).witness.claims;

  it('問了哪一題，開庭就多出那一題的筆錄；沒問到的不出現', () => {
    expect(claims([]).map((c) => c.id)).toEqual(['c-checked']);
    expect(claims([])[0].prior).toBeUndefined();
    expect(claims(['prelim-message'])[0].prior?.boost).toBe(1.5);
    expect(claims(['prelim-watch']).map((c) => c.id)).toEqual(['c-checked', 'c-watch']);
    expect(claims(['prelim-access']).map((c) => c.id)).toEqual(['c-checked', 'c-access']);
  });

  it('引用筆錄一定鎖得死', () => {
    const s = courtScene(at('court-kowalski', { flags: ['prelim-message'] }), kowalski);
    const st = trial.lock(s, trial.toCross(s, trial.startTrial(s)), 'c-checked', 'weak');
    expect(st.claims['c-checked'].lock).toBe('strong');
    expect(st.log.at(-2)!.text).toContain('唸筆錄');
  });

  it('改版前已經開庭的存檔：不會冒出存檔裡沒有的證詞', () => {
    const old = trial.startTrial({
      ...kowalski,
      witness: { ...kowalski.witness, claims: [kowalski.witness.claims[0]] },
    });
    expect(claims(['prelim-watch'], { 'court-kowalski': old }).map((c) => c.id)).toEqual([
      'c-checked',
    ]);
  });

  it('引用的筆錄逐字等於預審時他的回答', () => {
    const choose = scene<DialogueScene>('prelim').steps.find((x) => x.do === 'choose')!;
    const answers = Object.fromEntries(
      choose.options.map((o) => [o.flags[0], o.then.find((l) => l.who === '柯瓦斯基')!.text]),
    );
    for (const c of kowalski.witness.claims) {
      const flag = (c.prior?.when ?? c.when)?.flags?.[0];
      expect(c.prior!.q, c.id).toContain(`「${answers[flag!]}」`);
    }
  });
});

describe('準備證人的工時（#565）', () => {
  const brooks = scene<DefenseScene>('defense-brooks-ep1');
  const priya = scene<DefenseScene>('defense-priya');
  const all = { cards: ['heart-rate', 'ride-receipt'], flags: ['ethan-testifies'] };
  const play = (p: Progress) => useEpisode.setState({ mode: 'play' as Mode, progress: p });
  const now = () => useEpisode.getState().progress;

  it('不準備不花工時；準備了就從共用的工時扣，後面還有誰要上場看得到', () => {
    play(at('defense-brooks-ep1', all));
    expect(prepBudget(now(), brooks)).toEqual({
      total: 4,
      left: 4,
      later: [
        { name: '普莉亞・奈爾', hours: 2 },
        { name: '奧瑪・哈桑', hours: 1 },
        { name: '伊森・蕭', hours: 3 },
      ],
    });
    expect(prepCost(now(), brooks, brooks.prep.options[0])).toBe(0);
    useEpisode.getState().prepareWitness('prep-none');
    expect(prepBudget(now(), brooks)!.left).toBe(4);
    play(at('defense-brooks-ep1', all));
    useEpisode.getState().prepareWitness('prep-honest');
    expect(prepBudget(now(), brooks)!.left).toBe(2);
  });

  it('工時不夠就選不了，不準備還是可以上場；每個人都準備一定不夠', () => {
    const spent = { stage: 'done', prep: 'prep-honest' };
    const ethan = scene<DefenseScene>('defense-ethan');
    play(at('defense-ethan', { ...all, scenes: { 'defense-brooks-ep1': spent } }));
    useEpisode.getState().prepareWitness('ethan-honest');
    expect(now().scenes['defense-ethan']).toBeUndefined();
    useEpisode.getState().prepareWitness('ethan-none');
    expect(now().scenes['defense-ethan']).toMatchObject({ prep: 'ethan-none' });
    const hours = [brooks, priya, scene<DefenseScene>('defense-omar'), ethan].map(
      (s) => s.prep.hours,
    );
    expect(hours.slice(0, 3).reduce((a, b) => a + b, 0)).toBeGreaterThan(ep.prepHours!);
  });

  it('第二集只有一位證人，不計工時', () => {
    const s = episodes.ep2.scenes.find((x) => x.type === 'defense') as DefenseScene;
    expect(prepBudget({ ...at('defense-brooks-ep1'), episode: 'ep2' }, s)).toBeNull();
  });

  it('驗證器：計工時的集數，每位證人都要有不花工時的選項', () => {
    const e = structuredClone(ep);
    const s = e.scenes.find((x) => x.id === 'defense-omar') as DefenseScene;
    for (const o of s.prep.options) o.skip = false;
    expect(validateEpisode(e).some((x) => x.includes('工時用完就會卡住'))).toBe(true);
  });
});

describe('當場的回饋', () => {
  it('錄取問到底牌，對方律師當場有反應；不痛不癢的題目沒有', () => {
    const s = scene<DepositionScene>('depo-rachel');
    const st = depo.ask(s, depo.startDeposition(s), 'd-watch');
    expect(st.log.at(-1)!.text).toBe(depo.TIPPED);
    expect(depo.ask(s, st, 'd-after').log.at(-1)!.text).not.toBe(depo.TIPPED);
  });

  it('換一題疑問：連線台的卡、關係和連錯的說明都清空，發現和工時不動', () => {
    const s = scene<DeskScene>('investigate');
    let st = desk.toggleLinkCard(desk.startDesk(s), 'autopsy');
    st = desk.setLinkRelation(desk.toggleLinkCard(st, 'indictment'), '支持');
    st = desk.toggleLinkCard(desk.connect(s, st), 'autopsy');
    const next = desk.clearLink(st);
    expect(next.link).toEqual({ cards: [], relation: null });
    expect(next.linkNote).toBeNull();
    expect([next.hours, next.found]).toEqual([st.hours, st.found]);
    expect(desk.clearLink(next)).toBe(next);
  });
});
