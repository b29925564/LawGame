import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLang, useT } from '../../i18n';
import { useScope } from '../lang';
import { CourtCamera, camManifest, type Crop } from './CourtCamera';
import { plateCrop, useView } from './CourtPlate';
import { verdictSlot, verdictTime, type VerdictOutcome } from './camNames';
import { readTokens } from './verdictBeats';

/** 進場等圖的保險上限（ms），和 CourtCamera 的 ENTRY_CAP 同一個數：到了還沒圖就不再等，直接進裁決書。 */
const ENTRY_CAP = 8000;
/** 判決那一格至少停多久（設計師 11-06：--dur-turn，短於 1.5 秒就 1.5 秒）。 */
const MIN_HOLD = 1500;
/** 判決時的耐心燈管：結辯沒有耐心，庭審最後一刻燈管是滿的（耐心每場重來）。 */
const VERDICT_PATIENCE = 5;
/** 手機直式那一格，桌緣落在畫面高的哪裡。 */
const DESK_AT = 0.59;

/**
 * 手機 ≤767 橫著拿的裁切（直式鋪滿，見 plateCrop）：法官、牆上的圓牌、桌燈和右邊四根燈管，最下面全黑的法官席正面裁掉。
 * 左緣放在第一、二根燈座之間（1920 寬原圖上第一根到 x 459、第二根從 x 461 開始），法官的肩膀從 x 487 開始；
 * 右緣在第五根燈座（到 x 1794）右邊。每根露出來的燈管都整根在框裡。
 */
export const PHONE_CROP: Crop = [460 / 1920, 0, (1818 - 460) / 1920, 0.8];

/**
 * 手機直式：和手機法庭同一個取景，但沒有字幕、桌面以下全黑，原圖往下放，桌緣（圓牌下緣）落在畫面高的 59%，
 * 上面接牆（court.css 的 .cam-wall）。
 */
export function uprightCrop(view: { w: number; h: number; phone: boolean }): Crop {
  const [x, , w, h] = plateCrop('bench', view);
  const [, ey, , eh] = camManifest('bench')?.emblem ?? [0, 0, 0, 0.665];
  return [x, Math.max(-0.3, Math.min(0, ey + eh - DESK_AT * h)), w, h];
}

/** 地點只留房間名（中文取最後一個全形空格後面，「…高等法院」後的「第三法庭」；英文取最後一個逗號後面）。 */
export function roomOf(place: string, en: boolean) {
  const cut = place.lastIndexOf(en ? ', ' : '　');
  return cut > 0 ? place.slice(cut + (en ? 2 : 1)) : place;
}

/**
 * 判決頁開頭的建立鏡頭（設計師 11-06）：法官席，判決窗光 A，這個結果的時刻。
 * 每一層都解碼好才硬切進來（等的時候純黑）；停 max(--dur-turn, 1.5 秒)；切黑 --dur-cut-black 再交給裁決書。
 * 沒有推鏡、沒有淡入淡出；減少動態照樣出這一格（本來就是硬切）。場記寫房間和時刻（鐘不在畫面裡），沒有黃短槓（這一格沒有黃）。
 * 「略過」、點一下、按鍵（Tab 除外）跳過這一格連同後面的四拍，直接到結論。
 */
export function VerdictBench({
  episode,
  outcome,
  place,
  onDone,
}: {
  episode: string;
  outcome: VerdictOutcome;
  /** 結辯那一場的地點（未翻譯的鍵）。 */
  place: string;
  /** skipped：玩家按了略過，後面的四拍一起跳過。 */
  onDone: (skipped: boolean) => void;
}) {
  const t = useT();
  const scope = useScope();
  const en = useLang((s) => s.lang) === 'en';
  const view = useView();
  const upright = view.phone && view.w < view.h;
  const [phase, setPhase] = useState<'wait' | 'hold' | 'black'>('wait');
  const done = useRef(onDone);
  useLayoutEffect(() => {
    done.current = onDone;
  });
  const finished = useRef(false);
  const finish = (skipped: boolean) => {
    if (finished.current) return;
    finished.current = true;
    done.current(skipped);
  };

  // 圖一直沒好：不卡在黑畫面，到上限就進裁決書。
  useEffect(() => {
    if (phase !== 'wait') return;
    const cap = window.setTimeout(() => finish(false), ENTRY_CAP);
    return () => window.clearTimeout(cap);
  }, [phase]);

  useEffect(() => {
    if (phase === 'wait') return;
    const tk = readTokens();
    const id =
      phase === 'hold'
        ? window.setTimeout(() => setPhase('black'), Math.max(tk.turn, MIN_HOLD))
        : window.setTimeout(() => finish(false), tk.cutBlack);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Tab' || e.key === 'Shift' || e.metaKey || e.ctrlKey || e.altKey) return;
      finish(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const slot = verdictSlot(episode, outcome);
  return (
    <main className="vbench" data-phase={phase} data-slot={slot} onClick={() => finish(true)}>
      <div className="vbench-cam" aria-hidden>
        <CourtCamera
          shot="bench"
          witness=""
          state="default"
          patience={VERDICT_PATIENCE}
          scene={slot}
          mode={view.phone ? 'insert' : 'strip'}
          crop={upright ? uprightCrop(view) : view.phone ? PHONE_CROP : undefined}
          onShown={() => setPhase((p) => (p === 'wait' ? 'hold' : p))}
        />
      </div>
      {phase === 'hold' && (
        // 和定場場記同一個版型（短槓＋地點），但不淡入淡出、短槓用 --cine-muted：這一格沒有黃。內容是房間＋時刻（12-24 裁定）。
        <p
          className={en ? 'place-slate en vbench-slate' : 'place-slate vbench-slate'}
          role="status"
        >
          <span className="ps-text">
            <span className="ps-where">
              <span className="ps-room">{roomOf(t(place, scope), en)}</span>
            </span>
            <span className="ps-when">
              <span className="ps-sp">{en ? '  ' : '\u3000'}</span>
              {verdictTime(slot)}
            </span>
          </span>
        </p>
      )}
      <button type="button" className="vstage-skip" onClick={() => finish(true)}>
        {t('略過')}
      </button>
    </main>
  );
}
