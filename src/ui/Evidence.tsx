import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { glossary } from '../content/glossary';
import {
  branchContext,
  deskSceneOf,
  episodeOf,
  deskState,
  evidence,
  useEpisode,
  type Evidence as Item,
} from '../engine/game';
import { byTime } from '../engine/episode/desk';
import { cardIn, provenanceOf } from '../engine/bates';
import { play } from '../engine/sound';
import { t as tr, useT } from '../i18n';
import { straight } from '../i18n/curly';
import { Tabs } from './Shell';
import { dossierOf, EvidenceBag, EvidenceZoom, PhotoLog, PrintPlate } from './Dossier';
import { hasPrint, Print } from './prints';
import { hasProp, PropThumb } from './props';
import { reducedMotion } from './a11y';
import { useScope } from './lang';
import { fitLine, prose } from './prose';
import { ExhibitSticker } from './ExhibitSticker';
import { cardHighlights, cardStamps, Hl, Stamp } from './Marks';
import { exhibitNo } from './Pleading';
import { useCardPick } from './pick';
import { TimelineView } from './Timeline';
import { useShallow } from 'zustand/react/shallow';

/**
 * 證據抽屜。
 *
 * 推理鏈、動議、對質、結辯都要一邊看卡片內容一邊選，
 * 以前只能切到證據庫分頁再切回來，位置也跟著跑掉。
 * 抽屜是浮在畫面上的，打開關上都不會動到你正在做的事。
 */
/** 寬螢幕（電腦）上抽屜常駐在右欄，不用再點開。 */
export const WIDE = '(min-width: 1024px)';
/**
 * 書桌的證據欄只在 1380 以上常駐：常駐時板子要有 ≥600px 的內寬（Cork.tsx 的 ROOMY），不然桌機會出現手機版的 4:5 板，
 * 而且 1180 是大板、1181 變手機板，差 1px 版面跳兩次（第二道關卡 v92 #2）。1360 時板內寬 606，再留 20px 給捲軸。
 * 1024–1379 工作台吃滿寬度，證據欄收成「證據 n」鈕，點開才蓋上來（陪審團刻痕條仍是 1180，不受影響）。
 */
export const DOCK = '(min-width: 1380px)';
/** 法庭交互詰問時，證據欄在這個寬度以上預設開著；以下預設收成一顆按鈕。 */
export const RAIL = '(min-width: 1440px)';
function useMedia(query: string) {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setOn(m.matches);
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, [query]);
  return on;
}
export const useWide = () => useMedia(WIDE);
export const useDock = () => useMedia(DOCK);

export function EvidenceDrawer({
  note,
  noTimeline,
  collapse,
  fold,
}: {
  note?: string;
  noTimeline?: boolean;
  /** 1024–1379 也收成抽屜（書桌）。 */
  collapse?: boolean;
  /** 全螢幕版型的右欄（法庭桌機）：開關由畫面管，收起來只剩一顆帶張數的按鈕；開著時是常駐欄，不是對話框。 */
  fold?: { open: boolean; onOpen: (open: boolean) => void };
}) {
  const progress = useEpisode((s) => s.progress);
  const t = useT();
  const scope = useScope();
  const items = evidence(progress);
  const [own, setOwn] = useState(false);
  const open = fold ? fold.open : own;
  const setOpen = fold ? fold.onOpen : setOwn;
  const roomy = useWide();
  const dock = useDock();
  const wide = fold ? fold.open : collapse ? dock : roomy;
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!open || fold) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      play('folder');
      setOpen(false);
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, fold, setOpen]);
  // 手機抽屜是對話框：開了把焦點移進來、Tab 繞在裡面、關了回到「證據」鈕。
  const tab = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const was = useRef(false);
  const shut = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const modal = open && !wide;
  const folding = !!fold;
  useEffect(() => {
    if (folding) {
      // 常駐欄開關時，按下的那顆按鈕會不見：焦點交給接手的那一顆。
      if (!moved.current) return;
      moved.current = false;
      (open ? shut : tab).current?.focus({ preventScroll: true });
      return;
    }
    if (modal) sheet.current?.focus({ preventScroll: true });
    else if (was.current && !wide) tab.current?.focus({ preventScroll: true });
    was.current = modal;
  }, [modal, wide, open, folding]);
  // 頂列的高度給分組小標黏頂用（--tabs-h，跟證據板同一個做法）；只在矮視窗的 CSS 裡有用到。
  useEffect(() => {
    const bar = top.current;
    const box = sheet.current;
    if (!bar || !box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => box.style.setProperty('--tabs-h', `${bar.offsetHeight}px`));
    ro.observe(bar);
    return () => ro.disconnect();
  }, [open, wide]);
  const trap = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Tab' || !sheet.current) return;
    const items = [
      ...sheet.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input, a[href], [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => el.offsetParent !== null);
    const first = items[0];
    const last = items[items.length - 1];
    const now = document.activeElement;
    // 焦點在抽屜本身（剛開）時，Shift+Tab 也繞到最後一個。
    if (!first || !last) return;
    if (e.shiftKey && (now === first || now === sheet.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && now === last) {
      e.preventDefault();
      first.focus();
    }
  };
  // 拉柄：往下拖，抽屜跟著手指；放開時拖過三分之一高度或夠快就關，否則回原位。
  const drag = useRef<{ y: number; t: number; id: number } | null>(null);
  const pull = (dy: number) => {
    const el = sheet.current;
    // 用 translate，不動 transform：開場動畫（sheet-up）的 fill 會蓋掉 inline 的 transform。
    if (el) el.style.translate = dy > 0 ? `0 ${dy}px` : '';
  };
  const gripDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, t: e.timeStamp, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (sheet.current) sheet.current.style.transition = 'none';
  };
  const gripMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) pull(e.clientY - drag.current.y);
  };
  const gripUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    const el = sheet.current;
    if (!d || !el) return;
    const dy = e.clientY - d.y;
    const fast = dy > 40 && dy / Math.max(1, e.timeStamp - d.t) > 0.6;
    el.style.transition = reducedMotion() ? 'none' : 'translate 0.24s var(--ease)';
    if (dy > el.offsetHeight / 3 || fast) toggle(false);
    else pull(0);
  };
  const [kind, setKind, showKind] = useKindFilter();
  // 聲請時（有證物標籤）能出示的卡排最前面，第一屏就看得到（體驗評測 v88 重驗：候選卡夾在清單中段、尾端）。
  const { pool, pick, tags } = useCardPick();
  const motion = wide && !!pick && !!tags;
  // 抽屜分三頁：手上的證據、排好的時間線、法典百科。庭上、談判時都翻得到。
  const [want, setWant] = useState<'cards' | 'timeline' | 'terms'>('cards');
  const setPage = (next: typeof want) => {
    if (next !== page) play('page');
    setWant(next);
  };
  // 手機上抽屜是蓋上來的一層，開關有資料夾聲；桌機一直開著，不出聲。
  const toggle = (on: boolean) => {
    if (on !== open) play('folder');
    moved.current = true;
    setOpen(on);
  };
  // 證據板上時間線的家是疑問清單第一列，抽屜不再放一份（UX 規格：一樣東西只有一個家）。
  const page = noTimeline && want === 'timeline' ? 'cards' : want;
  const scene = deskSceneOf(progress);
  const placed = scene ? deskState(progress, scene).timeline : [];
  const rows = placed.map((id) => items.find((i) => i.id === id)).filter((i) => !!i);
  // 搜尋同時比對原文和目前語言的顯示字，英文模式下打英文也找得到。
  // 畫面上的英文是彎引號：兩邊都換回直引號再比，玩家打直的或彎的都找得到（#265 審查）。
  const ql = straight(q).toLowerCase();
  const has = (s: string | undefined) =>
    !!s && (s.includes(q) || straight(t(s, scope)).toLowerCase().includes(ql));
  const hit = items.filter((i) => showKind(i) && (!q || has(i.name) || has(i.text) || has(i.kind)));
  const terms = glossary.filter(
    (g) =>
      !q || has(g.term) || has(g.text) || (!!g.en && straight(g.en).toLowerCase().includes(ql)),
  );
  // 手機的抽屜掛到 body：浮層不能住在 .shell-foot 裡，底列有 backdrop-filter 時會變成 fixed 的定位基準，遮罩就縮成按鈕列。
  const drawer = (open || wide) && (
    <div className={wide ? 'side-wrap' : 'sheet-wrap'}>
      {!wide && (
        <button
          className="sheet-back"
          tabIndex={-1}
          aria-label={t('關閉證據抽屜')}
          onClick={() => toggle(false)}
        />
      )}
      <section
        ref={sheet}
        className={wide ? 'sheet side' : 'sheet'}
        aria-label={t('證據抽屜')}
        {...(wide ? {} : { role: 'dialog', 'aria-modal': true, tabIndex: -1, onKeyDown: trap })}
      >
        {/* 拉柄＋分頁列＋「關閉」是一組：矮視窗（橫向手機）抽屜整個捲動時，這一組黏在頂端。 */}
        <div className="sheet-top" ref={top}>
          {!wide && (
            <div
              className="sheet-grip"
              aria-hidden="true"
              onPointerDown={gripDown}
              onPointerMove={gripMove}
              onPointerUp={gripUp}
              onPointerCancel={gripUp}
            />
          )}
          <div className="panel-head">
            <Tabs
              className="sheet-tabs"
              label={t('抽屜')}
              value={page}
              onPick={setPage}
              items={[
                { id: 'cards' as const, label: t('證據 {n}', { n: items.length }) },
                ...(noTimeline ? [] : [{ id: 'timeline' as const, label: t('時間線') }]),
                { id: 'terms' as const, label: t('法律名詞') },
              ]}
            />
            {(!wide || fold) && (
              <button ref={shut} className="link" onClick={() => toggle(false)}>
                {t('關閉')}
              </button>
            )}
          </div>
        </div>
        {page === 'cards' && note && <p className="muted small sheet-note">{t(note, scope)}</p>}
        {/* 搜尋和種類篩選一組：矮視窗（橫向手機）併成一行，其餘照舊上下排。 */}
        {page !== 'timeline' && (
          <div className="sheet-find">
            <input
              className="find"
              type="search"
              value={q}
              placeholder={page === 'terms' ? t('找名詞，例如「相關性」') : t('找卡片')}
              aria-label={page === 'terms' ? t('找名詞') : t('找卡片')}
              onChange={(e) => setQ(e.target.value)}
            />
            {page === 'cards' && <KindFilter items={items} value={kind} onPick={setKind} />}
          </div>
        )}
        {page === 'cards' && (
          <>
            {/* 清單自己捲：能被鍵盤聚焦，卡片不能選的畫面也捲得到下面（無障礙審查第 3 條）。 */}
            <ul className="stack cards sheet-list" tabIndex={0} aria-label={t('證據清單')}>
              {motion
                ? usableFirst(hit, pool, (i) => (
                    <EvidenceCard key={i.id} item={i} pickable={wide} mini />
                  ))
                : timeGroups(hit, (i) => <EvidenceCard key={i.id} item={i} pickable={wide} mini />)}
              {hit.length === 0 && (
                <li className="muted">
                  {items.length ? t('沒有符合的卡片。') : t('還沒有任何卡片。')}
                </li>
              )}
            </ul>
          </>
        )}
        {page === 'timeline' && (
          <div className="sheet-list">
            <TimelineView rows={rows} />
          </div>
        )}
        {page === 'terms' && (
          <dl className="terms sheet-list" tabIndex={0} aria-label={t('法律名詞')}>
            {terms.map((g) => {
              const term = t(g.term, scope);
              return (
                <div key={g.term} className="term">
                  <dt>
                    {term}
                    {g.en && term.toLowerCase() !== g.en.toLowerCase() && (
                      <span className="muted small"> {g.en}</span>
                    )}
                  </dt>
                  <dd>{t(g.text, scope)}</dd>
                  {g.inGame && (
                    <dd className="in-game">
                      <span className="in-game-label">{t('遊戲裡')}</span>
                      {t(g.inGame, scope)}
                    </dd>
                  )}
                </div>
              );
            })}
            {terms.length === 0 && <p className="muted">{t('沒有符合的名詞。')}</p>}
          </dl>
        )}
      </section>
    </div>
  );
  return (
    <>
      {!wide && (
        <button
          ref={tab}
          className="evidence-tab"
          aria-expanded={open}
          onClick={() => toggle(true)}
        >
          {t('證據')} <strong>{items.length}</strong>
        </button>
      )}
      {wide ? drawer : open && createPortal(drawer, document.body)}
    </>
  );
}

export function EvidenceCard({
  item,
  pickable,
  mini,
}: {
  item: Item;
  pickable?: boolean;
  /** 一行一張的小卡。手機抽屜也用：點一下展開全文，跟桌機一致（體驗評測：手機抽屜一張大卡 520px 高）。 */
  mini?: boolean;
}) {
  const t = useT();
  const scope = useScope();
  const { pool, on, pick, tags, exhibits } = useCardPick();
  const { progress } = useEpisode(useShallow((s) => ({ progress: s.progress })));
  const hl = cardHighlights(episodeOf(progress))[item.id];
  const sealed = cardStamps(progress)[item.id];
  const can = !!(pickable && pick && pool.includes(item.id));
  const out = !!(pickable && pick) && !can;
  const cls = item.kind === '論點' ? 'card arg' : 'card';
  // 全文浮出卡畫在 body 上：證據欄會捲動，放在卡片裡會被裁掉。
  const ref = useRef<HTMLLIElement>(null);
  const tipId = useId();
  const [tip, setTip] = useState<{ top: number; right: number } | null>(null);
  // 不能放上連線台的畫面（卷宗、法院系統、庭上）點一下展開全文，再點收起。
  const [open, setOpen] = useState(false);
  // 卷宗資料（設計師 P2-6）：照片紀錄表、證物袋。展開時顯示，完整版在放大檢視。
  const { photo, bag } = dossierOf(episodeOf(progress), item.id);
  const [zoom, setZoom] = useState(false);
  if (pickable || mini) {
    // 證據欄的小卡（UX 規格 P1-12）：一行一張，名稱靠左、時間或種類靠右；內容與出處在浮出卡。
    // 每個桌面分頁長得一樣，不會只有證據板是乾淨的（試玩回報）。
    // 外層 li 保留清單語意，裡面是真的按鈕（無障礙審查第 8 條）。
    const slot = can ? (tags ?? ['A', 'B'])[on.indexOf(item.id)] : undefined;
    const show = () => {
      if (open) return;
      const r = ref.current?.getBoundingClientRect();
      if (r)
        setTip({
          top: Math.min(r.top, window.innerHeight - 240),
          right: window.innerWidth - r.left + 10,
        });
    };
    const hide = () => setTip(null);
    const body = (
      <>
        <p>
          {hl ? <Hl text={item.text} words={hl} live={false} wrap /> : prose(t(item.text, scope))}
        </p>
        <p className="mini-src">
          {t(item.kind)}
          {t('・')}
          {t(item.source, scope)}
        </p>
        <Provenance id={item.id} />
      </>
    );
    const press = () => {
      if (can) pick!(item.id);
      else {
        setOpen(!open);
        hide();
        // 展開後把卡捲進來，停在黏頂的分組小標下面（scroll-margin-top），不讓卡名藏在小標後面（設計師 P2-6 r2 第 14 條）。
        if (!open)
          requestAnimationFrame(() =>
            ref.current?.scrollIntoView({
              block: 'nearest',
              behavior: reducedMotion() ? 'auto' : 'smooth',
            }),
          );
      }
    };
    return (
      <li
        ref={ref}
        className={
          cls +
          ' mini' +
          (can ? ' pickable' : out ? ' out' : '') +
          (slot ? ' on' : '') +
          (open ? ' open' : '')
        }
        onMouseEnter={show}
        onMouseLeave={hide}
      >
        <button
          type="button"
          className="mini-btn"
          aria-pressed={can ? !!slot : undefined}
          aria-expanded={can ? undefined : open}
          aria-describedby={tip ? tipId : undefined}
          onClick={press}
          onFocus={show}
          onBlur={hide}
          onKeyDown={(e) => e.key === 'Escape' && tip && (e.stopPropagation(), hide())}
        >
          {/* 關鍵證物（設定集第 9 章 F1–F3）用道具縮圖，48×48 格子（視覺規格 §16）。 */}
          {hasProp(item.id) ? (
            <span className="thumb prop" aria-hidden>
              <PropThumb id={item.id} />
            </span>
          ) : (
            item.kind === '物品' && (
              <span className="thumb" aria-hidden>
                {hasPrint(item.id) ? (
                  <Print id={item.id} use="thumb" />
                ) : (
                  typeof item.image === 'string' && <img src={item.image} alt="" />
                )}
              </span>
            )
          )}
          <strong>{t(item.name, scope)}</strong>
          {/* 論點卡名已經寫「論點 A」、前面又有 ◆，右邊不再寫一次「論點」（體驗評測 v89）。 */}
          {(stamp(item, scope) || item.kind !== '論點') && (
            <span className="mini-meta">{stamp(item, scope) || t(item.kind)}</span>
          )}
          {slot && exhibits && <ExhibitSticker chip no={exhibitNo(on.indexOf(item.id))} />}
          {slot && !exhibits && (
            <span className="slot-tag" aria-label={tags ? slot : t('連線台 {slot}', { slot })}>
              {slot}
            </span>
          )}
        </button>
        {open && (
          <div className="mini-body">
            {sealed && <Stamp text={sealed} sm />}
            {out && <p className="mini-out">{t('這張卡現在用不上，只能看內容。')}</p>}
            {photo ? (
              <PhotoLog photo={photo} id={item.id} image={item.image} use="drawer" />
            ) : (
              <PrintPlate id={item.id} use="drawer" />
            )}
            {bag ? (
              <EvidenceBag bag={bag} progress={progress}>
                {body}
              </EvidenceBag>
            ) : (
              body
            )}
            {(photo || bag) && (
              <button type="button" className="link zoom-open" onClick={() => setZoom(true)}>
                {t('放大')}
              </button>
            )}
          </div>
        )}
        {zoom && <EvidenceZoom item={item} progress={progress} onClose={() => setZoom(false)} />}
        {tip &&
          createPortal(
            <div
              className="mini-full"
              id={tipId}
              role="tooltip"
              style={{ top: tip.top, right: tip.right }}
            >
              <p>{t(item.text, scope)}</p>
              <p className="mini-src">
                {t(item.kind)}
                {t('・')}
                {t(item.source, scope)}
              </p>
            </div>,
            document.body,
          )}
      </li>
    );
  }
  return (
    <li className={cls}>
      <strong>
        {stamp(item, scope) && <span className="time">{stamp(item, scope)}</span>}
        {t(item.name, scope)}
      </strong>
      {sealed && <Stamp text={sealed} sm />}
      <p>{hl ? <Hl text={item.text} words={hl} live={false} /> : t(item.text, scope)}</p>
      <span className="muted small">
        {t(item.kind)}
        {t('・')}
        {t(item.source, scope)}
      </span>
    </li>
  );
}

/**
 * 可以點選的卡片按鈕。第二行就是卡片內容，
 * 所以選卡的時候不用再切到證據庫去對照名字。
 */
export function CardPick({
  item,
  on,
  disabled,
  onPick,
  verb,
  tag,
  status,
  brief,
  compact,
}: {
  item: { id: string; name: string; text: string; date?: string; time?: string; kind?: string };
  on?: boolean;
  disabled?: boolean;
  onPick: () => void;
  /** 名字前面的動作，例如「出示」、「亮出」，或結辯的順序號。 */
  verb?: string;
  /** 名字後面的補充，例如「已洩漏」。 */
  tag?: string;
  /** 一行一張：名稱與種類，選中的那張才展開內容（法院系統的支撐清單）。 */
  compact?: boolean;
  /** 狀態標籤，放在名稱同一行右側（例如「已洩漏（錄取）・對方有準備」）；螢幕報讀當成這顆按鈕的說明。 */
  status?: string;
  /** 只寫名稱、不印內容：內容在旁邊常駐的欄裡看得到（桌機法庭的對質清單）。 */
  brief?: boolean;
}) {
  const t = useT();
  const scope = useScope();
  const sid = useId();
  const name = (
    <span className="pick-name">
      {verb && <span className="verb">{t(verb)} </span>}
      {stamp(item, scope) && <span className="time">{stamp(item, scope)}</span>}
      {fitLine(t(item.name, scope))}
      {tag && <span className="muted"> {t(tag, scope)}</span>}
    </span>
  );
  return (
    <button
      className={['pick', on && 'on', compact && 'compact', brief && 'brief']
        .filter(Boolean)
        .join(' ')}
      aria-pressed={on}
      aria-describedby={status ? sid : undefined}
      data-kind={item.kind}
      disabled={disabled}
      onClick={onPick}
    >
      {status ? (
        <span className="pick-row">
          {name}
          {/* 名稱只念名稱；狀態由 aria-describedby 當說明念（r8-scan），不重複念兩次。 */}
          <span className="tag pick-status" id={sid} aria-hidden>
            {/* 每一段整組不拆，段與段之間才換行：窄螢幕放大時「已洩漏（錄取、談判）」不會斷在括號裡（#498 設計審查）；放不下就整個標籤換到名稱下一行。 */}
            {t(status, scope)
              .split(/(?<=・| · )|(?=（| \()/)
              .map((part, i) => (
                <span key={i} className="nowrap">
                  {part}
                </span>
              ))}
          </span>
        </span>
      ) : (
        name
      )}
      {compact && item.kind && <span className="pick-kind">{t(item.kind)}</span>}
      {!brief && (!compact || on) && <span className="pick-text">{t(item.text, scope)}</span>}
    </button>
  );
}

/**
 * 這張紙的出處，右下一行（設定集第 9 章 :4、:11、:44、:71、:117；設計師 p2-1 review1）：
 * - 開示交出的文件印 Bates（跟著分支換交出方）、筆錄與勘誤表印頁行：Courier 700。
 * - 訴狀蓋收文章（「收文」／FILED 加日期）；裁定是法院自己發的，蓋裁定那一刻同一個准予／駁回章。
 *   案號一行 Courier 留在章外。章是早就印在紙上的，不跑蓋章動畫（still）。
 * - 陳述印記錄的時間與記錄人，用上一行（種類・出處）的字，不用 Courier：陳述不是法院紙本。
 * 只有照片的卡，號碼印在沖印本上。
 */
function Provenance({ id }: { id: string }) {
  const t = useT();
  const scope = useScope();
  const { progress } = useEpisode(useShallow((s) => ({ progress: s.progress })));
  const card = cardIn(episodeOf(progress), id);
  const all = card ? provenanceOf(card, branchContext(progress)) : [];
  return (
    <>
      {all.map((p) =>
        p.kind === 'filed' ? (
          <p key={p.kind} className="mini-prov filed">
            <Stamp
              text={p.ruling ? (p.ruling === 'granted' ? '准予' : '駁回') : '收文'}
              date={p.date}
              rot={tilt(id)}
              sm
              still
            />
            <span className="no">{p.caseNo}</span>
          </p>
        ) : p.kind === 'taken' ? (
          <p key={p.kind} className="mini-prov taken">
            {/* taken.by 是「記錄人＋全形空白＋文件」：上一行已經寫了出處（看守所會見），只留記錄人。 */}
            {t('{at}　記錄：{by}', { at: p.at, by: t(p.by.split('\u3000')[0], scope) })}
          </p>
        ) : (
          <p key={p.kind} className="mini-prov">
            {p.kind === 'bates'
              ? p.bates
              : t('筆錄第 {page} 頁第 {line} 行', { page: p.page, line: p.line })}
          </p>
        ),
      )}
    </>
  );
}

/** 章的角度（±3°）：照卡片 id 算，同一張紙每次重畫都一樣。 */
function tilt(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (Math.abs(h) % 7) - 3;
}

/** 卡片上的日期與時間，例如「週五 22:34」。 */
export function stamp(c: { date?: string; time?: string }, scope?: string): string {
  return [c.date && tr(c.date, scope), c.time].filter(Boolean).join(' ');
}

/** 依卡片種類篩選；清單一長，玩家通常只想看某一類（例如只看論點）。 */
export function useKindFilter() {
  const [kind, setKind] = useState<string | null>(null);
  const show = (c: { kind?: string }) => !kind || c.kind === kind;
  return [kind, setKind, show] as const;
}

export function KindFilter({
  items,
  value,
  onPick,
}: {
  items: { kind?: string }[];
  value: string | null;
  onPick: (k: string | null) => void;
}) {
  const t = useT();
  const kinds = [...new Set(items.map((i) => i.kind).filter((k) => !!k))] as string[];
  if (kinds.length < 2) return null;
  const count = (k: string) => items.filter((i) => i.kind === k).length;
  return (
    <div className="chips kinds" role="group" aria-label={t('卡片種類')}>
      <button aria-pressed={value === null} onClick={() => onPick(null)}>
        {t('全部 {n}', { n: items.length })}
      </button>
      {kinds.map((k) => (
        <button key={k} aria-pressed={value === k} onClick={() => onPick(value === k ? null : k)}>
          {t(k)} {count(k)}
        </button>
      ))}
    </div>
  );
}

/** 聲請時的證據欄：能出示的一組在上，其餘一組在下。 */
function usableFirst<T extends { id: string }>(
  items: T[],
  pool: string[],
  render: (item: T) => ReactNode,
) {
  const usable = items.filter((i) => pool.includes(i.id));
  const rest = items.filter((i) => !pool.includes(i.id));
  return [
    <li key="@usable" className="group-head">
      {tr('可出示')} <span>{usable.length}</span>
    </li>,
    ...usable.map(render),
    ...(rest.length
      ? [
          <li key="@unusable" className="group-head">
            {tr('這裡用不上')} <span>{rest.length}</span>
          </li>,
          ...rest.map(render),
        ]
      : []),
  ];
}

/**
 * 有發生時間的事件和其他資料分開列：前者照發生的先後，可以放上時間線；後者是文件、鑑定、論點。
 * 兩群都有卡片時才加小標，只有一群就不多此一舉。
 */
export function timeGroups<T extends { id: string; date?: string; time?: string }>(
  items: T[],
  render: (item: T) => ReactNode,
) {
  const timed = byTime(items.filter((i) => i.time));
  const rest = items.filter((i) => !i.time);
  if (!timed.length || !rest.length) return [...timed, ...rest].map(render);
  return [
    <li key="@timed" className="group-head">
      {tr('有時間的事件')} <span>{timed.length}</span>
    </li>,
    ...timed.map(render),
    <li key="@rest" className="group-head">
      {tr('其他資料')} <span>{rest.length}</span>
    </li>,
    ...rest.map(render),
  ];
}
