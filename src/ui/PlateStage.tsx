import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { Line } from '../engine/episode/schema';
import { useT } from '../i18n';
import { SUB_MIN_UNITS, readUnits } from './court/subtitleSplit';
import { useMenu } from './GameMenu';
import { Speech } from './Portrait';
import { cueOf, OnPlate, onPlateOf, useCue, usePlate, type Shown } from './scenePlate';
import { StageShell, Transcript } from './Shell';
import { useSubs } from './SubCard';

/** 一個單位停多久（court.css 的 --dur-sub-unit，同法庭字幕）。 */
const UNIT_MS = 140;

/**
 * 全螢幕版型，鏡頭是場景底圖（錄取、談判；設計師 steam-1080p/rest/spec.md）。
 * 對方這一次說的話是中下的字幕：一句一張、讀完自動換下一張，最後一張留著；點畫面就換下一張。
 * 前面的話收在左側的筆錄抽屜。
 */
export function PlateStage({
  shown,
  hide,
  said,
  token,
  log,
  top,
  tools,
  own,
  onMore,
  ...stage
}: Omit<ComponentProps<typeof StageShell>, 'camera' | 'onSkip' | 'drawer' | 'dock' | 'top'> & {
  shown: Shown;
  /** 這一格不畫的立牌（會被面板切成半個人的）。 */
  hide?: string;
  /** 這一次對方說的話。 */
  said: readonly Line[];
  /** 換了就從第一句重放。 */
  token: number;
  /** 到目前為止說過的話（筆錄）。 */
  log: readonly Line[];
  top: ReactNode;
  /** 頂列右邊、筆錄按鈕前面的東西。 */
  tools?: ReactNode;
  /** 盧卡斯的話也上字幕（會見：回答中間的追問、安撫的話，玩家沒在按鈕上看過）。 */
  own?: boolean;
  /** 還有沒播完的話嗎：有的話，呼叫的人不急著把玩家往下一步推。 */
  onMore?: (more: boolean) => void;
}) {
  const t = useT();
  usePlate(shown, 'scene', false, null, hide);
  // 心裡話有自己的畫外字幕；盧卡斯的話是玩家剛選的，不再閃一次（同法庭）。
  const lines = said.filter(
    (l) => !l.mark && !l.thought && !l.voice && (own || l.who !== '盧卡斯'),
  );
  const [at, setAt] = useState({ token, i: 0 });
  const i = at.token === token ? Math.min(at.i, Math.max(0, lines.length - 1)) : 0;
  const subs = useSubs(lines[i] ?? null, token * 100 + i, true);
  // 說了動作的那一句還沒播到，先不換姿勢。
  const cue = cueOf(log);
  useCue(cue && lines.slice(i + 1).some((l) => l.cue === cue) ? null : cue);
  const more = !subs.last || i < lines.length - 1;
  useEffect(() => onMore?.(more), [more, onMore]);
  const next = () => {
    if (!subs.step() && i < lines.length - 1) setAt({ token, i: i + 1 });
  };
  const go = useRef(next);
  useEffect(() => {
    go.current = next;
  });
  useEffect(() => {
    if (!more || !subs.text) return;
    const ms = Math.max(SUB_MIN_UNITS, readUnits(subs.text)) * UNIT_MS;
    const id = setTimeout(() => go.current(), ms);
    return () => clearTimeout(id);
  }, [more, subs.text, subs.ix, i, token]);

  const [rec, setRec] = useState(false);
  // Esc 收起筆錄（選單或對話框開著時 Esc 是它們的）。
  useEffect(() => {
    if (!rec) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || useMenu.getState().open !== null) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      setRec(false);
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [rec]);

  return (
    <OnPlate.Provider value={onPlateOf(shown)}>
      <StageShell
        {...stage}
        plated
        onSkip={() => go.current()}
        top={
          <>
            {top}
            <div className="stage-tools">
              {tools}
              <button
                type="button"
                className="rec-toggle"
                aria-expanded={rec}
                onClick={() => setRec(!rec)}
              >
                {t('筆錄')}
              </button>
            </div>
          </>
        }
        drawer={
          <div className={rec ? 'stage-log drawer open' : 'stage-log drawer'}>
            <Transcript count={log.length} open={rec}>
              {log.map((l, k) => (
                <Speech key={k} line={l} wrap />
              ))}
            </Transcript>
          </div>
        }
        dock={subs.node}
      />
    </OnPlate.Provider>
  );
}

/**
 * 這一次說了什麼：筆錄長了一批就換成那一批；tail 是跟在後面的話（談判：條件換了一檔，對方開出來的那一句），
 * 剛進畫面和 key 換了的時候才接上。
 * keep：前一批還沒播完（PlateStage 的 onMore）又只有 tail 換了，接在後面播，不把話切掉。
 */
export function useSaid(
  log: readonly Line[],
  tail: { key: string; lines: readonly Line[]; keep?: boolean },
) {
  const [snap, setSnap] = useState({ n: log.length, key: tail.key, said: tail.lines, token: 0 });
  if (snap.n === log.length && snap.key === tail.key) return snap;
  const keep = !!tail.keep && snap.n === log.length;
  const next = {
    n: log.length,
    key: tail.key,
    said: [
      ...(keep ? snap.said : []),
      ...log.slice(snap.n),
      ...(snap.key === tail.key ? [] : tail.lines),
    ],
    token: snap.token + (keep ? 0 : 1),
  };
  setSnap(next);
  return next;
}
