import type { LeakSource } from '../engine/game';
import { t as tGlobal } from '../i18n';

const FROM: Record<LeakSource, string> = {
  deposition: '錄取',
  negotiation: '談判',
  discovery: '交出文件',
};

/** 庭上「已洩漏」標籤帶上來源（#487）：玩家記得自己在哪裡亮過牌，因果才接得起來。 */
export function leakStatus(
  from: LeakSource[] | undefined,
  t: (zh: string, arg?: Record<string, string>) => string = tGlobal,
): string | undefined {
  if (!from?.length) return undefined;
  return t('已洩漏（{from}）・對方有準備', { from: from.map((f) => t(FROM[f])).join(t('、')) });
}
