import { useLayoutEffect, useRef, useState } from 'react';
import * as interview from '../engine/episode/interview';
import type { InterviewScene } from '../engine/episode/schema';
import { interviewState, useEpisode } from '../engine/game';
import { useT } from '../i18n';
import { useScope } from './lang';
import { StickyNote } from './Marks';
import { EyebrowFit } from './EyebrowFit';
import { Portrait, Speech } from './Portrait';
import { Shell, Transcript } from './Shell';
import { fitDots, fitLine } from './prose';
import { fitUnits } from './fitUnits';
import { PlateStage, useSaid } from './PlateStage';
import { cueOf, useCue, usePlateTop, useScenePlate, useShown } from './scenePlate';
import { useTaught } from './taught';
import { useNarrow } from './useQuery';
import { useShallow } from 'zustand/react/shallow';

/** 按鈕標籤至少有一個排成兩行以上。 */
const wraps = (row: HTMLElement) =>
  [...row.querySelectorAll('button')].some((b) => {
    const r = document.createRange();
    r.selectNodeContents(b);
    const tops = new Set(
      [...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top)),
    );
    return tops.size > 1;
  });

/**
 * 「提問｜施壓｜安撫（剩 2 次）」三格放不下（320 寬中文 150%：「提⏎問」一字一行、底部被切）：
 * 每顆的字一行，放不下就排成兩列（提問、施壓一列，安撫一列），還放不下就三顆直排（設計師第二道關卡 72a9003 裁定 4）。
 * 選項區會縮、會捲，最矮也要整列按鈕看得到，不切。
 */
function useActionRow(deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = ref.current;
    const panel = row?.parentElement;
    if (!row || !panel) return;
    const fit = () => {
      delete row.dataset.cols;
      panel.style.removeProperty('min-height');
      fitUnits(row);
      for (const cols of ['2', '1']) {
        if (!wraps(row)) break;
        row.dataset.cols = cols;
        fitUnits(row);
      }
      const cs = getComputedStyle(panel);
      const n = (v: string) => parseFloat(v) || 0;
      const need =
        row.getBoundingClientRect().height +
        n(cs.paddingTop) +
        n(cs.paddingBottom) +
        n(cs.borderTopWidth) +
        n(cs.borderBottomWidth);
      if (need > n(cs.minHeight)) panel.style.minHeight = `${Math.ceil(need)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(document.documentElement);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/** 訪談（企劃書 6.3）：提問、施壓、安撫。視訊通話畫面。 */
export function Interview({ scene }: { scene: InterviewScene }) {
  const { progress, advance, ask, press, calm } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      advance: s.advance,
      ask: s.ask,
      press: s.press,
      calm: s.calm,
    })),
  );
  const t = useT();
  const scope = useScope();
  const st = interviewState(progress, scene);
  // 施壓的說明只陪第一次（taught.ts）：壓過一次，之後看他的防備計量表就知道後果。
  const teachPress = useTaught('press', st.pressed.length > 0);
  const [tab, setTab] = useState<'ask' | 'press'>('ask');
  // 結束會見時先播收尾（獄警敲門之類），再按一次才離開。
  const [leaving, setLeaving] = useState(false);
  const ending = leaving || st.over;
  const topics = interview.openTopics(scene, st, progress.cards);
  const canFinish = interview.canFinish(scene, st);
  // 便利貼貼在標頭計量表左邊（設計稿 inner-voice 2a）。
  const note = [...st.log].reverse().find((l) => l.mark?.kind === 'sticky' && l.mark.on);
  const lastMood = [...st.log].reverse().find((l) => l.who === scene.who)?.mood ?? '平';
  const calms = st.calms ?? scene.calms;
  // 桌機有底圖時是全螢幕版型（PlateStage）；手機是上面一條畫面、下面深色操作區（Shell 的 plate，Issue #733）。
  const narrow = useNarrow();
  const plate = useShown(useScenePlate(progress.episode, narrow ? undefined : scene));
  const top = usePlateTop(progress.episode, narrow ? scene : undefined);
  // 手機的話整段列在下面，沒有一句一句播：說到動作就直接換姿勢（全螢幕由 PlateStage 照播到哪一句換）。
  useCue(plate ? undefined : cueOf(st.log));
  const row = useActionRow([t, calms, ending, !!plate]);
  const [more, setMore] = useState(false);
  // 讀檔回到中途：先放他最後說的那一句。
  const spoken = st.log.filter((l) => l.who !== '盧卡斯' && !l.mark);
  const { said, token } = useSaid(st.log, {
    key: ending ? 'end' : '',
    keep: more,
    lines: ending
      ? scene.outro
      : st.log.length > scene.intro.length
        ? spoken.slice(-1)
        : scene.intro,
  });
  // 剛按的那一題已經在按鈕上讀過，不再當字幕。
  const picked = new Set([...scene.topics, ...scene.press].map((x) => x.label));

  const sticky = note && (
    <StickyNote
      pinned
      text={t(note.mark?.text ?? note.text, scope)}
      word={note.mark?.word && t(note.mark.word, scope)}
    />
  );
  const meter = (
    <p
      className="meter"
      aria-label={`${t(scene.meter.label, scope)} ${st.guard} / ${scene.meter.max}`}
    >
      <span className="muted">{t(scene.meter.label, scope)}</span>
      <span className="pips" aria-hidden>
        {Array.from({ length: scene.meter.max }, (_, i) => (
          <span key={i} className={i < st.guard ? 'pip on' : 'pip'} />
        ))}
      </span>
    </p>
  );
  // 提問／施壓是分頁；安撫是動作，放在分頁列外面（無障礙審查第 7 條）。
  const how = (
    <div className="row" ref={row}>
      <div className="row" role="tablist" aria-label={t('問法')}>
        <button
          role="tab"
          id="iv-tab-ask"
          aria-controls="iv-panel"
          aria-selected={tab === 'ask'}
          onClick={() => setTab('ask')}
        >
          {fitLine(t('提問'))}
        </button>
        <button
          role="tab"
          id="iv-tab-press"
          aria-controls="iv-panel"
          aria-selected={tab === 'press'}
          onClick={() => setTab('press')}
        >
          {fitLine(t('施壓'))}
        </button>
      </div>
      <button disabled={calms <= 0} onClick={calm}>
        {fitLine(t('安撫（剩 {n} 次）', { n: calms }))}
      </button>
    </div>
  );
  const list = (
    <>
      {tab === 'ask' ? (
        <ul className="stack" id="iv-panel" role="tabpanel" aria-labelledby="iv-tab-ask">
          {topics.map((tp) => (
            <li key={tp.id}>
              <button className="wide" onClick={() => ask(tp.id)}>
                {/* 問題鈕也照短標籤排（設計師 #329 @7fde9ba：「疲勞提醒是怎麼運作｜的？」）。 */}
                {fitLine(t(tp.label, scope))}
              </button>
            </li>
          ))}
          {topics.length === 0 && <li className="muted">{t('沒有別的想問了。')}</li>}
        </ul>
      ) : (
        <ul className="stack" id="iv-panel" role="tabpanel" aria-labelledby="iv-tab-press">
          {scene.press
            .filter((p) => !st.pressed.includes(p.id))
            .map((p) => (
              <li key={p.id}>
                <button className="wide" onClick={() => press(p.id)}>
                  {fitLine(t(p.label, scope))}
                </button>
              </li>
            ))}
          {teachPress && <li className="muted">{t('施壓會讓他更防備。手上有東西撐著再問。')}</li>}
        </ul>
      )}
    </>
  );
  const actions = (
    <section className="panel actions">
      {how}
      {list}
    </section>
  );
  // 全螢幕、手機：還有題目可問時「結束會見」不亮黃，免得把玩家推出門（設計師）。
  // 全螢幕的回答一句一句播：還沒播完也不亮。
  const push =
    (!plate && !narrow) || !canFinish || (!(plate && more) && (ending || topics.length === 0));
  const leave = leaving ? (
    <button className="primary next" onClick={advance}>
      {t('繼續')}
    </button>
  ) : (
    <button
      className={push ? 'primary next' : 'next'}
      disabled={!canFinish}
      // 不能按的時候，按鈕上寫的就是原因。
      data-why={canFinish ? undefined : ''}
      onClick={() => (!st.over && scene.outro.length ? setLeaving(true) : advance())}
    >
      {st.over ? t('離開會見室') : canFinish ? t('結束會見') : t('還有關鍵的事沒問')}
    </button>
  );

  const title = t('{a}・{b}', { a: t(scene.who, scope), b: t(scene.via, scope) });
  const full = fitDots([t(scene.who, scope), t(scene.via, scope)], title);

  if (plate)
    return (
      <PlateStage
        screen="interview"
        shown={plate}
        onMore={setMore}
        own
        said={said.filter((l) => l.who !== '盧卡斯' || !picked.has(l.text))}
        token={token}
        log={[...st.log, ...(ending ? scene.outro : [])]}
        resetKey={tab}
        top={
          <>
            <p className="eyebrow">
              <span>{full}</span>
            </p>
            <div className="stage-mood">
              {meter}
              {sticky}
            </div>
          </>
        }
        base={leave}
      >
        {ending ? null : actions}
      </PlateStage>
    );

  const lines = (
    <Transcript count={st.log.length + (ending ? scene.outro.length : 0)}>
      {st.log.map((l, i) => (
        <Speech key={i} line={l} />
      ))}
      {ending && scene.outro.map((l, i) => <Speech key={`outro-${i}`} line={l} />)}
    </Transcript>
  );

  if (narrow)
    return (
      <Shell
        screen="interview"
        resetKey={tab}
        plate={top}
        night
        head={
          <header className="panel-head bench">
            <EyebrowFit text={title} short={t(scene.who, scope)}>
              {full}
            </EyebrowFit>
            <div className="iv-mood">
              {meter}
              {sticky}
            </div>
          </header>
        }
        tabs={
          <>
            {lines}
            {!ending && <div className="actions">{how}</div>}
          </>
        }
        foot={leave}
      >
        {!ending && <section className="panel actions">{list}</section>}
      </Shell>
    );

  return (
    <main className="scene interview">
      <header className="call panel">
        <Portrait who={scene.who} mood={lastMood} />
        <div>
          <h2>{t(scene.who, scope)}</h2>
          <p className="muted">
            {fitDots(
              [...t(scene.role, scope).split('・'), t(scene.via, scope)],
              t('{a}・{b}', { a: t(scene.role, scope), b: t(scene.via, scope) }),
            )}
          </p>
        </div>
        {sticky}
        {meter}
      </header>

      {lines}

      {ending ? null : actions}

      {leave}
    </main>
  );
}
