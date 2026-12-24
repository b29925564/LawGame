import { useEffect, useState } from 'react';
import type { Line, TrialScene } from '../../engine/episode/schema';
import * as trial from '../../engine/episode/trial';
import { evidence, useEpisode, type Evidence } from '../../engine/game';
import { useT } from '../../i18n';
import { lookOf } from '../jury/JuryBox';
import { poseFor } from '../jury/silhouette';
import { useScope } from '../lang';
import { hasPrint, Print } from '../prints';
import { hasProp, PropThumb } from '../props';
import { PlateLines } from '../ReportPlate';
import { OnPlate } from '../scenePlate';
import { tokensFrom } from './beat';
import { CourtPlate } from './CourtPlate';
import { courtSlot } from './courtSlot';
import { juryReacts } from './juryInsert';
import type { CourtCam } from './speakerCam';

const CAMS = ['bench', 'witness', 'defense', 'jury'] as const;
const NONE = { scrim: false };

/**
 * 檢方的再主詰問在庭上演完才休庭（Issue #763；設計師 #4 裁定）：和傳喚證人前那幾句同一套，鏡頭鋪滿、逐句播。
 * 檢方在鏡頭外：開頭那一句在法官席，問和答在證人席。盧卡斯拿得出證據駁回才切辯方席，那張卡和他的話同進同出；
 * 拿不出來就留在證人席，只有他的聲音，畫面上不提示缺了什麼。
 */
export function Redirect({
  scene,
  st,
  onDone,
}: {
  scene: TrialScene;
  st: trial.TrialState;
  onDone: () => void;
}) {
  const t = useT();
  const scope = useScope();
  const progress = useEpisode((s) => s.progress);
  // 詰問被緘默權或法官叫停打斷時，那一下的心證變化在這一段演完才看得到：休庭前插一次陪審席。
  const [jury, setJury] = useState(false);
  const reacts = juryReacts(st.jury, st.deltas, scene.threshold);
  useEffect(() => {
    if (!jury) return;
    const id = setTimeout(onDone, tokensFrom(document.documentElement)('turn'));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jury]);
  const r = trial.redirectOf(st);
  if (!r) return null;
  const lines = st.log.slice(r.from).map(({ who, text }): Line => ({
    who,
    text,
    mood: '平',
    thought: false,
  }));
  const cards = evidence(progress);
  /** 這一句是盧卡斯駁回的那一句：他用的卡。 */
  const cardAt = (i: number): Evidence | undefined => {
    const beat = r.beats.find((b) => b.to - 1 === r.from + i);
    return beat?.card ? cards.find((c) => c.id === beat.card) : undefined;
  };
  // 辯方席上坐的是盧卡斯和伊森：只有第 1 集切得過去（CourtIntro 同一條）。
  const ep1 = progress.episode === 'ep1';
  const camAt = (i: number): CourtCam => {
    if (i === 0) return 'bench';
    if (cardAt(i)) return ep1 ? 'defense' : 'witness';
    return lines[i]?.who === trial.JUDGE ? 'bench' : 'witness';
  };
  const plate = (cam: CourtCam, after = false) => (
    <CourtPlate
      cam={cam}
      slot={courtSlot(scene.id) ?? ''}
      witness={scene.witness.name}
      state={after && (st.pleaded || st.stricken) ? 'fifth' : 'default'}
      patience={Math.max(0, st.patience)}
      cams={CAMS}
      jurors={scene.jurors.map((j) => lookOf(progress.episode, j.id))}
      poses={scene.jurors.map((j) => poseFor(st.jury[j.id] ?? j.start))}
    />
  );
  if (jury) return plate('jury');
  return (
    <OnPlate.Provider value={NONE}>
      <PlateLines
        id={`${scene.id}:redirect`}
        text={`${t(scene.act, scope)}${t('・')}${t(scene.day, scope)}`}
        lines={lines}
        done="休庭"
        onDone={() => (reacts ? setJury(true) : onDone())}
        behind={(_, i) => plate(camAt(i), r.from + i >= r.to)}
        beside={(i) => {
          const card = cardAt(i);
          return card && <Exhibit card={card} />;
        }}
      />
    </OnPlate.Provider>
  );
}

/** 證據欄同一種小卡：縮圖加卡名，不能按。 */
function Exhibit({ card }: { card: Evidence }) {
  const t = useT();
  const scope = useScope();
  return (
    <div className="card mini redirect-card" data-card={card.id}>
      <div className="mini-btn">
        {hasProp(card.id) ? (
          <span className="thumb prop" aria-hidden>
            <PropThumb id={card.id} />
          </span>
        ) : (
          hasPrint(card.id) && (
            <span className="thumb prop" aria-hidden>
              <Print id={card.id} use="thumb" />
            </span>
          )
        )}
        <strong>{t(card.name, scope)}</strong>
      </div>
    </div>
  );
}
