import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { byTime } from '../engine/episode/desk';
import type { Line } from '../engine/episode/schema';
import { useT } from '../i18n';
import { stamp } from './Evidence';
import { useScope } from './lang';
import { announce, useHand } from './Marks';
import { Speech } from './Portrait';
import { useTaught } from './taught';
/**
 * 時間線：手上有時間的卡自己照發生的先後就位，這一頁是拿來讀的（Issue 736）。
 * 遊戲不標出衝突：哪兩件事不可能同時成立，由玩家自己看出來（企劃書 6.5）。
 */
export interface TimelineCard {
  id: string;
  name: string;
  text: string;
  date?: string;
  time?: string;
  arrivesAt?: string;
}

/** 時間線上的手的記號（設計稿 inner-voice 2d）。 */
export interface TimelineMark {
  kind: 'gap' | 'sync';
  cards: string[];
  /** 間距標記的說明，例如「22:44 抵達 → 22:47 刷卡」；沒有就用兩張卡的時間。 */
  detail?: string;
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** 已經播完的 sync：同時亮起只在第一次看到時播一次。 */
const synced = new Set<string>();

export function Timeline({
  cards,
  marks = [],
  intro,
}: {
  cards: TimelineCard[];
  marks?: TimelineMark[];
  /** 第一次打開時，角色說排在一起看有什麼用；之後不再出現（taught.ts）。 */
  intro?: Line;
}) {
  const t = useT();
  const scope = useScope();
  const rows = byTime(cards.filter((c) => c.time));
  // 那一句只陪第一次：這一次打開時記下來，關掉再開就不再出現。
  const teach = useTaught('timeline', rows.length > 0);
  const [first] = useState(teach);
  // 間距標記：兩張卡都有了（不必相鄰），就標在較晚那張上方。
  const gaps = new Map<string, { min: number; detail: string }>();
  for (const m of marks.filter((x) => x.kind === 'gap')) {
    const [a, b] = m.cards.map((id) => rows.find((c) => c.id === id));
    if (!a?.time || !b?.time) continue;
    const ta = a.arrivesAt ?? a.time;
    const min = minutes(b.time) - minutes(ta);
    if (min < 0) continue;
    gaps.set(b.id, { min, detail: m.detail ?? `${ta}\u3000→\u3000${b.time}` });
  }
  // 同時亮起：兩張卡都有了，第一次打開時亮 2400ms。
  const sync = marks.find(
    (m) => m.kind === 'sync' && m.cards.every((id) => rows.some((c) => c.id === id)),
  );
  const syncKey = sync?.cards.join();
  // 還沒播過就亮著；播完（2400ms 後）記下來，之後打開不再亮。
  const [, setDone] = useState(0);
  const lit = !!syncKey && !synced.has(syncKey);
  useEffect(() => {
    if (!syncKey || synced.has(syncKey)) return;
    const [a, b] = sync!.cards.map((id) => rows.find((c) => c.id === id));
    announce.mark({
      from: 'sync',
      text: t('兩點同時亮起：{a}，{b}', {
        a: `${a?.time} ${a ? t(a.name, scope) : ''}`,
        b: `${b?.time} ${b ? t(b.name, scope) : ''}`,
      }),
    });
    const timer = setTimeout(() => {
      synced.add(syncKey);
      setDone((n) => n + 1);
    }, 2400);
    return () => clearTimeout(timer);
  }, [syncKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useHand('sync', lit);
  useHand('gap', gaps.size > 0);
  const list = useRef<HTMLOListElement>(null);
  const link = useRef<HTMLSpanElement>(null);
  // 連線：量兩列的位置，多了卡、版面縮放後重量。
  const order = rows.map((c) => c.id).join('|');
  useLayoutEffect(() => {
    const ol = list.current;
    const el = link.current;
    if (!ol || !el || !sync) return;
    const measure = () => {
      const rs = sync.cards.map((id) => ol.querySelector<HTMLElement>(`[data-id="${id}"]`));
      if (!rs[0] || !rs[1]) return;
      const [y0, y1] = rs.map((r) => r!.offsetTop + 12).sort((x, y) => x - y);
      el.style.setProperty('--y', `${y0}px`);
      el.style.setProperty('--h', `${y1 - y0}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ol);
    return () => ro.disconnect();
  }, [syncKey, order, lit]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="panel timeline-panel">
      <h2>{t('時間線')}</h2>
      {first && intro && (
        <div className="lines desk-teach">
          <Speech line={intro} wrap />
        </div>
      )}
      {rows.length === 0 ? (
        <p className="muted">{t('目前沒有帶時間的卡片。')}</p>
      ) : (
        <ol className="timeline" ref={list}>
          {rows.map((c) => {
            const gap = gaps.get(c.id);
            return (
              <li
                key={c.id}
                data-id={c.id}
                className={
                  [gap && 'has-gap', lit && sync?.cards.includes(c.id) && 'sync']
                    .filter(Boolean)
                    .join(' ') || undefined
                }
              >
                {gap && (
                  <span
                    className="gap-mark enter"
                    role="note"
                    aria-label={t('間距 {n} 分鐘：{detail}', { n: gap.min, detail: gap.detail })}
                  >
                    <b>{t('{n} 分鐘', { n: gap.min })}</b>
                    <span>{gap.detail}</span>
                  </span>
                )}
                <Row card={c} />
              </li>
            );
          })}
          {lit && sync && <span className="sync-link" ref={link} aria-hidden />}
        </ol>
      )}
    </section>
  );
}

function Row({ card }: { card: TimelineCard }) {
  const t = useT();
  const scope = useScope();
  return (
    <>
      <time>{stamp(card, scope)}</time>
      <div>
        <strong>{t(card.name, scope)}</strong>
        <p>{t(card.text, scope)}</p>
      </div>
    </>
  );
}

/** 庭上、談判時從證據抽屜翻出來對照的時間線，沒有記號。 */
export function TimelineView({ cards }: { cards: TimelineCard[] }) {
  const t = useT();
  const rows = byTime(cards.filter((c) => c.time));
  if (rows.length === 0) return <p className="muted">{t('目前沒有帶時間的卡片。')}</p>;
  return (
    <ol className="timeline">
      {rows.map((c) => (
        <li key={c.id}>
          <Row card={c} />
        </li>
      ))}
    </ol>
  );
}
