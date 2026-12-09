import { useState } from 'react';
import type { Line } from '../engine/episode/schema';
import { useT } from '../i18n';
import { useScope } from './lang';
import { Speech } from './Portrait';
import { Transcript } from './Shell';
import { PlaceSlate, splitSlate } from './ActCard';
import { MarkLines } from './Marks';
import { SubActions, useSubs } from './SubCard';
import { OnPlate, onPlateOf, PlateEyebrow, usePlate, type Shown } from './scenePlate';

/**
 * 事務所回報（委託）、談判開場有底圖時：跟有底圖的對話場景同一套字幕模式（設計師 v99 裁定）。
 * 左下場記是委託的地點時刻；下三分之一只放最新一句，一句一張卡，前面的收進「筆錄」；
 * 手的記號（gap 等）不進字幕框，自己一塊放在同一個位置；最後一句講完才出現「回到桌面」。
 * 底圖解碼前由 PlateHost 畫純黑，不先出白底頁。
 */
export function ReportPlate({
  id,
  place,
  lines,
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
  const [i, setI] = useState(0);
  const [rec, setRec] = useState(false);
  const latest = lines[i];
  const last = i >= lines.length - 1;
  const mark = latest?.mark ? latest : null;
  const card = latest && !latest.mark && !latest.thought && latest.voice !== 'off' ? latest : null;
  const subs = useSubs(card, i, !rec, last);
  const action = (
    <button
      className="primary next"
      onClick={() => {
        if (!rec && subs.step()) return;
        if (last) onDone();
        else setI(i + 1);
      }}
    >
      {last ? t(done) : t('繼續')}
    </button>
  );
  const text = t(place, scope);
  return (
    <OnPlate.Provider value={onPlateOf(shown)}>
      {slate && (
        <PlaceSlate id={`report:${id}`} place={{ raw: place, text, rig: shown.plate.rig }} />
      )}
      <main
        className={rec ? 'scene dialogue plated subs rec-open' : 'scene dialogue plated subs'}
        data-report={id}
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
