import { useEffect, useRef, useState } from 'react';
import { Iou, useHand } from './Marks';
import type { OpeningScene, TheoryScene } from '../engine/episode/schema';
import * as theory from '../engine/episode/theory';
import {
  episodeOf,
  openingState,
  promisesOf,
  seatedJurors,
  theoryState,
  useEpisode,
} from '../engine/game';
import { JuryCam } from './court/JuryCam';
import { Shell, StageShell } from './Shell';
import { useNarrow } from './useQuery';
import { CourtIntro, useCourtIntro } from './court/CourtIntro';
import { theoryOutlook } from '../engine/ledger';
import { useMoney, useT } from '../i18n';
import { CommitBar } from './Commit';
import { JuryStart } from './JuryStart';
import { Lock } from './Lock';
import { prose, fitLine } from './prose';
import { useScope } from './lang';
import { Speech } from './Portrait';
import { SubActions, useSubs } from './SubCard';
import { Transcript } from './Shell';
import { Recap, splitSlate } from './ActCard';
import { OnPlate, onPlateOf, PlateEyebrow, usePlate, useScenePlate, useShown } from './scenePlate';
import { useTaught } from './taught';
import { useShallow } from 'zustand/react/shallow';

/**
 * 案件理論（企劃書 6.9.2）：整集最大的策略決定，選了不能換。
 * 論點湊不齊的理論照樣列出來，寫明缺什麼，玩家才知道為什麼選不了。
 */
export function Theory({ scene }: { scene: TheoryScene }) {
  const { progress, chooseTheory, skipTheory, advance } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      chooseTheory: s.chooseTheory,
      skipTheory: s.skipTheory,
      advance: s.advance,
    })),
  );
  const st = theoryState(progress, scene);
  const t = useT();
  const scope = useScope();
  const money = useMoney();
  const held = progress.cards;
  const [intro, setIntro] = useState(!theory.done(st));
  const [pending, setPending] = useState<string | null>(null);
  // 這一場有底圖：開場那一頁當背景；選理論那一頁留著同一張，壓暗 58%（人還在同一間會議室），卡片照紙層不動。
  const shown = useShown(useScenePlate(progress.episode, scene));
  usePlate(shown, 'scene', !intro);
  // 有底圖的開場頁是字幕模式（底圖上的對白一律如此）：一張卡一句，「繼續」翻完所有卡才進選理論那一頁。
  const [at, setAt] = useState(0);
  const [rec, setRec] = useState(false);
  const cue = scene.intro[at];
  const subs = useSubs(shown && intro ? cue : null, at, !rec);
  const lastLine = at >= scene.intro.length - 1;
  // 怎麼選只陪第一次（taught.ts）：定案過一次理論，下一集就只剩三張卡和定案列。
  const teachTheory = useTaught('theory', theory.done(st));

  if (intro && shown)
    return (
      <OnPlate.Provider value={onPlateOf(shown)}>
        <main
          className={rec ? 'scene dialogue plated subs rec-open' : 'scene dialogue plated subs'}
        >
          <PlateEyebrow
            text={`${t(scene.act, scope)}${t('・')}${splitSlate(t(scene.place, scope))[0]}`}
          />
          <Transcript count={at + 1} open={rec}>
            <Recap />
            {scene.intro.slice(0, at + 1).map((l, i) => (
              <Speech key={i} line={l} wrap />
            ))}
          </Transcript>
          {!rec && subs.node}
          <SubActions
            rec={rec}
            onRec={() => setRec((v) => !v)}
            action={
              <button
                className="primary next"
                onClick={() => {
                  if (!rec && subs.step()) return;
                  if (!lastLine) setAt(at + 1);
                  else setIntro(false);
                }}
              >
                {subs.last && lastLine ? t('選擇案件理論') : t('繼續')}
              </button>
            }
          />
        </main>
      </OnPlate.Provider>
    );

  if (intro)
    return (
      <main className="scene">
        <p className="eyebrow">
          <span>{fitLine(`${t(scene.act, scope)}${t('・')}${t(scene.place, scope)}`)}</span>
        </p>
        <div className="lines">
          <Recap />
          {scene.intro.map((l, i) => (
            <Speech key={i} line={l} wrap />
          ))}
        </div>
        <button className="primary next" onClick={() => setIntro(false)}>
          {t('選擇案件理論')}
        </button>
      </main>
    );

  const noneOpen = !scene.theories.some((th) => theory.unlocked(th, held));
  const civil = episodeOf(progress).scenes.some((x) => x.type === 'trial' && x.burden === 'civil');
  // 民事才有金額：用律師想事情的單位說代價（UX 規格 decision-cost §二）。
  const outlook = (id: string) => {
    const o = theoryOutlook(progress, id);
    if (!o) return null;
    return (
      <span className="theory-row">
        <span className="jury-start-key">{t('若判有責')}</span>
        <span>
          {t('約 {low}到 {high}', { low: money(o.low), high: money(o.high) })}
          {o.punitive && (
            <small className="muted">
              {o.ratio === 1
                ? t('懲罰性賠償可能再加同額')
                : o.ratio
                  ? t('懲罰性賠償可能另加 {r} 倍', { r: o.ratio })
                  : t('懲罰性賠償另計')}
            </small>
          )}
        </span>
      </span>
    );
  };
  const argName = (id: string) =>
    episodeOf(progress)
      .scenes.flatMap((x) => (x.type === 'desk' ? x.questions : []))
      .find((q) => q.argument.id === id)?.argument.name ?? id;
  const sel = scene.theories.find((th) => th.id === pending);
  const done = theory.done(st);
  // 三張並排的比較卡（UX 規格 decision-cost §二）：點卡片＝選中，底部定案列才真的選定。
  return (
    <main className={shown ? 'scene theory-pick backdrop' : 'scene theory-pick'}>
      <p className="eyebrow">{t('案件理論')}</p>
      {!done && teachTheory && (
        <p className="muted">{t('點一張卡比較，再按下面的「以這個理論開庭」定案。')}</p>
      )}
      <ul className="theory-grid" data-done={done || undefined}>
        {scene.theories.map((th) => {
          const ok = theory.unlocked(th, held);
          const on = done ? st.chosen === th.id : pending === th.id;
          const missing = th.needs.filter((n) => !held.includes(n));
          return (
            <li key={th.id}>
              <button
                className={['theory-card', on && 'on', !ok && 'locked'].filter(Boolean).join(' ')}
                aria-pressed={on}
                disabled={done || !ok}
                onClick={() => setPending(th.id)}
              >
                <strong className="theory-name">{t(th.name, scope)}</strong>
                <span className="theory-summary">{prose(t(th.summary, scope))}</span>
                <span className="theory-rows">
                  <JuryStart jury={th.jury} civil={civil} />
                  {th.promises.length > 0 && !th.jury && (
                    <span className="theory-row">
                      <span className="jury-start-key">{t('承諾')}</span>
                      {t('可許 {n} 個承諾，沒兌現會反噬', { n: th.promises.length })}
                    </span>
                  )}
                  {outlook(th.id)}
                  <span className="theory-row">
                    <span className="jury-start-key">{t('代價')}</span>
                    <span>{prose(t(th.cost, scope))}</span>
                  </span>
                </span>
                <span className="theory-needs">
                  <span className="jury-start-key">{t('需要')}</span>
                  {th.needs.map((n) => {
                    const [head] = t(argName(n), scope).split(/：|: /);
                    const have = held.includes(n);
                    return (
                      <span key={n} className={have ? 'need ok' : 'need miss'}>
                        <span className="diamond" aria-hidden>
                          ◆
                        </span>
                        {head} {have ? '✓' : '✗'}
                      </span>
                    );
                  })}
                  {!ok && (
                    <span className="theory-missing">
                      <Lock />
                      <span className="sr-only">
                        {t('還缺 {list}', {
                          list: missing
                            .map((n) => t(argName(n), scope).split(/：|: /)[0])
                            .join(t('、')),
                        })}
                      </span>
                    </span>
                  )}
                </span>
                {done && on && <strong>{t('已選定。')}</strong>}
              </button>
            </li>
          );
        })}
      </ul>
      {!done && sel && (
        <TheoryCommit
          what={t(sel.name, scope)}
          cost={t(sel.jury?.note ?? sel.cost, scope)}
          onCommit={() => chooseTheory(sel.id)}
        />
      )}
      {noneOpen && !done && (
        <button onClick={skipTheory}>{t('手上的論點撐不起任何理論，直接開庭')}</button>
      )}
      {done && (
        <button className="primary next" onClick={advance}>
          {t('繼續')}
        </button>
      )}
    </main>
  );
}

/** 定案列外面包一層：盧卡斯的手在這一步出現（confirm 記號），和以前的確認對話框同一個時機。 */
function TheoryCommit(p: { what: string; cost: string; onCommit: () => void }) {
  useHand('confirm');
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  // 定案列不黏底（黏底會蓋住卡片）；選了哪張，就把列捲進畫面。
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [p.what]);
  return (
    <div ref={ref}>
      <CommitBar {...p} action={t('以這個理論開庭')} />
    </div>
  );
}

/** 開場陳述（企劃書 6.9.3）：從選定理論的承諾裡挑，最多三個。 */
export function Opening({ scene }: { scene: OpeningScene }) {
  const { progress, togglePromise, deliverOpening, advance } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      togglePromise: s.togglePromise,
      deliverOpening: s.deliverOpening,
      advance: s.advance,
    })),
  );
  const st = openingState(progress, scene);
  const { theory: th } = promisesOf(progress);
  const t = useT();
  const scope = useScope();
  const argName = (id: string) =>
    episodeOf(progress)
      .scenes.flatMap((x) => (x.type === 'desk' ? x.questions : []))
      .find((q) => q.argument.id === id)?.argument.name;
  const [intro, setIntro] = useState(!st.delivered);
  // 陪審席 B（court-cams-system §2）：盧卡斯對著選定的陪審團許承諾。開場前那一頁有法官的台詞，
  // 說話的人要在畫面裡（設計師 #3 12-10），所以那一頁在法官席 C。
  const seated = seatedJurors(progress);
  const narrow = useNarrow();
  const courtIntro = useCourtIntro(scene.id);

  if (intro && courtIntro)
    return (
      <CourtIntro
        scene={scene.id}
        text={t(scene.place, scope)}
        lines={scene.intro}
        done="開始陳述"
        onDone={() => setIntro(false)}
      />
    );

  if (intro)
    return (
      <main className="scene" data-jury-cam="">
        <p className="eyebrow">
          <span>{fitLine(`${t(scene.act, scope)}${t('・')}${t(scene.place, scope)}`)}</span>
        </p>
        <JuryCam scene={scene.id} seated={seated} shot="bench" />
        <div className="lines">
          {scene.intro.map((l, i) => (
            <Speech key={i} line={l} wrap />
          ))}
        </div>
        <button className="primary next" onClick={() => setIntro(false)}>
          {t('開始陳述')}
        </button>
      </main>
    );

  const eyebrow = (
    <p className="eyebrow">
      <span>{fitLine(`${t('開場陳述')}${th ? `${t('・')}${t(th.name, scope)}` : ''}`)}</span>
    </p>
  );
  // 桌機：交出去以後只留許下的那幾張，沒選的收掉（設計師 rest/spec.md）。
  const cards = (th?.promises ?? [])
    .map((p, i) => ({ p, no: i + 1 }))
    .filter(({ p }) => narrow || !st.delivered || st.promises.includes(p.id));
  const ious = !th ? (
    <p className="muted">{fitLine(t('沒有選定的案件理論，沒有任何承諾可以許。'))}</p>
  ) : (
    <>
      <p className="muted small promise-count">
        {t('承諾 {a} / {b}', {
          a: st.promises.length,
          b: Math.min(scene.picks, th.promises.length),
        })}
      </p>
      <ul className="stack ious">
        {cards.map(({ p, no }) => (
          <li key={p.id}>
            <button
              className="iou-pick"
              aria-pressed={st.promises.includes(p.id)}
              disabled={st.delivered}
              onClick={() => togglePromise(p.id)}
            >
              <Iou
                no={no}
                text={t(p.text, scope)}
                backing={argName(p.argument) && t(argName(p.argument) ?? '', scope)}
                kept={scene.kept}
                broken={scene.broken}
                state={st.promises.includes(p.id) ? 'signed' : 'draft'}
              />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
  const next = !st.delivered ? (
    <button className="primary next" onClick={deliverOpening}>
      {st.promises.length ? t('許下 {n} 個承諾', { n: st.promises.length }) : t('不許任何承諾')}
    </button>
  ) : (
    // 開場陳述時已經在庭上：下一步是檢方傳第一位證人，不是再開一次庭（關卡 v99 #4）。
    <button className="primary next" onClick={advance}>
      {t('繼續')}
    </button>
  );

  if (!narrow)
    return (
      <StageShell
        wide
        screen="opening"
        camera={<JuryCam full scene={scene.id} seated={seated} />}
        top={eyebrow}
        dock={
          <div className="opening-dock">
            <div>{ious}</div>
            {next}
          </div>
        }
      />
    );
  return (
    <Shell
      screen="opening"
      plate={<JuryCam scene={scene.id} seated={seated} />}
      head={<header className="panel-head bench">{eyebrow}</header>}
      foot={next}
    >
      {ious}
    </Shell>
  );
}
