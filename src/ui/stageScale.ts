import { useLayoutEffect } from 'react';

/** 全螢幕版型的介面倍率：1920×1080 以內是 1，視窗更大時照比例放大（2560×1440 是 1.33），最多 2。 */
export const stageScale = (w = innerWidth, h = innerHeight) =>
  Math.min(2, Math.max(1, Math.min(w / 1920, h / 1080)));

/** 鋪滿底圖的對話：字幕和全螢幕版型一樣大（1920 寬 27px，最小 20px），名字和按鈕照同一個倍率。 */
export const subsScale = (w = innerWidth, h = innerHeight) =>
  Math.max(1, (27 * Math.min(w / 1920, stageScale(w, h))) / 20);

/** 倍率寫在 :root（App 掛一次）：選單鈕不在場景裡，也要一起放大。 */
export function useUiScale() {
  useLayoutEffect(() => {
    const style = document.documentElement.style;
    const fit = () => {
      style.setProperty('--ui', String(stageScale()));
      style.setProperty('--subs-k', String(subsScale()));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
}
