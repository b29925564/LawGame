import { useEffect, useState } from 'react';

/** 桌面版外殼給的介面（desktop/preload.cjs）；網頁版沒有這個物件，相關的開關和按鈕都不出現。 */
export interface DesktopShell {
  quit: () => void;
  isFullscreen: () => Promise<boolean>;
  setFullscreen: (on: boolean) => void;
  /** 全螢幕狀態改變時通知（F11、Alt+Enter 也會）；回傳取消訂閱的函式。 */
  onFullscreen: (f: (on: boolean) => void) => () => void;
}
declare global {
  interface Window {
    lawgameDesktop?: DesktopShell;
  }
}

export const desktop = (): DesktopShell | undefined => window.lawgameDesktop;

/** 全螢幕開關的現況：以外殼回報的為準，按 F11 切換時也跟著變。 */
export function useFullscreen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const shell = desktop();
    if (!shell) return;
    let told = false;
    const off = shell.onFullscreen((v) => {
      told = true;
      setOn(v);
    });
    // 問到的是剛打開時的狀態；等回答的時候已經收到通知，就以通知為準。
    void shell.isFullscreen().then((v) => {
      if (!told) setOn(v);
    });
    return () => {
      told = true;
      off();
    };
  }, []);
  return on;
}
