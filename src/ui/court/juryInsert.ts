import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * 陪審反應插一拍陪審席 B（court-cams-system §2；設計師 #3 裁定 1）：玩家一個動作讓風向一次動 2 人以上，
 * 等證人那句話播完切到 B 停 --dur-turn，再切回原機位。
 * 觸發條件（遊戲系統 #2 12-10 裁定）：這一批裡越過門檻（換邊，兩個方向都算）的陪審員 ≥ 2 位。
 * 第一集三場主詰問全放過：柯瓦斯基 4 次、蘇菲 3 次、瑞秋 3 次（juryInsert.test.ts 鎖住）。
 */
export const REACT_MIN = 2;
/** 距上一次切鏡不到這麼久不插（設計師：<3 秒不插）。 */
export const CUT_GAP_MS = 3000;

/** jury：這一批之後的值；deltas：這一批的變化；threshold：傾向有罪（有責）的門檻。 */
export function juryReacts(
  jury: Record<string, number>,
  deltas: Record<string, number>,
  threshold: number,
) {
  const flipped = Object.entries(deltas).filter(([id, d]) => {
    const v = jury[id] ?? 0;
    return d !== 0 && v - d >= threshold !== v >= threshold;
  });
  return flipped.length >= REACT_MIN;
}

/**
 * key：這一批的編號（每個動作一批）；react：這一批夠不夠插；busy：異議、出示成立那一拍裡不插；
 * base：沒插時的機位（用來記上一次切鏡的時間）。回傳 [現在是否在 B, 字幕播完的回報（接 CourtCamera onSaid）]。
 * 同一批最多插一次（每位證人每個回答最多一次）；同一句台詞說到一半不插（等字幕播完才插）。
 */
export function useJuryInsert(key: number, react: boolean, busy: boolean, base: string) {
  const [on, setOn] = useState(false);
  const pending = useRef<number | null>(null);
  const fired = useRef<number | null>(null);
  const lastCut = useRef(0);
  const busyRef = useRef(busy);
  const timers = useRef<number[]>([]);
  useLayoutEffect(() => {
    busyRef.current = busy;
  });
  useEffect(() => {
    lastCut.current = performance.now();
  }, [base, on]);
  useEffect(() => {
    pending.current = react && fired.current !== key ? key : null;
  }, [key, react]);
  // 下一個動作來了：上一批還沒插的就不插了（玩家已經往下走）。
  useEffect(() => {
    const ts = timers.current;
    return () => {
      ts.forEach(clearTimeout);
      ts.length = 0;
      setOn(false);
    };
  }, [key]);
  const onSaid = useCallback((ms: number) => {
    const k = pending.current;
    if (k === null) return;
    pending.current = null;
    const go = () => {
      if (busyRef.current || performance.now() - lastCut.current < CUT_GAP_MS) return;
      fired.current = k;
      setOn(true);
      // 停 --dur-turn（減少動態一樣停：這是一個鏡頭的長度，不是動態）。
      const v = getComputedStyle(document.documentElement).getPropertyValue('--dur-turn').trim();
      const n = parseFloat(v) || 0;
      const hold = v.endsWith('ms') ? n : n * 1000;
      timers.current.push(window.setTimeout(() => setOn(false), hold));
    };
    timers.current.push(window.setTimeout(go, Math.max(0, ms)));
  }, []);
  return [on, onSaid] as const;
}
