import { type ReactNode } from 'react';
import type { Line } from '../engine/episode/schema';
import { useT } from '../i18n';
import { LUCAS, lucas, lucasFace } from './cast';
import { useScope } from './lang';
import { CourtFace, useInCourt } from './jury/CourtFace';
import { MarkLine } from './Marks';
import { prose } from './prose';
import { VoLine } from './VoiceOver';

/**
 * 角色頭像，4:5。盧卡斯用正式立繪（cast.ts）；其他人不論在法庭、桌上、會見、談判都是同一張剪影卡（jury/CourtFace，
 * J1、受光 85）。檔案照模板 B（米色紙片＋一個字）退役（設計師 #446，11-27）。
 * 對不到外型的說話者（旁白、語音、法院系統、App、電話那頭）不畫頭像，也不留空框：名字和台詞直接靠左（cast.ts NO_FACE）。
 */
export function Portrait({
  who,
  mood = '平',
  decorative,
}: {
  who: string;
  mood?: Line['mood'];
  /** 旁邊已經寫了名字（台詞）：頭像不再念一次（無障礙審查第 6 條）。 */
  decorative?: boolean;
}) {
  const t = useT();
  if (who !== LUCAS) return <CourtFace who={who} label={decorative ? undefined : t(who)} />;
  const a11y = decorative
    ? ({ 'aria-hidden': true } as const)
    : ({ role: 'img', 'aria-label': t(who) } as const);
  const src = lucas(mood, 144);
  return (
    <span className="portrait art face-crop" style={lucasFace(mood)} {...a11y}>
      <img
        src={src}
        srcSet={`${src} 144w, ${lucas(mood, 512)} 512w`}
        sizes="(min-width: 768px) 108px, 84px"
        alt=""
        decoding="async"
      />
    </span>
  );
}

/** 一行台詞。盧卡斯沒說出口的話不進對白框：記號交給 Marks，畫外字幕交給 VoiceOver。 */
export function Speech({
  line: raw,
  body,
  wrap = false,
}: {
  line: Line;
  body?: ReactNode;
  /** 中文詞不斷開、末行不留一兩個字（prose.tsx）。法庭裡（CourtCast）一律開；調解、理論、開場由呼叫的人開。 */
  wrap?: boolean;
}) {
  const t = useT();
  const scope = useScope();
  const inCourt = useInCourt();
  // 英文模式查表；說話者的 who 留著中文給立繪配色用，畫面上顯示譯名。
  const line = { ...raw, text: t(raw.text, scope) };
  // 記號不是說出口的話，不進對白框（設計稿 inner-voice）。
  if (line.mark) return <MarkLine line={line} />;
  if (line.voice === 'off') return <VoLine line={line} wrap={wrap} />;
  // 還沒改寫的舊心聲：不再掛「（心裡）」，先當成畫外字幕的筆錄行。
  if (line.thought)
    return (
      <p className="vo-log">
        <span className="vo-mark" aria-hidden />
        <span>{line.text}</span>
      </p>
    );
  // 法庭裡的對白：中文詞不斷開、末行不留一兩個字（prose.tsx；設計師 #225 第三輪）。
  const text = body ?? (wrap || inCourt ? prose(line.text) : line.text);
  if (line.who === '旁白') return <p className="narration">{text}</p>;
  return (
    <p className="speech" data-self={line.who === '盧卡斯' ? '' : undefined}>
      <Portrait who={line.who} mood={line.mood} decorative />
      <span>
        <span className="who">{t(line.who)}</span>
        {text}
      </span>
    </p>
  );
}
