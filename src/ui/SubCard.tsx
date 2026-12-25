import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Line } from '../engine/episode/schema';
import { useSettings } from '../engine/settings';
import { useT } from '../i18n';
import { useScope } from './lang';
import { prose } from './prose';
import { measureOf } from './court/subtitleMeasure';
import { subCards, type Sub } from './subCards';

/** 字幕框裡放得下的字數：量卡片實際的內寬與字型（桌機 20px、手機 17px 由樣式決定，這裡不另存一份）。 */
interface Fit {
  em: number;
  /** 框實際放得下幾個全形字（未扣餘裕）：中文的切分器允許一行多 1 字，不能超過這個數。 */
  room: number;
  emRaw: number;
  font: string;
}

/**
 * 底圖上的字幕（art bible 10.1）：下三分之一、最多兩行、一張卡一句，說話者的名字在上（亮字，不用黃）；旁白不掛名字。
 * 一句放不下兩行時拆成幾張，「繼續」先翻完這一句的卡，才往下一句（step 回傳 true 代表只翻了一張）。
 * line 換了（token 變了）從第一張重來；atEnd（正在選擇）停在最後一張。
 */
export function useSubs(
  line: Line | null,
  token: number,
  active: boolean,
  atEnd = false,
  merge = true,
) {
  const t = useT();
  const scope = useScope();
  const voScale = useSettings((s) => s.voScale);
  const voBox = useSettings((s) => s.voBox);
  const ref = useRef<HTMLParagraphElement>(null);
  const text = line ? t(line.text, scope) : '';
  // 對白裡連著兩個短句併一張；旁白、心聲、記號一句一張。宣判整段不併（merge = false，設計師）。
  const pair =
    merge && !!line && line.who !== '旁白' && !line.thought && !line.mark && line.voice !== 'off';
  const [fit, setFit] = useState<Fit | null>(null);
  const [at, setAt] = useState({ token, ix: 0 });
  // 字型載好之前量到的是備用字型的寬度；載好了重算（同一組字型字串，所以要另外給一個記號）。
  const [fonts, setFonts] = useState(0);
  useEffect(() => {
    const f = document.fonts;
    if (!f) return;
    const bump = () => setFonts((n) => n + 1);
    f.addEventListener('loadingdone', bump);
    return () => f.removeEventListener('loadingdone', bump);
  }, []);
  // 給會改卡寬的版面（useAvoidSubjects）在擺好位置之後叫：同一格裡重量一次。只靠 ResizeObserver 會晚一格，
  // 畫面先閃過照舊寬度分的那一張（#841）。
  const refit = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const tx = el.querySelector('.tx') ?? el;
      const cs = getComputedStyle(tx);
      const box = getComputedStyle(el);
      const px = parseFloat(cs.fontSize) || 17;
      const inner = el.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
      const next = {
        // 中文照每字 1em 估，留 5% 餘裕；英文用實際字型量（canvas 量到的和 DOM 一樣寬），只扣 0.08em（約 2px）的捨入。
        // 中文不設 8 字下限（第二道關卡 a26de2b 第 2 項：844×390 字幕 150% 框只放得下 7.8 字，硬算 8 字排成 3 行）。
        em: Math.min(
          Math.max(8, Math.floor((inner / px) * 0.95)),
          Math.max(4, Math.floor(inner / px)),
        ),
        room: Math.max(4, inner / px),
        emRaw: Math.max(8, Math.floor((inner / px) * 100 - 8) / 100),
        font: `${cs.fontWeight} ${px}px ${cs.fontFamily}`,
      };
      setFit((f) =>
        f &&
        f.em === next.em &&
        f.room === next.room &&
        f.emRaw === next.emRaw &&
        f.font === next.font
          ? f
          : next,
      );
    };
    measure();
    refit.current = measure;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      refit.current = () => {};
      ro.disconnect();
    };
  }, [active, voScale, text]);
  const cards = useMemo((): Sub[] => {
    if (!text) return [];
    if (!fit) return [{ text, from: 0, of: 1, marked: false }];
    const latin = !/\p{Script=Han}/u.test(text);
    return latin
      ? subCards(text, fit.emRaw, measureOf(fit.font), 2, undefined, pair)
      : subCards(text, fit.em, undefined, 2, fit.room, pair);
  }, [text, fit, fonts, pair]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = Math.max(1, cards.length);
  const ix = atEnd ? count - 1 : at.token === token ? Math.min(at.ix, count - 1) : 0;
  const card = cards[ix];
  const node: ReactNode =
    line && card ? (
      <p
        ref={ref}
        className={line.who === '旁白' ? 'sub-card narration' : 'sub-card'}
        data-subbox={voBox ? 'on' : undefined}
        data-of={card.of > 1 ? card.of : undefined}
        data-marked={card.marked ? '' : undefined}
        style={{ '--sub-scale': voScale } as React.CSSProperties}
        aria-live="polite"
      >
        {line.who !== '旁白' && <span className="who">{t(line.who)}</span>}
        <span className="tx">
          {card.lines
            ? card.lines.map((l) => (
                <span key={l} className="ln">
                  {prose(l)}
                </span>
              ))
            : prose(card.text)}
        </span>
      </p>
    ) : null;
  /** 還有下一張就翻過去（回傳 true）；這句的最後一張回傳 false，呼叫的人往下一句。 */
  const step = () => {
    if (ix >= count - 1) return false;
    setAt({ token, ix: ix + 1 });
    return true;
  };
  return { node, step, last: ix >= count - 1, ix, text: card?.text, refit };
}

/** 字幕模式的操作列：主要按鈕（繼續／選項）和「筆錄」抽屜鈕。 */
export function SubActions({
  action,
  rec,
  onRec,
}: {
  action: ReactNode;
  rec: boolean;
  onRec: () => void;
}) {
  const t = useT();
  return (
    <div className="sub-actions">
      {action}
      <button className="rec-toggle" aria-expanded={rec} onClick={onRec}>
        {rec ? t('收起筆錄') : t('筆錄')}
      </button>
    </div>
  );
}
