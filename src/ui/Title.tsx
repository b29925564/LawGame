import { useEffect, useState } from 'react';
import { episodeMeta, loadEpisode } from '../content';
import { newGameEpisodes, useEpisode } from '../engine/game';
import { useSettings } from '../engine/settings';
import { desktop } from './desktop';
import { useT } from '../i18n';
import { LangSwitch } from './lang';
import { readSave, SLOTS, unreadable, type Slot } from '../engine/save';
import { unlockAudio } from '../engine/sound';
import { Credits } from './Credits';
import { fitLine } from './prose';
import { useFault } from './ErrorBoundary';
import { preloadPlay, SlotList } from './lazyScenes';
import { useShallow } from 'zustand/react/shallow';
import { warmMainFonts } from './fonts/warm';
import courtDA from './intro/court-0023D.avif';
import courtDW from './intro/court-0023D.webp';
import courtPA from './intro/court-0023P.avif';
import courtPW from './intro/court-0023P.webp';

/**
 * 標題背後的法庭：片頭 0:23 那張沒有人的證人席，只有西窗光（設計師規格 ux/steam-1080p/title/spec.md，Issue 799）。
 * 解碼完才一次出現、不淡入；之前是純黑底。
 */
/** 大字在右、按鈕在左的版面：桌機，和所有橫放的手機（styles.css 同一個條件）。 */
const WIDE = '(min-width: 768px), (orientation: landscape) and (max-height: 500px)';
function CourtPlate() {
  const [ready, setReady] = useState(false);
  const show = (img: HTMLImageElement) => {
    const on = () => setReady(true);
    img.decode().then(on, on);
  };
  return (
    <picture className="title-plate" data-ready={ready || undefined} aria-hidden>
      <source media={WIDE} type="image/avif" srcSet={courtDA} />
      <source media={WIDE} type="image/webp" srcSet={courtDW} />
      <source type="image/avif" srcSet={courtPA} />
      <img src={courtPW} alt="" draggable={false} onLoad={(e) => show(e.currentTarget)} />
    </picture>
  );
}

export function Title() {
  const {
    newGame,
    load: loadSlot,
    openProto,
  } = useEpisode(useShallow((s) => ({ newGame: s.newGame, load: s.load, openProto: s.openProto })));
  // 讀檔清單在手機上要往下捲才看得到；讀進來的場景從頂端開始，不沿用標題頁的捲動位置（體驗評測 v90）。
  const load = (slot: Slot) => {
    void Promise.resolve(loadSlot(slot)).then((ok) => ok && window.scrollTo({ top: 0 }));
  };
  const [loading, setLoading] = useState(false);
  const [picking, setPicking] = useState(false);
  const [credits, setCredits] = useState(false);
  const [proto] = useState(() => new URLSearchParams(location.search).has('proto'));
  // 標題畫面每次進來才讀一次：讀檔要解析整份 JSON，不必每次 render 都做（Issue #388 P5）。
  const [auto] = useState(() => readSave('auto'));
  // 新遊戲只列第 1 集和前一集打完的集（#442：教學全在第 1 集）；已經有存檔的集照樣列。
  const [savedEps] = useState(() =>
    (['auto', ...SLOTS] as const).map((slot) => readSave(slot)?.progress.episode),
  );
  const cleared = useSettings((s) => s.cleared);
  const shell = desktop();
  const playable = newGameEpisodes(cleared, savedEps);
  // 自動存檔有資料卻讀不出來：沒有「繼續」，要說一聲（Issue #364）。
  const [broken] = useState(() => !auto && unreadable('auto'));
  // 被畫面錯誤送回來的那一次才說明；讀過就清掉，下次回標題不再出現。
  const [crashed] = useState(() => useFault.getState().fault);
  // 按了「新遊戲」「繼續」才發現劇本載不到：人就在標題上，同一條說明當場出現。
  const loadFailed = useEpisode((s) => s.loadFailed);
  const fault = loadFailed ? 'load' : crashed;
  useEffect(() => {
    useFault.setState({ fault: null });
  }, []);
  // 進標題、說明出現時都停在最上面：矮的畫面（橫放手機）說明在按鈕上面，捲在下面會看不到。
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [fault]);
  // 標題畫完、閒下來再預載對白要用的中文主檔（設計師 #462 複審；fonts/warm.ts）。
  // 遊戲本體、讀檔清單和第 1 集的劇本先排：按「新遊戲」「繼續」時不必等下載。字型比較大，排在它們後面。
  useEffect(() => warmMainFonts(() => Promise.allSettled([preloadPlay(), loadEpisode('ep1')])), []);
  const t = useT();
  // 瀏覽器要等玩家碰過畫面才肯出聲：標題畫面上的點擊或按鍵都順手解鎖。
  // 各瀏覽器認的手勢不同（iOS 要 touchend／click），所以全部聽，重複呼叫無害。
  useEffect(() => {
    const kinds = ['pointerup', 'click', 'keydown', 'touchend'] as const;
    // 桌面版不擋自動播放（desktop/main.js）：標題畫面一出現就有聲音。
    if (desktop()) unlockAudio();
    for (const k of kinds) document.addEventListener(k, unlockAudio, true);
    return () => {
      for (const k of kinds) document.removeEventListener(k, unlockAudio, true);
    };
  }, []);
  return (
    <main className="scene title-screen">
      <CourtPlate />
      <div className="title-head">
        {/* 標準字的黃直線只在沒有別的黃的畫面出現；標題畫面的黃留給「新遊戲」（規格 v2.0 §19 裁定）。 */}
        {/* 一字一行排成直式；每個字是區塊，所以名字要另外給，不然讀成「合 理 懷 疑」。 */}
        <h1 aria-label={t('合理懷疑')}>
          {[...'合理懷疑'].map((c, i) => (
            <span key={i} aria-hidden>
              {c}
            </span>
          ))}
        </h1>
      </div>
      <div className="title-foot">
        {broken && (
          <div className="title-note">
            <p role="status">{fitLine(t('自動存檔讀不出來，沒辦法從上次的地方繼續。'))}</p>
          </div>
        )}
        {fault && (
          <div className="title-note">
            <p role="status">
              {/* 排字照短標籤規則（fitLine）：中文在詞界換行，不切在「重新載｜入」中間（設計師 #407）。 */}
              {fitLine(
                fault === 'load'
                  ? t(
                      '畫面沒能載入，已回到標題。請確認網路連線後重新載入，進度停在上一次自動存檔。',
                    )
                  : t('剛才的畫面出了錯，已回到標題。進度停在上一次自動存檔。'),
              )}
            </p>
            {/* 瀏覽器會記住下載失敗的模組，不重新載入頁面就一直失敗（Chromium 實測），所以給一顆重新載入。 */}
            {fault === 'load' && (
              <button className="link" onClick={() => location.reload()}>
                {t('重新載入')}
              </button>
            )}
          </div>
        )}
        <div className="stack">
          <LangSwitch />
          {/* 讀檔清單打開時，黃留給選中的存檔欄那一道（存檔畫面只准一道黃；設計師 P2-6 r1）。 */}
          {auto && (
            <button className={loading ? '' : 'primary'} onClick={() => load('auto')}>
              {t('繼續（{label}）', { label: t(auto.label) })}
            </button>
          )}
          <button
            className={auto || loading ? '' : 'primary'}
            // 只有一集能選（第一次玩）就直接開始，不出現只有一列的清單（設計師 #452）。
            onClick={() => (playable.length === 1 ? newGame(playable[0]) : setPicking(!picking))}
            aria-expanded={playable.length === 1 ? undefined : picking}
          >
            {t('新遊戲')}
          </button>
          {picking && (
            <ul className="stack slots">
              {Object.entries(episodeMeta)
                .filter(([id]) => playable.includes(id))
                .map(([id, ep]) => (
                  <li key={id}>
                    <button className="slot" onClick={() => newGame(id)}>
                      <strong>{t('第 {n} 集', { n: ep.number })}</strong>
                      <span className="muted">{t(ep.title)}</span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
          <button onClick={() => setLoading(!loading)} aria-expanded={loading}>
            {t('讀取存檔')}
          </button>
          {loading && <SlotList slots={['auto', ...SLOTS]} verb="讀取" onPick={load} />}
          <button onClick={() => setCredits(!credits)} aria-expanded={credits}>
            {t('製作群')}
          </button>
          {credits && <Credits />}
          {shell && <button onClick={shell.quit}>{t('離開遊戲')}</button>}
          {/* 系統原型是開發用的單場劇本，玩家看不到（評測 v98）；網址帶 ?proto 才列出來（e2e/prototype.spec.ts）。 */}
          {proto && (
            <button className="link" onClick={openProto}>
              {t('系統原型（證據板、彈劾、陪審團）')}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
