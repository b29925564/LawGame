import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { EndingLine } from '../../engine/episode/schema';
import { useEpisode } from '../../engine/game';
import type { juryAfterTrial } from '../../engine/game';
import { useSettings } from '../../engine/settings';
import { useLang, useT } from '../../i18n';
import { lookOf } from '../jury/JuryBox';
import { poseFor } from '../jury/silhouette';
import { ID } from '../jury/cast';
import { useScope } from '../lang';
import { PlateLines } from '../ReportPlate';
import { OnPlate, plateFor, usePlate, useShown } from '../scenePlate';
import { CourtPlate } from './CourtPlate';
import type { CourtCam } from './speakerCam';

type Rules = NonNullable<ReturnType<typeof juryAfterTrial>>['rules'];

const NONE = { scrim: false };
/** 陪審席切進來之後，先看一秒站起來的陪審長，才出他的話（設計師 12-25）。 */
const FORE_HOLD = 1000;
/** 圖一直沒好的保險上限（和 CourtCamera 的進場同一個意思）：不卡住玩家。 */
const HOLD_CAP = 3000;
/** 判決時刻沒有陪審席、辯方席的圖：用下午有斜陽的那一組（設計師 12-25）。 */
const SLOT = 'd2-pm';
/** 不在庭上的話：電話、訊息……（中英文的括號註記）。 */
const AWAY = /^[（(](訊息|電話|信|便條)[）)]/;
/** 三天後在事務所那幾句：沿用盧卡斯辦公室白天的底圖。 */
const OFFICE = { id: 'epilogue-letter', rig: 'ep1-lucas-office-week2' };

type Shot = NonNullable<EndingLine['cam']>;

/**
 * 結局的每一句用哪個機位：劇本寫了 cam 就照它。沒寫時，第一集在場的旁白、伊森、盧卡斯在辯方席，其餘法官席；
 * 第二集沒有自己的辯方席，整段在法官席。電話、訊息不在庭上，黑底。
 */
export function endingCam(l: EndingLine, ep1: boolean): Shot {
  if (AWAY.test(l.text)) return l.cam === 'office' ? 'office' : 'black';
  if (l.cam) return l.cam;
  if (!ep1) return 'bench';
  const id = ID[l.who];
  return l.who === '旁白' || id === 'ethan' || id === 'lucas' ? 'defense' : 'bench';
}

const CAMS: readonly CourtCam[] = ['jury', 'defense', 'bench'];
const BENCH: readonly CourtCam[] = ['bench', 'jury'];

/**
 * 宣判之後那幾句在庭上演完，才出帳目（Issue #596）：陪審長站起來宣讀、伊森的反應、檢察官和之後的事，
 * 鏡頭鋪滿、逐句播。畫面上只有字幕和「繼續」，沒有陪審團面板、耐心、數字，也沒有紅綠。
 * 看過同一段結局的人多一顆「略過」，直接到帳目。
 */
export function VerdictScene({
  lines,
  rules,
  jury,
  text,
  onDone,
}: {
  lines: readonly EndingLine[];
  rules?: Rules;
  /** 評議後的心證（陪審員的姿勢）。 */
  jury: Record<string, number>;
  /** 眉標。 */
  text: string;
  onDone: () => void;
}) {
  const t = useT();
  const scope = useScope();
  const episode = useEpisode((s) => s.progress.episode);
  const lang = useLang((s) => s.lang);
  const ep1 = episode === 'ep1';
  const [at, setAt] = useState(0);
  const [ready, setReady] = useState(false);
  const cams = useMemo(() => lines.map((l) => endingCam(l, ep1)), [lines, ep1]);
  const cam = cams[at] ?? 'black';
  // 黑底、辦公室那幾句底下的機位不換，回到法庭時不用再切一次。
  const court = ([...cams.slice(0, at + 1)]
    .reverse()
    .find((c) => c !== 'black' && c !== 'office') ?? 'jury') as CourtCam;

  /** 左上的場記：在庭上是法庭，其他照劇本；同一個機位接下去沿用。 */
  const slate = useMemo(() => {
    const out: (string | undefined)[] = [];
    lines.forEach((l, i) =>
      out.push(
        cams[i] !== 'black' && cams[i] !== 'office'
          ? undefined
          : (l.slate ?? (cams[i] === cams[i - 1] ? out[i - 1] : '')),
      ),
    );
    return out;
  }, [lines, cams])[at];

  const key = `${episode}:${lines.map((l) => l.text).join('').length}:${lines.at(-1)?.text ?? ''}`;
  const [seen] = useState(() => !!useSettings.getState().endingsSeen[key]);
  const finish = () => {
    const { endingsSeen, set } = useSettings.getState();
    if (!endingsSeen[key]) set({ endingsSeen: { ...endingsSeen, [key]: true } });
    onDone();
  };

  const office = useShown(cams.includes('office') ? plateFor('ep1', OFFICE, lang) : null);
  usePlate(cam === 'office' ? office : null, 'scene');

  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setReady(true), shown ? FORE_HOLD : HOLD_CAP);
    return () => clearTimeout(id);
  }, [shown]);

  const jurors = rules?.jurors ?? [];
  let plate: ReactNode = null;
  if (cam !== 'office')
    plate = (
      <>
        <CourtPlate
          cam={court}
          slot={SLOT}
          witness=""
          cams={ep1 ? CAMS : BENCH}
          jurors={jurors.map((j) => lookOf(episode, j.id))}
          poses={jurors.map((j) => poseFor(jury[j.id] ?? j.start))}
          standing={jurors.findIndex((j) => j.foreperson)}
          onShown={() => setShown(true)}
        />
        {cam === 'black' && <div className="court-dark" />}
      </>
    );

  return (
    <OnPlate.Provider value={NONE}>
      <PlateLines
        id="verdict"
        text={slate === undefined ? text : t(slate, scope)}
        lines={lines}
        done="繼續"
        onDone={finish}
        onLine={setAt}
        waiting={!ready}
        merge={false}
        behind={() => plate}
      />
      {seen && (
        <button type="button" className="vstage-skip" onClick={finish}>
          {t('略過')}
        </button>
      )}
    </OnPlate.Provider>
  );
}
