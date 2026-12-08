import { describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import type { ClosingScene, DeskScene } from './schema';

// 結辯演出的台詞：每個能拿去對陪審團講的論點都要有講稿和對方的反駁，每個基調都要有收尾句。
describe.each(Object.entries(episodes))('%s 結辯台詞', (_, ep) => {
  const close = ep.scenes.find((s) => s.type === 'closing') as ClosingScene;
  const args = ep.scenes
    .filter((s): s is DeskScene => s.type === 'desk')
    .flatMap((s) => s.questions.map((q) => q.argument))
    .filter((a) => !a.motionOnly);
  it.each(args.map((a) => [a.id, a] as const))('%s 有講稿和反駁', (_, a) => {
    expect(a.closing).toBeTruthy();
    expect(a.rebut?.text).toBeTruthy();
  });
  it('每個基調有收尾句，法官有退庭句', () => {
    for (const t of close.tones) expect(t.close, t.id).toBeTruthy();
    expect(close.adjourn?.length).toBeGreaterThan(0);
  });
});
