import { describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import { useEpisode } from '../game';
import { deliberate, type JuryRules } from '../jury';
import * as defense from './defense';
import * as desk from './desk';
import type { DefenseScene, DeskScene } from './schema';

const scene = <T>(id: string) => episodes.ep1.scenes.find((s) => s.id === id) as T;
const investigate = scene<DeskScene>('investigate');

const link = (st: desk.DeskState, cards: string[], relation = '支持', held: string[] = []) => {
  let next = desk.releaseLink(st);
  for (const c of cards) next = desk.toggleLinkCard(next, c);
  next = desk.setLinkRelation(next, relation as never);
  return desk.connect(investigate, next, held);
};

describe('連錯要說得出差在哪（第二道關卡 95829a6）', () => {
  const st = desk.startDesk(investigate);
  // 用劇本裡真的發現來驗：l-called 要 watch-notice 和 ride-receipt。
  const [a, b] = investigate.links.find((l) => l.id === 'l-called')!.cards;
  const idle = investigate.cards.find(
    (c) =>
      !investigate.links.some((l) =>
        [...l.cards, ...Object.values(l.accept).flat()].includes(c.id),
      ),
  )!.id;

  it('另一半還沒到手', () => {
    expect(link(st, [a, idle]).linkNote).toBe(desk.CARDS_MISS.missing);
  });
  it('另一半就在手上，只是配錯；前一幕帶來的卡也算在手上', () => {
    expect(link(st, [a, idle], '支持', [b]).linkNote).toBe(desk.CARDS_MISS.half);
  });
  it('那條已經連成了，就不再說它有用', () => {
    const done = { ...st, found: investigate.links.map((l) => l.id) };
    expect(link(done, [a, idle], '支持', [b]).linkNote).toBe(desk.CARDS_MISS.none);
  });
  it('便條上不寫出任何卡名', () => {
    for (const note of [...Object.values(desk.CARDS_MISS), ...Object.values(desk.RELATION_MISS)]) {
      expect(note).toMatch(/白花了 1 工時。$/);
      for (const c of investigate.cards) expect(note).not.toContain(c.name);
    }
  });
});

describe('聲請被駁，法官說出缺的是哪一項', () => {
  const m = investigate.motions.find((x) => x.id === 'm-chat')!;
  const file = (basis: string, request: string, support: string[]) => {
    const st = desk.startDesk(investigate);
    return desk.file(
      investigate,
      { ...st, motions: { [m.id]: { basis, request, support, ruling: null, twist: null } } },
      m.id,
      [...m.needs, ...support],
    );
  };
  const judge = (st: desk.DeskState) => st.report.find((l) => l.who === '旁白')!.text;
  const wrongBasis = m.bases.find((x) => x !== m.basis)!;
  const wrongRequest = m.requests.find((x) => x !== m.request)!;

  it('依據、請求、證物，照順序只說第一項', () => {
    expect(judge(file(wrongBasis, wrongRequest, m.lures.slice(0, m.support.length)))).toBe(
      desk.DENIED.basis,
    );
    expect(judge(file(m.basis, wrongRequest, m.support))).toBe(desk.DENIED.request);
    const st = file(m.basis, m.request, m.lures.slice(0, m.support.length));
    expect(st.motions[m.id].fault).toBe('support');
    expect(st.report).toBe(m.denied);
  });
  it('三樣都對就准，不留下錯在哪', () => {
    const st = file(m.basis, m.request, m.support);
    expect(st.motions[m.id]).toMatchObject({ ruling: 'granted', fault: undefined });
  });
});

describe('時間線', () => {
  const cards = [
    { id: 'fri', date: '週五', time: '23:14' },
    { id: 'fri2', date: '週五', time: '23:14' },
    { id: 'sun', date: '週日', time: '14:05' },
  ];
  it('先看哪一天再看時刻；同一刻的誰先都行', () => {
    expect(desk.inOrder(cards, ['fri', 'fri2', 'sun'])).toBe(true);
    expect(desk.inOrder(cards, ['fri2', 'fri', 'sun'])).toBe(true);
    expect(desk.inOrder(cards, ['sun', 'fri', 'fri2'])).toBe(false);
  });
  it('有時間的卡照發生的先後列出來，同一刻維持原來的順序（Issue 736）', () => {
    const list = [
      { id: 'late', date: '週五', time: '23:26' },
      { id: 'sun', date: '週日', time: '14:20' },
      { id: 'a', date: '週五', time: '22:34' },
      { id: 'early', date: '週五', time: '19:02' },
      { id: 'b', date: '週五', time: '22:34' },
    ];
    expect(desk.byTime(list).map((c) => c.id)).toEqual(['early', 'a', 'b', 'late', 'sun']);
  });
  it('第二幕排好的，第三幕接著用；手上沒有的卡不帶', () => {
    const i = episodes.ep1.scenes.findIndex((s) => s.id === 'pretrial');
    const before = { ...desk.startDesk(investigate), timeline: ['sophie-home', 'access-partial'] };
    useEpisode.setState({
      progress: {
        episode: 'ep1',
        scene: i,
        step: 0,
        choices: {},
        cards: ['access-partial'],
        flags: [],
        scenes: { investigate: before },
      },
    } as never);
    useEpisode.getState().toggleTimeline('no-warning');
    const st = useEpisode.getState().progress.scenes.pretrial as desk.DeskState;
    expect(st.timeline).toEqual(['access-partial', 'no-warning']);
  });
});

describe('辯方證人', () => {
  const rules = { jurors: [], threshold: 70 } as unknown as JuryRules;
  it('準備完才傳喚，傳喚寫在筆錄第一行', () => {
    for (const s of episodes.ep1.scenes.filter((x): x is DefenseScene => x.type === 'defense')) {
      expect(s.intro.map((l) => l.text).join('')).not.toContain('辯方傳喚');
      const st = defense.prepare(s, defense.startDefense({}), s.prep.options[0].id);
      expect(st.log[0].text).toContain('辯方傳喚');
    }
  });
  it('沒問過心率那一題，結尾就不縮小時間窗', () => {
    const s = scene<DefenseScene>('defense-brooks-ep1');
    const st = defense.prepare(s, defense.startDefense({}), s.prep.options[0].id);
    expect(defense.outro(s, defense.finish(s, st, rules)).some((l) => l.mark)).toBe(false);
    expect(defense.outro(s, { ...st, asked: ['bq-hr'] }).some((l) => l.mark)).toBe(true);
  });
});

it('陪審長先主張，才輪到他被說服', () => {
  const rules: JuryRules = {
    threshold: 70,
    jurors: [0, 1, 2, 3].map((i) => ({
      id: `j${i}`,
      label: `陪審員${i}`,
      start: 50,
      foreperson: i === 0,
    })),
  } as unknown as JuryRules;
  const [first] = deliberate(rules, { j0: 71, j1: 40, j2: 40, j3: 40 });
  expect(first.moves[0]).toContain('主張有罪');
  expect(first.moves[1]).toContain('陪審員0被多數說服');
});
