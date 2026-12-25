import { useCaseTerms } from './terms';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import type { TrialScene } from '../engine/episode/schema';
import * as trial from '../engine/episode/trial';
import { lineFor } from '../engine/episode/branch';
import {
  anchoredClaims,
  keptPromises,
  promisesOf,
  branchContext,
  courtScene,
  courtArgs,
  evidence,
  presentedLine,
  deskSceneOf,
  deskState,
  exposedFrom,
  rulingsIn,
  trialState,
  useEpisode,
} from '../engine/game';
import { termsOf, type Jury } from '../engine/jury';
import type { Tag } from '../engine/schema';
import { useSettings } from '../engine/settings';
import { play } from '../engine/sound';
import { useT } from '../i18n';
import { CardPick, EvidenceDrawer, RAIL } from './Evidence';
import { JuryBox, lookOf } from './jury/JuryBox';
import { poseFor } from './jury/silhouette';
import { juryReacts, useJuryInsert } from './court/juryInsert';
import { useScope } from './lang';
import { Stamp } from './Marks';
import { Speech } from './Portrait';
import { batesOf, CourtRecord, useCourtEntries } from './Record';
import type { Cue } from './record';
import { Shell, StageShell, Tabs } from './Shell';
import { useMenu } from './GameMenu';
import { CourtCast } from './jury/CourtFace';
import { Recap } from './ActCard';
import { reducedMotion } from './a11y';
import { msOf, type At, type ObjectionBeat, type Tok } from './court/beat';
import { useFlat, useNarrow, useQuery } from './useQuery';
import { CourtIntro, useCourtIntro } from './court/CourtIntro';
import { Exhibit } from './court/Exhibit';
import { Redirect } from './court/Redirect';
import { CourtCamera, type Shot, type WitnessState } from './court/CourtCamera';
import { opensCourt } from './court/opensCourt';
import { episodeOf } from '../engine/game';
import { fitDots, fitLine, prose } from './prose';
import { teach, useTaught } from './taught';
import { leakStatus } from './leak';
import { useShallow } from 'zustand/react/shallow';

/**
 * 法庭裡的陪審團（設定集第 8.4、10.1 章）：剪影替身與四階影子。桌機放在中間欄（HUD 的位置），
 * 手機收成刻痕條釘在筆錄下面，點開才看臉——展開的面板會把詰問的按鈕推出畫面。
 */
function CourtJury({
  scene,
  jury,
  deltas,
  eventKey,
  collapsible,
}: {
  scene: TrialScene;
  jury: Jury;
  deltas: Jury;
  eventKey: number;
  collapsible?: boolean;
}) {
  const t = useT();
  const episode = useEpisode((s) => s.progress.episode);
  const over = scene.jurors.filter((j) => (jury[j.id] ?? 0) >= scene.threshold).length;
  return (
    <JuryBox
      episode={episode}
      jurors={scene.jurors}
      jury={jury}
      deltas={deltas}
      eventKey={eventKey}
      threshold={scene.threshold}
      collapsible={collapsible}
      summary={t('{over} / {total} 傾向{yes}', {
        over,
        total: scene.jurors.length,
        yes: t(termsOf(scene).yes),
      })}
      yes={t(termsOf(scene).yes)}
    />
  );
}

/** 審判場的機位：證人席、法官席，加上陪審反應那一拍的陪審席。 */
const COURT_CAMS = ['witness', 'bench', 'jury'] as const;
/** 第 1 集多一個辯方席：出示論點時盧卡斯開口。 */
const EP1_CAMS = [...COURT_CAMS, 'defense'] as const;

/** 兩下的距離不到這麼多 px，算按在同一個位置。 */
const SAME_SPOT = 8;

/** 左欄放不下 2×6、56×70 的陪審團面板（376 寬）的寬度：收成刻痕條，點開用 48×60（設定集第 10 章 :16）。 */
const useCompactJury = () => useQuery('(max-width: 1179px)');

/** 生效中的裁定列成一句。卡名是「裁定：…」，前面已經寫了「已生效的裁定：」，不重複。 */
const rulingNames = (rulings: string[], tr: (s: string) => string, sep: string) =>
  rulings.map((r) => tr(r).replace(/^[^：:]+[：:]\s*/, '')).join(sep);

/** 出示論點的第一拍沒量到字幕長度時最多停多久。 */
const PRESENT_CAP = 12_000;
/** 法官那句字幕一直沒出現時，耐心最多晚這麼久才變。 */
const HELD_CAP = 9_000;
/** 法官的字幕出現後過多久才變。 */
const HELD_LAG = 200;

/**
 * 出示論點的第一拍（Issue #819，設計師 #4 裁定）：切辯方席，盧卡斯說一句，那張卡同時出現；說完才真的出示，
 * 硬切回證人的近景。拿對拿錯演法一樣、停一樣久，證人開口之前看不出來。
 */
function usePresentBeat() {
  const [show, setShow] = useState<{ card: string; text: string; n: number } | null>(null);
  const timer = useRef(0);
  const then = useRef<(() => void) | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const finish = useCallback(() => {
    const go = then.current;
    if (!go) return;
    clearTimeout(timer.current);
    then.current = null;
    setShow(null);
    go();
  }, []);
  const start = useCallback(
    (line: { card: string; text: string }, go: () => void) => {
      if (then.current) return;
      then.current = go;
      setShow((s) => ({ ...line, n: (s?.n ?? 0) + 1 }));
      timer.current = window.setTimeout(finish, PRESENT_CAP);
    },
    [finish],
  );
  /** 字幕量出這一句讀完要多久。 */
  const onSaid = useCallback(
    (ms: number) => {
      if (!then.current || ms <= 0) return;
      clearTimeout(timer.current);
      timer.current = window.setTimeout(finish, ms);
    },
    [finish],
  );
  return [show, start, onSaid, finish] as const;
}

/**
 * 有人先開口、法官後開口的一批（異議）：法官耐心和陪審團等法官說話那一刻才變，
 * 不然燈管先暗一根，等於先說你錯了（Issue #819）。
 */
function useHeldTallies(st: trial.TrialState) {
  const now = {
    key: st.said ?? st.log.length,
    patience: st.patience,
    jury: st.jury,
    deltas: st.deltas,
  };
  const [last, setLast] = useState(now);
  const [held, setHeld] = useState<typeof now | null>(null);
  if (last.key !== now.key) {
    const batch = st.log.slice(-Math.max(1, now.key - last.key));
    setLast(now);
    setHeld(now.key > last.key && batch.findIndex((l) => l.who === trial.JUDGE) > 0 ? last : null);
  }
  // 晚一點點才變：重畫整個面板不跟法官那句字幕淡入搶同一格（CPU 慢時字幕會少看一百多毫秒）。
  const timer = useRef(0);
  const release = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHeld(null), HELD_LAG);
  }, []);
  useEffect(() => {
    if (!held) return;
    timer.current = window.setTimeout(() => setHeld(null), HELD_CAP);
    return () => clearTimeout(timer.current);
  }, [held]);
  return [held ?? now, release] as const;
}

/** 異議窗：預設回合制，設定裡可以改成限時（企劃書 6.9.5 與 6.14 的輔助選項）。 */
function ObjectionWindow({
  scene,
  rulings,
  onPass,
  onObject,
  live = true,
}: {
  scene: TrialScene;
  rulings: string[];
  onPass: () => void;
  onObject: (r: trial.Objection) => void;
  /** 桌機：窗沒開時它還疊在提示框底下撐住那一格的高度，不計時、不能按、讀屏不讀。 */
  live?: boolean;
}) {
  const seconds = useSettings((s) => s.objectionSeconds);
  const t = useT();
  const scope = useScope();
  const [left, setLeft] = useState(seconds);
  // 選單開著或切到別的分頁時暫停倒數，回來接著算；不然回來時已經被記成不異議（上線前審查 C12，#386）。
  const paused = useMenu((m) => m.open !== null);
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  const restMs = useRef(seconds * 1000);
  // 換一題（onPass 換了）或窗重新打開：從頭算。這個要排在下面計時之前。
  useEffect(() => {
    restMs.current = seconds * 1000;
  }, [seconds, onPass, live]);
  useEffect(() => {
    if (!seconds || !live || paused || hidden) return;
    let last = performance.now();
    const spend = () => {
      const now = performance.now();
      restMs.current -= now - last;
      last = now;
    };
    const timer = setInterval(() => {
      spend();
      const rest = Math.ceil(restMs.current / 1000);
      if (rest <= 0) {
        clearInterval(timer);
        onPass();
      } else setLeft(rest);
    }, 250);
    return () => {
      spend();
      clearInterval(timer);
    };
  }, [seconds, onPass, live, paused, hidden]);
  const reasons = trial.objectionsFor(scene, rulings);
  const inEffect = rulingNames(rulings, (r) => t(r, scope), t('、'));
  return (
    <section
      className="panel objection"
      aria-label={t('異議')}
      data-off={live ? undefined : ''}
      aria-hidden={live ? undefined : true}
      inert={!live}
    >
      {/* 「不異議」放在標題列：法庭中欄還有鏡頭條和陪審團，整個面板要在一屏內，不捲動（設計師 P3 裁定 5）。 */}
      <div className="panel-head">
        <h2>{t('要異議嗎？')}</h2>
        {seconds > 0 && <span className="muted">{t('{n} 秒', { n: Math.max(0, left) })}</span>}
        <button className="pass" onClick={onPass}>
          {t('不異議')}
        </button>
      </div>
      <div className="row" data-n={reasons.length}>
        {reasons.map((r) => (
          <button
            key={r}
            onClick={() => {
              play('object');
              onObject(r);
            }}
          >
            {t(r)}
          </button>
        ))}
      </div>
      {rulings.length > 0 && (
        <p className="in-effect muted small">
          {t('已生效的裁定：{rulings}', { rulings: inEffect })}
        </p>
      )}
    </section>
  );
}

/** 法庭畫面：說話者頭像是剪影替身（P4-2）。 */
/**
 * 法官耐心燈管（設定集第 10.2、10.6 章）：熄一根是一次降到 0、不閃；最後一根熄掉時閃兩下。
 * 閃不閃、漸不漸暗都交給 court.css 讀 html[data-photosafe]／html[data-reduced-motion]。
 */
function Tubes({ n, max }: { n: number; max: number }) {
  const [prev, setPrev] = useState(n);
  const [spent, setSpent] = useState(false);
  if (n !== prev) {
    setPrev(n);
    setSpent(n <= 0 && prev > 0);
  }
  return (
    <span className="pips" aria-hidden>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < n ? 'pip on' : spent && i === 0 ? 'pip spent' : 'pip'} />
      ))}
    </span>
  );
}

/** 這一項證詞的下場。沒推翻的說差在哪：鎖得太鬆，或論點早就洩漏。 */
function claimResult(c?: trial.ClaimState): string {
  if (c?.result === 'impeached') return '彈劾成功';
  if (c?.result === 'softened') return c.lock === 'weak' ? '證詞留了退路' : '對方早有準備';
  return c?.tried ? '出示過，沒有彈劾成功' : '沒有對質';
}

/** 異議那一拍走到哪了（court/beat.ts 的節拍表）：type 打字、black 一刀黑、bench 法官席、back 切回、answer 證人照答。 */
type Phase = 'type' | 'black' | 'bench' | 'back' | 'answer';

/**
 * 招牌時刻的鏡頭與輸入鎖：筆錄交出節拍表（照樣式表上的權杖換算），這裡照表切機位；
 * 整拍走完才把主按鈕還給玩家（設定集 10.3：這一拍裡輸入鎖住）。
 */
function useObjectionBeat() {
  const [beat, setBeat] = useState<{ t: ObjectionBeat; phase: Phase } | null>(null);
  const timers = useRef<number[]>([]);
  // 法官的裁定（可能分成好幾張字幕）全部讀完要多久：字幕量過回報；切回證人要等它讀完。
  const judgeRead = useRef(0);
  // 法官的第一張裁定字幕真的開始出現的時刻（performance.now）；字幕靠 CSS 計時，瀏覽器忙時會比這裡的計時器晚，
  // 切回證人要等字幕從它自己出現起讀滿（關卡 2 對 58fc5fb）。
  const judgeShown = useRef(0);
  const clear = () => {
    timers.current.forEach((id) => clearTimeout(id));
    timers.current = [];
  };
  useEffect(() => clear, []);
  const start = useCallback((t: ObjectionBeat, read: (tok: Tok) => number) => {
    clear();
    const root = document.documentElement.style;
    root.setProperty('--dur-judge-read', '0ms');
    judgeShown.current = 0;
    setBeat({ t, phase: 'type' });
    const t0 = performance.now();
    // 計時照節拍表從按下那一刻起算；已經過去的時間扣掉，後面的時間點讀最新的權杖。
    const at = (when: typeof t.black, f: () => void) =>
      timers.current.push(
        window.setTimeout(f, Math.max(0, msOf(when, read) - (performance.now() - t0))),
      );
    const go = (phase: Phase) => () => setBeat((b) => (b ? { ...b, phase } : b));
    at(t.black, go('black'));
    at(t.bench, () => {
      go('bench')();
      // 法官席開始時字幕早已量好：讀完的時間比筆錄上法官那幾行加沉默長，就把差額補在法官說完之後，
      // 筆錄（同一個權杖）與後面的計時一起順延。
      const base = msOf(t.back, (k) => (k === 'judge-read' ? 0 : read(k))) - msOf(t.judge, read);
      root.setProperty('--dur-judge-read', `${Math.max(0, judgeRead.current - base)}ms`);
      const back = () => {
        go('back')();
        at(t.rest, go('answer'));
        at(t.end, () => setBeat(null));
      };
      at(t.back, function waitRead() {
        // 字幕從自己第一張出現起要讀滿 judgeRead；還沒滿就把差額補進同一個權杖（筆錄與後面的計時一起順延），再等一次。
        const wait = judgeShown.current
          ? judgeShown.current + judgeRead.current - performance.now()
          : 0;
        if (wait <= 0) return back();
        const extra = parseFloat(root.getPropertyValue('--dur-judge-read')) || 0;
        root.setProperty('--dur-judge-read', `${extra + wait}ms`);
        at(t.back, waitRead);
      });
    });
  }, []);
  const onJudgeRead = useCallback((ms: number) => {
    judgeRead.current = ms;
  }, []);
  const onJudgeShown = useCallback(() => {
    if (!judgeShown.current) judgeShown.current = performance.now();
  }, []);
  return [beat, start, onJudgeRead, onJudgeShown] as const;
}

/** 這一刻的鏡頭：減少動態時不切黑，直接（淡入）換到下一個機位。 */
function shotOf(phase: Phase | undefined): Shot {
  const rm = reducedMotion();
  if (phase === 'black') return rm ? 'bench' : 'black';
  if (phase === 'bench') return 'bench';
  if (phase === 'back') return rm ? 'witness' : 'black';
  return 'witness';
}

/**
 * 出示成立的那一拍（Issue #354，設計師裁定 i354-scene-looks/designer-rulings.md）：證人席從鋪陳走到對質
 * （build→confront 的影子爬升），停到證人的話逐行出完，再停一拍法官席的沉默（--dur-bench-hold），才換回下一項證詞。
 * 這一拍裡輸入鎖住，和異議那一拍一樣。只有出示成立才演；不成立照舊用筆錄上的回饋，鏡頭不動。
 * 第 10.4 章整段（證物推進光池、貼紙、頁行浮出）之後再做。
 */
/** 旁白開始印進筆錄的時間點（這一批開播後幾毫秒），筆錄的 CSS 讀 --dur-said。 */
function said(ms: number) {
  document.documentElement.style.setProperty('--dur-said', `${Math.round(ms)}ms`);
}

function useConfrontBeat(subsShown: { current: boolean }) {
  const [held, setHeld] = useState(false);
  const waiting = useRef(false);
  const timer = useRef(0);
  const after = useRef<(() => void) | null>(null);
  /** 這一批開播的時刻、要等到開播後幾毫秒（筆錄逐行出完與字幕播完取晚的）、最後停的那一拍。 */
  const clock = useRef<{ t0: number; end: number; hold: number } | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const arm = useCallback(() => {
    const c = clock.current;
    if (!c) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        clock.current = null;
        setHeld(false);
        after.current?.();
        after.current = null;
      },
      Math.max(0, c.t0 + c.end + c.hold - performance.now()),
    );
  }, []);
  /** 按下出示、而且成立：鏡頭先換到對質，等筆錄交出這一批要逐行出多久。then：鬆開以後要做的事（跳下一項證詞）。 */
  const start = useCallback((then: () => void) => {
    clearTimeout(timer.current);
    clock.current = null;
    after.current = then;
    waiting.current = true;
    setHeld(true);
  }, []);
  /** 筆錄交出這一批逐行出完的時間點：照它加一拍沉默後鬆開。 */
  const onBatch = useCallback(
    (at: At, read: (tok: Tok) => number) => {
      if (!waiting.current) return;
      waiting.current = false;
      const c = { t0: performance.now(), end: msOf(at, read), hold: read('bench-hold') };
      clock.current = c;
      said(c.end + c.hold);
      arm();
    },
    [arm],
  );
  /** 字幕量出這一批鏡頭裡的話播完要多久（在筆錄交出這一批之後才到）：比筆錄晚就停到字幕播完再加一拍（設計師 i354-confront）。 */
  // 字幕看得到的時候（桌機鏡頭條、手機插入鏡頭打開時）：同一批裡證人回答後的旁白，等證人的字幕播完才印進筆錄；
  // 對質那一拍等停格結束才印（設計師 i354-confront：旁白不能在證人話說完前替這一拍下結論）。
  const onSaid = useCallback(
    (ms: number) => {
      const shown = subsShown.current ? ms : 0;
      const c = clock.current;
      if (!c) return said(shown);
      if (shown > c.end) {
        c.end = shown;
        arm();
      }
      said(c.end + c.hold);
    },
    [arm, subsShown],
  );
  /** 玩家不等了（換證詞、詰問完畢）：這一拍當場結束，那一下照算。 */
  const release = useCallback(() => {
    clearTimeout(timer.current);
    waiting.current = false;
    clock.current = null;
    after.current = null;
    setHeld(false);
  }, []);
  return [held, start, onBatch, onSaid, release] as const;
}

export function Courtroom({ scene }: { scene: TrialScene }) {
  return (
    <CourtCast>
      <CourtroomScreen scene={scene} />
    </CourtCast>
  );
}

function CourtroomScreen({ scene: raw }: { scene: TrialScene }) {
  const {
    progress,
    advance,
    nextQuestion,
    letPass,
    object,
    toCross,
    lock,
    setup,
    confront,
    badger,
    finishTrial,
    airRedirect,
  } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      advance: s.advance,
      nextQuestion: s.nextQuestion,
      letPass: s.letPass,
      object: s.object,
      toCross: s.toCross,
      lock: s.lock,
      setup: s.setup,
      confront: s.confront,
      badger: s.badger,
      finishTrial: s.finishTrial,
      airRedirect: s.airRedirect,
    })),
  );
  // 上場的是遴選留下的陪審團，法官耐心也已經扣過遴選時的失誤。
  const scene = courtScene(progress, raw);
  const st = trialState(progress, scene);
  const terms = useCaseTerms();
  const t = useT();
  const scope = useScope();
  const [intro, setIntro] = useState(st.log.length === 0);
  // 最後一句話（再主詰問的反擊、或玩家的收尾）落地後，先停在筆錄上讓人看完，點了才進休庭。
  const [recess, setRecess] = useState(st.stage === 'done' && (st.aired || !trial.redirectOf(st)));
  // 檢方的再主詰問在庭上演完才休庭（#763）。詰問被打斷時（緘默權、法官叫停），先停在打斷的那一刻，按了才往下演。
  const redirect = recess ? null : trial.redirectOf(st);
  const [playing, setPlaying] = useState(false);
  // 一次只處理一項證詞，預設停在還沒打完的那一項。
  const pending = scene.witness.claims.find((c) => st.claims[c.id]?.result === 'none');
  const [pick, setPick] = useState<string>(pending?.id ?? scene.witness.claims[0].id);
  const record = useCourtEntries(
    redirect ? st.log.slice(0, redirect.from) : st.log,
    scene.witness.name,
    st.stricken && !redirect,
  );
  const bates = batesOf(progress, raw.id);
  // 操作說明只陪第一次（taught.ts）：出示過論點，之後就不再寫字教。
  const teachPresent = useTaught('present');
  const narrow = useNarrow();
  // 直式手機主詰問：鏡頭從頂列鋪到底列，操作浮在下半（Issue #593）；交互詰問清單長，鏡頭留 16:9。
  const tall = !useFlat() && narrow && st.stage === 'direct';
  const courtIntro = useCourtIntro(scene.id);
  const compactJury = useCompactJury();
  // 寬螢幕（≥1440）交互詰問時證據欄預設開著；其他寬度收成按鈕。
  const docked = useQuery(RAIL);
  const lastAsk = useRef<{ x: number; y: number; at: number; held: boolean } | null>(null);
  // 手離開過上一下的位置（捲動清單、滑鼠移開又移回來），下一下就是新的一下，位置剛好一樣也算數（Issue #766）。
  useEffect(() => {
    const forget = () => {
      lastAsk.current = null;
    };
    const move = (e: PointerEvent) => {
      const was = lastAsk.current;
      if (was && Math.hypot(e.clientX - was.x, e.clientY - was.y) >= SAME_SPOT) forget();
    };
    // 手指開始捲動時，瀏覽器會把那根手指的 pointer 收掉（pointercancel）。
    addEventListener('pointercancel', forget);
    addEventListener('wheel', forget, { passive: true });
    addEventListener('pointermove', move);
    return () => {
      removeEventListener('pointercancel', forget);
      removeEventListener('wheel', forget);
      removeEventListener('pointermove', move);
    };
  }, []);
  // 「詰問完畢」按了一下，正在問是不是真的要結束。
  const [ending, setEnding] = useState(false);
  const [beat, startBeat, onJudgeRead, onJudgeShown] = useObjectionBeat();
  const subsShown = useRef(true);
  const [confronting, startConfront, onBatch, onSaid, endConfront] = useConfrontBeat(subsShown);
  const [show, startShow, onShowSaid, skipShow] = usePresentBeat();
  const [tallies, releaseTallies] = useHeldTallies(st);
  // 招牌時刻裡（異議、出示論點）輸入鎖住。
  const playingOut = confronting || !!show;
  const busy = !!beat || playingOut;
  // 辯方席上坐的是盧卡斯和伊森：第 2 集沒有這個機位，留在證人席（設計師 #4）。
  const ep1 = progress.episode === 'ep1';
  const base: Shot = show && ep1 ? 'defense' : shotOf(beat?.phase);
  // 陪審反應插一拍陪審席 B（court-cams-system §2）：證人那句話播完、不在異議或出示那一拍裡、距上次切鏡夠久。
  const [reacting, onSaidJury] = useJuryInsert(
    st.said ?? st.log.length,
    !redirect && juryReacts(st.jury, st.deltas, scene.threshold),
    busy,
    base,
  );
  const onSaidBoth = useCallback(
    (ms: number) => {
      onSaid(ms);
      onSaidJury(ms);
    },
    [onSaid, onSaidJury],
  );
  // 手機插入的鏡頭：一刀黑起打開；成立時法官說完就收，駁回時留到證人答完。
  // 出示成立那一拍也打開，證人的話出完就收。
  // 手機重排（設計師 v99 裁定）：鏡頭常駐在頂端，插入鏡頭退役；這個值只剩桌機不用。
  const insertOpen =
    narrow ||
    confronting ||
    (!!beat &&
      (beat.phase === 'black' ||
        beat.phase === 'bench' ||
        (!beat.t.sustained && (beat.phase === 'back' || beat.phase === 'answer'))));
  // 字幕看得到才讓旁白等字幕（手機插入鏡頭收著時沒有字幕）。
  useLayoutEffect(() => {
    subsShown.current = !narrow || insertOpen;
  });
  // 手機：筆錄收成抽屜（字幕只放最新一句，前面的句子在這裡），點「筆錄」打開。
  const [recOpen, setRecOpen] = useState(false);
  // 異議窗一出現，抽屜自動收起（設計師 v100 裁定 G4）；窗開著時再打開，抽屜只蓋鏡頭那一格。
  const [hadWindow, setHadWindow] = useState(st.window);
  if (hadWindow !== st.window) {
    setHadWindow(st.window);
    if (st.window) setRecOpen(false);
  }
  // 手機：點字幕框＝這一批直接攤開（取代「立即顯示全文」鈕，同對白場景的手勢）。
  const skipRef = useRef<(() => void) | null>(null);
  // 桌機：Esc 收起筆錄（選單或對話框開著時 Esc 是它們的）。
  useEffect(() => {
    if (narrow || !recOpen) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || useMenu.getState().open !== null) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      setRecOpen(false);
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [narrow, recOpen]);
  // 桌機右欄的證據：寬螢幕在交互詰問預設開著（出示論點時對照），其餘收成一顆按鈕；換階段回到預設。
  const [evPick, setEvPick] = useState<{ stage: string; open: boolean } | null>(null);
  const evOpen = evPick?.stage === st.stage ? evPick.open : st.stage === 'cross' && docked;
  // 交互詰問的左欄要放證詞與三步驟：視窗不夠高時陪審團收成刻痕條，把高度讓給論點清單。
  const shortCross = useQuery('(max-height: 960px)') && st.stage === 'cross';
  const [cues, setCues] = useState<Cue[]>([]);

  // 手上確認過的論點，用來對質。論點的強度與標籤定義在調查那一幕的疑問裡。
  const deskScene = deskSceneOf(progress);
  const args = courtArgs(progress);
  const deskDone = deskScene ? deskState(progress, deskScene) : null;
  // 談判攤牌過、或錄取時問到底牌話題的論點，對方已經備好反擊，衝擊減半（企劃書 6.8）。
  const leaks = exposedFrom(progress);

  const opensHere = opensCourt(episodeOf(progress).scenes, progress.scene);
  const enter = () => {
    if (opensHere) play('gavel');
    setIntro(false);
  };
  const enterLabel = opensHere ? '開庭' : '傳喚證人';
  if (intro && courtIntro && scene.intro.length > 0)
    return (
      <CourtIntro
        scene={scene.id}
        text={`${t(scene.act, scope)}${t('・')}${t(scene.day, scope)}`}
        lines={scene.intro}
        done={enterLabel}
        onDone={enter}
      />
    );
  if (intro)
    return (
      <>
        <main className="scene court-call">
          <p className="eyebrow">
            <span>{fitLine(`${t(scene.act, scope)}${t('・')}${t(scene.day, scope)}`)}</span>
          </p>
          <div className="lines">
            <Recap />
            {scene.intro.map((l, i) => (
              <Speech key={i} line={l} />
            ))}
          </div>
          <button className="primary next" onClick={enter}>
            {t(enterLabel)}
          </button>
        </main>
      </>
    );

  if (redirect && playing)
    return (
      <Redirect
        scene={scene}
        st={st}
        onDone={() => {
          airRedirect();
          setRecess(true);
        }}
      />
    );

  const lastWitness = st.log.map((l) => l.who).lastIndexOf(scene.witness.name);
  const tail = Math.min(
    st.log.length,
    lastWitness < 0 ? 4 : Math.max(4, Math.min(6, st.log.length - lastWitness)),
  );

  if (st.stage === 'done' && recess)
    return (
      <>
        <main className="scene recess-page">
          <p className="eyebrow">{t('休庭')}</p>
          {/* 詰問的最後幾句話——高潮就在這裡，放在第一屏，數字排在後面（體驗評測）。 */}
          {/* 從證人的最後一句開始放（至少四句、最多六句）：整場都放上去，高潮會掉到第一屏外；
              只切最後四句，證人拒答那一句又會被折進去（體驗評測 v88）。前面的收進折疊。 */}
          {/* 桌機高度夠：整份攤開成一張撐滿的紙，翻到最後一頁，前面的往上捲（設計師 PR 709）。 */}
          {narrow && tail < st.log.length && (
            <details className="earlier">
              <summary>{t('前面的筆錄（{n} 句）', { n: st.log.length - tail })}</summary>
              <CourtRecord
                entries={record}
                until={st.log.length - tail}
                bates={bates}
                className="full"
              />
            </details>
          )}
          {narrow ? (
            <CourtRecord
              entries={record}
              from={st.log.length - tail}
              bates={bates}
              className="full"
            />
          ) : (
            <CourtRecord entries={record} sheet fit bates={bates} />
          )}
          {/* 一列一組（div 包 dt＋dd）：窄螢幕放不下時數值整個換到標籤下一行，不在字中間斷（第二道關卡 7075839 舊問題 9）。 */}
          <dl className="stats recess-stats">
            <div>
              <dt>{t('成功彈劾')}</dt>
              <dd>
                {st.impeachments} / {scene.witness.claims.length}
              </dd>
            </div>
            {/* 每一項證詞的下場：0/2 是差在哪，不只給總數（第二道關卡 95829a6）。 */}
            {!st.stricken &&
              scene.witness.claims.map((c) => (
                <div key={c.id} className="claim-row">
                  <dt>{prose(t('「{text}」', { text: t(c.text, scope) }))}</dt>
                  <dd>{t(claimResult(st.claims[c.id]))}</dd>
                </div>
              ))}
            {/* 成立的異議（問題塗黑、證人沒答）和整段刪除的證詞都算：筆錄上塗成黑條的就是這些。 */}
            <div>
              <dt>{t('法官刪掉的問答')}</dt>
              <dd>{t('{n} 處', { n: st.struck })}</dd>
            </div>
            <div>
              <dt>{t('剩餘法官耐心')}</dt>
              <dd>
                {Math.max(0, st.patience)} / {raw.patience}
              </dd>
            </div>
            <div>
              <dt>{t('調查花掉的工時')}</dt>
              <dd>{deskDone && deskScene ? `${deskDone.spent} / ${deskScene.hours}` : '—'}</dd>
            </div>
          </dl>
          <CourtJury scene={scene} jury={st.jury} deltas={{}} eventKey={0} />
          <div className="lines">
            {scene.outro.map((l, i) => (
              <Speech key={i} line={lineFor(l, branchContext(progress))} />
            ))}
          </div>
          <button className="primary next" onClick={advance}>
            {t('繼續')}
          </button>
        </main>
      </>
    );

  const claim = scene.witness.claims.find((c) => c.id === pick) ?? scene.witness.claims[0];
  // 陪審席鏡頭裡的人：遴選選出的順序（scene.jurors），姿勢照現在的值。
  const juryLooks = scene.jurors.map((j) => lookOf(progress.episode, j.id));
  const juryPoses = scene.jurors.map((j) => poseFor(tallies.jury[j.id] ?? j.start));
  const anchored = anchoredClaims(progress);
  const promised = promisesOf(progress).promises;
  const kept = keptPromises(progress);
  const cs = st.claims[claim.id];
  // 鏡頭：證人席的光照目前這項證詞走到哪一步（第 10.4 章：鎖定、鋪陳；對質那一刻歸出示對質那一拍）。
  const shot: Shot = reacting ? 'jury' : base;
  const witnessState: WitnessState =
    st.pleaded && !redirect
      ? 'fifth'
      : confronting
        ? 'confront'
        : st.stage === 'cross' && cs
          ? cs.setup
            ? 'build'
            : cs.lock !== 'none'
              ? 'lock'
              : 'default'
          : 'default';
  const camera = {
    shot,
    witness: scene.witness.name,
    state: witnessState,
    patience: tallies.patience,
    scene: raw.id,
    cues: show
      ? [{ key: `present-${show.n}`, who: trial.YOU, text: t(show.text, scope), at: '0s' }]
      : cues,
    onJudgeRead,
    onJudgeShown: () => {
      onJudgeShown();
      releaseTallies();
    },
    onSaid: show ? onShowSaid : onSaidBoth,
    cams: ep1 ? EP1_CAMS : COURT_CAMS,
    jurors: juryLooks,
    poses: juryPoses,
  };
  /** 點鏡頭：盧卡斯那句直接說完；其他時候這一批直接攤開。 */
  const skip = () => (show ? skipShow() : skipRef.current?.());
  const rulings = rulingsIn(progress);
  // 桌機主詰問：提示、主按鈕和異議窗共用鏡頭條上面那一格；手機照舊，主按鈕在底列。
  const slot = !narrow && st.stage === 'direct';
  // 這一格只說現在是誰在問；怎麼提異議，羅根開庭前講過，異議窗自己會問（#597）。
  const examiner = t(scene.examiner ?? terms.other, scope);
  const nowLine = t('{who}直接詰問中。', { who: examiner });
  const prompt = <p className="muted">{nowLine}</p>;
  const objectOnce = (r: trial.Objection) => {
    object(r);
  };
  const recessOnce = () => {
    if (redirect) setPlaying(true);
    else setRecess(true);
  };
  const last = st.i >= scene.witness.direct.length;
  const listen = (
    <>
      {/* 對方問完了就只剩一件事可做：一個鈕，不再並排兩個同樣會進交互詰問的。 */}
      <button
        className={`primary wide${beat ? ' locked' : ''}`}
        inert={!!beat}
        onClick={last ? toCross : nextQuestion}
      >
        {fitLine(t(last ? '開始交互詰問' : '聽下一個問題'))}
      </button>
    </>
  );

  const who = (
    <p className="eyebrow">
      {/* 包成一段：eyebrow 是 flex，分開放會在「・」前後各多一格間距。 */}
      <span>
        <strong>{fitLine(t(scene.witness.name, scope))}</strong>
        {t('・')}
        {fitDots(t(scene.witness.role, scope).split('・'), t(scene.witness.role, scope))}
      </span>
    </p>
  );
  // 上限用劇本寫的那個數：審前扣掉的那幾格是暗的，不是整條變短（#729）。
  const patience = (
    <p
      className="patience"
      aria-label={t('法官耐心 {a} / {b}', { a: tallies.patience, b: raw.patience })}
    >
      {t('法官耐心')}
      <Tubes n={tallies.patience} max={raw.patience} />
    </p>
  );
  const ious = promised.length > 0 && (
    <ul className="iou-chips" aria-label={t('開場許下的承諾')}>
      {promised.map((p, i) => (
        <li
          key={p.id}
          data-state={kept.includes(p.id) ? 'kept' : 'signed'}
          title={t(p.text, scope)}
        >
          {t('借據 {n}', { n: String(i + 1).padStart(2, '0') })}
          {kept.includes(p.id) ? t('・已兌現') : ''}
        </li>
      ))}
    </ul>
  );
  const claimTabs = st.stage === 'cross' && (
    <Tabs
      label={t('證詞')}
      value={pick}
      // 盧卡斯還在說那一句時不換證詞；證人答話時按了就換，不用等字幕播完（v106 第二道關卡）。
      locked={!!show}
      onPick={(v) => {
        endConfront();
        setPick(v);
      }}
      items={scene.witness.claims.map((c, i) => ({
        id: c.id,
        label: t('證詞 {n}', { n: i + 1 }),
        // 勾只給推翻成功的；問過但沒推翻是一橫（第二道關卡 95829a6：兩個都打勾，結算卻是 0/2）。
        done: st.claims[c.id]?.result === 'impeached',
        spent: st.claims[c.id]?.result === 'softened',
      }))}
    />
  );
  // 自動結束的那一刻：說清楚為什麼停。桌機最後那句話由鏡頭和字幕說，這裡不再抄一次，也等那句話說完才寫出為什麼停
  // （第一次玩的評測 95829a6 第 7 項）；手機的筆錄收在抽屜裡，最後幾句照舊放在這裡（體驗評測）。
  const recessButton = st.stage === 'done' && (
    <button
      className={`primary wide next${busy ? ' locked' : ''}`}
      inert={busy}
      onClick={recessOnce}
    >
      {t(redirect ? '繼續' : '休庭')}
    </button>
  );
  const adjourn = st.stage === 'done' && (
    <section className="panel adjourn" data-off={!narrow && busy ? '' : undefined}>
      <h2>
        {t(
          // 援引緘默權、刪除證詞排在再主詰問後面，還沒演到就不先說。
          st.stricken && !redirect
            ? '證詞全部刪除'
            : st.pleaded && !redirect
              ? '證人援引緘默權'
              : st.patience <= 0
                ? '法官叫停了詰問'
                : '詰問結束',
        )}
      </h2>
      {st.stricken && !redirect && (
        <p className="muted">
          {t('法官把這位證人在這一場說過的話全部從紀錄上拿掉，陪審團不能採用。')}
        </p>
      )}
      {/* 最後三句攤開排（.full）：不是捲動框，不會露出半行。 */}
      {narrow && (
        <CourtRecord
          entries={record}
          from={Math.max(0, record.length - 3)}
          bates={bates}
          className="full"
        />
      )}
    </section>
  );
  // 還有證詞沒對質就喊停，先問一聲。這顆鈕和前一刻的「開始交互詰問」在同一個位置：
  // 再按同一個位置是「繼續詰問」，真的要結束得按上面那一顆，連點才不會跳過整場（v102 第二道關卡）。
  const unasked = scene.witness.claims.filter((c) => st.claims[c.id]?.result === 'none').length;
  const finish = () => {
    finishTrial();
    // 自己喊停的不必再等一拍：檢方有話要問就直接演，沒有就進休庭。
    const now = useEpisode.getState().progress;
    if (trial.redirectOf(trialState(now, courtScene(now, raw)))) setPlaying(true);
    else setRecess(true);
  };
  const finishButton = st.stage === 'cross' && (
    <div className="finish">
      {ending && (
        <div className="finish-ask" role="group" aria-label={t('詰問完畢')}>
          <p>{t('還有 {n} 項證詞沒有對質。結束以後，不能再問這位證人。', { n: unasked })}</p>
          <button onClick={finish}>{t('確定結束詰問')}</button>
        </div>
      )}
      <button
        // 還有話沒問完就不是黃的：最顯眼的那顆不該一直叫人收工（Issue #819）。
        className={`wide${ending || !unasked ? ' primary' : ''}${show ? ' locked' : ''}`}
        inert={!!show}
        onClick={() => {
          endConfront();
          if (ending) setEnding(false);
          else if (unasked) setEnding(true);
          else finish();
        }}
      >
        {t(ending ? '繼續詰問' : '詰問完畢')}
      </button>
    </div>
  );
  // 問完一題，清單往上縮，別的按鈕會補到游標底下：手沒動、一秒內的第二下不算（Issue #594）。
  // 出示論點會扣耐心：手沒動過的第一下一律不算，隔多久都一樣；停一秒再按才是真的要出示。
  const sameSpot = (e: ReactMouseEvent) => {
    setEnding(false);
    // 鍵盤按下的（detail 0）不會按錯位置。
    if (!e.detail || !(e.target as Element).closest('.steps button')) return;
    const was = lastAsk.current;
    const still = was && Math.hypot(e.clientX - was.x, e.clientY - was.y) < SAME_SPOT;
    const costly = !!(e.target as Element).closest('.steps > li:last-child');
    if (still && (e.timeStamp - was.at < 1000 || (costly && !was.held))) {
      e.preventDefault();
      e.stopPropagation();
      // 一般的問題不重新計時：最多等一秒就能再按。
      if (costly) lastAsk.current = { ...was, at: e.timeStamp, held: true };
      return;
    }
    lastAsk.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, held: false };
  };
  const present = (a: (typeof args)[number]) => {
    const go = () => {
      confront(claim.id, a.strength, a.tags as Tag[], a.id);
      // 這一項打完就跳到下一項。筆錄釘在上面，所以換頁不會把剛才的結果藏起來。
      const nx = scene.witness.claims.find(
        (c) => c.id !== claim.id && st.claims[c.id]?.result === 'none',
      );
      const now = useEpisode.getState().progress;
      const done = trialState(now, courtScene(now, raw)).claims[claim.id];
      // 對錯都停在證人的近景，回答播完才跳下一項；論點不對題的這一項還沒打完，留在原地換一個論點。
      startConfront(() => done?.result !== 'none' && nx && setPick(nx.id));
    };
    const line = presentedLine(progress, scene, st, claim.id, a.id);
    if (!line) return go();
    // 上一句字幕收掉：那一拍演完、新的回答還沒印出來之前，不要閃回上一句。
    setCues([]);
    startShow(line, go);
  };
  const exhibit = show && evidence(progress).find((c) => c.id === show.card);
  const shown = exhibit && (
    <div className="present-card" key={show.n}>
      <Exhibit card={exhibit} big />
    </div>
  );
  const claimPanel = st.stage === 'cross' && (
    <section className="panel" inert={playingOut} onClickCapture={sameSpot}>
      <article className="claim">
        <p className="claim-text">{fitLine(t('「{text}」', { text: t(claim.text, scope) }))}</p>
        <ol className="steps">
          {claim.anchor && anchored.includes(claim.anchor) ? (
            <li className="done anchored">
              <Stamp text={t('已定錨')} sm />
              <span>{t('她在錄取筆錄裡已經講死這個說法')}</span>
            </li>
          ) : (
            // 問得比較軟，證人留了退路：和「對質沒打穿」同一種樣子，不是綠的（Issue #737）。
            <li className={cs.lock === 'strong' ? 'done' : cs.lock === 'weak' ? 'soft' : ''}>
              {t('1 鎖定')}
              {cs.lock === 'none' && (
                <div className="stack">
                  <button className="wide" onClick={() => lock(claim.id, 'strong')}>
                    {t((claim.prior ?? claim.lock.strong).q, scope)}
                  </button>
                  {/* 預審筆錄已經把話留下來：只剩引用筆錄這一種問法（#563）。 */}
                  {!claim.prior && (
                    <button className="wide" onClick={() => lock(claim.id, 'weak')}>
                      {t(claim.lock.weak.q, scope)}
                    </button>
                  )}
                </div>
              )}
            </li>
          )}
          <li className={cs.setup ? 'done' : ''}>
            {t('2 鋪陳')}
            {!cs.setup && (
              <button className="wide" onClick={() => setup(claim.id)}>
                {t(claim.setup.q, scope)}
              </button>
            )}
          </li>
          <li
            className={cs.result === 'impeached' ? 'done' : cs.result === 'softened' ? 'soft' : ''}
          >
            {t('3 對質')}
            {cs.result === 'softened' && <span className="why">{t(claimResult(cs))}</span>}
            {cs.result === 'none' && (
              <div className="stack">
                {args.map((a) => (
                  <CardPick
                    key={a.id}
                    item={{ ...a, name: t(a.name, scope), text: t(a.text, scope) }}
                    verb={t('出示')}
                    brief={!narrow && evOpen}
                    status={leakStatus(leaks[a.id], t)}
                    onPick={() => {
                      teach('present');
                      present(a);
                    }}
                  />
                ))}
                {args.length === 0 && <span className="muted">{t('手上沒有論點可以出示。')}</span>}
              </div>
            )}
          </li>
        </ol>
      </article>
      <details>
        <summary>{t('其他問題')}</summary>
        <ul className="stack">
          {scene.witness.irrelevant.map((q, i) => (
            <li key={i}>
              <button className="wide" onClick={() => badger(i)}>
                {t(q.q, scope)}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
  const recordProps = {
    entries: record,
    live: true,
    fit: true,
    bates,
    onBeat: startBeat,
    onBatch,
    beat: busy,
    onCues: setCues,
    skipRef,
    // 筆錄平常收著：每個人說的話都要上字幕，檢方的問題在異議窗開著時一直留著。
    allSubs: true,
  };
  // 換到交互詰問時，點開的陪審團面板收回一條：不然整塊蓋住第一個問題（v102 第二道關卡）。
  const juryKey = st.stage === 'direct' ? 'direct' : 'cross';
  const recordToggle = (
    <button
      type="button"
      className="rec-toggle"
      aria-expanded={recOpen}
      onClick={() => setRecOpen(!recOpen)}
    >
      {t('筆錄')}
    </button>
  );

  // 桌機：鏡頭鋪滿全螢幕，介面浮在上面（設計師 steam-1080p/court/spec.md）。
  if (!narrow) {
    // 切到法官席（連同前後的一刀黑）或陪審席：操作收起來。
    const cut = show
      ? ('present' as const)
      : reacting
        ? ('jury' as const)
        : beat && ['black', 'bench', 'back'].includes(beat.phase)
          ? ('bench' as const)
          : undefined;
    return (
      <StageShell
        screen="court"
        cut={cut}
        sideOpen={evOpen}
        resetKey={pick}
        onSkip={skip}
        camera={
          <>
            <CourtCamera mode="full" {...camera} />
            {shown}
          </>
        }
        top={
          <>
            {who}
            {patience}
            <div className="stage-tools">
              {ious}
              {recordToggle}
            </div>
          </>
        }
        drawer={<CourtRecord {...recordProps} className={`drawer${recOpen ? ' open' : ''}`} />}
        tabs={claimTabs}
        action={finishButton}
        base={
          <CourtJury
            key={juryKey}
            scene={scene}
            jury={tallies.jury}
            deltas={tallies.deltas}
            eventKey={tallies.key}
            collapsible={compactJury || shortCross}
          />
        }
        dock={
          slot ? (
            <div className="court-slot">
              <section
                className="panel court-prompt"
                data-off={st.window ? '' : undefined}
                aria-hidden={st.window || undefined}
                inert={st.window}
              >
                {prompt}
                {rulings.length > 0 && (
                  <p className="muted small">
                    {t('已生效的裁定：{rulings}', {
                      rulings: rulingNames(rulings, (r) => t(r, scope), t('、')),
                    })}
                  </p>
                )}
                <div className="court-prompt-act">{listen}</div>
              </section>
              <ObjectionWindow
                key={st.window ? 'live' : 'off'}
                live={st.window}
                scene={scene}
                rulings={rulings}
                onPass={letPass}
                onObject={objectOnce}
              />
            </div>
          ) : (
            adjourn && (
              <>
                {adjourn}
                {recessButton}
              </>
            )
          )
        }
        side={
          <EvidenceDrawer
            fold={{ open: evOpen, onOpen: (open) => setEvPick({ stage: st.stage, open }) }}
            note={
              teachPresent ? t('庭上隨時可以翻。出示哪一個論點，看的就是這裡的強度。') : undefined
            }
          />
        }
      >
        {claimPanel}
      </StageShell>
    );
  }

  return (
    <Shell
      resetKey={st.stage === 'direct' ? st.stage : pick}
      head={
        <header className="panel-head bench">
          {who}
          {patience}
          {ious}
        </header>
      }
      tabs={
        <>
          {recordToggle}
          <div className={`cam-tap${tall ? ' tall' : ''}`} onClick={skip}>
            <CourtCamera mode={tall ? 'tall' : 'insert'} open {...camera} />
            {shown}
          </div>
          <CourtRecord
            {...recordProps}
            className={`drawer${recOpen ? ' open' : ''}${st.window ? ' over-cam' : ''}`}
          />
          <CourtJury
            key={juryKey}
            scene={scene}
            jury={tallies.jury}
            deltas={tallies.deltas}
            eventKey={tallies.key}
            collapsible={compactJury}
          />
          {claimTabs}
        </>
      }
      foot={
        <>
          <EvidenceDrawer
            note={
              teachPresent ? t('庭上隨時可以翻。出示哪一個論點，看的就是這裡的強度。') : undefined
            }
          />
          {/* 底列順序跟其他階段一樣：「證據」在左，主鈕在右（設計師 v100 裁定 G12）。 */}
          {recessButton}
          {finishButton}
          {st.stage === 'direct' && !st.window && listen}
        </>
      }
    >
      {adjourn}
      {st.stage === 'direct' &&
        (st.window ? (
          <ObjectionWindow scene={scene} rulings={rulings} onPass={letPass} onObject={objectOnce} />
        ) : (
          prompt
        ))}
      {claimPanel}
    </Shell>
  );
}
