import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Jury } from '../../engine/jury';
import { useSettings } from '../../engine/settings';
import { useT } from '../../i18n';
import { useScope } from '../lang';
import looks from './jurors.json';
import {
  band,
  poseFor,
  shadowWidth,
  standeeRim,
  svg,
  tick,
  type JurorLook,
  type Pose,
} from './silhouette';

/** 候選人的剪影參數（視覺設計師 #2 的 jurors.json，id 對劇本第 15 場 candidates）。 */
export function lookOf(episode: string, id: string): JurorLook {
  const list = (looks as unknown as Record<string, JurorLook[]>)[episode] ?? [];
  return list.find((l) => l.id === id) ?? { id, hair: 'buzz' };
}

// 第 8.2 章：單次影響往你這邊 ≥ 10 → J4 低頭寫筆記 2 秒；≥ 5 → 點頭。往檢方的沒有動作。
const NOTES_AT = -10;
const NOD_AT = -5;
const NOTES_MS = 2000;
/** 收合時：被說動的人的臉在刻痕條那一格露多久（ms），看得完點頭和低頭寫。 */
const PEEK_MS = 3600;

const POSTURE: Record<Pose, string> = {
  J1: '端坐',
  J2: '前傾',
  J3: '後靠抱胸',
  J4: '低頭寫筆記',
};

/**
 * 一張陪審員卡（設定集第 8.2、8.4 章）：光影藏臉替身，姿勢跨區間 300ms 交叉淡化，
 * 影子從卡面右側吃進來（四階 0／30／60／90%，--dur-shadow 移動）。
 * 剪影就是定稿：不加標籤、不加虛線框（使用者 11-16）；名字寫在卡旁（陪審席的報讀、判決頁陪審團長的那一行）。
 */
export function JurorFace({
  look,
  v,
  seat,
  notes,
  nod,
}: {
  look: JurorLook;
  v: number;
  seat: string;
  /** J4 事件姿勢。 */
  notes?: boolean;
  /** 點頭的次數鍵：一變就點一次頭。 */
  nod?: number;
}) {
  const pose: Pose = notes ? 'J4' : poseFor(v);
  const lit = band(v);
  const key = `${pose}-${lit}`;
  const html = useMemo(
    () =>
      svg(
        { ...look, no: seat },
        // 陪審卡桌機 56、手機 48 寬：輪廓光照 52 換算，兩邊都落在 1–1.1px。
        { v, pose, uid: `${look.id}-${key}`, look: 'standee', rim: standeeRim(52) },
      ),
    // v 只透過 band、pose 影響畫面
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look, seat, key],
  );
  /** 影子裡的他：深藍的平塊剪影，懷疑再深也看得出是誰。 */
  const shade = useMemo(
    () =>
      svg({ ...look, no: seat }, { pose, uid: `${look.id}-shade`, look: 'standee', part: 'shade' }),
    [look, seat, pose],
  );
  // 換姿勢：舊的那張留 300ms 淡出（交叉淡化），不整張 transform。
  const [layers, setLayers] = useState([{ key, html }]);
  if (layers[layers.length - 1].key !== key) setLayers([...layers.slice(-1), { key, html }]);
  useEffect(() => {
    if (layers.length < 2) return;
    const id = setTimeout(() => setLayers((l) => l.slice(-1)), 320);
    return () => clearTimeout(id);
  }, [layers]);
  const face = (
    <span className="jf-face" data-pose={pose}>
      <span className="jf-tilt" key={nod ?? 0} data-nod={nod ? '' : undefined}>
        {layers.map((l, i) => (
          <span
            key={l.key}
            className={
              i < layers.length - 1 ? 'jf-svg out' : layers.length > 1 ? 'jf-svg in' : 'jf-svg'
            }
            dangerouslySetInnerHTML={{ __html: l.html }}
          />
        ))}
      </span>
      <span
        className="jf-shadow"
        style={{ '--sh': `${(shadowWidth(look, v) / 4).toFixed(2)}%` } as CSSProperties}
      >
        <span
          className="jf-tilt jf-svg"
          key={nod ?? 0}
          data-nod={nod ? '' : undefined}
          dangerouslySetInnerHTML={{ __html: shade }}
        />
      </span>
    </span>
  );
  return face;
}

/**
 * 圖例：半邊影子的臉＋「影子＝有懷疑」、「刻度靠右＝傾向有罪」（第 8.4 章，面板右上常駐）。
 * 兩句分開寫：影子越多越懷疑這個案子，刻度越右越傾向定罪，方向相反（設計師 #4 12-24）。
 */
function Legend({ yes }: { yes: string }) {
  const t = useT();
  return (
    <>
      <span className="jf-legend">
        <svg viewBox="0 0 14 14" aria-hidden focusable="false">
          <circle cx="7" cy="7" r="6" fill="#141a2a" />
          <path d="M7 1a6 6 0 0 0 0 12z" fill="#ece2cf" />
          <path d="M7 1v12" stroke="#ece2cf" strokeWidth="1" />
          <circle cx="7" cy="7" r="6" fill="none" stroke="#ece2cf" strokeWidth="1" />
        </svg>
        {t('影子＝有懷疑')}
      </span>
      <span className="jf-legend">{t('刻度靠右＝傾向{yes}', { yes: yes.toLowerCase() })}</span>
    </>
  );
}

export interface JuryMember {
  id: string;
  label: string;
}

/**
 * 陪審團面板（設定集第 8.4、8.5、10.1 章）：桌機 2×6（56×70），手機 6×2（48×60），
 * 每張卡下一條刻痕軌道（五格量化）；「顯示數值」才出數字，過門檻粗體＋▲＋軌道填滿＋門檻線。
 * 不顯示百分比，沒有紅綠表情。
 * collapsible：手機上收成 358×44 的刻痕條，整條點開。
 */
export function JuryBox({
  episode,
  jurors,
  jury,
  deltas,
  eventKey,
  threshold,
  summary,
  yes,
  collapsible = false,
}: {
  episode: string;
  jurors: readonly JuryMember[];
  jury: Jury;
  deltas: Jury;
  /** 每一步都不同的鍵（筆錄句數）：deltas 只在它變了的時候算一次事件。 */
  eventKey: number;
  threshold: number;
  /** 標題列右邊的一句（「0 / 12 傾向有罪」只在顯示數值時出現）。 */
  summary?: string;
  /** 刻度靠右是傾向什麼：已翻好的「有罪」或「有責」，跟標題同一個詞。 */
  yes: string;
  collapsible?: boolean;
}) {
  const t = useT();
  const scope = useScope();
  const { showNumbers, set } = useSettings();
  const [open, setOpen] = useState(!collapsible);
  // 能不能收合會跟著視窗高度變（法庭桌機放不下整片時才收）；變了就回到那個狀態的預設。
  const [wasCollapsible, setWasCollapsible] = useState(collapsible);
  if (wasCollapsible !== collapsible) {
    setWasCollapsible(collapsible);
    setOpen(!collapsible);
  }

  // 收合鈕和 Escape 都能收起；收起後焦點回到「點開看臉」，點開時焦點放在「陪審團 ▾」（不攔焦點，Tab 照常走出去）。
  const strip = useRef<HTMLButtonElement>(null);
  const fold = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const toggleOpen = (v: boolean) => {
    moved.current = true;
    setOpen(v);
  };
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (open ? fold : strip).current?.focus();
  }, [open]);
  const popped = collapsible && open;
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!popped) return;
    const onKey = (e: KeyboardEvent) => {
      // 抽屜或對話框開著時 Escape 是它們的。
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]'))
        return;
      toggleOpen(false);
    };
    // 點面板外面就收起：它浮在問題上面，不收起來下面的選項看不到（v102 第二道關卡）。
    const onDown = (e: PointerEvent) => {
      // 選單和對話框不在場景裡，點它們不算。
      const at = e.target as Element;
      if (at.closest('main') && !box.current?.contains(at)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [popped]);

  // 事件：這一步的 deltas 一次性觸發點頭與 J4（照「由 props 推導狀態」寫法，句數變了才算一次）。
  const [ev, setEv] = useState({
    key: eventKey,
    notes: {} as Record<string, number>,
    nods: {} as Record<string, number>,
    // 這一次被說動的人（點頭或低頭寫的），影響大的在前；刻痕條上那幾格亮著，到下一次有人的看法變了為止。
    swayed: [] as string[],
    at: -1,
  });
  if (ev.key !== eventKey) {
    const notes = { ...ev.notes };
    const nods = { ...ev.nods };
    for (const j of jurors) {
      const d = deltas[j.id] ?? 0;
      if (d <= NOTES_AT) notes[j.id] = eventKey;
      else if (d <= NOD_AT) nods[j.id] = (nods[j.id] ?? 0) + 1;
    }
    const moved = jurors.some((j) => deltas[j.id]);
    const swayed = jurors
      .filter((j) => (deltas[j.id] ?? 0) <= NOD_AT)
      .sort((a, b) => (deltas[a.id] ?? 0) - (deltas[b.id] ?? 0))
      .map((j) => j.id);
    setEv({
      key: eventKey,
      notes,
      nods,
      swayed: moved ? swayed : ev.swayed,
      at: swayed.length ? eventKey : ev.at,
    });
  }
  // J4 兩秒後回到原姿勢。
  const [now, setNow] = useState(eventKey);
  useEffect(() => {
    const id = setTimeout(() => setNow(ev.key), NOTES_MS);
    return () => clearTimeout(id);
  }, [ev.key]);
  const writing = (id: string) => ev.notes[id] === ev.key && now !== ev.key;
  const nods = ev.nods;
  // 收合時看得出誰被說動：那幾個人的臉在刻痕條那一格露一下，不蓋住別的東西，之後換回刻度。
  const [peeked, setPeeked] = useState(-1);
  useEffect(() => {
    if (ev.at < 0) return;
    const id = setTimeout(() => setPeeked(ev.at), PEEK_MS);
    return () => clearTimeout(id);
  }, [ev.at]);
  const peek = ev.at >= 0 && peeked !== ev.at;

  const name = (label: string) => {
    const i = label.lastIndexOf('・');
    return t(i > 0 ? label.slice(0, i) : label, scope);
  };
  const seat = (i: number) => String(i + 1).padStart(2, '0');
  const toggle = (
    <label className="toggle">
      <input
        type="checkbox"
        checked={showNumbers}
        onChange={(e) => set({ showNumbers: e.target.checked })}
      />
      {t('顯示數值')}
    </label>
  );

  if (collapsible && !open)
    return (
      <section className="jurybox collapsed" aria-label={t('陪審團')}>
        <p className="jb-strip-head" aria-hidden>
          <span>{t('陪審團（收合）')}</span>
          <span>{t('點開看臉')}</span>
        </p>
        <button
          type="button"
          className="jb-strip"
          aria-expanded={false}
          aria-label={t('陪審團（收合）・點開看臉')}
          ref={strip}
          data-peek={peek || undefined}
          onClick={() => toggleOpen(true)}
        >
          {peek ? (
            <span className="jb-peek">
              {ev.swayed.map((id) => (
                <JurorFace
                  key={id}
                  look={lookOf(episode, id)}
                  v={jury[id] ?? 0}
                  seat={seat(jurors.findIndex((j) => j.id === id))}
                  notes={writing(id)}
                  nod={nods[id]}
                />
              ))}
            </span>
          ) : (
            <>
              <span className="jb-cap">{t('陪審團')}</span>
              <span className="jb-segs">
                {jurors.map((j) => (
                  <span
                    key={j.id}
                    className="jb-seg"
                    data-swayed={ev.swayed.includes(j.id) || undefined}
                    style={{ '--tick': tick(jury[j.id] ?? 0) } as CSSProperties}
                  />
                ))}
              </span>
            </>
          )}
        </button>
      </section>
    );

  return (
    <section ref={box} className={popped ? 'jurybox popped' : 'jurybox'} aria-label={t('陪審團')}>
      {/* 浮層的框：桌機收合後點開時往上長（court.css .jb-pop）；其他時候 display: contents，不多一層。 */}
      <div className="jb-pop">
        <div className="jb-head">
          <h2>
            {collapsible ? (
              <button
                type="button"
                className="link"
                aria-expanded
                ref={fold}
                onClick={() => toggleOpen(false)}
              >
                {t('陪審團')} <span className="jb-fold">▾</span>
                <span className="jb-close" aria-hidden>
                  {t('收合')}
                </span>
              </button>
            ) : (
              t('陪審團')
            )}
            {showNumbers && summary && <span className="muted">{summary}</span>}
          </h2>
          {/* 「顯示數值」跟圖例同一列：法庭中欄還要放鏡頭條，陪審團面板不多佔一列（設計師 P3 裁定 5）。 */}
          <span className="jb-tools">
            <Legend yes={yes} />
            {toggle}
          </span>
        </div>
        <ul className="jb-grid">
          {jurors.map((j, i) => {
            const v = jury[j.id] ?? 0;
            const over = v >= threshold;
            return (
              <li key={j.id} className="jb-cell" title={name(j.label)}>
                <JurorFace
                  look={lookOf(episode, j.id)}
                  v={v}
                  seat={seat(i)}
                  notes={writing(j.id)}
                  nod={nods[j.id]}
                />
                <span
                  className={showNumbers ? (over ? 'jb-track th over' : 'jb-track th') : 'jb-track'}
                  style={
                    { '--tick': showNumbers ? v : tick(v), '--th': threshold } as CSSProperties
                  }
                  aria-hidden
                />
                {showNumbers && (
                  <span className={over ? 'jb-num over' : 'jb-num'}>
                    {over && '▲'}
                    {v}
                  </span>
                )}
                <span className="sr-only">
                  {t('{seat} 號 {name}：{posture}', {
                    seat: seat(i),
                    name: name(j.label),
                    posture: t(POSTURE[writing(j.id) ? 'J4' : poseFor(v)]),
                  })}
                  {showNumbers && `，${v}`}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
