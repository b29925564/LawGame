import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Jury } from '../../engine/jury';
import type { ClosingScene, Line } from '../../engine/episode/schema';
import {
  closingArgs,
  closingState,
  closingSteps,
  exposedArgs,
  juryAfterTrial,
  useEpisode,
} from '../../engine/game';
import { useT } from '../../i18n';
import { reducedMotion } from '../a11y';
import { LUCAS } from '../cast';
import { termsOf } from '../../engine/jury';
import { JuryBox } from '../jury/JuryBox';
import { useSubs } from '../SubCard';
import { useSettings } from '../../engine/settings';
import { voTiming } from '../voTiming';
import { CourtCamera } from './CourtCamera';
import { plateCrop, useView } from './CourtPlate';
import c1W from './closing/closing-c1.webp';
import c1A from './closing/closing-c1.avif';
import c1P from './closing/closing-c1-people.webp';
import c2W from './closing/closing-c2.webp';
import c2A from './closing/closing-c2.avif';
import c2P from './closing/closing-c2-people.webp';
import c3W from './closing/closing-c3.webp';
import c3A from './closing/closing-c3.avif';
import c3P from './closing/closing-c3-people.webp';
import rebutW from './closing/closing-rebut.webp';
import rebutA from './closing/closing-rebut.avif';
import rebutP from './closing/closing-rebut-people.webp';

/**
 * 結辯演出（設計師 v99 結辯裁定）：基調開場句 → 每個論點一句講稿（洩漏過的論點後面接對方一句反駁）
 * → 最後一個論點講完停一拍（字幕清空約 1.2 秒）→ 收尾句 → 法官宣布退庭評議，接判決席。
 * 機位 C1（寬鏡）、C2（陪審席後反打）、C3（陪審席近景）、rebut（對方席）各一張 16:9 底圖，
 * 人物是同尺寸的透明圖層疊在上面（擋住的部分已經切掉）。bench（法官宣布退庭）用庭上同一個法官席機位。每一拍的機位寫在 data-shot 上。
 * 陪審面板只在一個論點的最後一張字幕卡之後動一次，照實際心證，不寫數字。
 */
type Shot = 'c1' | 'c2' | 'c3' | 'rebut' | 'bench';
interface Plate {
  avif: string;
  webp: string;
  people: string;
}
const PLATES: Record<Exclude<Shot, 'bench'>, Plate> = {
  c1: { avif: c1A, webp: c1W, people: c1P },
  c2: { avif: c2A, webp: c2W, people: c2P },
  c3: { avif: c3A, webp: c3W, people: c3P },
  rebut: { avif: rebutA, webp: rebutW, people: rebutP },
};
/** 一個鏡頭：底圖和人物圖層都解好碼才一起出現（不會先看到空椅子），之前是純黑。 */
function ShotPlate({ shot }: { shot: keyof typeof PLATES }) {
  const { people, avif, webp } = PLATES[shot];
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const imgs = [...box.current!.querySelectorAll('img')];
    // 載不到的那張不擋：其他的照樣出現。
    void Promise.allSettled(imgs.map((i) => i.decode())).then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div ref={box} className="cs-shot" data-ready={ready}>
      <picture>
        <source type="image/avif" srcSet={avif} />
        <img src={webp} alt="" decoding="sync" draggable={false} />
      </picture>
      <img src={people} alt="" decoding="sync" draggable={false} />
    </div>
  );
}
/** 選論點時鋪在後面的寬鏡（桌機），壓暗；開始結辯接著用同一張。 */
export const ClosingBackdrop = () => (
  <div className="work-plate" aria-hidden>
    <ShotPlate shot="c1" />
  </div>
);

/** 結辯前那幾句：同一張寬鏡，鋪滿、不壓暗。 */
export const ClosingWide = () => (
  <div className="cs-view wide" aria-hidden>
    <ShotPlate shot="c1" />
  </div>
);

/** 法官宣布退庭：和庭上、判決那一格同一個機位（法官坐在圓牌左邊），窗光用下午有太陽的那一組，接得上前面幾個機位的日光。 */
function BenchShot() {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { phone } = useView();
  return (
    <div ref={box} className="cs-bench">
      {size && size.w > 0 && (
        <CourtCamera
          shot="bench"
          witness=""
          state="default"
          patience={FULL_PATIENCE}
          scene={`court:${BENCH_SLOT}`}
          slot={BENCH_SLOT}
          mode="strip"
          cams={BENCH}
          crop={plateCrop('bench', { ...size, phone })}
        />
      )}
    </div>
  );
}
const BENCH = ['bench'] as const;
const BENCH_SLOT = 'd2-pm';
/** 結辯沒有耐心：燈管全亮，和判決那一格一樣。 */
const FULL_PATIENCE = 5;

interface Beat {
  shot: Shot;
  line: Line | null;
  /** 這一拍講完（最後一張卡翻過去）陪審團變成這樣。 */
  jury?: Jury;
  /** 沒有台詞的一拍停多久（毫秒）。 */
  hold?: number;
}

const PAUSE = 1200;

export function ClosingSpeech({
  scene,
  onDone,
}: {
  scene: ClosingScene;
  /** all：Esc 一路跳到判決結果（同判決四拍的 Esc）；「略過」只跳過結辯，判決席照演。 */
  onDone: (all: boolean) => void;
}) {
  const voAuto = useSettings((s) => s.voAuto);
  const t = useT();
  const progress = useEpisode((s) => s.progress);
  const after = juryAfterTrial(progress);
  const beats = useMemo((): Beat[] => {
    const st = closingState(progress, scene);
    const steps = closingSteps(progress, scene);
    const args = closingArgs(progress);
    const exposed = exposedArgs(progress);
    const tone = scene.tones.find((x) => x.id === st.tone);
    const lucas = (text: string): Line => ({ who: LUCAS, text, mood: '平', thought: false });
    const out: Beat[] = [];
    if (tone) out.push({ shot: 'c1', line: lucas(tone.text) });
    st.picked.forEach((id, i) => {
      const a = args.find((x) => x.id === id);
      const jury = steps[i + 1];
      if (!a) return;
      out.push({ shot: 'c2', line: a.closing ? lucas(a.closing) : null, jury, hold: PAUSE });
      if (exposed.includes(id) && a.rebut) out.push({ shot: 'rebut', line: a.rebut });
    });
    if (st.picked.length) out.push({ shot: 'c3', line: null, hold: PAUSE });
    if (tone?.close) out.push({ shot: 'c1', line: lucas(tone.close) });
    for (const l of scene.adjourn ?? []) out.push({ shot: 'bench', line: l });
    return out;
    // 交出結辯之後這一段就定了：只在進場時算一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const start = useMemo(() => closingSteps(progress, scene)[0] ?? {}, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [i, setI] = useState(0);
  const [jury, setJury] = useState<{ now: Jury; was: Jury; n: number }>({
    now: start,
    was: start,
    n: 0,
  });
  const beat = beats[i] as Beat | undefined;
  const subs = useSubs(beat?.line ?? null, i, true);
  const done = useRef(false);
  const finish = (all = false) => {
    if (done.current) return;
    done.current = true;
    onDone(all);
  };

  const advance = () => {
    if (!beat) return finish();
    if (beat.line && subs.step()) return;
    if (beat.jury) {
      const next = beat.jury;
      setJury((j) => ({ now: next, was: j.now, n: j.n + 1 }));
    }
    if (i + 1 >= beats.length) finish();
    else setI(i + 1);
  };

  // 沒有台詞的一拍（C3 停一拍、沒有講稿的論點）自己往下走。
  useEffect(() => {
    if (!beat) {
      finish();
      return;
    }
    if (beat.line) return;
    const id = window.setTimeout(advance, reducedMotion() ? PAUSE : (beat.hold ?? PAUSE));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  // 自動前進（同畫外字幕的設定）：每張卡停留照字數（voTiming 的停留），讀得慢的人可以關掉、自己點。
  useEffect(() => {
    if (!voAuto || !beat?.line || !subs.text) return;
    const id = window.setTimeout(advance, voTiming(subs.text).hold);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, subs.ix, subs.text, voAuto]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // 選單（鈕或開著的面板）自己收鍵盤：Esc 關選單，不能一路跳到判決結果。
      if (document.querySelector('.menu-panel')) return;
      if ((e.target as Element | null)?.closest?.('.game-menu')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        advance();
      } else if (e.key === 'Escape') finish(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const deltas = useMemo(() => {
    const d: Jury = {};
    for (const [k, v] of Object.entries(jury.now)) d[k] = v - (jury.was[k] ?? v);
    return d;
  }, [jury]);

  return (
    <main className="closing-speech" data-shot={beat?.shot ?? 'c1'}>
      <div className="cs-frame" onClick={() => advance()}>
        <div className="cs-view">
          {/* 五個機位都掛著、只顯示這一拍的：切鏡頭是硬切，不等解碼（沒解碼好之前是框的純黑）。 */}
          {(Object.keys(PLATES) as (keyof typeof PLATES)[]).map((k) => (
            <div key={k} hidden={k !== (beat?.shot ?? 'c1')}>
              <ShotPlate shot={k} />
            </div>
          ))}
          <div className="cs-bench-at" data-on={beat?.shot === 'bench' || undefined}>
            <BenchShot />
          </div>
        </div>
        <div className="cs-sub">{subs.node}</div>
      </div>
      {after && (
        <JuryBox
          episode={progress.episode}
          jurors={after.rules.jurors}
          jury={jury.now}
          deltas={deltas}
          eventKey={jury.n}
          threshold={after.rules.threshold}
          yes={t(termsOf(after.rules).yes)}
          collapsible
        />
      )}
      <div className="cs-actions">
        <button type="button" onClick={() => finish()}>
          {t('略過')}
        </button>
        <button type="button" className="primary" onClick={() => advance()} disabled={!beat?.line}>
          {t('繼續')}
        </button>
      </div>
    </main>
  );
}
