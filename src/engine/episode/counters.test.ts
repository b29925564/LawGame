import { expect, it } from 'vitest';
import { episodes } from '../../content';

/**
 * 洩漏過的論點，檢方在庭上都準備了反擊，玩家手上有對的卡就破得了（#740）。
 * 沒寫反擊的證詞，洩漏後怎麼打都不算彈劾成功，也沒有人告訴玩家為什麼。
 * 例外：論點 H（抹黑蘇菲）照企劃書 10.8 無法破解。
 */
it('第 1 集每一句證詞都有對應論點的反擊與破解卡，論點 H 除外', () => {
  const claims = episodes.ep1.scenes.flatMap((s) => (s.type === 'trial' ? s.witness.claims : []));
  expect(claims.length).toBeGreaterThan(0);
  const bare = claims.filter((c) => c.counter?.argument !== c.argument).map((c) => c.argument);
  expect(bare).toEqual(['arg-h']);
});
