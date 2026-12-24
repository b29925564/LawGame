import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { reducedMotion } from './a11y';

const seconds = (mmss: string) => {
  const [m, s] = mmss.split(':').map(Number);
  return m * 60 + s;
};
const clock = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

/**
 * 通話時間：對方開口才開始走，一秒一秒數，但不超過這一句該停的地方；翻得快時很快數到下一句的起點。
 * 最後一句（電話斷了）剛好停在劇本寫的長度。
 */
function useCallTime(total: number, step: number, last: number) {
  const from = (k: number) => (k <= 1 ? 0 : Math.round((total * (k - 1)) / Math.max(1, last - 1)));
  const floor = step >= last ? total : from(step);
  const cap = step >= last ? total : step === 0 ? 0 : Math.max(floor, from(step + 1) - 1);
  const [now, setNow] = useState(floor);
  useEffect(() => {
    if (now >= cap) return;
    const behind = now < floor;
    const id = setTimeout(
      () => setNow(behind && reducedMotion() ? floor : now + 1),
      behind ? 40 : 1000,
    );
    return () => clearTimeout(id);
  }, [now, floor, cap]);
  return now;
}

/** 硬切全黑之後停這麼久，手機才亮；掛斷之後剩全黑，也停這麼久才進片尾。 */
export const CALL_BLACK = 1000;

/** 監獄來電（設計師 12-24）：全黑裡只有一支手機亮著，冷灰藍。父親沒有臉，整季只有聲音，所以不放照片。 */
export function CallScreen({
  caller,
  duration,
  step,
  last,
}: {
  caller: string;
  duration: string;
  step: number;
  last: number;
}) {
  const t = useT();
  const now = useCallTime(seconds(duration), step, last);
  const [from, kind] = caller.split(/\u3000|, /);
  return (
    <section className="call-phone" aria-label={t('來電')}>
      <p className="call-from">
        <strong>{from}</strong>
        {kind && <span>{kind}</span>}
      </p>
      <p className="call-timer">
        {/* 還在響：只寫「來電」；接起來才從 00:00 開始走（設計師 PR 711）。 */}
        {step > 0 && <span className="call-dur">{clock(now)}</span>}
        <span className="call-label">
          {step >= last ? t('通話結束') : step === 0 ? t('來電') : t('通話中')}
        </span>
      </p>
    </section>
  );
}
