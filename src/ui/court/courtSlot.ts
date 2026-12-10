import { episodes } from '../../content';

/**
 * 法庭鏡頭的時段規則（court-cams-system.md §1，設計師 #3 核准）：照開庭第幾天換光，
 * 場景自己寫了 slot 就用它（預審、量刑這類有自己燈光的場）。判決那一格直接給格名。
 */
const BY_DAY: Record<string, string> = { 第一天: 'd1-am', 第二天: 'd2-pm', 第三天: 'd3-ov' };

export function slotForDay(day: string | undefined, slot?: string): string | undefined {
  return slot ?? (day ? BY_DAY[day] : undefined);
}

/** 用場戲 id 找時段；找不到這場（劇本還沒載入）回 undefined，鏡頭退回預設那一組。 */
export function courtSlot(scene: string): string | undefined {
  if (scene.startsWith('verdict-')) return scene;
  for (const ep of Object.values(episodes)) {
    const s = ep?.scenes.find((x) => x.id === scene);
    if (s?.type === 'trial') return slotForDay(s.day, s.slot);
    // 辯方傳證人和審判場同一套：照開庭第幾天。
    if (s?.type === 'defense') return slotForDay(s.day);
    // 遴選、開場陳述沒有 day，照場上的法庭燈組（court-d1-am → d1-am）。
    if ((s?.type === 'voirdire' || s?.type === 'opening') && s.rig.startsWith('court-'))
      return s.rig.slice('court-'.length);
  }
  return undefined;
}
