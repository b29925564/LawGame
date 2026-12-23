import { useEffect, useState } from 'react';
import { episodeLoaded, isEpisodeId, loadEpisode, onEpisodeLoaded } from '../content';
import { readSave, unreadable, type Slot } from '../engine/save';
import { useLang, useT } from '../i18n';
import { DocketMini, SaveBates } from './Dossier';

const when = (t: number, lang: string) =>
  new Date(t).toLocaleString(lang === 'en' ? 'en-US' : 'zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** 存檔格清單；讀檔與存檔共用。 */
export function SlotList({
  slots,
  verb,
  onPick,
}: {
  slots: readonly Slot[];
  verb: string;
  onPick: (slot: Slot) => void;
}) {
  const t = useT();
  const lang = useLang((s) => s.lang);
  // 存檔畫面只准一道黃（設計師 P2-6 r1）：選中的那一欄用 JS 記，滑鼠滑過不算；只有它的目前行上螢光，焦點框改用墨色。
  const [sel, setSel] = useState<Slot | null>(null);
  // 存檔欄的案卷登錄表要看劇本：用到的集數先載入，載好再畫一次（#388）。
  const [, redraw] = useState(0);
  useEffect(() => onEpisodeLoaded(() => redraw((n) => n + 1)), []);
  const files = slots.map((slot) => readSave(slot));
  const need = [...new Set(files.map((f) => f?.progress.episode))].filter(isEpisodeId).join(',');
  useEffect(() => {
    for (const id of need.split(',').filter(isEpisodeId)) loadEpisode(id).catch(() => undefined);
  }, [need]);
  return (
    <ul className="stack slots">
      {slots.map((slot, i) => {
        const f = files[i];
        const name = slot === 'auto' ? t('自動存檔') : t('存檔 {n}', { n: slot });
        return (
          <li key={slot}>
            <button
              className={sel === slot ? 'slot sel' : 'slot'}
              disabled={verb === '讀取' && !f}
              onFocus={(e) => {
                setSel(slot);
                // 鍵盤移到這一欄：整張卡連同墨色焦點框捲進看得見的範圍（scroll-margin 留給焦點框；設計師 P2-6 r3 第 4 條）。
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
              onClick={() => onPick(slot)}
              aria-label={lang === 'en' ? `${t(verb)} ${name}` : `${verb}${name}`}
            >
              <strong>{name}</strong>
              <span className="muted">
                {f ? (
                  <>
                    {t(f.label)}
                    {t('・')}
                    {/* 時間整組不斷開（「10:20 AM」的 AM 不單獨一行）。 */}
                    <span className="when">{when(f.savedAt, lang)}</span>
                  </>
                ) : unreadable(slot) ? (
                  // 有資料但讀不出來（壞掉、或是比這一版新的存檔）：不說「空」，免得玩家以為進度不見了（Issue #364）。
                  t('讀不出來')
                ) : (
                  t('空')
                )}
              </span>
              {/* Bates 區間在章節那一行下面，再下面是縮小的案卷登錄表（設計師 P2-6；設定集第 10 章）。 */}
              {f && episodeLoaded(f.progress.episode) && <SaveBates progress={f.progress} />}
              {f && episodeLoaded(f.progress.episode) && <DocketMini progress={f.progress} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
