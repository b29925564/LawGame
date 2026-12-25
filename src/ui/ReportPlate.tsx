import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import type { Line } from '../engine/episode/schema';
import { useT } from '../i18n';
import { useScope } from './lang';
import { Speech } from './Portrait';
import { Transcript } from './Shell';
import { PlaceSlate, Recap, splitSlate } from './ActCard';
import { MarkLines, standsAlone } from './Marks';
import { SubActions, useSubs } from './SubCard';
import { OnPlate, onPlateOf, PlateEyebrow, usePlate, type Shown } from './scenePlate';

/**
 * 回報的場記和字幕同時在畫面上（不像定場自己占一格）：左下會壓到字幕、按鈕時改放左上，和定場讓開主體同一個位置
 * （ActCard.tsx PlaceBeat）。
 */
function useSlateClear(on: boolean, step: string) {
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
    };
    place();
    void document.fonts?.ready.then(place);
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [on, step]);
}

/**
 * 底圖上逐句講的一段話（回報、談判與錄取的開場、開庭前的交代）：下三分之一只放最新一句，一句一張卡，前面的收進「筆錄」；
 * 手的記號（gap 等）不進字幕框，自己一塊放在同一個位置；最後一句講完才出現收尾那顆鈕。
 */
export function PlateLines({
  id,
  text,
  lines: all,
  onDone,
  done,
  choices,
  slate = false,
  behind,
  beside,
  onLine,
  waiting = false,
  merge = true,
}: {
  id: string;
  /** 眉標；空字串就不放。 */
  text: string;
  lines: readonly Line[];
  onDone: () => void;
  /** 收尾那顆鈕的字。 */
  done: string;
  /** 最後一句講完不是一顆鈕，是一組選項（惠特洛克要你撤回傳票）。 */
  choices?: ReactNode;
  /** 左下有回報的場記：壓到字幕時讓開。 */
  slate?: boolean;
  /** 畫面後面的鏡頭，跟著正在說的那一句。 */
  behind?: (line: Line | undefined, i: number) => ReactNode;
  /** 字幕框上面跟著第 i 句同進同出的東西（再主詰問裡盧卡斯用的卡）。 */
  beside?: (i: number) => ReactNode;
  /** 演到第幾句（從 0 算）。 */
  onLine?: (i: number) => void;
  /** 只有畫面：字幕和按鈕先不出（宣判前那一秒）。 */
  waiting?: boolean;
  /** 連著兩個短句可以併一張字幕；宣判整段不併。 */
  merge?: boolean;
}) {
  const t = useT();
  // 螢光筆不自成一格（它沒有自己的畫面）：排進去會多一格空白的字幕框（v101 第二道關卡第 8 項）。
  const lines = useMemo(() => all.filter(standsAlone), [all]);
  const [i, setI] = useState(0);
  const [rec, setRec] = useState(false);
  const latest = lines[i];
  const last = i >= lines.length - 1;
  const mark = latest?.mark ? latest : null;
  const card = latest && !latest.mark && !latest.thought && latest.voice !== 'off' ? latest : null;
  const subs = useSubs(waiting ? null : card, i, !rec, false, merge);
  // 最後一句的字幕也要一張一張翻完，才換成收尾那顆鈕（以前直接停在最後一張，前面幾張跳過去了）。
  const end = last && (rec || subs.last);
  const action =
    end && choices ? (
      choices
    ) : (
      <button
        className="primary next"
        onClick={() => {
          if (!rec && subs.step()) return;
          if (last) onDone();
          else {
            setI(i + 1);
            onLine?.(i + 1);
          }
        }}
      >
        {end ? t(done) : t('繼續')}
      </button>
    );
  useSlateClear(slate, `${i}:${subs.ix}:${rec}`);
  return (
    <>
      {behind?.(latest, i)}
      <main
        className={rec ? 'scene dialogue plated subs rec-open' : 'scene dialogue plated subs'}
        data-report={id}
        data-stage-intro={slate ? undefined : ''}
      >
        {text && <PlateEyebrow text={text} />}
        <Transcript count={i + 1} open={rec}>
          <Recap />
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
        {!rec && beside?.(i)}
        {!rec && subs.node}
        {!waiting && <SubActions action={action} rec={rec} onRec={() => setRec((v) => !v)} />}
      </main>
    </>
  );
}

/**
 * 事務所回報（委託）、談判與錄取的開場有底圖時：跟有底圖的對話場景同一套字幕模式（設計師 v99 裁定）。
 * 左下場記是委託的地點時刻。底圖解碼前由 PlateHost 畫純黑，不先出白底頁。
 */
export function ReportPlate({
  id,
  place,
  eyebrow,
  lines,
  shown,
  onDone = () => {},
  done = '回到桌面',
  choices,
  slate = true,
}: {
  id: string;
  place: string;
  /** 眉標已經組好的（證人開場的「第四幕・第三天」）；沒給就用地點。 */
  eyebrow?: string;
  lines: readonly Line[];
  shown: Shown;
  onDone?: () => void;
  /** 最後一句講完出的選項；給了就沒有收尾那顆鈕。 */
  choices?: ReactNode;
  /** 最後一句講完那顆鈕的字（回報是「回到桌面」，談判開場是「坐下」）。 */
  done?: string;
  /** 換場時 App 已經演過場記的（談判開場），這裡不再演一次。 */
  slate?: boolean;
}) {
  const t = useT();
  const scope = useScope();
  usePlate(shown, 'scene');
  const text = t(place, scope);
  return (
    <OnPlate.Provider value={onPlateOf(shown)}>
      {slate && (
        <PlaceSlate id={`report:${id}`} place={{ raw: place, text, rig: shown.plate.rig }} />
      )}
      <PlateLines
        // 接著演下一段（惠特洛克講完 → 選完的回應）要從第一句開始，不沿用上一段講到哪。
        key={id}
        id={id}
        text={eyebrow ?? splitSlate(text)[0]}
        lines={lines}
        onDone={onDone}
        done={done}
        choices={choices}
        slate={slate}
      />
    </OnPlate.Provider>
  );
}
