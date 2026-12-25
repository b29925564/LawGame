import { lazy, Suspense, useEffect, useState } from 'react';
import { branchContext, optionOpen, useEpisode, sceneChoices } from '../engine/game';
import { lineFor } from '../engine/episode/branch';
import type { DialogueScene, Line } from '../engine/episode/schema';
import { useT } from '../i18n';
import { useScope } from './lang';
import { Speech } from './Portrait';
import { Transcript } from './Shell';
import { Recap, splitSlate } from './ActCard';
import { CALL_BLACK, CallScreen } from './CallScreen';
import { PickGroup } from './PickGroup';
import { SubActions, useSubs } from './SubCard';
import {
  OnPlate,
  onPlateOf,
  PlateEyebrow,
  useCue,
  usePlate,
  useScenePlate,
  useShown,
} from './scenePlate';
import { fitLine, prose } from './prose';
import { useShallow } from 'zustand/react/shallow';
import { SPEAKER_CAMS, speakerCam, type CourtCam } from './court/speakerCam';

const CourtPlate = lazy(() =>
  import('./court/CourtPlate').then((m) => ({ default: m.CourtPlate })),
);

/** 對話場景：一路往下讀，遇到選擇就停。之前的台詞留在畫面上，方便回頭看。 */
export function Dialogue({ scene }: { scene: DialogueScene }) {
  const { progress, advance, choose } = useEpisode(
    useShallow((s) => ({ progress: s.progress, advance: s.advance, choose: s.choose })),
  );
  const t = useT();
  const scope = useScope();
  // 這一場有底圖就當背景（沒有的場景照舊）：台詞框貼底，讓出上半部給圖。
  const shown = useShown(useScenePlate(progress.episode, scene));
  // 有底圖的場景是字幕模式：畫面下三分之一只留最新一句（最多兩行），前面的台詞收進「筆錄」抽屜（設計師 #296）。
  const [rec, setRec] = useState(false);
  const picks = sceneChoices(progress);
  const lines: (Line & { cam?: CourtCam; rachelUp?: boolean })[] = [];
  for (let i = 0; i <= progress.step && i < scene.steps.length; i++) {
    const s = scene.steps[i];
    if (s.do === 'say') {
      // 整行帶過去：畫外字幕（voice/beats）和記號（mark）要靠這些欄位，只抄 who/text 會變成普通台詞（體驗評測：尾聲露出「｜」）。
      lines.push(lineFor(s, branchContext(progress)));
    } else if (picks[i] !== undefined) {
      const o = s.options[picks[i]];
      lines.push({ who: '盧卡斯', text: o.text, mood: '平', thought: false }, ...o.then);
    }
  }
  const step = scene.steps[progress.step];
  const choosing = step?.do === 'choose' && picks[progress.step] === undefined;
  const call = scene.call;
  // 來電的兩段全黑：進場（從頭開始才有，讀檔回到中途不等）和掛斷之後。
  const [black, setBlack] = useState<'in' | 'out' | null>(
    call && progress.step === 0 ? 'in' : null,
  );
  useEffect(() => {
    if (!black) return;
    const id = setTimeout(() => (black === 'in' ? setBlack(null) : advance()), CALL_BLACK);
    return () => clearTimeout(id);
  }, [black, advance]);
  usePlate(black ? null : shown, 'scene');
  const latest = lines[lines.length - 1];
  // 畫外字幕、記號、心聲不進字幕框：畫外字幕有自己的一層，記號是手的記號。
  const card = latest && !latest.mark && !latest.thought && latest.voice !== 'off' ? latest : null;
  // 法庭機位的場（預審）：鏡頭就是這一場的底圖，字幕模式照有底圖的場景。
  const court = scene.court;
  const plated = !!shown || !!court || !!call;
  // 預審的抉擇切回辯方席：上一句（法官說的）收掉，不讓法官的話掛在被告席上、框又從中間跳到右邊（#734）。
  // 第一個機位切進來才出字幕，不讓第一句落在全黑上；圖真的載不到，8 秒後照樣出（同法庭進場，#816）。
  const [roomIn, setRoomIn] = useState(false);
  useEffect(() => {
    if (!court) return;
    const id = setTimeout(() => setRoomIn(true), 8000);
    return () => clearTimeout(id);
  }, [court]);
  const sub = court && (choosing || !roomIn) ? null : card;
  // 一句拆成幾張時，「繼續」先翻完這一句的卡才往下走。
  const subs = useSubs(plated && !black ? sub : null, lines.length, !rec, choosing);
  // 第一句翻過第一張卡（或已經往下走）：開場那個東西打開了，例如信封裡的信拿出來。
  useCue(plated && (progress.step > 0 || subs.ix > 0) ? 'opened' : null);
  // 這一句用哪個機位：玩家做抉擇時在辯方席（第 3 章），其餘照說話的人（劇本可以逐句指定）。
  const cam = court
    ? choosing
      ? 'defense'
      : speakerCam(latest?.who, court.witness, latest?.cam)
    : null;
  // 劇本點名才會切到的機位（陪審席、旁聽席）也先解碼好。
  const cams = court
    ? [
        ...new Set<CourtCam>([
          ...SPEAKER_CAMS,
          ...scene.steps.flatMap((s) => (s.do === 'say' && s.cam ? [s.cam] : [])),
        ]),
      ]
    : undefined;
  const action =
    choosing && step.do === 'choose' ? (
      <PickGroup className="choices" aria-label={step.prompt ? t(step.prompt, scope) : t('選擇')}>
        {step.prompt && <p className="muted">{t(step.prompt, scope)}</p>}
        {step.options.map((o, i) =>
          optionOpen(progress, o) ? (
            <button key={i} aria-label={t(o.text, scope)} onClick={() => choose(i)}>
              {/* 放不下一行時先斷在標點後面，子句不拆開（設計師 #734）。 */}
              {t(o.text, scope)
                .split(/(?<=[，。？！；])(?![」』）])/)
                .map((x, k) => (
                  <span key={k} className="opt-clause">
                    {prose(x)}
                  </span>
                ))}
            </button>
          ) : null,
        )}
      </PickGroup>
    ) : (
      <button
        className={call ? 'primary cine-next' : 'primary next'}
        onClick={() => {
          if (plated && !rec && subs.step()) return;
          if (call && progress.step >= scene.steps.length - 1) setBlack('out');
          else advance();
        }}
      >
        {t('繼續')}
      </button>
    );

  if (call) {
    // 監獄來電：進場硬切全黑、停一秒房間才亮；最後一句說完再硬切全黑。中間不淡入淡出（設計師 12-24）。
    if (black) return <main className="scene dialogue plated subs call-screen" />;
    return (
      <OnPlate.Provider value={{ scrim: false }}>
        <main className={`scene dialogue plated subs call-screen${rec ? ' rec-open' : ''}`}>
          {/* 場記連時刻一起寫：這一場沒有地點字卡，直接從全黑切進來。 */}
          <p className="eyebrow">{t(scene.place, scope)}</p>
          <CallScreen
            caller={t(call.caller, scope)}
            duration={call.duration}
            step={progress.step}
            last={scene.steps.length - 1}
          />
          <Transcript count={lines.length} open={rec}>
            <Recap />
            {lines.map((l, i) => (
              <Speech key={i} line={l} wrap />
            ))}
          </Transcript>
          {!rec && subs.node}
          <SubActions action={action} rec={rec} onRec={() => setRec((v) => !v)} />
        </main>
      </OnPlate.Provider>
    );
  }

  return (
    <OnPlate.Provider value={court ? { scrim: false } : onPlateOf(shown)}>
      {court && cam && (
        <Suspense fallback={<div className="court-plate" />}>
          <CourtPlate
            cam={cam}
            slot={court.slot}
            witness={court.witness}
            cams={cams}
            rachelUp={latest?.rachelUp}
            onShown={() => setRoomIn(true)}
          />
        </Suspense>
      )}
      <main
        data-court={court ? (cam ?? '') : undefined}
        className={
          plated
            ? rec
              ? 'scene dialogue plated subs rec-open'
              : 'scene dialogue plated subs'
            : 'scene dialogue'
        }
      >
        {/* 眉標和地點字卡左欄讀同一個欄位（設定集 11.3 裁定）。 */}
        {plated ? (
          <PlateEyebrow text={splitSlate(t(scene.place, scope))[0]} />
        ) : (
          <p className="eyebrow">
            <span>{fitLine(splitSlate(t(scene.place, scope))[0])}</span>
          </p>
        )}
        {/* 不放盧卡斯大圖：有底圖時他的位置由立牌負責（設計師 #296）；沒有底圖時，攝影棚半身照站在灰底上、
            下半身被切掉，像沒做完（#447 過渡期，設計師 11-27）。他的臉在台詞欄裡；正式解法是場景光影補底圖。 */}
        <Transcript count={lines.length} open={!plated || rec}>
          <Recap />
          {lines.map((l, i) => (
            <Speech key={i} line={l} />
          ))}
        </Transcript>
        {plated && !rec && subs.node}
        {plated ? <SubActions action={action} rec={rec} onRec={() => setRec((v) => !v)} /> : action}
      </main>
    </OnPlate.Provider>
  );
}
