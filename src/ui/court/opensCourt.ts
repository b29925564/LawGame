import type { Episode } from '../../engine/episode/schema';

type Scene = Episode['scenes'][number];

/**
 * 審判這一場的開場鈕寫不寫「開庭」（關卡 v99 #4：「開庭」按了三次才真的開庭）：
 * 只有當天第一次坐進法庭才是開庭（前一場是日卡、或前一場是別天的庭）；
 * 同一天接著遴選、開場陳述或上一位證人，已經在庭上，寫「傳喚證人」。
 */
export function opensCourt(scenes: readonly Scene[], at: number): boolean {
  const prev = scenes[at - 1];
  const cur = scenes[at];
  if (!prev || prev.type === 'card') return true;
  if (prev.type !== 'trial' && prev.type !== 'defense') return false;
  return !!cur && 'day' in cur && cur.day !== prev.day;
}
