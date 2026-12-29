import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import * as desk from '../engine/episode/desk';
import * as discovery from '../engine/episode/discovery';
import type { DeskScene, Motion } from '../engine/episode/schema';
import * as branch from '../engine/episode/branch';
import { branchContext, deskState, episodeOf, heldArgs, useEpisode } from '../engine/game';
import { play } from '../engine/sound';
import { useT } from '../i18n';
import {
  CardPick,
  EvidenceDrawer,
  KindFilter,
  timeGroups,
  useKindFilter,
  useDock,
  useWide,
} from './Evidence';
import { CommitBar, CommitButton, Why } from './Commit';
import { EffectLines, effectsIf } from './Effects';
import { ExhibitSticker } from './ExhibitSticker';
import { MarkLines } from './Marks';
import { ReportPlate } from './ReportPlate';
import { useScenePlate, useShown } from './scenePlate';
import { useNarrow } from './useQuery';
import { ExhibitRef, ExhibitTag, exhibitNo, FilingThumb, Pleading, Written } from './Pleading';
import { useScope } from './lang';
import { fitUnits } from './fitUnits';
import { fitLine, glueTail, prose } from './prose';
import { useCardPick } from './pick';
import { Speech } from './Portrait';
import { RelationPicker, relationSentence } from './RelationPicker';
import { Cork, wrapLines, type CorkItem } from './Cork';
import { Docket, EvidenceZoom } from './Dossier';
import { Redaction } from './Redaction';
import { TranscriptDoc } from './TranscriptDoc';
import { batesAt } from '../engine/bates';
import { DocPhotos, shotsById } from './ScenePhotos';
import { Shell, Tabs } from './Shell';
import { Timeline } from './Timeline';
import { PlaceSlate, Recap } from './ActCard';
import { durUi, reducedMotion } from './a11y';
import { useTaught } from './taught';
import { useShallow } from 'zustand/react/shallow';

// 證據庫和左下的證據抽屜內容一模一樣，所以只留抽屜：它在每個畫面都叫得出來。
type App = 'mail' | 'docs' | 'board' | 'jobs' | 'court' | 'discovery';
// 時間線不是一個程式：那一句由時間線自己放（Timeline 的 intro）。
type TeachApp = Exclude<DeskScene['teach'][number]['app'], 'timeline'>;
const labels: Record<App, string> = {
  mail: '郵件',
  docs: '卷宗',
  board: '證據板',
  jobs: '委託',
  court: '法院系統',
  discovery: '開示',
};

/** 第二幕的桌面：盧卡斯的工作電腦，每個 App 是一個系統入口（企劃書 6.1）。 */
/**
 * 放進答案的發現：一般版兩行（卡名、關係）。矮版先試一行：關係完整放在最前面（它是這條發現在答什麼），
 * 卡名以一整張卡為單位接在後面，第二張放不下就連「×」整張不放，不在卡名中間截斷（設計師 PR #309 複審 2）。
 * 連第一張都放不下（第二集英文卡名常比槽位寬）：關係後面接第一張的完整卡名，在詞與詞之間換行，
 * 不再整個拿掉（v93 gate 2：只剩「Contradicts」）。全文在按鈕的 aria-label 和發現清單。
 */
let slotCtx: CanvasRenderingContext2D | null | undefined;
function SlotLine({
  names,
  relation,
  tight,
}: {
  names: readonly [string, string];
  relation: string;
  tight: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const rel = useRef<HTMLSpanElement>(null);
  const first = names[0];
  const full = `${first} × ${names[1]}`;
  const [line, setLine] = useState(full);
  // 第一張卡名一行放不下：自己排好的幾行（不靠 CSS 自動換行）。
  const [wrap, setWrap] = useState<string[] | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!tight || !el || !box || !rel.current) {
      setLine(full);
      setWrap(null);
      return;
    }
    const fit = () => {
      slotCtx ??= document.createElement('canvas').getContext('2d');
      if (!slotCtx || !rel.current) return;
      const cs = getComputedStyle(el);
      slotCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const gap = parseFloat(getComputedStyle(box).columnGap) || 0;
      const relW = rel.current.getBoundingClientRect().width;
      const room = box.clientWidth - relW - gap;
      const pick = [full, first].find((x) => slotCtx!.measureText(x).width <= room);
      setLine(pick ?? first);
      // 換行的版本裡關係和卡名之間是 .slot-rel 的右邊距（8px），不是欄距。
      const lines = pick
        ? null
        : wrapLines(first, box.clientWidth - relW - 8, box.clientWidth, slotCtx.font);
      setWrap((old) => (old?.join('\n') === lines?.join('\n') ? old : lines));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [full, first, tight]);
  return (
    <>
      {tight && (
        <span ref={rel} className="slot-rel muted small">
          {relation}
        </span>
      )}
      <strong ref={ref} className={tight && wrap ? 'wrap' : undefined}>
        {!tight
          ? full
          : wrap
            ? wrap.map((l, k) => (
                <Fragment key={k}>
                  {k > 0 && <br />}
                  {l}
                </Fragment>
              ))
            : line}
      </strong>
      {!tight && <span className="muted small">{relation}</span>}
    </>
  );
}

/**
 * 手機頂列的期限（設計師裁定 4d80149 退路 A）：期限已經換到第二列、而且黏住的一段（Discovery deadline:）在讓出選單鈕的寬度裡
 * 放不下、被拆開時，第二列改用全寬，往下移到選單鈕下緣 8px 以下，整段不拆。放得下就照原本的排法（不動已經過關的版面）。
 * 直接改 DOM 的屬性（data-due-row、--due-drop），每次先拿掉再量，不會一下用全寬、一下不用來回跳。
 */
function useDueRow(bar: { current: HTMLElement | null }, text: string) {
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const check = () => {
      el.removeAttribute('data-due-row');
      el.style.removeProperty('--due-drop');
      fitUnits(el);
      const hours = el.querySelector('.hours');
      const muted = el.querySelector(':scope > .muted');
      const menu = document.querySelector('.menu-toggle');
      if (!hours || !muted || !menu || !window.matchMedia('(max-width: 1023px)').matches) return;
      const second = muted.getBoundingClientRect().top >= hours.getBoundingClientRect().bottom - 2;
      const broken = !!muted.querySelector('.due-text > .fl.fl-wrap');
      if (!second || !broken) return;
      el.setAttribute('data-due-row', '');
      fitUnits(el);
      const drop = menu.getBoundingClientRect().bottom + 8 - muted.getBoundingClientRect().top;
      if (drop > 0) el.style.setProperty('--due-drop', `${Math.ceil(drop)}px`);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(document.documentElement);
    document.fonts?.addEventListener('loadingdone', check);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener('loadingdone', check);
    };
  }, [bar, text]);
}

export function Desk({ scene }: { scene: DeskScene }) {
  const { progress, advance, clearReport, resolveTwist, wrapDesk } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      advance: s.advance,
      clearReport: s.clearReport,
      resolveTwist: s.resolveTwist,
      wrapDesk: s.wrapDesk,
    })),
  );
  const t = useT();
  const scope = useScope();
  const bar = useRef<HTMLElement>(null);
  useDueRow(bar, t(scene.deadline, scope));
  const st = deskState(progress, scene);
  // 委託的回報有自己的地點時刻與燈組（job.place／job.rig）：有底圖就用字幕模式演（設計師 v99 裁定）。
  // 法院系統的回報（聲請狀）和撤銷抉擇不走這裡。存檔讀回來後 report 不是同一個陣列，所以比第一句。
  const lastJob = scene.jobs.find((j) => j.id === st.jobs.at(-1));
  const jobReport =
    st.report.length > 0 &&
    lastJob?.rig &&
    lastJob.place &&
    lastJob.report[0]?.text === st.report[0]?.text
      ? lastJob
      : undefined;
  const reportShown = useShown(
    useScenePlate(progress.episode, jobReport ? { id: scene.id, rig: jobReport.rig } : undefined),
  );
  // 對方聲請撤銷傳票，事務所要你收手：在走廊當面講（有底圖）。選完以後對方回的那一句還在同一條走廊；
  // 換了地點的（出庭答辯之後）照那個選項自己的地點。
  const counter = desk.pendingTwist(scene, st);
  const twist = counter?.twist;
  const answered = scene.motions.find((m) =>
    m.twist?.options.some((o) => JSON.stringify(o.then) === JSON.stringify(st.report)),
  )?.twist;
  const reply = answered?.options.find((o) => JSON.stringify(o.then) === JSON.stringify(st.report));
  const hall = reply?.place ? reply : (answered ?? twist);
  const hallShown = useShown(
    useScenePlate(progress.episode, hall?.rig ? { id: scene.id, rig: hall.rig } : undefined),
  );
  // 一打開停在有東西的那一頁：有郵件就是郵件；沒有（審前那張桌子）就是有新文件的卷宗，再沒有就是證據板。
  const [app, setApp] = useState<App>(() =>
    scene.mail.some((m) => st.mail.includes(m.id))
      ? 'mail'
      : scene.docs.some((d) => !st.readDocs.includes(d.id))
        ? 'docs'
        : 'board',
  );
  // 第一次打開這個程式時，角色講一句怎麼用（企劃書 10.10，#365）；做過一次就不再出現。
  const teachDone: Record<TeachApp, boolean> = {
    docs: st.marked.length > 0,
    board: st.confirmed.length > 0,
    jobs: st.jobs.length > 0,
    court: Object.values(st.motions).some((a) => !!a.ruling),
    // 回應過一項開示請求就算教過（#448）：送出前已經讀到那一句。
    discovery: Object.keys(discovery.answered(st)).length > 0,
  };
  const untaught = {
    docs: useTaught('desk-docs', teachDone.docs),
    board: useTaught('desk-board', teachDone.board),
    jobs: useTaught('desk-jobs', teachDone.jobs),
    court: useTaught('desk-court', teachDone.court),
    discovery: useTaught('desk-discovery', teachDone.discovery),
  };
  // 教學那句做過一次就不再出現，但等玩家離開那一頁才收：做到一半收掉，下面整頁往上跳，下一次點就點空（Issue 737）。
  // 只有卷宗和證據板會在同一頁連著點；其他頁做完那一次畫面本來就換了。
  const lesson = scene.teach.find((x) => x.app === app)?.line;
  const fresh = !!lesson && untaught[app as TeachApp];
  const [taughtHere, setTaughtHere] = useState<App | null>(fresh ? app : null);
  if (fresh && taughtHere !== app) setTaughtHere(app);
  else if (taughtHere && taughtHere !== app) setTaughtHere(null);
  const holds = app === 'docs' || app === 'board';
  const teach = fresh || (holds && taughtHere === app) ? lesson : undefined;
  // 幕卡的回顧只在剛坐下時出現；換過分頁就不再重複（#698）。
  const [arrived, setArrived] = useState(true);
  // 翻開卷宗是資料夾聲，其他程式是翻頁聲；點同一個不出聲。
  const pickApp = (next: App) => {
    if (next !== app) {
      play(next === 'docs' ? 'folder' : 'page');
      setArrived(false);
    }
    setApp(next);
  };
  const held = desk.heldCards(scene, st, progress.cards);
  const unread = scene.mail.filter((m) => st.mail.includes(m.id) && !st.openMail.includes(m.id));
  // 卷宗也掛未讀數：新進來的文件（例如法官的裁定）不會被跳過（體驗評測、劇本與內容）。
  const unreadDocs = scene.docs.filter((d) => !st.readDocs.includes(d.id)).length;
  const finished = desk.done(scene, st, progress.cards);
  const parting = desk.partingLines(scene, st);
  // 結束前那幾句：鋪辦公室的底圖、逐句播，手機用直的那一張（審前那張桌子沒有自己的底圖，用調查那一場的）。
  const deskId = episodeOf(progress).scenes.find((s) => s.type === 'desk')?.id ?? scene.id;
  // 查得太少就按了結束調查：先演那一小段，選「就到這裡」才真的收工（Issue 820）。
  const [leaving, setLeaving] = useState(false);
  const goalShown = useShown(
    useScenePlate(
      progress.episode,
      (finished || leaving) && scene.goalAt ? { id: deskId, rig: scene.goalAt.rig } : undefined,
    ),
  );
  // 桌面坐落在盧卡斯的辦公室裡（Issue 735）：後面鋪結束前那場的同一間、同一個時刻，不是一整片黑。
  const room = useShown(
    useScenePlate(
      progress.episode,
      scene.goalAt ? { id: deskId, rig: scene.goalAt.rig } : undefined,
    ),
  );
  // 1024–1379：證據欄收成「證據 n」鈕，版面讓出右欄（styles.css 的 data-dock）。
  const docked = useDock();
  useEffect(() => {
    if (docked) return;
    const root = document.documentElement;
    root.dataset.dock = 'off';
    return () => {
      delete root.dataset.dock;
    };
  }, [docked]);

  if (st.report.length && jobReport?.place && reportShown)
    return (
      <ReportPlate
        id={jobReport.id}
        place={jobReport.place}
        lines={st.report}
        shown={reportShown}
        onDone={clearReport}
      />
    );

  if (st.report.length && reply && hall?.place && hallShown)
    return (
      <ReportPlate
        id={`${scene.id}-twist-reply`}
        place={hall.place}
        lines={st.report}
        shown={hallShown}
        onDone={clearReport}
        // 換到別天講的（出庭答辯之後，週二）要出場記；還在同一條走廊的不用。
        slate={!!reply.place}
      />
    );

  if (st.report.length) {
    // 聲請的結果印成裁定單（設計稿 inner-voice 2e）：旁白那句是法官的話，章蓋在紙上。
    const same = (a: unknown) => JSON.stringify(a) === JSON.stringify(st.report);
    const denied = (x: Motion) => desk.denial(x, desk.motionAttempt(st, x.id).fault);
    const m = scene.motions.find((x) => same(x.granted) || same(denied(x)));
    const ok = m ? same(m.granted) : false;
    const a = m && desk.motionAttempt(st, m.id);
    const quote = m && st.report.find((l) => l.who === '旁白');
    const rest = m
      ? st.report.filter(
          (l) => l !== quote && !(l.mark?.kind === 'stamp' && !l.text.includes('｜')),
        )
      : st.report;
    // 撤銷聲請之後的抉擇，選項帶地點時（第 12 格：答辯庭當晚在走廊）左下一行場記。
    const chosen = scene.motions.flatMap((x) => x.twist?.options ?? []).find((o) => same(o.then));
    return (
      <>
        {/* 場記放在 .scene 外面：.scene 的子元素有進場淡入，會蓋掉場記自己的動畫。 */}
        <PlaceSlate
          id={`${scene.id}:twist`}
          place={
            chosen?.place
              ? { raw: chosen.place, text: t(chosen.place, scope), rig: chosen.rig }
              : null
          }
        />
        <main className="scene report" data-night="">
          <p className="eyebrow">{m ? t('回報・法院系統') : t('回報')}</p>
          {m && a && (
            <div className="ruling-wrap">
              <Pleading
                m={m}
                n={scene.motions.indexOf(m) + 1}
                request={<Written text={a.request && t(a.request, scope)} />}
                basis={<Written text={a.basis && t(a.basis, scope)} />}
                support={a.support.map((id, i) => {
                  const c = [...heldArgs(progress), ...scene.cards].find((x) => x.id === id);
                  return (
                    <span key={id} className="blank filled exhibit">
                      {c ? (
                        <ExhibitTag
                          name={t(c.name, scope)}
                          arg={!('kind' in c) || c.kind === '論點'}
                        />
                      ) : (
                        id
                      )}
                      {c && <ExhibitRef no={exhibitNo(i)} />}
                    </span>
                  );
                })}
                stickers={a.support.map((id, i) => (
                  <ExhibitSticker
                    key={id}
                    no={exhibitNo(i)}
                    admitted={ok}
                    date={ok ? m.ruledOn : undefined}
                    still
                  />
                ))}
                received
                ruling={{
                  ok,
                  quote: quote ? t(quote.text, scope).replace(/^「([^「」]*)」$/, '$1') : undefined,
                }}
              />
            </div>
          )}
          <div className="lines">
            <MarkLines lines={rest} />
          </div>
          <button className="primary next" onClick={clearReport}>
            {t('回到桌面')}
          </button>
        </main>
      </>
    );
  }

  // 對方聲請撤銷傳票，事務所要你收手。這個抉擇擋在桌面前面，非決定不可；選了不能反悔，不給黃色。
  if (counter && twist) {
    const options = (
      <div className="choices" role="group" aria-label={t('選擇')}>
        {twist.options.map((o, i) => (
          <button key={i} onClick={() => resolveTwist(counter.id, i)}>
            {t(o.text, scope)}
          </button>
        ))}
      </div>
    );
    if (twist.place && hallShown)
      return (
        <ReportPlate
          id={`${scene.id}-twist`}
          place={twist.place}
          lines={twist.lines}
          shown={hallShown}
          choices={options}
        />
      );
    return (
      <main className="scene report" data-night="">
        <p className="eyebrow">{t('事務所')}</p>
        <div className="lines">
          {twist.lines.map((l, i) => (
            <Speech key={i} line={l} />
          ))}
        </div>
        {options}
      </main>
    );
  }

  if (leaving && !finished && scene.early && scene.goalAt) {
    const { early } = scene;
    const options = (
      <div className="choices" role="group" aria-label={t('選擇')}>
        <button onClick={() => setLeaving(false)}>{t(early.stay, scope)}</button>
        {/* 收工不能反悔：定案鈕（設計師 PR 827）。 */}
        <CommitButton onClick={wrapDesk}>{t(early.go, scope)}</CommitButton>
      </div>
    );
    if (goalShown)
      return (
        <ReportPlate
          id={`${scene.id}-early`}
          place={scene.goalAt.place}
          lines={early.lines}
          shown={goalShown}
          choices={options}
          slate={false}
        />
      );
    return (
      <main className="scene report" data-night="">
        <p className="eyebrow">{t('事務所')}</p>
        <div className="lines">
          {early.lines.map((l, i) => (
            <Speech key={i} line={l} wrap />
          ))}
        </div>
        {options}
      </main>
    );
  }

  if (finished && goalShown && scene.goalAt)
    return (
      <ReportPlate
        id={`${scene.id}-end`}
        place={scene.goalAt.place}
        lines={parting}
        shown={goalShown}
        onDone={advance}
        done={scene.doneLabel ?? '繼續'}
        slate={false}
      />
    );

  if (finished)
    return (
      <main className="scene report" data-night="">
        <p className="eyebrow">{t(scene.act, scope)}</p>
        <div className="lines">
          {parting.map((l, i) => (
            <Speech key={i} line={l} wrap />
          ))}
        </div>
        {/* 桌面結束接的不一定是開庭（審前接錄取、調查接預審）：寫 yaml 的 doneLabel，沒寫就是「繼續」（關卡 v99 #4）。 */}
        <button className="primary next" onClick={advance}>
          {t(scene.doneLabel ?? '繼續')}
        </button>
      </main>
    );

  const pending = discovery.unanswered(scene, st, progress.cards);
  const apps = (Object.keys(labels) as App[])
    .filter((id) => id !== 'discovery' || scene.discovery.length > 0)
    .map((id) => ({
      id,
      label: t(labels[id]),
      badge:
        id === 'mail' && unread.length > 0
          ? unread.length
          : id === 'docs' && unreadDocs > 0
            ? unreadDocs
            : id === 'discovery' && pending > 0
              ? pending
              : undefined,
    }));

  return (
    <>
      {room?.state === 'ok' && (
        <div
          className="desk-room"
          data-app={app}
          data-day={room.plate.kelvin >= 5000 || undefined}
          aria-hidden
        >
          <img src={room.url} alt="" />
        </div>
      )}
      <Shell
        screen="desk"
        // 調查桌面整頁固定深色：前後都是劇情畫面（Issue 767），後面鋪著辦公室（Issue 735）；白的只有紙和卡。
        night
        resetKey={app}
        head={
          <header className="taskbar" ref={bar}>
            <span className="hours" aria-label={t('剩餘工時 {n} 小時', { n: st.hours })}>
              <Swap value={st.hours} /> {t('工時')}
            </span>
            {/* 中文只在詞與詞之間換行（「開庭｜三天後」，不折成「開庭三天｜後」：第二道關卡 e771fcf 第 5 項）。 */}
            <span className="muted small">
              <span className="due-text">{fitLine(glueTail(t(scene.deadline, scope)))}</span>
            </span>
          </header>
        }
        tabs={<Tabs label={t('應用程式')} value={app} onPick={pickApp} items={apps} />}
        foot={
          <>
            <EvidenceDrawer noTimeline={app === 'board'} collapse />
            {desk.canWrap(scene, st, progress.cards) ? (
              <WrapButton
                hours={st.hours}
                open={scene.questions.length - st.confirmed.length}
                onWrap={() => (desk.wrapsEarly(scene, st) ? setLeaving(true) : wrapDesk())}
              />
            ) : (
              // 推理鏈確認了、或工時用完了，只差開示沒回應：帶去開示（#384）。
              (scene.optional || st.confirmed.includes(scene.goal) || st.hours <= 0) &&
              pending > 0 && (
                <button className="wide" onClick={() => pickApp('discovery')}>
                  {t('結束調查')}{' '}
                  <span className="cost">{t('開示未回應 {n}', { n: pending })}</span>
                </button>
              )
            )}
          </>
        }
      >
        {arrived && st.hours === scene.hours && <Recap />}
        {teach && (
          <div className="lines desk-teach">
            <Speech line={teach} wrap />
          </div>
        )}
        {app === 'mail' && <Mail scene={scene} />}
        {app === 'docs' && <Docs scene={scene} />}
        {app === 'board' && <Board scene={scene} held={held} told={!!teach} />}
        {app === 'jobs' && <Jobs scene={scene} held={held} />}
        {/* 法院系統分頁頂端是案卷登錄表的主要位置（設計師 P2-6）：真的登錄表就住在法院系統裡。 */}
        {app === 'court' && <Docket progress={progress} />}
        {app === 'court' && <Motions scene={scene} held={held} onBoard={() => pickApp('board')} />}
        {app === 'discovery' && <Discovery scene={scene} />}
      </Shell>
    </>
  );
}

const RESPONSES: { id: discovery.Response; label: string }[] = [
  { id: 'produce', label: '交出' },
  { id: 'privilege', label: '主張特權' },
  { id: 'overbroad', label: '範圍過廣' },
];

/** 玩家看到的結果。硬藏（concealed）當下看起來跟特權成立一樣，之後才會被揭穿。 */
const RESULT: Record<discovery.Result, string> = {
  produced: '已交出',
  withheld: '特權成立',
  concealed: '特權成立',
  strained: '特權勉強成立',
  narrowed: '範圍過廣成立',
  compelled: '裁定照交',
};

/** 證據開示：對方的每項請求選一種回應，送出就定案。 */
function Discovery({ scene }: { scene: DeskScene }) {
  const { progress, respondDiscovery } = useEpisode(
    useShallow((s) => ({ progress: s.progress, respondDiscovery: s.respondDiscovery })),
  );
  const t = useT();
  const scope = useScope();
  const st = deskState(progress, scene);
  const done = discovery.answered(st);
  const [pick, setPick] = useState<Record<string, discovery.Response>>({});
  const name = (id: string) => t(scene.cards.find((c) => c.id === id)?.name ?? id, scope);
  return (
    <ol className="stack discovery">
      {discovery.openRequests(scene, st, progress.cards).map((r) => {
        const res = done[r.id];
        const sel = pick[r.id];
        return (
          <li key={r.id} className={res ? 'panel req answered' : 'panel req'}>
            {/* 編號寫在請求本文（「請求五：…」）；這裡不再自己數，第二批只剩一項時會和本文對不上（體驗評測）。 */}
            <p className="claim-text">{t(r.text, scope)}</p>
            <ul className="req-cards">
              {r.cards.map((c) => (
                <li key={c}>{name(c)}</li>
              ))}
            </ul>
            {res ? (
              <p className={`req-result ${res}`}>{t(RESULT[res])}</p>
            ) : (
              <div
                className="req-actions"
                role="group"
                aria-label={t('{req} 的回應', { req: t(r.text, scope).split(/[：:]/)[0] })}
              >
                {RESPONSES.map((o) => (
                  <button
                    key={o.id}
                    aria-pressed={sel === o.id}
                    onClick={() => setPick({ ...pick, [r.id]: o.id })}
                  >
                    {t(o.label)}
                  </button>
                ))}
                {sel && (
                  // 定案列（UX 決策代價規格三）：選了先看帳，按定案鈕才送出。
                  <CommitBar
                    what={t(RESPONSES.find((o) => o.id === sel)!.label)}
                    cost={
                      sel === 'produce'
                        ? t('對方拿到這 {n} 份文件', { n: r.cards.length })
                        : sel === 'privilege'
                          ? // 固定文案：不可以依 privilege 值改寫，不然等於告訴玩家答案。
                            // 只有特權已經被自己放棄的（錄取時沒擋住），才把原因說出來。
                            r.waived && branch.matches(r.waived, branchContext(progress))
                            ? t(
                                '證人在錄取時已經說出這份意見的內容，特權視同放棄；法官多半會命令交出',
                              )
                            : t('法官可能不認；沒有正當理由硬藏，之後被揭穿會很重')
                          : t('由法官決定範圍')
                    }
                    detail={
                      // 交出去才確定會發生的事（集層級 effects）；特權與範圍的結果要法官裁，不先講。
                      sel === 'produce' ? (
                        <EffectLines items={effectsIf(progress, [`discovery:${r.id}:produced`])} />
                      ) : undefined
                    }
                    action={t(
                      sel === 'produce'
                        ? r.cards.length > 1
                          ? '交出這些文件'
                          : '交出這份文件'
                        : sel === 'privilege'
                          ? '主張特權'
                          : '以範圍過廣回應',
                    )}
                    onCommit={() => respondDiscovery(r.id, sel)}
                  />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Mail({ scene }: { scene: DeskScene }) {
  const { progress, openMail } = useEpisode(
    useShallow((s) => ({ progress: s.progress, openMail: s.openMail })),
  );
  const t = useT();
  const narrow = useNarrow();
  const st = deskState(progress, scene);
  // 前幾幕收過的信還留在收件匣（Issue 735）：第三幕打開不是一頁空白。
  const scenes = episodeOf(progress).scenes;
  const old = scenes
    .slice(0, scenes.indexOf(scene))
    .flatMap((s) =>
      s.type === 'desk'
        ? s.mail
            .filter((m) => deskState(progress, s).mail.includes(m.id))
            .map((m) => ({ m, scope: s.id, read: true }))
        : [],
    );
  const inbox = [
    ...scene.mail
      .filter((m) => st.mail.includes(m.id))
      .map((m) => ({ m, scope: scene.id, read: st.openMail.includes(m.id) })),
    ...old,
  ];
  // 桌機一進來右邊就攤開一封（第一封未讀，沒有就最新一封）；只是攤開，點了才算讀過。
  const [open, setOpen] = useState<string | null>(() => {
    if (narrow) return null;
    const mine = inbox.filter((x) => x.scope === scene.id);
    return (mine.find((x) => !x.read) ?? mine.at(-1) ?? inbox.at(-1))?.m.id ?? null;
  });
  const hit = inbox.find(({ m }) => m.id === open);
  const letter = hit && (
    <article className="panel doc">
      {narrow && (
        <button className="link" onClick={() => setOpen(null)}>
          {t('← 收件匣')}
        </button>
      )}
      <h2>{t(hit.m.subject, hit.scope)}</h2>
      <p className="muted">{t('寄件者：{from}', { from: t(hit.m.from, hit.scope) })}</p>
      {hit.m.body.map((b) => (
        <p key={b}>{prose(t(b, hit.scope))}</p>
      ))}
    </article>
  );
  if (narrow && letter) return letter;
  return (
    <div className="mail-app">
      <ul className="stack list">
        {inbox.map(({ m, scope, read }) => (
          <li key={m.id}>
            <button
              className={read ? 'row-item' : 'row-item unread'}
              aria-current={m.id === open || undefined}
              onClick={() => {
                if (scope === scene.id) openMail(m.id);
                setOpen(m.id);
              }}
            >
              <strong>{t(m.subject, scope)}</strong>
              <span className="muted">{t(m.from, scope)}</span>
            </button>
          </li>
        ))}
      </ul>
      {letter}
    </div>
  );
}

/**
 * 文件裡別人加上去的便利貼（「（羅根的便利貼）……」）跟文件本文分開畫：
 * 黃紙、手寫署名，才不會被讀成法官或作者寫的話（體驗評測）。
 */
function DocLine({ text }: { text: string }) {
  const m = /^[（(]([^）)]*(?:便利貼|sticky note))[）)]\s*/i.exec(text);
  if (!m) return <span>{text}</span>;
  return (
    <span className="sticky-note">
      <span className="sticky-from">{m[1]}</span>
      {text.slice(m[0].length)}
    </span>
  );
}

/** 文件以句子為單位。點一句話可以標記，命中關鍵事實才生成卡片，點錯沒有懲罰。 */
function Docs({ scene }: { scene: DeskScene }) {
  const { progress, openDoc, mark } = useEpisode(
    useShallow((s) => ({ progress: s.progress, openDoc: s.openDoc, mark: s.mark })),
  );
  const t = useT();
  const scope = useScope();
  const st = deskState(progress, scene);
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const doc = scene.docs.find((d) => d.id === open);
  const pick = (docId: string, i: number, fact?: string) => {
    if (fact) {
      mark(fact);
      play('mark');
    } else {
      const key = `${docId}:${i}`;
      setNotes((n) => (n.includes(key) ? n.filter((x) => x !== key) : [...n, key]));
    }
  };
  if (doc)
    return (
      <article className="panel doc">
        <button className="link" onClick={() => setOpen(null)}>
          {t('← 卷宗')}
        </button>
        <h2>{t(doc.title, scope)}</h2>
        <p className="muted">{t(doc.from, scope)}</p>
        {doc.transcript ? (
          <TranscriptDoc
            lines={doc.lines}
            page={doc.transcript.page}
            line={doc.transcript.line}
            bates={batesAt(
              episodeOf(progress),
              episodeOf(progress).scenes.findIndex((x) => x.id === scene.id),
              scene.docs.indexOf(doc) + 1,
            )}
            made={(i) => !!doc.lines[i].fact && st.marked.includes(doc.lines[i].fact!)}
            noted={(i) => notes.includes(`${doc.id}:${i}`)}
            onPick={(i) => pick(doc.id, i, doc.lines[i].fact)}
          />
        ) : (
          <ol className="doc-lines">
            {doc.lines.map((l, i) => {
              const key = `${doc.id}:${i}`;
              const made = l.fact && st.marked.includes(l.fact);
              return (
                <li key={key}>
                  <button
                    className={
                      made ? 'sentence made' : notes.includes(key) ? 'sentence noted' : 'sentence'
                    }
                    aria-pressed={!!made || notes.includes(key)}
                    data-made={made ? t('已成卡') : undefined}
                    onClick={() => pick(doc.id, i, l.fact)}
                  >
                    <DocLine text={t(l.text, scope)} />
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {/* 文件附的照片（第 9 章 PhotoLog）：警方報告附件二和 16:05 照片頁是同一份。 */}
        {doc.photos && <DocPhotos shots={shotsById(episodeOf(progress), doc.photos)} />}
      </article>
    );
  return (
    <ul className="stack list">
      {scene.docs.map((d) => (
        <li key={d.id}>
          <button
            className={st.readDocs.includes(d.id) ? 'row-item' : 'row-item unread'}
            onClick={() => {
              openDoc(d.id);
              setOpen(d.id);
            }}
          >
            <strong>{t(d.title, scope)}</strong>
            <span className="muted">{t(d.from, scope)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * 證據板：時間線與推理（企劃書 6.5）。推理分兩步：
 * 先在「連線」把兩張卡用一種關係連成發現，再拿發現去回答疑問。
 * 一次只顯示一個分頁，免得選卡清單把下一題推到看不見的地方。
 */
/**
 * 證據板（設計稿 ui/design-review/board-redesign）：左邊疑問清單、中間工作台、右邊證據欄。
 * 同一個疑問的三步由上到下排在一頁：① 你的答案 ② 連線台 ③ 我的發現與論點。
 * 手機上一次只看一欄：先挑疑問，再進工作台。
 */
function Board({
  scene,
  held,
  told,
}: {
  scene: DeskScene;
  held: string[];
  /** 角色那句「怎麼用證據板」正在畫面上：同一條規則不再用提示講第二次（v100 第二道關卡 G13）。 */
  told: boolean;
}) {
  const {
    progress,
    toggleCard,
    toggleLinkCard,
    setLinkRelation,
    connect,
    releaseLink,
    clearLink,
    submit,
  } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      toggleCard: s.toggleCard,
      toggleLinkCard: s.toggleLinkCard,
      setLinkRelation: s.setLinkRelation,
      connect: s.connect,
      releaseLink: s.releaseLink,
      clearLink: s.clearLink,
      submit: s.submit,
    })),
  );
  const t = useT();
  const scope = useScope();
  const st = deskState(progress, scene);
  // 連錯的線還在鬆脫、卡還沒回原位：這段時間不能再按「連起來」（板子演完才放回卡）。
  const [released, setReleased] = useState(st.badLinks);
  const loosening = st.badLinks !== released && st.link.cards.length === 2;
  const settle = () => {
    setReleased(st.badLinks);
    releaseLink();
  };
  // 確認過的論點也是卡片，可以拿來連線或回答後面的疑問（例如「那則訊息是誰傳的」要用論點 B）。
  const args = scene.questions
    .filter((q) => st.confirmed.includes(q.id))
    .map((q) => ({
      id: q.argument.id,
      name: q.argument.name,
      short: q.argument.short,
      kind: '論點' as const,
      text: q.argument.text,
    }));
  const pool = [...args, ...scene.cards.filter((c) => held.includes(c.id))];
  // 一開始就在案的起訴書只釘在板上，不在右邊的證據欄；只有它的時候，右邊沒有卡片可以點。
  const inPanel = pool.some((c) => !('held' in c && c.held));
  // 找不到就用整份牌庫的卡名，絕不把內部代號印給玩家（v97 gate 2：發現卡寫出「arrest-report」）。
  const nameOf = (id: string) =>
    (pool.find((c) => c.id === id) ?? scene.cards.find((c) => c.id === id))?.name ?? id;
  // 發現上寫的是玩家真的放上去的那張：連線的 accept 准用替代卡（拿「車上供述」代替「逮捕報告」），
  // 玩家手上沒有原本那張時，寫他手上那張替代卡。
  const usedName = (l: { accept?: Record<string, string[]> }, id: string) => {
    if (pool.some((c) => c.id === id)) return nameOf(id);
    const alt = (l.accept?.[id] ?? []).find((a) => pool.some((c) => c.id === a));
    return nameOf(alt ?? id);
  };
  // 光圈裡的照片或證物袋按「放大」：完整的照片紀錄表與保管鏈（設計師 P2-6）。
  const [zoomed, setZoomed] = useState<string | null>(null);
  // 答案列的矮版（Cork.tsx 量到放好的長卡比一般版答案列上面的空間高時換）。
  const [tight, setTight] = useState(false);
  const zoomCard = scene.cards.find((c) => c.id === zoomed);
  const found = desk.findings(scene, st).map((l, i) => ({
    id: l.id,
    name: `發現 ${i + 1}`,
    kind: '發現' as const,
    text: l.text,
    pair: [usedName(l, l.cards[0]), usedName(l, l.cards[1])] as const,
    relation: l.relation,
    conclusion: l.conclusion,
  }));
  // 操作說明只陪第一次（taught.ts）：連出第一條發現、確認第一個疑問之後就不再出現。
  const teachLink = useTaught('link', found.length > 0);
  const teachAnswer = useTaught('answer', st.confirmed.length > 0);
  // 疑問的答案都是發現；論點只在證據欄出現，拿來連線（試玩回報：兩邊各列一次太亂）。
  const answers = found;
  // 兩張卡之間用 ×（手寫字型裡有這個字，⟷ 會退回別的字型）。
  const showPair = (p: readonly [string, string]) => `${t(p[0], scope)} × ${t(p[1], scope)}`;
  // 還沒解鎖的疑問不列出來，免得題目先把還沒查到的線索講出來。
  const questions = desk.openQuestions(scene, st, progress.cards);
  const firstOpen = questions.find((q) => !st.confirmed.includes(q.id));
  const wide = useWide();
  const docked = useDock();
  // 電腦版一打開就停在第一題還沒確認的疑問；手機版先看清單。
  const [view, setView] = useState<string | null>(() =>
    wide ? (firstOpen?.id ?? 'timeline') : null,
  );
  const shown = view ?? (wide ? (firstOpen?.id ?? 'timeline') : null);
  // 換到另一題：上一題擺在 A、B 的卡收掉，從空的連線台開始。中途去時間線或清單再回同一題，擺著的還在。
  const [lastQ, setLastQ] = useState(shown);
  const go = (next: string | null) => {
    if (next && next !== 'timeline') {
      if (lastQ && lastQ !== 'timeline' && lastQ !== next) {
        clearLink();
        setReleased(st.badLinks);
      }
      setLastQ(next);
    }
    setView(next);
  };
  // 手機版整頁捲動：換題或回清單時回到頁首，不然會停在上一題捲到的地方。
  useEffect(() => {
    if (!wide) window.scrollTo({ top: 0 });
  }, [shown, wide]);
  const q = questions.find((x) => x.id === shown);
  // 電腦版：右邊證據欄的卡片直接點就放上連線台（先 A 再 B）。
  const linking = docked && !!q;
  const poolIds = pool.map((c) => c.id).join();
  const picked = st.link.cards.join();
  useEffect(() => {
    if (!linking) return;
    useCardPick.setState({
      pool: poolIds.split(','),
      on: picked ? picked.split(',') : [],
      pick: toggleLinkCard,
    });
    return () => useCardPick.setState({ pool: [], on: [], pick: undefined });
  }, [linking, poolIds, picked, toggleLinkCard]);
  const [kind, setKind, showKind] = useKindFilter();
  const [picking, setPicking] = useState(false);
  // 剛連出來的那條發現亮一下；畫面一打開就有的不亮。
  const fresh = useBump(st.found.length) ? st.found[st.found.length - 1] : null;
  // 手機的答案列釘在底部，蓋住下面的發現和便條（手機「答案」面板壓住板子，介面與操作待辦 2）：
  // 把它的高度量出來給 scroll-padding-bottom，鍵盤焦點和新發現捲進來時會停在答案列上方。
  // 確認完最後一題，底列（結束調查）回到畫面上，答案列疊在它上面（Issue #593）：兩個高度一起算。
  const qId = q?.id;
  const answering = !!qId && !!st.attempts[qId]?.cards.length;
  useLayoutEffect(() => {
    const bar = document.querySelector<HTMLElement>('.answer-bar');
    const foot = document.querySelector<HTMLElement>('.shell-foot');
    const root = document.documentElement;
    if (!bar || getComputedStyle(bar).position !== 'sticky') return;
    const set = () => {
      const under = foot?.offsetHeight ?? 0;
      root.style.setProperty('--foot-h', `${under}px`);
      root.style.setProperty('--answer-bar-h', `${bar.offsetHeight + under}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    if (foot) ro.observe(foot);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--answer-bar-h');
      root.style.removeProperty('--foot-h');
    };
    // 答案列展開、收起的那一次要在捲動之前量好，不等 ResizeObserver。
  }, [qId, wide, answering]);
  // 手機選了關係：那一句和「連起來」要整個在答案列上面，不被蓋住最後一行（Issue 821）。
  const relation = st.link.relation;
  useEffect(() => {
    if (relation && !wide)
      document.querySelector('.bench-foot')?.scrollIntoView({ block: 'nearest' });
  }, [relation, wide]);
  // 手機放進第一條發現，答案列從一列展開：剛點的便條不能被蓋住。
  useEffect(() => {
    if (wide || !answering) return;
    document
      .querySelector('.found[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [wide, answering]);
  // 剛連出來的發現在答案列後面看不到：捲進答案列上方（動畫跟著減少動態）。
  // 桌機中欄自己捲、答案列照順序排在發現下面（板子比中欄高，答案列釘底會蓋到板子）：新發現連同第 3 步答案
  // 一起捲進中欄；兩個一起放不下就以新發現為準，貼到中欄上緣（設計師 #354 裁定 C）。第一次連線前不捲。
  useEffect(() => {
    if (!fresh) return;
    const note = document.querySelector<HTMLElement>('.found.fresh');
    if (!note) return;
    const behavior = reducedMotion() ? 'auto' : 'smooth';
    const box = wide ? note.closest<HTMLElement>('.shell-body') : null;
    const bar = document.querySelector<HTMLElement>('.answer-bar');
    if (!box || !bar) {
      note.scrollIntoView({ block: 'nearest', behavior });
      return;
    }
    const view = box.getBoundingClientRect();
    // 中欄底緣淡出 24 px（styles.css .shell-body 的 mask）：答案列的底框要停在淡出區上面。
    const top = view.top + 8;
    const bottom = view.bottom - 24;
    const from = note.getBoundingClientRect().top;
    const to = Math.max(note.getBoundingClientRect().bottom, bar.getBoundingClientRect().bottom);
    const move =
      to - from <= bottom - top ? Math.min(Math.max(0, to - bottom), from - top) : from - top;
    // 量到的是畫面上的像素，捲動量是放大前的（work.css 的 zoom）。
    const zoom = view.height / box.offsetHeight;
    if (Math.abs(move) >= 1) box.scrollBy({ top: move / zoom, behavior });
  }, [fresh, wide]);
  // 桌機放好第二張卡：關係和「連起來」在中欄折線下就捲到剛好看得到（Issue #690），板子留在上面。
  const paired = wide && st.link.cards.length === 2;
  useEffect(() => {
    if (!paired) return;
    const foot = document.querySelector<HTMLElement>('.bench-foot');
    const box = foot?.closest<HTMLElement>('.shell-body');
    if (!foot || !box) return;
    const view = box.getBoundingClientRect();
    const move = foot.getBoundingClientRect().bottom + 8 - (view.bottom - 24);
    if (move >= 1)
      box.scrollBy({
        top: move / (view.height / box.offsetHeight),
        behavior: reducedMotion() ? 'auto' : 'smooth',
      });
  }, [paired]);
  const status = (id: string) =>
    st.confirmed.includes(id)
      ? 'done'
      : st.attempts[id]?.cards.length || st.feedback[id]
        ? 'open'
        : 'idle';
  const num = (i: number) => String(i + 1).padStart(2, '0');
  const timedN = desk.timelineRows(pool).length;

  const list = (
    <nav className="q-list" aria-label={t('疑問')}>
      {/* 時間線排在最上面：時間是每個疑問的底（試玩回報：放在最下面要捲才看得到）。
          它不是疑問，自己一塊、不在清單裡；下面疑問清單的標題列放在時間線卡下面
          （設計師裁定 (a)，Issue #375：原本小標在時間線卡上方 1.4 px，讀起來像時間線的標題）。
          標題列左「疑問」、右「已確認 n」：清單混著已確認和未確認的疑問，只寫「已確認」會跟底下對不起來。 */}
      <button
        className="q-item timeline-entry"
        aria-current={shown === 'timeline'}
        onClick={() => go('timeline')}
      >
        <span className="q-num">{t('時間線')}</span>
        <span className="q-text">{t('事件發生的先後')}</span>
        <span className="q-meta">{t('{n} 件', { n: timedN })}</span>
      </button>
      <p className="eyebrow q-head">
        <span>{t('疑問')}</span>
        <span className="q-count">{t('已確認 {n}', { n: st.confirmed.length })}</span>
      </p>
      <ul>
        {questions.map((x, i) => {
          const s = status(x.id);
          if (s === 'done') {
            // 確認過的縮成一行：✓ 編號、論點的短句、◆字母（UX 規格：清單只留還要做的事）。
            const [head, gist] = splitArg(t(x.argument.name, scope));
            return (
              <li key={x.id}>
                <button
                  className="q-item done"
                  aria-current={shown === x.id}
                  aria-label={`${num(i)} ${t(x.text, scope)}：${t('已確認')}`}
                  onClick={() => go(x.id)}
                >
                  <span className="good" aria-hidden>
                    ✓
                  </span>
                  <span className="q-num">{num(i)}</span>
                  <span className="q-gist">
                    {gist ? gist[0].toUpperCase() + gist.slice(1) : head}
                  </span>
                  <span className="arg-mark">{argLetter(head)}</span>
                </button>
              </li>
            );
          }
          return (
            <li key={x.id}>
              <button
                className={`q-item ${s}`}
                aria-current={shown === x.id}
                onClick={() => go(x.id)}
              >
                <span className="q-num">{num(i)}</span>
                <span className="q-text">{prose(t(x.text, scope))}</span>
                <span className="q-meta">
                  <span>{s === 'open' ? t('進行中') : t('尚未開始')}</span>
                </span>
              </button>
            </li>
          );
        })}
        {/* 還沒出現的疑問只留一行：看得出案子還沒查完，又不佔一排空框（UX 規格）。 */}
        {scene.questions.length > questions.length && (
          <li className="q-locked">
            <Redaction
              label={t('還有 {n} 題，查到線索後出現', {
                n: scene.questions.length - questions.length,
              })}
            />
          </li>
        )}
      </ul>
    </nav>
  );

  const [juryView, setJuryView] = useState(false);
  // 第一張桌子還沒開過庭，沒有任何東西被陪審團聽過，切換只會讓人猜（Issue 738）：預審以後的桌子才有。
  const heard = episodeOf(progress).scenes.find((s) => s.type === 'desk')?.id !== scene.id;
  // 陪審團只知道被法庭採納的證據（卡片的 admitted）；論點、發現是盧卡斯自己的推理。
  const juryCards = pool.filter((c) => 'admitted' in c && c.admitted);
  // 出處小字（設定集 6.6）：誰畫的、什麼時候。桌面上的板永遠在開庭前，所以是「預審」。
  const sketchSource = [t('法庭速寫'), 'M. Osei', t('預審')].join('\u3000');
  // 軟木板上的 A、B：放了卡就是那張卡（點了拿下來），空的是提示或挑卡入口。
  const corkSlot = (i: 0 | 1, face: ReactNode) => {
    const c = pool.find((x) => x.id === st.link.cards[i]);
    if (c)
      return (
        <button
          className="cork-pick"
          onClick={() => toggleLinkCard(c.id)}
          aria-label={t('拿下 {name}', { name: t(c.name, scope) })}
        >
          {face}
        </button>
      );
    // 連出第一條發現以後不再寫字教（taught.ts，使用者 11-13）：桌機留空格，窄版的挑卡入口只剩「＋」。
    return docked ? (
      <span className="cork-empty">
        {!teachLink ? null : inPanel ? t('點板上的卡，或從右邊挑') : t('手上還沒有卡片')}
      </span>
    ) : (
      // 手機和 1379 以下：空格就是挑卡片的入口，挑完回到這裡看得到 A、B（UX 規格 P1-11）。
      <button
        className="cork-empty"
        disabled={i > st.link.cards.length}
        onClick={() => setPicking(true)}
        aria-label={
          i > st.link.cards.length || (teachLink && !told)
            ? undefined
            : t('放到 {slot}', { slot: i === 0 ? 'A' : 'B' })
        }
      >
        {i > st.link.cards.length ? (
          <Why>{t('先放 A')}</Why>
        ) : teachLink && !told ? (
          t('點板上的卡，或從證據裡挑')
        ) : (
          <span aria-hidden>＋</span>
        )}
      </button>
    );
  };
  // 板邊連過的線：最新的兩條、不含正在比對的卡。
  const byId = (id: string) => pool.find((c) => c.id === id);
  const corkLinks = desk
    .findings(scene, st)
    .slice()
    .reverse()
    .filter((l) => !l.cards.some((id) => st.link.cards.includes(id)))
    .flatMap((l) => {
      const [a, b] = [byId(l.cards[0]), byId(l.cards[1])];
      return a && b ? [{ a, b, relation: l.relation }] : [];
    })
    .filter(
      (l, i, all) =>
        i === 0 || ![all[0].a.id, all[0].b.id].some((id) => id === l.a.id || id === l.b.id),
    )
    .slice(0, 2);
  // 提得出聲請、還沒核准的卡：黑條佔位（設定集第 9 章「尚未取得」）。一個畫面最多三條黑條。
  const bars = (scene.questions.length > questions.length ? 1 : 0) + (found.length === 0 ? 1 : 0);
  const have = pool.map((c) => c.id);
  const pending = scene.motions
    .filter((m) => m.gives.length && m.needs.every((n) => have.includes(n)))
    .filter((m) => !desk.motionAttempt(st, m.id).ruling)
    .flatMap((m) =>
      m.gives
        .filter((id) => !have.includes(id))
        .map((id) => ({
          id,
          name: scene.cards.find((c) => c.id === id)?.name ?? id,
          // 不分傳票或排除都寫「需聲請」：要法官做什麼是玩家自己判斷的（#366）。
          why: '尚未取得　需聲請',
        })),
    )
    .slice(0, Math.max(0, 3 - bars));

  // 確認之後連線台照常能用（發現是共用的），但不再是頁面主角（UX 規格四之 3）。
  const qDone = !!q && st.confirmed.includes(q.id);
  // 「下一題 →」：先找後面還沒確認的，再從頭找；都確認了就回清單收工。
  const after = q ? questions.slice(questions.indexOf(q) + 1) : [];
  const nextQ = [...after, ...questions].find((x) => !st.confirmed.includes(x.id));
  const nextView = nextQ?.id ?? null;
  const bench = (
    <section className="panel step links">
      <div className="row bench-head">
        <h3 className="step-head">
          <span className="step-num">1</span>
          {qDone ? t('繼續連線') : t('連線')}
        </h3>
        {/* 陪審團視角（設定集 8.6）：同一塊板，只畫陪審團聽過的東西。 */}
        {heard && (
          <div className="view-switch" role="group" aria-label={t('看誰知道的案情')}>
            <button aria-pressed={!juryView} onClick={() => setJuryView(false)}>
              {t('我知道的案情')}
            </button>
            <button aria-pressed={juryView} onClick={() => setJuryView(true)}>
              {t('陪審團知道的案情')}
            </button>
          </div>
        )}
      </div>
      <div className={desk.canConnect(st) ? 'link-bench ready' : 'link-bench'}>
        <Cork
          focus={
            [0, 1].map((i) => pool.find((x) => x.id === st.link.cards[i])) as [
              CorkItem | undefined,
              CorkItem | undefined,
            ]
          }
          relation={st.link.relation}
          relationLabel={st.link.relation ? t(st.link.relation) : t('？')}
          ready={desk.canConnect(st)}
          links={corkLinks}
          loose={pool}
          pending={pending}
          compact={!wide}
          onPick={toggleLinkCard}
          slot={corkSlot}
          jury={{ on: juryView, cards: juryCards, provenance: sketchSource }}
          onZoom={setZoomed}
          misses={st.badLinks}
          onMissDone={settle}
          tried={desk.triedLink(st)}
          tight={tight}
          onTight={setTight}
          barOpen={wide || answering}
          task={q?.id}
        />
        {zoomCard && (
          <EvidenceZoom item={zoomCard} progress={progress} onClose={() => setZoomed(null)} />
        )}
        {/* 陪審團視角只看不動：連線操作收起來，畫面上不留黃（一格一黃給的是下一步，這裡沒有下一步）。
            位置照留，切換時版面不跳（捲軸出現或消失會讓板子變寬，速寫也得重畫）。 */}
        <div className="bench-ops-wrap">
          {juryView && (
            <p className="jury-note" role="status">
              {juryCards.length
                ? t('陪審團只看過法庭採納的證據：{list}。你的連線和推理他們都還沒聽過。', {
                    list: juryCards.map((c) => t(c.name, scope)).join(t('、')),
                  })
                : t('陪審團還沒看過任何證據。你查到的一切，要在法庭上被採納，他們才會知道。')}
            </p>
          )}
          <div className={juryView ? 'bench-ops off' : 'bench-ops'} inert={juryView}>
            <RelationPicker
              cards={st.link.cards.map((id) => pool.find((c) => c.id === id)?.name)}
              value={st.link.relation}
              onPick={setLinkRelation}
              compact
            />
            <div className="row bench-foot">
              {st.linkNote && (
                // 連錯：線沒釘住、兩張卡回原位，頂端工時換成新值，盧卡斯在「連起來」旁邊的便條上用鉛筆寫原因（設計師 P1-8a）。
                // 連成功不另外寫：新的發現便條會亮一下，內容就在便條上（試玩回報：兩處同一句太雜），這句只給讀屏。
                <p
                  role="status"
                  className={st.linkNote.startsWith('連起來了') ? 'sr-only' : 'board-note'}
                >
                  {t(st.linkNote, scope)}
                </p>
              )}
              {/* 選了關係，就把「這樣連等於在說什麼」寫成整句：五種關係差在哪，換著選就看得出來（#597）。 */}
              {!st.linkNote && st.link.relation && st.link.cards.length === 2 && (
                <p className="relation-says muted small">
                  {prose(
                    t('{s}。', {
                      s: relationSentence(
                        st.link.relation,
                        ...(st.link.cards.map((id) =>
                          t(pool.find((c) => c.id === id)?.name ?? '', scope),
                        ) as [string, string]),
                      ),
                    }),
                  )}
                </p>
              )}
              {/* 一格一黃：這題確認了，主按鈕是「下一題」，連起來退成一般按鈕。 */}
              <button
                className={qDone ? undefined : 'primary'}
                disabled={!desk.canConnect(st) || loosening}
                onClick={connect}
              >
                {t('連起來')}
                {st.link.cards.length < 2 ? (
                  <Why>{t('先放兩張卡')}</Why>
                ) : (
                  !st.link.relation && <Why>{t('先選一種關係')}</Why>
                )}
              </button>
            </div>
            {found.length === 0 && teachLink && !told && (
              <p className="bench-hint">{t('把兩張卡連起來，發現會出現在下面。')}</p>
            )}
          </div>
        </div>
      </div>
      {!docked && picking && (
        <CardSheet
          title={t('放到 {slot}', { slot: st.link.cards.length === 0 ? 'A' : 'B' })}
          onClose={() => setPicking(false)}
        >
          <KindFilter items={pool} value={kind} onPick={setKind} />
          <ul className="stack sheet-list">
            {timeGroups(
              pool.filter((c) => showKind(c) || st.link.cards.includes(c.id)),
              (c) => {
                const at = st.link.cards[0] === c.id ? 'A' : st.link.cards[1] === c.id ? 'B' : '';
                return (
                  <li key={c.id}>
                    <CardPick
                      item={c}
                      on={!!at}
                      disabled={!!at}
                      tag={at ? t('已在 {slot}', { slot: at }) : undefined}
                      onPick={() => {
                        toggleLinkCard(c.id);
                        setPicking(false);
                      }}
                    />
                  </li>
                );
              },
            )}
          </ul>
        </CardSheet>
      )}
    </section>
  );

  const work = q
    ? (() => {
        const a = st.attempts[q.id] ?? { cards: [] };
        const done = st.confirmed.includes(q.id);
        const i = questions.indexOf(q);
        const item = (id: string) => answers.find((c) => c.id === id);
        // 手機的答案還是空的：只留一列（③ 答案、空槽，交錯過才加次數），空間讓給板子（v100 第二道關卡 G8、Issue #695）；
        // 放進第一條發現才展開成槽位和「提交」。
        const shut = !wide && !done && !answering;
        // 交錯過才寫，寫成字：以前是三個小圈，看起來像只能錯三次（#597）。
        const missed = desk.misses(st, q.id);
        const tries = missed > 0 && (
          <span className="tries muted small">{t('交錯 {n} 次', { n: missed })}</span>
        );
        return (
          <section className="workbench chain" aria-label={t(q.text, scope)}>
            <header className="wb-head">
              {/* 手機：題目列釘在上緣，回疑問清單的路跟著它，捲到哪都在（Issue 768）。 */}
              <div className="row">
                {!wide && (
                  <button className="link back" onClick={() => go(null)}>
                    {t('← 全部疑問')}
                  </button>
                )}
                <p className="eyebrow">{t('疑問 {n}', { n: num(i) })}</p>
              </div>
              {/* 中文兩句問句在句號後面換行，不把下一句的頭一個字留在上一行。 */}
              <h2>
                {t(q.text, scope)
                  .split(/(?<=[。？！])(?=.)/)
                  .map((s) => (
                    <span key={s} className="q-sentence">
                      {prose(s)}
                    </span>
                  ))}
              </h2>
            </header>
            {bench}
            <section className="panel step mine">
              <h3 className="step-head">
                <span className="step-num">2</span>
                {t('發現')}
              </h3>
              {found.length === 0 ? (
                <p className="found-empty">
                  <Redaction label={t('尚未發現')} />
                </p>
              ) : (
                (() => {
                  // 一條發現就是一張便條：編號與關係、連起來的兩張卡、連線的內容；點了放進答案。
                  // 「新」：最近連出來、還沒放進任何一題答案的那一條。
                  const placed = new Set(Object.values(st.attempts).flatMap((x) => x.cards));
                  const newest = st.found[st.found.length - 1];
                  const note = (f: (typeof found)[number]) => (
                    <FoundNote
                      key={f.id}
                      fresh={f.id === fresh}
                      isNew={f.id === newest && !placed.has(f.id)}
                      used={a.cards.includes(f.id)}
                      done={done}
                      // 名稱照畫面第一行的順序：編號、關係、兩張卡（設計師 ci-ax-names 11-16 補判 B2）。
                      label={t('{name}，{relation}：{pair}', {
                        name: t(f.name, scope),
                        relation: t(f.relation),
                        pair: showPair(f.pair),
                      })}
                      onPick={() => toggleCard(q.id, f.id)}
                      head={
                        <>
                          {t(f.name, scope)}
                          <span>{t(f.relation)}</span>
                        </>
                      }
                      pair={showPair(f.pair)}
                      text={t(f.text, scope)}
                      note={f.conclusion && t(f.conclusion.text, scope)}
                    />
                  );
                  // 別題已確認的答案用掉的發現收進「已用過」（UX 規格 P1-10）；新的排最上面。
                  const spent = new Set(
                    st.confirmed
                      .filter((id) => id !== q.id)
                      .flatMap((id) => st.attempts[id]?.cards ?? []),
                  );
                  const live = found.filter((f) => !spent.has(f.id) || a.cards.includes(f.id));
                  const old = found.filter((f) => !live.includes(f));
                  return (
                    <>
                      <ol className="found-list">{[...live].reverse().map(note)}</ol>
                      {old.length > 0 && (
                        <details className="found-used">
                          <summary>{t('已用過 {n}', { n: old.length })}</summary>
                          <ol className="found-list">{[...old].reverse().map(note)}</ol>
                        </details>
                      )}
                    </>
                  );
                })()
              )}
            </section>
            {/* 工作台順序＝動作順序：連線 → 發現 → 答案；答案列釘在底部（UX 規格）。 */}
            <section
              className={[
                'panel step answer answer-bar',
                done ? 'done' : shut ? 'shut' : tight && 'tight',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <h3 className="step-head">
                <span className="step-num">3</span>
                <span className="step-label">{t('答案')}</span>
              </h3>
              {done ? (
                // 結果卡：確認了什麼、得到哪張論點，旁邊直接去下一題。
                <div className="row result-card">
                  <p className="good">
                    ✓ {t('已確認')} → <span className="arg-name">{t(q.argument.name, scope)}</span>
                  </p>
                  {(nextView || !wide) && (
                    <button
                      className={juryView ? undefined : 'primary'}
                      onClick={() => go(nextView)}
                    >
                      {nextView ? t('下一題 →') : t('回疑問清單 →')}
                    </button>
                  )}
                </div>
              ) : shut ? (
                <>
                  {found.length > 0 &&
                    (teachAnswer ? (
                      <span className="shut-hint">{t('點一條發現放到這裡')}</span>
                    ) : (
                      <span className="shut-slots" aria-hidden>
                        {q.answer.map((_, k) => (
                          <i key={k} />
                        ))}
                      </span>
                    ))}
                  {tries}
                </>
              ) : (
                <>
                  <ul className="slots-row answer-slots">
                    {Array.from({ length: q.answer.length }, (_, k) => {
                      const c = item(a.cards[k]);
                      return (
                        <li key={k} className={c ? 'slot-card filled' : 'slot-card'}>
                          {c ? (
                            <button
                              className="slot-clear"
                              onClick={() => toggleCard(q.id, c.id)}
                              aria-label={t('從答案拿下 {name}', { name: t(c.name, scope) })}
                            >
                              <SlotLine
                                names={[t(c.pair[0], scope), t(c.pair[1], scope)]}
                                relation={t(c.relation)}
                                tight={tight}
                              />
                            </button>
                          ) : (
                            // 連起來之後下一步要點發現再提交（體驗評測：沒有提示，會以為連起來就解完了）。
                            // 確認過第一個疑問以後只留空槽，不再寫字教（taught.ts）。
                            <span className="slot-hint">
                              {teachAnswer
                                ? found.length
                                  ? t('點一條發現放到這裡')
                                  : told
                                    ? null
                                    : t('先連線，得到發現')
                                : null}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="row answer-foot">
                    {tries}
                    {st.feedback[q.id] && (
                      <p role="status" className="sr-only">
                        {t(st.feedback[q.id], scope)}
                      </p>
                    )}
                    {/* 板上兩張卡和關係都擺好時，眼前的動作是「連起來」，提交先退成一般按鈕。 */}
                    <button
                      className={desk.canConnect(st) || juryView ? undefined : 'primary'}
                      disabled={!desk.canSubmit(scene, st, q.id, progress.cards)}
                      onClick={() => submit(q.id)}
                    >
                      {t('提交')} <span className="cost">{t('−1 時')}</span>
                      {a.cards.length === 0 && <Why>{t('先放進答案')}</Why>}
                    </button>
                  </div>
                </>
              )}
              {done && st.feedback[q.id] && (
                // 結果卡已經寫了「✓ 已確認 → 論點」，這句只給讀屏（體驗評測：手機上講兩次）。
                <p role="status" className="sr-only">
                  {t(st.feedback[q.id], scope)}
                </p>
              )}
            </section>
          </section>
        );
      })()
    : shown === 'timeline' && (
        <Timeline
          cards={pool}
          intro={scene.teach.find((x) => x.app === 'timeline')?.line}
          marks={scene.timelineMarks
            .filter((m) => !m.after || st.confirmed.includes(m.after))
            .map((m) => ({
              ...m,
              detail: m.kind === 'gap' ? gapDetail(scene, (s) => t(s, scope)) : undefined,
            }))}
        />
      );

  if (!wide)
    return shown ? (
      <div className="stack board-one">
        {!q && (
          <button className="link back" onClick={() => go(null)}>
            {t('← 全部疑問')}
          </button>
        )}
        {work}
      </div>
    ) : (
      list
    );
  return (
    <div className={juryView ? 'board3 jury' : 'board3'}>
      {list}
      <div className="board-work">{work}</div>
    </div>
  );
}

/**
 * 法院系統：提出動議與聲請傳票。三樣都要選對（企劃書 6.6）。
 * 每份聲請是一張聲請狀（UX board-spec §10）：請求、依據兩格點開小選單，證物格從證據欄出示，
 * 三格填好才出現遞狀；裁定回到同一張紙上蓋章。上面一排是桌上的狀紙縮圖。
 */
function Motions({
  scene,
  held,
  onBoard,
}: {
  scene: DeskScene;
  held: string[];
  onBoard: () => void;
}) {
  const { progress, pickBasis, pickRequest, toggleSupport, fileMotion } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      pickBasis: s.pickBasis,
      pickRequest: s.pickRequest,
      toggleSupport: s.toggleSupport,
      fileMotion: s.fileMotion,
    })),
  );
  const t = useT();
  const scope = useScope();
  const wide = useWide();
  const docked = useDock();
  const st = deskState(progress, scene);
  // 一打開就停在還沒裁定的那一份上。
  const open = scene.motions.find((m) => desk.motionAttempt(st, m.id).ruling !== 'granted');
  const [pick, setPick] = useState<string>(open?.id ?? scene.motions[0]?.id ?? '');
  // 哪一個空格開著：請求、依據的小選單，或手機上挑證物的底部抽屜。
  const [menu, setMenu] = useState<'request' | 'basis' | 'support' | null>(null);
  const m = scene.motions.find((x) => x.id === pick) ?? scene.motions[0];
  const a = m ? desk.motionAttempt(st, m.id) : null;
  const all = [...heldArgs(progress), ...scene.cards.filter((c) => held.includes(c.id))];
  // 證物格只列這份聲請的候選（正解、替代卡、誘答），不是整個證據庫。
  const pool = m
    ? desk.supportPool(
        scene,
        st,
        m.id,
        all.map((c) => c.id),
      )
    : [];
  const cards = all.filter((c) => pool.includes(c.id));
  const missing = m ? m.needs.filter((n) => !held.includes(n)) : [];
  const editable = !!a && a.ruling !== 'granted' && missing.length === 0;
  // 電腦版：右邊證據欄點一張＝出示，放進證物格；滿了就換掉最早那張（引擎的規則）。
  const poolIds = cards.map((c) => c.id).join();
  const on = a?.support.join() ?? '';
  const slots = m?.support.length ?? 0;
  const mid = m?.id;
  const exhibit = t('證物');
  useEffect(() => {
    if (!docked || !editable || !mid) return;
    useCardPick.setState({
      pool: poolIds.split(','),
      on: on ? on.split(',') : [],
      pick: (id) => toggleSupport(mid, id),
      tags: Array.from({ length: slots }, (_, i) => `${exhibit} ${exhibitNo(i)}`),
      exhibits: true,
    });
    return () =>
      useCardPick.setState({
        pool: [],
        on: [],
        pick: undefined,
        tags: undefined,
        exhibits: undefined,
      });
  }, [docked, editable, mid, poolIds, on, slots, exhibit, toggleSupport]);
  // 小選單：按 Esc 或點別的地方就收起來。
  useEffect(() => {
    if (!menu || !wide) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    // 挑證物的抽屜（1024–1439 證據欄沒常駐時）掛在 body 下，不在 .blank-wrap 裡：也算「裡面」，
    // 不然按下卡片那一刻抽屜就收掉，click 落空，證物格填不上（Issue #360）。抽屜自己的背板和關閉鈕照樣收。
    const away = (e: PointerEvent) =>
      !(e.target as Element).closest?.('.blank-wrap, .sheet-wrap') && setMenu(null);
    window.addEventListener('keydown', esc);
    window.addEventListener('pointerdown', away);
    return () => {
      window.removeEventListener('keydown', esc);
      window.removeEventListener('pointerdown', away);
    };
  }, [menu, wide]);
  if (!m || !a) return <p className="muted motion-none">{t('目前沒有可以提出的聲請。')}</p>;
  const n = scene.motions.indexOf(m) + 1;
  const nameOf = (id: string) => cards.find((c) => c.id === id);
  const quoteOf = (lines: { who: string; text: string }[]) => {
    const q = lines.find((l) => l.who === '旁白');
    return q ? t(q.text, scope).replace(/^「([^「」]*)」$/, '$1') : undefined;
  };
  const ruling = a.ruling
    ? {
        ok: a.ruling === 'granted',
        quote: quoteOf(a.ruling === 'granted' ? m.granted : desk.denial(m, a.fault)),
      }
    : null;

  const words = (key: 'request' | 'basis', options: string[], value: string | null) => {
    const hint = key === 'request' ? t('點這裡選請求') : t('點這裡選依據');
    // 空格上只寫這一格要填什麼；要填哪三件事，海爾講過了（#597）。
    const label = key === 'request' ? t('請求') : t('依據');
    const title = key === 'request' ? t('請求') : t('法律依據');
    if (!editable) return <Written text={value && t(value, scope)} />;
    const choose = (o: string) => {
      if (key === 'request') pickRequest(m.id, o);
      else pickBasis(m.id, o);
      setMenu(null);
    };
    const list = (
      <span className="pop-list" role="listbox" aria-label={title}>
        {options.map((o) => (
          <button
            key={o}
            role="option"
            aria-selected={value === o}
            className={value === o ? 'on' : undefined}
            onClick={() => choose(o)}
          >
            {t(o, scope)}
          </button>
        ))}
      </span>
    );
    return (
      <span className="blank-wrap">
        <button
          className={'blank' + (value ? ' filled' : '') + (menu === key ? ' open' : '')}
          aria-haspopup="listbox"
          aria-expanded={menu === key}
          aria-label={value ? `${title}：${t(value, scope)}` : hint}
          onClick={() => setMenu(menu === key ? null : key)}
        >
          {value ? t(value, scope) : <span className="hint">{label}</span>}
        </button>
        {menu === key &&
          (wide ? (
            <span className="pop">
              <span className="k">
                {title}
                {t('・')}
                {t('選一個')}
              </span>
              {list}
            </span>
          ) : (
            <CardSheet title={title} onClose={() => setMenu(null)}>
              <div className="sheet-options">{list}</div>
            </CardSheet>
          ))}
      </span>
    );
  };

  const pickHint = docked ? t('從右邊拿一張證物') : t('點這裡出示證物');
  const support = Array.from({ length: m.support.length }, (_, i) => {
    const id = a.support[i];
    const c = id ? nameOf(id) : undefined;
    const tag = c && (
      <ExhibitTag name={t(c.name, scope)} arg={!('kind' in c) || c.kind === '論點'} />
    );
    const ex = <ExhibitRef no={exhibitNo(i)} />;
    if (!editable)
      return (
        <span className="blank filled exhibit">
          {tag ?? '—'}
          {c && ex}
        </span>
      );
    return (
      <span className="blank-wrap" key={i}>
        <button
          className={c ? 'blank exhibit filled' : 'blank exhibit'}
          aria-label={c ? `${exhibit} ${exhibitNo(i)}：${t(c.name, scope)}` : pickHint}
          // 電腦版點空格不必做什麼：卡從右邊證據欄來。手機打開挑卡片抽屜。
          onClick={() => !docked && setMenu('support')}
        >
          {tag ?? <span className="hint">{docked ? pickHint : exhibit}</span>}
          {c && ex}
        </button>
      </span>
    );
  });

  const ready = desk.canFile(scene, st, m.id, progress.cards);
  const foot =
    a.ruling === 'granted' ? null : st.hours < m.cost ? (
      <span className="zh">{t('工時不足')}</span>
    ) : (
      <>
        {a.ruling === 'denied' && <span className="zh">{t('修正後可重送，工時照扣')}</span>}
        <CommitButton
          disabled={!ready}
          why={
            !a.basis || !a.request || a.support.length < m.support.length
              ? t('先填完這張聲請狀')
              : a.refused?.length
                ? t('先改掉被駁回的地方')
                : t('先拿到需要的證據')
          }
          onClick={() => fileMotion(m.id)}
        >
          {a.ruling === 'denied' ? t('重新遞狀') : t('遞狀')}
          <span className="cost">{t('−{n} 工時', { n: m.cost })}</span>
        </CommitButton>
      </>
    );

  return (
    <div className="court-desk">
      {scene.motions.length > 1 && (
        <nav className="filings" aria-label={t('聲請')}>
          {scene.motions.map((x, i) => (
            <FilingThumb
              key={x.id}
              a={desk.motionAttempt(st, x.id)}
              n={i + 1}
              on={x.id === m.id}
              onPick={() => {
                setPick(x.id);
                setMenu(null);
              }}
            />
          ))}
        </nav>
      )}
      {missing.length > 0 && a.ruling !== 'granted' ? (
        // 前提沒到：不給狀紙，給一張便條（UX 10.3）。便條是盧卡斯寫給自己的提醒：標籤一行打字機字，
        // 其餘是他的鉛筆手寫（設定集第 9 章 :45；設計師 P2-6 r4 裁定 1）；最後是介面字的「去證據板 →」。
        <aside className="prereq-note">
          <small>
            {t('聲請 {n}', { n })}
            {t('・')}
            {t('還不能寫')}
          </small>
          {/* 標題一句話講完，缺的論點一行一個，名字不塞進句子中間（劇本與內容）。 */}
          <strong>
            {prose(
              missing.length > 1
                ? t('先確認這些論點，才能寫這份聲請：')
                : t('先確認這個論點，才能寫這份聲請：'),
            )}
          </strong>
          <ul className="prereq-args">
            {missing.map((id) => {
              const full = t(nameOf(id)?.name ?? argName(scene, id), scope);
              const name = splitArg(full)[1] ?? full;
              return (
                <li key={id}>
                  {/* ◆ 就是「論點」：名稱不再加「論點：」前綴（規格 v2.0 :225，和狀紙上的論點標籤同一個寫法）。 */}
                  <span aria-hidden>◆</span>
                  {/* 自己一行，英文句首大寫（「the watch data…」→「The watch data…」）。 */}
                  <span>{prose(name.charAt(0).toUpperCase() + name.slice(1))}</span>
                </li>
              );
            })}
          </ul>
          <p className="prereq-why">{prose(t(m.detail, scope))}</p>
          <button type="button" className="link prereq-go" onClick={onBoard}>
            {t('去證據板 →')}
          </button>
        </aside>
      ) : (
        <Pleading
          m={m}
          n={n}
          request={words('request', m.requests, a.request)}
          basis={words('basis', m.bases, a.basis)}
          support={support}
          stickers={a.support.map((id, i) => (
            <ExhibitSticker
              key={id}
              no={exhibitNo(i)}
              admitted={a.ruling === 'granted'}
              date={a.ruling === 'granted' ? m.ruledOn : undefined}
              still={!!a.ruling}
            />
          ))}
          received={!!a.ruling}
          ruling={ruling}
          foot={foot}
        />
      )}
      {menu === 'support' && !docked && (
        <CardSheet title={t('出示證物')} onClose={() => setMenu(null)}>
          <div className="stack">
            {cards.map((c) => (
              <CardPick
                key={c.id}
                item={c}
                compact
                on={a.support.includes(c.id)}
                onPick={() => {
                  toggleSupport(m.id, c.id);
                  setMenu(null);
                }}
              />
            ))}
          </div>
        </CardSheet>
      )}
    </div>
  );
}

/** 前提是還沒確認的論點時，名稱從證據板的疑問裡找。 */
const argName = (scene: DeskScene, id: string) =>
  scene.questions.find((q) => q.argument.id === id)?.argument.name ?? id;

function Jobs({ scene, held }: { scene: DeskScene; held: string[] }) {
  const { progress, commission } = useEpisode(
    useShallow((s) => ({ progress: s.progress, commission: s.commission })),
  );
  const t = useT();
  const scope = useScope();
  const st = deskState(progress, scene);
  // 前提還沒出現的委託不顯示：先有線索，才知道可以查什麼。
  const shown = scene.jobs.filter(
    (j) => st.jobs.includes(j.id) || j.needs.every((n) => held.includes(n)),
  );
  const nameOf = (id: string) =>
    scene.cards.find((c) => c.id === id)?.name ??
    scene.questions.find((q) => q.argument.id === id)?.argument.name ??
    id;
  // 還沒委託的排前面，不必捲過做完的才看到（Issue 823）。委託後先演回報，回到這頁時那張已經在後面。
  const jobs = [
    ...shown.filter((j) => !st.jobs.includes(j.id)),
    ...shown.filter((j) => st.jobs.includes(j.id)),
  ];
  if (shown.length === 0) return <p className="muted">{t('目前沒有可以委託的事。')}</p>;
  return (
    <ul className="stack">
      {jobs.map((j) => {
        const done = st.jobs.includes(j.id);
        return (
          <li key={j.id} className="panel job">
            <strong>{prose(t(j.label, scope))}</strong>
            <p className="muted">
              {t(j.who, scope)}
              {t('・')}
              {t('{n} 工時', { n: j.cost })}
            </p>
            <p>{prose(t(j.detail, scope))}</p>
            {/* 委託會留下旗標的，先把會發生的事列出來（決策代價規格一）；已委託的不必再看。 */}
            {!done && <EffectLines items={effectsIf(progress, j.flags)} />}
            {/* 前提寫在卡上：沒寫的話，玩家會以為不必任何證據就能委託。 */}
            {j.needs.length > 0 && !done && (
              <ul className="needs" aria-label={t('需要')}>
                {j.needs.map((n) => (
                  <li key={n} className={held.includes(n) ? 'have' : 'lack'}>
                    {held.includes(n) ? '✓' : t('需要')} {t(nameOf(n), scope)}
                  </li>
                ))}
              </ul>
            )}
            {done ? (
              <ReportNote lines={j.report} />
            ) : (
              // 每張委託卡各一顆，一個畫面會有好幾顆：用次要鈕，黃只留給畫面上唯一的主按鈕（規格 v2.0 §10）。
              <button
                disabled={!desk.canCommission(scene, st, j.id, progress.cards)}
                onClick={() => commission(j.id)}
              >
                {t('委託（{n} 工時）', { n: j.cost })}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * 已回報的委託下面一張回報便條（規格 v2.0 §14：§9 的便條，Mono 小標「回報」）：
 * 盧卡斯把對方說的抄下來，自己的結論前面一條淡鉛筆線，和發現便條同一種紙、同一支筆。
 */
function ReportNote({ lines }: { lines: DeskScene['jobs'][number]['report'] }) {
  const t = useT();
  const scope = useScope();
  // 小標寫回報的人（旁白、盧卡斯自己不算）。
  const from = [...new Set(lines.map((l) => l.who))].filter((w) => w !== '盧卡斯' && w !== '旁白');
  return (
    <div className="found report-note">
      <span className="found-head">
        {t('回報')}
        {from.length > 0 && <span>{from.map((w) => t(w)).join(t('、'))}</span>}
      </span>
      <span className="found-body open">
        {lines.map((l, i) => (
          <span key={i} className={l.who === '盧卡斯' ? 'found-note' : 'found-text'}>
            {prose(t(l.text, scope))}
          </span>
        ))}
      </span>
    </div>
  );
}

/** 回報裡寫好的間距說明（例如「22:44 抵達 → 22:47 刷卡」），時間線上的間距標記沿用。 */
/**
 * 結束調查要按兩次：第一次只把按鈕換成確認，標出還剩幾小時（試玩回報：解完一題就以為查完了）。
 * 四秒沒按就恢復原狀。
 */
/** 手機的挑卡片底部抽屜：從連線台的空格打開，點一張就放上去並關掉。 */
export function CardSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return createPortal(
    <div className="sheet-wrap">
      <button className="sheet-back" aria-label={t('關閉')} onClick={onClose} />
      <section className="sheet card-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="panel-head">
          <h2>{title}</h2>
          <button className="link" onClick={onClose}>
            {t('關閉')}
          </button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  );
}

/**
 * 一條發現一張便條：編號與關係、連起來的兩張卡、內容。點了放進答案。
 * 內容整段寫出來：最長三、四行，收成兩行會斷在句子中間（Issue #695）。
 */
function FoundNote({
  fresh,
  isNew,
  used,
  done,
  label,
  onPick,
  head,
  pair,
  text,
  note,
}: {
  fresh: boolean;
  isNew: boolean;
  used: boolean;
  done: boolean;
  label: string;
  onPick: () => void;
  head: ReactNode;
  pair: string;
  text: string;
  note?: string;
}) {
  const t = useT();
  // 內文、註記和「新」讀屏放在描述裡念；「已放進答案」由 aria-pressed 表達。
  const id = useId();
  return (
    <li className="found-item">
      <button
        className={fresh ? 'found fresh' : 'found'}
        aria-pressed={used}
        aria-label={label}
        aria-describedby={isNew ? `${id}-new ${id}-body` : `${id}-body`}
        disabled={done}
        onClick={onPick}
      >
        <span className="found-head">
          {head}
          {isNew && (
            <span id={`${id}-new`} className="found-new">
              {t('新')}
            </span>
          )}
          {used && <span className="found-used-tag">{t('已放進答案')}</span>}
        </span>
        <strong className="found-pair">{prose(pair)}</strong>
        <span id={`${id}-body`} className="found-body">
          <span className="found-text">{prose(text)}</span>
          {note && <span className="found-note">{prose(note)}</span>}
        </span>
      </button>
    </li>
  );
}

function WrapButton({ hours, open, onWrap }: { hours: number; open: number; onWrap: () => void }) {
  const t = useT();
  const [armed, setArmed] = useState(false);
  // 剛換成定案鈕的 400ms 內不收點擊：雙擊「結束調查」的第二下會落在定案鈕上，結束調查又不能復原（Issue #350）。
  const [ready, setReady] = useState(false);
  const sure = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!armed) return;
    const settle = setTimeout(() => setReady(true), 400);
    // 不計時：玩家還在讀剩幾小時的時候不會自己變回去；點、焦點移到別處或按 Esc 才取消（Issue #696）。
    const away = (e: Event) => {
      if (!sure.current?.contains(e.target as Node)) setArmed(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setArmed(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', esc);
    return () => {
      clearTimeout(settle);
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('focusin', away);
      document.removeEventListener('keydown', esc);
      setReady(false);
    };
  }, [armed]);
  // 第二下是定案鈕：寫出還剩多少工時、多少疑問沒確認（UX 決策代價規格三）。
  // 兩個狀態給不同的 key：React 不沿用同一個按鈕節點，雙擊的第二下不會被當成按了新的按鈕。
  return armed ? (
    <CommitButton
      key="armed"
      ref={sure}
      className="wide armed"
      aria-disabled={!ready}
      onClick={() => ready && onWrap()}
    >
      <span className="commit-name">{t('確定結束')}</span>{' '}
      <span className="cost">
        {/* 每一段前面帶自己的分隔點：換行時分隔點落在框外被裁掉，不留在行尾（設計師 PR 718）。 */}
        <span className="cost-parts">
          {(open
            ? t('剩 {n} 時・{m} 題沒確認', { n: hours, m: open })
            : t('剩 {n} 時', { n: hours })
          )
            .split(/(?=・| · )/)
            .map((part) => {
              const sep = /^(・| · )?/.exec(part)![0];
              return (
                <span key={part}>
                  {sep && <i>{sep}</i>}
                  {part.slice(sep.length)}
                </span>
              );
            })}
        </span>
      </span>
    </CommitButton>
  ) : (
    <button key="idle" className="wide" onClick={() => setArmed(true)}>
      {t('結束調查')}
    </button>
  );
}

/**
 * 數字換值：留在原地，舊值淡出、新值淡入，--dur-ui --ease；不變色、不位移（設計師 P1-8a）。
 * 減少動態時直接換掉。
 */
function Swap({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [old, setOld] = useState<number | null>(null);
  if (value !== shown) {
    setShown(value);
    setOld(reducedMotion() ? null : shown);
  }
  useEffect(() => {
    if (old === null) return;
    const id = setTimeout(() => setOld(null), durUi());
    return () => clearTimeout(id);
  }, [old]);
  return (
    <strong className="swap">
      {old !== null && (
        <span key={`old-${old}`} className="swap-old" aria-hidden>
          {old}
        </span>
      )}
      <span key={shown} className={old !== null ? 'swap-new' : undefined}>
        {shown}
      </span>
    </strong>
  );
}

/** 數字變大之後的 600ms 回傳 true，拿來觸發一次性的動畫。 */
function useBump(n: number) {
  const [base, setBase] = useState(n);
  useEffect(() => {
    if (n === base) return;
    const t = setTimeout(() => setBase(n), 600);
    return () => clearTimeout(t);
  }, [n, base]);
  return n > base;
}

/** 「論點 A：伊森是被叫上樓的」→ ['論點 A', '伊森是被叫上樓的']；英文用「: 」分。 */
function splitArg(name: string): [string, string | undefined] {
  const [head, ...rest] = name.split(/：|: /);
  return [head, rest.length ? rest.join('：') : undefined];
}

/** 「論點 A」「Argument A」→ ◆A；沒有字母的論點只畫菱形。 */
function argLetter(head: string) {
  const m = /\s([A-Z])$/.exec(head);
  return m ? m[1] : '';
}

function gapDetail(scene: DeskScene, tr: (s: string) => string) {
  for (const j of scene.jobs)
    for (const l of j.report)
      if (l.mark?.kind === 'gap') return tr(l.text).replace(/\s*→\s*/, '\u3000→\u3000');
  return undefined;
}
