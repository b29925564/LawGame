import { describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import { lineFor, type BranchContext } from './branch';
import type { ClosingScene, DialogueScene } from './schema';

// 台詞不能和玩家走到的路線矛盾（v105 第一次玩）。
const ctx = (over: Partial<BranchContext>): BranchContext => ({
  verdict: null,
  outcome: null,
  deal: null,
  theory: null,
  flags: [],
  ethics: [],
  cards: [],
  presented: [],
  ...over,
});
const scenes = episodes.ep1.scenes;

describe('第一集台詞跟著路線走', () => {
  it('伊森作證過，法官就不說「有權不作證」', () => {
    const close = scenes.find((s) => s.type === 'closing') as ClosingScene;
    const judge = close.intro.find((l) => l.who === '法官')!;
    expect(lineFor(judge, ctx({ flags: ['ethan-silent'] })).text).toContain('有權不作證');
    const after = lineFor(judge, ctx({ flags: ['ethan-testifies'] })).text;
    expect(after).toContain('被告選擇作證');
    expect(after).not.toContain('有權不作證');
  });

  const hale = (id: string, c: BranchContext) => {
    const s = scenes.find((x) => x.id === id) as DialogueScene;
    const l = s.steps.find((x) => x.do === 'say' && x.who === '馬庫斯・海爾')!;
    return lineFor(l as { text: string }, c).text;
  };
  it.each([
    ['無罪', {}, /^無罪。/],
    ['有罪', {}, /^有罪。/],
    ['陪審團僵局', {}, /下個月再打一次/],
    ['陪審團僵局', { presented: ['arg-a', 'arg-b'] }, /檢方自己收手/],
  ] as const)('%s：海爾講的是這個結果', (verdict, over, text) => {
    const c = ctx({
      verdict,
      ...over,
      presented: [...('presented' in over ? over.presented : [])],
    });
    expect(hale('epilogue-review', c)).toMatch(text);
    expect(hale('epilogue-review-withdrew', c)).toMatch(text);
  });
  it('撤回過傳票，認罪和撤告也各說各的', () => {
    expect(hale('epilogue-review-withdrew', ctx({ outcome: 'deal' }))).toContain('認罪協商');
    expect(hale('epilogue-review-withdrew', ctx({ outcome: 'dismissed' }))).toContain('自己收手');
  });
});
