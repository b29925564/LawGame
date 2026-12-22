import { useLayoutEffect, useMemo, useState } from 'react';
import type { Line } from '../engine/episode/schema';
import { useT } from '../i18n';
import { useScope } from './lang';
import { Speech } from './Portrait';
import { Transcript } from './Shell';
import { PlaceSlate, splitSlate } from './ActCard';
import { MarkLines, standsAlone } from './Marks';
import { SubActions, useSubs } from './SubCard';
import { OnPlate, onPlateOf, PlateEyebrow, usePlate, type Shown } from './scenePlate';

/**
 * 回報的場記和字幕同時在畫面上（不像定場自己占一格）：左下會壓到字幕、按鈕時改放左上，和定場讓開主體同一個位置
 * （ActCard.tsx PlaceBeat）。回傳場記現在是不是在左上；場記淡出後是 false。
 */
function useSlateClear(on: boolean, step: string) {
  const [top, setTop] = useState(false);
  useLayoutEffect(() => {
    if (!on) return;
    const slate = document.querySelector<HTMLElement>('.place-slate');
    if (!slate) return;
    const place = () => {
      if (!slate.isConnected || slate.dataset.pos === 'top') return;
      const s = slate.getBoundingClientRect();
      const hit = [
        ...document.querySelectorAll(
          '[data-report] > :is(.sub-card, .sub-mark, .transcript), [data-report] > .sub-actions > *',
        ),
      ].some((e) => {
        const b = e.getBoundingClientRect();
        return s.left < b.right && b.left < s.right && s.top < b.bottom && b.top < s.bottom;
      });
      if (!hit) return;
      slate.dataset.pos = 'top';
      const menu = document.querySelector('.menu-toggle')?.getBoundingClientRect();
      if (menu) slate.style.setProperty('--ps-max', `${menu.left - 24}px`);
      setTop(true);
    };
    place();
    void document.fonts?.ready.then(place);
    const gone = new MutationObserver(() => {
      if (!slate.isConnected) setTop(false);
    });
    gone.observe(document.body, { childList: true, subtree: true });
    addEventListener('resize', place);
    return () => {
      gone.disconnect();
      removeEventListener('resize', place);
    };
  }, [on, step]);
  return top;
}

/**
 * 事務所回報（委託）、談判開場有底圖時：跟有底圖的對話場景同一套字幕模式（設計師 v99 裁定）。
 * 左下場記是委託的地點時刻；下三分之一只放最新一句，一句一張卡，前面的收進「筆錄」；
 * 手的記號（gap 等）不進字幕框，自己一塊放在同一個位置；最後一句講完才出現「回到桌面」。
 * 底圖解碼前由 PlateHost 畫純黑，不先出白底頁。
 */
export function ReportPlate({
  id,
  place,
  lines: all,
  shown,
  onDone,
  done = '回到桌面',
  slate = true,
}: {
  id: string;
  place: string;
  lines: Line[];
  shown: Shown;
  onDone: () => void;
  /** 最後一句講完那顆鈕的字（回報是「回到桌面」，談判開場是「坐下」）。 */
  done?: string;
  /** 換場時 App 已經演過場記的（談判開場），這裡不再演一次。 */
  slate?: boolean;
}) {
  const t = useT();
  const scope = useScope();
  usePlate(shown, 'scene');
  // 螢光筆不自成一格（它沒有自己的畫面）：排進去會多一格空白的字幕框（v101 第二道關卡第 8 項）。
  const lines = useMemo(() => all.filter(standsAlone), [all]);
  const [i, setI] = useState(0);
  const [rec, setRec] = useState(false);
  const latest = lines[i];
  const last = i >= lines.length - 1;
  const mark = latest?.mark ? latest : null;
  const card = latest && !latest.mark && !latest.thought && latest.voice !== 'off' ? latest : null;
  const subs = useSubs(card, i, !rec);
  // 最後一句的字幕也要一張一張翻完，才換成收尾那顆鈕（以前直接停在最後一張，前面幾張跳過去了）。
  const end = last && (rec || subs.last);
  const action = (
    <button
      className="primary next"
      onClick={() => {
        if (!rec && subs.step()) return;
        if (last) onDone();
        else setI(i + 1);
      }}
    >
      {end ? t(done) : t('繼續')}
    </button>
  );
  const text = t(place, scope);
  const slateTop = useSlateClear(slate, `${i}:${subs.ix}:${rec}`);
  return (
    <OnPlate.Provider value={onPlateOf(shown)}>
      {slate && (
        <PlaceSlate id={`report:${id}`} place={{ raw: place, text, rig: shown.plate.rig }} />
      )}
      <main
        className={rec ? 'scene dialogue plated subs rec-open' : 'scene dialogue plated subs'}
        data-report={id}
        data-slate={slateTop ? 'top' : undefined}
      >
        <PlateEyebrow text={splitSlate(text)[0]} />
        <Transcript count={i + 1} open={rec}>
          {lines
            .slice(0, i + 1)
            .map((l, k) =>
              l.mark ? <MarkLines key={k} lines={[l]} /> : <Speech key={k} line={l} />,
            )}
        </Transcript>
        {!rec && mark && (
          <div className="sub-mark">
            <MarkLines lines={[mark]} />
          </div>
        )}
        {!rec && subs.node}
        <SubActions action={action} rec={rec} onRec={() => setRec((v) => !v)} />
      </main>
    </OnPlate.Provider>
  );
}
