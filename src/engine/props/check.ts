import * as fc from 'fast-check';

/**
 * 跑一個抽樣性質。一定要 await：fast-check 5 的 assert 回傳 Promise，漏掉的話失敗不會算在這條測試上。
 *
 * 種子固定，CI 不會今天綠明天紅；本地要換種子、加量找新的反例：
 *   PROP_SEED=$RANDOM PROP_SCALE=20 npx vitest run src/engine/props
 */
export function check<T>(property: fc.Property<T>, runs = 300): Promise<void> {
  return fc.assert(property, {
    seed: Number(process.env.PROP_SEED ?? 20261223),
    numRuns: runs * Number(process.env.PROP_SCALE ?? 1),
  });
}
