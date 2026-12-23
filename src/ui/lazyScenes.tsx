import { type ComponentType, type ReactNode, Suspense, use, useEffect, useState } from 'react';
import { useT } from '../i18n';

/**
 * 延遲載入的場景元件（Issue #388 P3）：證據板、法庭、結辯這些大場景不放進主程式，
 * 主程式小一點，手機第一次打開到標題畫面比較快。
 * 進遊戲之後瀏覽器一閒下來就把它們全部預載（preloadScenes），玩家走到那一場時通常早就載好了，不會看到空白。
 * 沒載好的話（直接讀檔進法庭）先放一塊空白（SceneWait），載好就換上；不用 React.lazy，因為它就算已經載好也會先停一拍。
 */
type Loader<P> = () => Promise<ComponentType<P>>;

const loaders: (() => Promise<unknown>)[] = [];

/** 等超過這麼久才出「載入中」：和片頭同一條規則（TitleIntro.tsx LOADING_AFTER，設計師 v95）。 */
const LOADING_AFTER = 1500;

/**
 * 場景還沒載好時佔滿場景區的空白（設計師 #404 審查）：不轉圈、不動。
 * 底色一律用頁面底色（--bg），跟著主題走：淺色模式的法庭整頁也是淺的，只有鏡頭條在底圖解碼前是純黑，所以等待畫面不另外壓黑。
 * 等超過 1.5 秒右下角出「載入中」，位置、字和片頭的一樣；場景出來就跟著拿掉。
 */
function SceneWait() {
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), LOADING_AFTER);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="scene-wait" aria-busy="true">
      {slow && (
        <div className="ti-corner">
          <p className="ti-loading" role="status">
            {t('載入中')}
          </p>
        </div>
      )}
    </div>
  );
}

function scene<P extends object>(
  load: Loader<P>,
  fallback: ReactNode = <SceneWait />,
): ComponentType<P> {
  let C: ComponentType<P> | undefined;
  let pending: Promise<ComponentType<P>> | undefined;
  const preload = () =>
    (pending ??= load().then(
      (c) => (C = c),
      (e) => {
        // 網路斷了：下次再試，不把失敗的 promise 留著。正在等的畫面自己拿著它（Lazy 的 wait）。
        pending = undefined;
        throw e;
      },
    ));
  loaders.push(preload);
  function Loaded({ wait, props }: { wait: Promise<ComponentType<P>>; props: P }) {
    const Comp = C ?? use(wait);
    // Comp 是載入後快取在模組層的同一個元件，不是每次 render 新建的。
    // eslint-disable-next-line react-hooks/static-components
    return <Comp {...props} />;
  }
  // 一律包在同一個 Suspense 裡：載好以後也不換掉這層，場景才不會因為樹的形狀變了被重新掛載、狀態歸零。
  // 等的那個 promise 放在 Suspense 外面、每次進場拿一次：下載失敗後 React 重畫 Loaded 時才拿得到同一個錯誤，
  // 交給 ErrorBoundary 回標題；在 Loaded 裡重拿會變成重新下載，畫面一直停在「載入中」（Issue #660）。
  function Lazy(props: P) {
    const [wait] = useState(preload);
    return (
      <Suspense fallback={fallback}>
        <Loaded wait={wait} props={props} />
      </Suspense>
    );
  }
  return Lazy;
}

export const Desk = scene(() => import('./scenes').then((m) => m.Desk));
export const Courtroom = scene(() => import('./scenes').then((m) => m.Courtroom));
export const Closing = scene(() => import('./scenes').then((m) => m.Closing));
export const Deposition = scene(() => import('./scenes').then((m) => m.Deposition));
export const Negotiation = scene(() => import('./scenes').then((m) => m.Negotiation));
export const VoirDire = scene(() => import('./scenes').then((m) => m.VoirDire));
export const Defense = scene(() => import('./scenes').then((m) => m.Defense));
export const Theory = scene(() => import('./scenes').then((m) => m.Theory));
export const Opening = scene(() => import('./scenes').then((m) => m.Opening));
export const Interview = scene(() => import('./scenes').then((m) => m.Interview));
/** 標題的讀檔清單：案卷登錄表帶著證物、立牌一大串程式，只有打開清單才用得到。還沒載好就先空著。 */
export const SlotList = scene(() => import('./SlotList').then((m) => m.SlotList), null);
export const Prototype = scene(() => import('./Prototype').then((m) => m.Prototype));

let PlayLoaded: ComponentType | undefined;
const loadPlay = () => import('./Play').then((m) => (PlayLoaded = m.Play));

/**
 * 遊戲本體載好了沒；want 是玩家要進遊戲了。還沒載好時 App 把標題畫面留著，載好直接換場，
 * 中間不插空白。不走上面的 Suspense：React 的等待畫面一出現就至少留 300 ms。
 */
export function usePlayReady(want: boolean): boolean {
  const [, redraw] = useState(0);
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    if (!want || PlayLoaded) return;
    let live = true;
    loadPlay().then(
      () => live && redraw((n) => n + 1),
      (e: unknown) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [want]);
  // 下載失敗（網路斷了）：交給 ErrorBoundary，和場景程式載不到一樣回標題說明。
  if (error) throw error;
  return !!PlayLoaded;
}

/** usePlayReady 說好了才畫。 */
export function Play() {
  const Comp = PlayLoaded;
  return Comp ? <Comp /> : null;
}

/** 標題畫面在背景先載遊戲本體和讀檔清單：按「新遊戲」「繼續」時已經在手上，不必等下載。 */
export const preloadPlay = () => Promise.all([loadPlay(), import('./SlotList')]);

/** 進遊戲後、瀏覽器閒下來時把場景全部載好（原型模式除外，它只從標題進）。 */
export function preloadScenes() {
  const run = () => {
    for (const load of loaders.slice(0, -1)) void load().catch(() => {});
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 500);
}
