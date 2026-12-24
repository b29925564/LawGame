import { useRef, useState } from 'react';
import { CourtIntro } from './court/CourtIntro';
import { CourtCamera } from './court/CourtCamera';
import type { Cue } from './record';
import { useFlat, useNarrow, useQuery } from './useQuery';
import { juryReacts, useJuryInsert } from './court/juryInsert';
import { JuryBox, lookOf } from './jury/JuryBox';
import { Shell, StageShell } from './Shell';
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
import { ReportPlate } from './ReportPlate';
import { useScenePlate, useShown } from './scenePlate';
import { WitnessPrep } from './Prep';
import { fitDots, fitLine, prose } from './prose';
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
  // 出庭前在走廊、羈押室的那幾句有底圖：跟談判開場同一套逐句字幕。準備和庭上照舊。
  const plate = useShown(useScenePlate(progress.episode, intro ? raw : undefined));
  const rules = juryAfterTrial(progress)?.rules;
  const record = useCourtEntries(st.log, scene.witness.name);
  // 鏡頭（court-cams-system §2，設計師 #3 12-10）：證人回答和盧卡斯的問句都在證人席 A，和交互詰問同一套；
  // 桌機是筆錄上面的 2.39:1 鏡頭條，手機是頂部常駐的 16:9（#494）。字幕列是證人的話（手機連問句也上）。
  const narrow = useNarrow();
  const flat = useFlat();
  // 左欄放不下 2×6（窄視窗），或視窗不夠高、要把高度讓給題目時，陪審團收成刻痕條。
  const compactJury = useQuery('(max-width: 1179px), (max-height: 860px)');
  const [cues, setCues] = useState<Cue[]>([]);
  // 手機：筆錄收成抽屜；點鏡頭＝這一批直接攤開（同交互詰問）。
  const [recOpen, setRecOpen] = useState(false);
  const skipRef = useRef<(() => void) | null>(null);
  // 對方反問從筆錄第幾句開始：按「問完了」之後留在證人席，一句一句演完才到「交互詰問結束」那頁（Issue #694）。
  // 重新讀檔就直接到那頁。
  const [crossFrom, setCrossFrom] = useState<number | null>(null);
  const endDirect = () => {
    finishWitness();
    const { log } = defenseState(useEpisode.getState().progress, scene);
    if (log.length > st.log.length) setCrossFrom(st.log.length);
  };
  const bates = batesOf(progress, raw.id);
  // 陪審反應插一拍陪審席 B（同交互詰問）：證人答完讓 2 人以上換邊（往無罪那邊也算），切 B 一拍再回證人席。
  const [reacting, onSaid] = useJuryInsert(
    st.log.length,
    !!rules && juryReacts(st.jury, st.deltas, rules.threshold),
    false,
    'witness',
  );

  const eyebrow = `${t(scene.act, scope)}${scene.day ? `・${t(scene.day, scope)}` : ''}`;
  const toPrep = t('準備{name}出庭', { name: t(scene.witness.name, scope) });
  if (intro && plate)
    return (
      <ReportPlate
        id={scene.id}
        place=""
        eyebrow={eyebrow}
        lines={scene.intro}
        shown={plate}
        onDone={() => setIntro(false)}
        done={toPrep}
        slate={false}
      />
    );

  if (intro)
    return (
      <main className="scene court-call">
        <p className="eyebrow">
          <span>{fitLine(eyebrow)}</span>
        </p>
        <div className="lines">
          <Recap />
          {scene.intro.map((l, i) => (
            <Speech key={i} line={l} />
          ))}
        </div>
        <button className="primary next" onClick={() => setIntro(false)}>
          {fitLine(toPrep)}
        </button>
      </main>
    );

  if (crossFrom !== null)
    return (
      <CourtIntro
        scene={scene.id}
        text={t('反詰問・{name}', { name: t(scene.witness.name, scope) })}
        lines={st.log
          .slice(crossFrom)
          .map(({ who, text }) => ({ who, text, mood: '平', thought: false }))}
        done="繼續"
        onDone={() => setCrossFrom(null)}
        witness={scene.witness.name}
      />
    );

  if (st.stage === 'prep')
    return <WitnessPrep scene={scene} ep={episodeOf(progress)} onPrepare={prepareWitness} />;

  const camera = st.stage === 'direct' && (
    <CourtCamera
      mode={!narrow ? 'full' : flat ? 'insert' : 'tall'}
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
  // 還沒問第一題：傳喚那一句直接寫在畫面上；筆錄紙等有問答了才出現，不把題目擠到第一屏外。
  const called = st.asked.length === 0 && scene.call.length > 0 && (
    <div className="lines">
      {scene.call.map((l, i) => (
        <p key={i} className="muted">
          {prose(t(l.text, scope))}
        </p>
      ))}
    </div>
  );
  const left = scene.asks - st.asked.length;
  // 手上沒有證據、還問不了的排在後面：能問的一打開就看得到（Issue #593）。
  const can = (id: string) => defense.canAsk(scene, st, id, progress.cards);
  const open = [...scene.questions]
    .filter((q) => left > 0 && !st.asked.includes(q.id))
    .sort((a, b) => Number(can(b.id)) - Number(can(a.id)) || a.seq - b.seq);
  // 問過的題目已經在筆錄裡，不再列一次；額度用完就只剩「問完了」，空清單也不畫（體驗評測 v88、v90）。
  const questions = open.length > 0 && (
    <ul className="stack">
      {open.map((q) => (
        <li key={q.id}>
          <button className="wide" disabled={!can(q.id)} onClick={() => askWitness(q.id)}>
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
  );
  const over = rules?.jurors.filter((j) => (st.jury[j.id] ?? 0) >= rules.threshold).length ?? 0;
  const summary =
    rules &&
    t('{over} / {total} 傾向{yes}（{n} 以上）', {
      n: rules!.threshold,
      over,
      total: rules.jurors.length,
      yes: t(termsOf(rules).yes),
    });
  const who = (
    <p className="eyebrow">
      <span>
        <strong>{fitLine(t(scene.witness.name, scope))}</strong>
        {t('・')}
        {fitDots(t(scene.witness.role, scope).split('・'), t(scene.witness.role, scope))}
      </span>
    </p>
  );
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
  const jury = rules && (
    <JuryBox
      episode={progress.episode}
      jurors={rules.jurors}
      jury={st.jury}
      deltas={st.deltas}
      eventKey={st.log.length}
      threshold={rules.threshold}
      collapsible={compactJury && st.stage === 'direct'}
      summary={summary}
      yes={t(termsOf(rules).yes)}
    />
  );
  // 手機與窄視窗：版面和交互詰問同一套（設計師 v100 裁定 G5）——深色、鏡頭常駐在頂端、陪審刻痕條貼在鏡頭下、
  // 筆錄收進抽屜、主鈕在底列。版面規則全在 court.css 的「手機法庭重排」，認 .cam-tap 這一格。
  if (narrow && st.stage === 'direct')
    return (
      <Shell
        screen="defense"
        head={
          <header className="panel-head bench">
            {who}
            <p className="patience">{t('還能問 {n} 題', { n: left })}</p>
          </header>
        }
        tabs={
          <>
            {recordToggle}
            <div className={`cam-tap${flat ? '' : ' tall'}`} onClick={() => skipRef.current?.()}>
              {camera}
            </div>
            <CourtRecord
              entries={record}
              live
              fit
              bates={bates}
              onCues={setCues}
              skipRef={skipRef}
              allSubs
              className={`drawer${recOpen ? ' open' : ''}`}
            />
            {jury}
          </>
        }
        foot={
          <button className="primary wide" onClick={endDirect}>
            {t('問完了')}
          </button>
        }
      >
        {called}
        {questions}
      </Shell>
    );
  // 桌機：和交互詰問同一個全螢幕版型。要問的題目在左欄，中央留給證人。
  if (st.stage === 'direct')
    return (
      <StageShell
        screen="defense"
        cut={reacting ? 'jury' : undefined}
        onSkip={() => skipRef.current?.()}
        camera={camera}
        top={
          <>
            {who}
            <p className="patience">{t('還能問 {n} 題', { n: left })}</p>
            <div className="stage-tools">{recordToggle}</div>
          </>
        }
        drawer={
          <CourtRecord
            entries={record}
            live
            fit
            bates={bates}
            onCues={setCues}
            skipRef={skipRef}
            allSubs
            className={`drawer${recOpen ? ' open' : ''}`}
          />
        }
        action={
          <button className="primary wide" onClick={endDirect}>
            {t('問完了')}
          </button>
        }
        base={jury}
      >
        {(called || questions) && (
          <section className="panel">
            {called}
            {questions}
          </section>
        )}
      </StageShell>
    );
  return (
    <main className="scene recess-page" data-defense="">
      <p className="eyebrow">
        {/* 放不下一行時斷在「・」後面，名字不拆開。 */}
        <span>
          {t('交互詰問結束・{name}', { name: '' })}
          <span className="eyebrow-name">{t(scene.witness.name, scope)}</span>
        </span>
      </p>
      {/* 這裡沒有逐人的數字，只說幾位站在對方那邊；說明數字的圖例會讓人以為數字壞了。 */}
      {narrow
        ? rules && (
            <p className="muted small">
              {t('陪審團')} {summary}
            </p>
          )
        : jury}
      {/* 詰問結束後整份筆錄攤開，不再擠在小框裡只露半句。 */}
      {st.log.length > 0 && (
        <CourtRecord
          entries={record}
          sheet={!narrow}
          fit={!narrow}
          bates={bates}
          className={narrow ? 'full' : ''}
        />
      )}
      <div className="lines">
        <MarkLines lines={defense.outro(scene, st)} />
      </div>
      <button className="primary next" onClick={advance}>
        {t('繼續')}
      </button>
    </main>
  );
}
