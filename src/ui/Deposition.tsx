import { useEffect, useState } from 'react';
import * as depo from '../engine/episode/deposition';
import type { DepositionScene } from '../engine/episode/schema';
import { depoState, episodeOf, useEpisode } from '../engine/game';
import { useT } from '../i18n';
import { Why } from './Commit';
import { EvidenceDrawer } from './Evidence';
import { useScope } from './lang';
import { Portrait, Speech } from './Portrait';
import { Shell, Tabs, Transcript } from './Shell';
import { Recap } from './ActCard';
import { EyebrowFit } from './EyebrowFit';
import { fitDots, fitLine } from './prose';
import { useShallow } from 'zustand/react/shallow';
import { PlateStage, useSaid } from './PlateStage';
import { ReportPlate } from './ReportPlate';
import { usePlateTop, useScenePlate, useShown } from './scenePlate';
import { useNarrow } from './useQuery';

/** 對方主導時每一題的結果標籤。 */
const REVIEW = {
  plain: '照答',
  blocked: '擋住了',
  waived: '放過了',
  wrong: '擋錯了',
  baseless: '不用擋',
} as const;

/**
 * 錄影的出處小字（設定集第 6 章：誰、什麼時候、存在哪裡）：錄影那一方的 Bates 和時間碼，
 * 疊在介面層、不烘進畫面（第 5 章 0504）。Courier Prime 14px，淡字。
 */
function VideoSource({
  video,
  live,
}: {
  video: NonNullable<DepositionScene['video']>;
  live?: boolean;
}) {
  const t = useT();
  // 正在錄的時候時間會走，不是一張停格（Issue 772）；開場那一頁還沒開始，照印在封面上的那個時間。
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => setSec((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [live]);
  return (
    <p className="video-source">
      <span>{t('證詞錄取錄影')}</span>
      <span>{video.bates}</span>
      <span className="video-time">{live ? later(video.timecode, sec) : video.timecode}</span>
    </p>
  );
}

/** 錄影時間往後走幾秒；格數（「;08」）不動，跳得太快會搶戲。 */
function later(code: string, add: number) {
  const m = /^(\d+):(\d+):(\d+)(.*)$/.exec(code);
  if (!m) return code;
  const s = +m[1] * 3600 + +m[2] * 60 + +m[3] + add;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}${m[4]}`;
}

/** 證詞錄取（企劃書 6.7）：12 個提問額度，定錨與探路互相衝突。 */
export function Deposition({ scene }: { scene: DepositionScene }) {
  const { progress, askDepo, defendDepo, finishDepo, advance } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      askDepo: s.askDepo,
      defendDepo: s.defendDepo,
      finishDepo: s.finishDepo,
      advance: s.advance,
    })),
  );
  const st = depoState(progress, scene);
  const t = useT();
  const scope = useScope();
  const [intro, setIntro] = useState(st.log.length === 0);
  const [topic, setTopic] = useState(scene.topics[0]?.id ?? '');
  const theirs = scene.side === 'theirs';
  // 桌機整場都在這張底圖上（PlateStage）；手機開場也是，開始問之後畫面收到最上面一條（Shell 的 plate，Issue 767）。對方主導的錄取沒有底圖。
  const narrow = useNarrow();
  const plate = useShown(
    useScenePlate(
      progress.episode,
      (narrow && !intro) || theirs ? undefined : { id: scene.id, rig: scene.rig },
    ),
  );
  const top = usePlateTop(
    progress.episode,
    narrow && !intro && !theirs ? { id: scene.id, rig: scene.rig } : undefined,
    // 盧卡斯就坐在鏡頭前面，標頭的名字會壓在他頭上（桌機同樣不畫）。
    'lucas',
  );
  const over = depo.done(st);
  const { said, token } = useSaid(st.log, {
    key: over ? 'over' : '',
    lines: over ? scene.outro : [],
  });
  const [evOpen, setEvOpen] = useState(false);
  // 問了之後把方向洩給對方的題目（#487）：結束頁列出來，庭上的「已洩漏（錄取）」才接得起因果。
  const leaky = (scene.topics ?? [])
    .flatMap((tp) => tp.questions)
    .filter((q) => q.tips.length > 0 && st.asked.includes(q.id));
  // 有毛病的題目裡，擋對幾題、漏掉幾題（異議理由選錯也算漏）。
  const depoFlags = (st.flags ?? []).filter((f) => f.startsWith(`depo:${scene.id}:`));
  const preserved = depoFlags.filter((f) => f.endsWith(':preserved')).length;
  const shouldObject = theirs
    ? scene.script.filter((q) => q.objection && st.asked.includes(q.id)).length
    : 0;
  const q = theirs ? depo.current(scene, st) : undefined;
  // 對方多拿到的卡片可能還沒進玩家手上，所以從整集的桌面場景找名字。
  const cardName = (id: string) =>
    episodeOf(progress)
      .scenes.flatMap((s) => (s.type === 'desk' ? s.cards : []))
      .find((c) => c.id === id)?.name ?? id;

  if (intro && plate)
    return (
      <ReportPlate
        id={scene.id}
        place={scene.place}
        lines={scene.intro}
        shown={plate}
        onDone={() => setIntro(false)}
        done="開始錄取"
        slate={false}
      />
    );

  if (intro)
    return (
      <main className="scene" data-night={narrow ? '' : undefined}>
        <p className="eyebrow">
          <span>
            {fitLine(t('{a}・{b}', { a: t(scene.act, scope), b: t(scene.place, scope) }))}
          </span>
        </p>
        {scene.video && <VideoSource video={scene.video} />}
        <div className="lines">
          <Recap />
          {scene.intro.map((l, i) => (
            <Speech key={i} line={l} wrap />
          ))}
        </div>
        <button className="primary next" onClick={() => setIntro(false)}>
          {t('開始錄取')}
        </button>
      </main>
    );

  const stats = (
    <dl className="stats">
      <dt>{fitLine(t('用掉的提問'))}</dt>
      <dd>
        {scene.budget - st.left} / {scene.budget}
      </dd>
      <dt>{fitLine(t('宣誓下定錨的說法'))}</dt>
      <dd>{t('{n} 項', { n: st.anchored.length })}</dd>
      <dt>{fitLine(t('洩漏給對方的方向'))}</dt>
      <dd>{t('{n} 個', { n: st.exposed.length })}</dd>
    </dl>
  );
  const leaks = (
    <>
      {st.exposed.length > 0 && <p className="muted">{t('這些論點在庭上的衝擊減半。')}</p>}
      {/* 列出洩底的問題，不列論點名稱（有些論點玩家還沒拿到，#487 設計審查）。 */}
      {!theirs && leaky.length > 0 && (
        <ul className="depo-leaks" aria-label={t('洩底的問題')}>
          {leaky.map((q) => (
            <li key={q.id}>{t(q.q, scope)}</li>
          ))}
        </ul>
      )}
    </>
  );
  const who = (
    <span>
      {fitDots(
        [t(scene.witness.name, scope), ...t(scene.witness.role, scope).split('・')],
        t('{a}・{b}', {
          a: t(scene.witness.name, scope),
          b: t(scene.witness.role, scope),
        }),
      )}
    </span>
  );
  const eyebrow = <p className="eyebrow">{who}</p>;

  if (over && plate && !narrow)
    return (
      <PlateStage
        screen="depo-end"
        shown={plate}
        hide="lucas"
        said={said}
        token={token}
        log={[...st.log, ...scene.outro]}
        top={eyebrow}
        action={
          <button className="primary" onClick={advance}>
            {t('繼續')}
          </button>
        }
      >
        <section className="panel">
          <h2>{t('錄取結束')}</h2>
          {stats}
          {leaks}
        </section>
      </PlateStage>
    );

  if (over) {
    const title = <p className="eyebrow">{t('錄取結束')}</p>;
    const go = (
      <button className="primary next" onClick={advance}>
        {t('繼續')}
      </button>
    );
    const review = (
      <>
        {theirs ? (
          <>
            <dl className="stats">
              <dt>{t('問過的題目')}</dt>
              <dd>{st.asked.length}</dd>
              <dt>{t('擋對的異議')}</dt>
              <dd>
                {preserved} / {shouldObject}
              </dd>
              <dt>{t('站不住的異議')}</dt>
              <dd>{st.wrong ?? 0}</dd>
              <dt>{t('該擋沒擋住的題目')}</dt>
              <dd>{st.slipped?.length ?? 0}</dd>
            </dl>
            {/* 每一題的結果（體驗評測）：擋住、放過、擋錯、照答要分得出來，對方多拿到什麼也要看得到。 */}
            <ol className="depo-review" aria-label={t('每一題的結果')}>
              {scene.script
                .filter((q) => st.asked.includes(q.id))
                .map((q) => {
                  const flags = st.flags ?? [];
                  const kind = !q.objection
                    ? flags.includes(`depo:${scene.id}:${q.id}:baseless`)
                      ? 'baseless'
                      : 'plain'
                    : flags.includes(`depo:${scene.id}:${q.id}:preserved`)
                      ? 'blocked'
                      : flags.includes(`depo:${scene.id}:${q.id}:waived`)
                        ? 'waived'
                        : 'wrong';
                  const gave = kind === 'waived' || kind === 'wrong' ? q.missed.gives : [];
                  return (
                    <li key={q.id} className={kind}>
                      <span className={`depo-tag ${kind}`}>{t(REVIEW[kind])}</span>
                      <span className="depo-q">{t(q.q, scope)}</span>
                      {gave.length > 0 && (
                        <span className="muted small">
                          {t('對方拿到：{names}', {
                            names: gave.map((id) => t(cardName(id), scope)).join(t('、')),
                          })}
                        </span>
                      )}
                      {(kind === 'waived' || kind === 'wrong') && q.missed.flags.length > 0 && (
                        <span className="muted small">{t('這句話留在筆錄裡了。')}</span>
                      )}
                    </li>
                  );
                })}
            </ol>
          </>
        ) : (
          stats
        )}
        {theirs && (st.slipped?.length ?? 0) > 0 && (
          <p className="muted">
            {t('沒擋住的回答都進了筆錄，{examiner}會拿逐字稿去用。', {
              examiner: t(scene.examiner, scope),
            })}
          </p>
        )}
        {leaks}
        <div className="lines">
          {scene.outro.map((l, i) => (
            <Speech key={i} line={l} wrap />
          ))}
        </div>
      </>
    );
    if (narrow)
      return (
        <Shell
          screen="depo-end"
          plate={top}
          night
          head={<header className="panel-head bench">{title}</header>}
          foot={go}
        >
          {review}
        </Shell>
      );
    return (
      <main className="scene">
        {title}
        {review}
        {go}
      </main>
    );
  }

  const left = (
    <p className="patience" aria-label={t('剩餘提問 {n} 個', { n: st.left })}>
      {t('剩餘提問')} <strong>{st.left}</strong>
    </p>
  );
  const topics = (
    <Tabs
      label={t('話題')}
      value={topic}
      onPick={setTopic}
      items={scene.topics.map((tp) => ({ id: tp.id, label: t(tp.label, scope) }))}
    />
  );
  const questions = (
    <ul className="stack">
      {depo.questionsOf(scene, topic).map((q) => (
        <li key={q.id}>
          <button className="wide" disabled={!depo.canAsk(st, q.id)} onClick={() => askDepo(q.id)}>
            {/* 一段：.wide 是 flex 時，每個詞才不會各自變成一格。 */}
            <span>{fitLine(t(q.q, scope))}</span>
            {!depo.canAsk(st, q.id) && <Why>{t(st.left > 0 ? '已經問過' : '提問次數用完')}</Why>}
          </button>
        </li>
      ))}
    </ul>
  );
  const finish = (
    <button className="wide" onClick={finishDepo}>
      {t('結束錄取')}
    </button>
  );

  if (plate && !narrow)
    return (
      <PlateStage
        screen="depo"
        shown={plate}
        hide="lucas"
        said={said}
        token={token}
        log={st.log}
        resetKey={topic}
        sideOpen={evOpen}
        top={
          <>
            {eyebrow}
            {left}
          </>
        }
        tools={scene.video && <VideoSource video={scene.video} live />}
        tabs={topics}
        action={finish}
        side={<EvidenceDrawer fold={{ open: evOpen, onOpen: setEvOpen }} />}
      >
        <section className="panel">{questions}</section>
      </PlateStage>
    );

  return (
    <Shell
      screen="depo"
      plate={top}
      night={narrow}
      resetKey={topic}
      head={
        <header className="panel-head bench">
          {/* 手機疊在畫面上，永遠一行，放不下就只留名字。 */}
          <EyebrowFit
            text={t('{a}・{b}', {
              a: t(scene.witness.name, scope),
              b: t(scene.witness.role, scope),
            })}
            short={t(scene.witness.name, scope)}
          >
            {who}
          </EyebrowFit>
          <div className="depo-meta">
            {theirs ? (
              <p className="patience">
                {t('{examiner} 發問・第', { examiner: t(scene.examiner, scope) })}{' '}
                <strong>{st.asked.length + 1}</strong> / {t('{n} 題', { n: scene.script.length })}
              </p>
            ) : (
              left
            )}
            {scene.video && <VideoSource video={scene.video} live />}
          </div>
        </header>
      }
      tabs={
        <>
          <Transcript count={st.log.length} steady>
            {st.log.map((l, i) => (
              <Speech key={i} line={l} wrap />
            ))}
            {/* 問第一題之前，框裡是證人的剪影卡、名字和開場的一行紀錄，不是空框（v100 第二道關卡 G9、Issue #695）；高度不變，問了不跳版。 */}
            {st.log.length === 0 && !q && (
              <p className="speech">
                <Portrait who={scene.witness.name} decorative />
                <span>
                  <span className="who">{t(scene.witness.name, scope)}</span>
                </span>
              </p>
            )}
            {st.log.length === 0 && !q && <p className="log-note">{t('證人已宣誓，錄取開始。')}</p>}
            {q && (
              <Speech line={{ who: scene.examiner, text: q.q, mood: '平', thought: false }} wrap />
            )}
          </Transcript>
          {!theirs && topics}
        </>
      }
      foot={
        <>
          <EvidenceDrawer />
          {!theirs && finish}
        </>
      }
    >
      {theirs ? (
        <div className="stack depo-defend" role="group" aria-label={t('異議')}>
          <button className="primary wide" disabled={!q} onClick={() => defendDepo(null)}>
            {t('不異議')}
          </button>
          <div className="objections">
            {depo.DEPO_OBJECTIONS.map((o) => (
              <button key={o} disabled={!q} onClick={() => defendDepo(o)}>
                {t(o)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        questions
      )}
    </Shell>
  );
}
