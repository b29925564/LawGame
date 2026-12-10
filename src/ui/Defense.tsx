import { useState } from 'react';
import { CourtCamera } from './court/CourtCamera';
import type { Cue } from './record';
import { useQuery } from './useQuery';
import { juryReacts, useJuryInsert } from './court/juryInsert';
import { lookOf } from './jury/JuryBox';
import { poseFor } from './jury/silhouette';

/** 辯方傳證人的機位：證人席，加上陪審反應那一拍的陪審席。 */
const DEFENSE_CAMS = ['witness', 'jury'] as const;
import * as defense from '../engine/episode/defense';
import type { DefenseScene } from '../engine/episode/schema';
import { defenseState, episodeOf, juryAfterTrial, useEpisode, witnessScene } from '../engine/game';
import { useT } from '../i18n';
import { termsOf } from '../engine/jury';
import { useScope } from './lang';
import { MarkLines } from './Marks';
import { Speech } from './Portrait';
import { batesOf, CourtRecord, useCourtEntries } from './Record';
import { CourtCast } from './jury/CourtFace';
import { Recap } from './ActCard';
import { WitnessPrep } from './Prep';
import { fitLine } from './prose';
import { useShallow } from 'zustand/react/shallow';

/**
 * 辯方證人（企劃書 6.9.6）：先準備，再直接詰問。
 * 外觀是最小版，版面交給介面串。
 */
/** 法庭畫面：說話者頭像是剪影替身（P4-2）。 */
export function Defense({ scene }: { scene: DefenseScene }) {
  return (
    <CourtCast>
      <DefenseScreen scene={scene} />
    </CourtCast>
  );
}

function DefenseScreen({ scene: raw }: { scene: DefenseScene }) {
  const { progress, prepareWitness, askWitness, finishWitness, advance } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      prepareWitness: s.prepareWitness,
      askWitness: s.askWitness,
      finishWitness: s.finishWitness,
      advance: s.advance,
    })),
  );
  // 條件不符的題目（例如證人更正過筆錄）不出現。
  const scene = witnessScene(progress, raw);
  const st = defenseState(progress, scene);
  const t = useT();
  const scope = useScope();
  const [intro, setIntro] = useState(st.stage === 'prep' && st.log.length === 0);
  const rules = juryAfterTrial(progress)?.rules;
  const record = useCourtEntries(st.log, scene.witness.name);
  // 鏡頭（court-cams-system §2，設計師 #3 12-10）：證人回答和盧卡斯的問句都在證人席 A，和交互詰問同一套；
  // 桌機是筆錄上面的 2.39:1 鏡頭條，手機是頂部常駐的 16:9（#494）。字幕列是證人的話（手機連問句也上）。
  const narrow = useQuery('(max-width: 1023px)');
  const [cues, setCues] = useState<Cue[]>([]);
  const bates = batesOf(progress, raw.id);
  // 陪審反應插一拍陪審席 B（同交互詰問）：證人答完讓 2 人以上換邊（往無罪那邊也算），切 B 一拍再回證人席。
  const [reacting, onSaid] = useJuryInsert(
    st.log.length,
    !!rules && juryReacts(st.jury, st.deltas, rules.threshold),
    false,
    'witness',
  );

  if (intro)
    return (
      <main className="scene">
        <p className="eyebrow">
          <span>
            {fitLine(`${t(scene.act, scope)}${scene.day ? `・${t(scene.day, scope)}` : ''}`)}
          </span>
        </p>
        <div className="lines">
          <Recap />
          {scene.intro.map((l, i) => (
            <Speech key={i} line={l} />
          ))}
        </div>
        <button className="primary next" onClick={() => setIntro(false)}>
          {fitLine(t('準備{name}出庭', { name: t(scene.witness.name, scope) }))}
        </button>
      </main>
    );

  if (st.stage === 'prep')
    return <WitnessPrep scene={scene} ep={episodeOf(progress)} onPrepare={prepareWitness} />;

  const camera = st.stage === 'direct' && (
    <CourtCamera
      mode={narrow ? 'insert' : 'strip'}
      open
      shot={reacting ? 'jury' : 'witness'}
      witness={scene.witness.name}
      state="default"
      patience={5}
      scene={raw.id}
      cues={cues}
      onSaid={onSaid}
      cams={DEFENSE_CAMS}
      jurors={rules?.jurors.map((j) => lookOf(progress.episode, j.id))}
      poses={rules?.jurors.map((j) => poseFor(st.jury[j.id] ?? j.start))}
    />
  );
  const left = scene.asks - st.asked.length;
  const open = [...scene.questions]
    .filter((q) => left > 0 && !st.asked.includes(q.id))
    .sort((a, b) => a.seq - b.seq);
  return (
    <main className="scene" data-defense="">
      <p className="eyebrow">
        <span>
          {fitLine(
            st.stage === 'direct'
              ? t('直接詰問・{name}', { name: t(scene.witness.name, scope) }) +
                  t('・還能問 {n} 題', { n: left })
              : t('交互詰問結束・{name}', { name: t(scene.witness.name, scope) }),
          )}
        </span>
      </p>
      {/* 手機：鏡頭和手機法庭（#494）一樣常駐在最上面，緊接在眉標下面，陪審團那行在鏡頭下面。 */}
      {narrow && camera}
      {/* 這裡沒有逐人的數字，只說幾位站在對方那邊；說明數字的圖例會讓人以為數字壞了。 */}
      {rules && (
        <p className="muted small">
          {t('陪審團')}{' '}
          {t('{over} / {total} 傾向{yes}', {
            over: rules.jurors.filter((j) => (st.jury[j.id] ?? 0) >= rules.threshold).length,
            total: rules.jurors.length,
            yes: t(termsOf(rules).yes),
          })}
        </p>
      )}
      {!narrow && camera}
      {st.log.length > 0 &&
        (st.stage === 'direct' ? (
          <CourtRecord entries={record} live bates={bates} onCues={setCues} allSubs={narrow} />
        ) : (
          // 詰問結束後整份筆錄攤開，不再擠在小框裡只露半句。
          <CourtRecord entries={record} bates={bates} className="full" />
        ))}
      {st.stage === 'direct' ? (
        <>
          {/* 問過的題目已經在筆錄裡，不再列一次；額度用完就只剩「問完了」，空清單也不畫（體驗評測 v88、v90）。 */}
          {open.length > 0 && (
            <ul className="stack">
              {open.map((q) => (
                <li key={q.id}>
                  <button
                    className="wide"
                    disabled={!defense.canAsk(scene, st, q.id, progress.cards)}
                    onClick={() => askWitness(q.id)}
                  >
                    {t(q.q, scope)}
                  </button>
                  {/* 明知答案是假的還問（ethicsIf 條件成立）：問之前就要看得到風險。 */}
                  {q.ethicsIf && q.ethicsIf.has.every((c) => progress.cards.includes(c)) && (
                    <p className="court-warn small ethics-risk">
                      {t('你手上的證據說這個回答不是真的。照問，是讓證人在庭上說假話。')}
                    </p>
                  )}
                  {defense.missing(scene, q.id, progress.cards).length > 0 && (
                    <p className="muted small">{t('手上沒有能讓證人說這件事的證據。')}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button className="primary" onClick={finishWitness}>
            {t('問完了')}
          </button>
        </>
      ) : (
        <>
          <div className="lines">
            <MarkLines lines={scene.outro} />
          </div>
          <button className="primary next" onClick={advance}>
            {t('繼續')}
          </button>
        </>
      )}
    </main>
  );
}
