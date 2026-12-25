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

/** 硬切全黑之後停這麼久，房間才亮；掛斷之後剩全黑，也停這麼久才進片尾。 */
export const CALL_BLACK = 1000;

/**
 * 監獄來電（設計師 12-24，Issue 596）：房間是底圖，來電資訊投在左牆那塊光上（手機直式裁掉左牆，放在場記下面）。
 * 接起來以前只有來電的人；接起來多一行通話時間，掛斷後停在劇本寫的長度。父親沒有臉，整季只有聲音。
 */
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
  // 放不進一行時在「誰、什麼電話」中間折，後半段整組換行（設計師：State Prison,／inmate collect call）。
  const [, from, kind] = /^(.+?(?:\u3000|, ))(.+)$/.exec(caller) ?? ['', caller, ''];
  return (
    <section className="call-info" aria-label={t('來電')}>
      <p>
        {from}
        {kind && <span className="call-kind">{kind}</span>}
      </p>
      {step > 0 && <p className="call-dur">{clock(now)}</p>}
    </section>
  );
}
