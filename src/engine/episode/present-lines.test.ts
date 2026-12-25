import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { episodes } from '../../content';
import { splitCards, subEm } from '../../ui/court/subtitleSplit';
import type { DeskScene, TrialScene } from './schema';

// 出示論點那一拍（#819）：盧卡斯要有話說、畫面上要有卡，而且字幕張數有上限，不拖住對質。
/** 這一集裡所有卡片的 id（卡片散在各場景裡，有 id 又有 name 的就是）。 */
function cardIds(node: unknown, out = new Set<string>()): Set<string> {
  if (node && typeof node === 'object') {
    const n = node as Record<string, unknown>;
    if (typeof n.id === 'string' && typeof n.name === 'string') out.add(n.id);
    for (const v of Object.values(n)) cardIds(v, out);
  }
  return out;
}

describe.each(Object.entries(episodes))('%s 出示論點', (key, ep) => {
  const en = parse(
    readFileSync(new URL(`../../content/en/${key}.yaml`, import.meta.url), 'utf8'),
  ) as Record<string, string>;
  const ids = cardIds(ep.scenes);
  const args = ep.scenes
    .filter((s): s is DeskScene => s.type === 'desk')
    .flatMap((s) => s.questions.map((q) => q.argument))
    .filter((a) => !a.motionOnly);
  const claims = ep.scenes
    .filter((s): s is TrialScene => s.type === 'trial')
    .flatMap((s) => s.witness.claims);
  const lines: [string, string, string][] = [
    ...args.map((a): [string, string, string] => [
      a.id,
      a.present?.card ?? '',
      a.present?.text ?? '',
    ]),
    ...claims.map((c): [string, string, string] => [c.id, c.needs, c.confront.q]),
  ];

  it.each(lines)('%s 有卡、有台詞、有英文', (_, card, text) => {
    expect(ids).toContain(card);
    expect(text).toBeTruthy();
    expect(en[text]).toBeTruthy();
  });
  it.each(lines)('%s 桌機最多兩張字幕，手機中文最多三張', (_, _card, text) => {
    const count = (t: string, em: number, w: number) =>
      splitCards(t, em, 2, (x) => x.length * w).length;
    const desk = subEm(728, 20);
    expect(count(text, desk, 1), text).toBeLessThanOrEqual(2);
    expect(count(en[text], desk, 0.48), en[text]).toBeLessThanOrEqual(2);
    expect(count(text, subEm(346, 17), 1), text).toBeLessThanOrEqual(3);
  });
});
