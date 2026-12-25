import type { Evidence } from '../../engine/game';
import { useT } from '../../i18n';
import { useScope } from '../lang';
import { hasPrint, Print } from '../prints';
import { hasProp, PropThumb } from '../props';
import { fitLine } from '../prose';

/** 有照片的卡：整張 4:3 不裁，卡名在下面。沒有照片的是證據欄那種小卡（縮圖加卡名）。不能按。big：道具圖也放大成一張（庭上出示的那一刻）。 */
export function Exhibit({ card, big = false }: { card: Evidence; big?: boolean }) {
  const t = useT();
  const scope = useScope();
  return (
    <figure
      className={`redirect-card${hasPrint(card.id) || (big && hasProp(card.id)) ? ' photo' : ''}`}
      data-card={card.id}
    >
      {hasPrint(card.id) ? (
        <Print id={card.id} use="board" />
      ) : (
        hasProp(card.id) && <PropThumb id={card.id} sizes={big ? '320px' : undefined} />
      )}
      <figcaption>{fitLine(t(card.name, scope))}</figcaption>
    </figure>
  );
}
