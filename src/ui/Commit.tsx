import { useId, type ComponentProps, type ReactNode } from 'react';
import { prose } from './prose';
import { useT } from '../i18n';

/** 按鈕第二行小字：為什麼現在不能按。 */
export const Why = ({ children }: { children: ReactNode }) => (
  <small className="commit-note">{children}</small>
);

/**
 * 定案鈕：按了不能反悔。第二行小字寫「選了就不能改」；還不能按的時候，同一行改寫原因（why）。
 * 不畫鎖頭：玩家會以為是不能按（art/print-style/rules/一頁規則.md）。小字是按鈕的說明，不是名字的一部分。
 */
export function CommitButton({
  why,
  className = '',
  children,
  ...rest
}: ComponentProps<'button'> & { why?: string | false }) {
  const t = useT();
  const id = useId();
  return (
    <button {...rest} className={`commit ${className}`.trim()} aria-describedby={id}>
      <span className="commit-main">{children}</span>
      <small id={id} className="commit-note" aria-hidden>
        {(rest.disabled && why) || t('選了就不能改')}
      </small>
    </button>
  );
}

/**
 * 定案列：不可逆的決定都用這一種（UX 決策代價規格三）。你選了什麼、代價，
 * 然後一顆定案鈕，文字寫動作本身。
 */
export function CommitBar({
  what,
  cost,
  action,
  onCommit,
  detail,
  keep,
}: {
  what: string;
  cost: string;
  action: string;
  onCommit: () => void;
  /** 代價的逐條清單（EffectLines），放在一句話代價底下。 */
  detail?: ReactNode;
  /** 反悔：不做這個決定。 */
  keep?: { label: string; onKeep: () => void };
}) {
  const t = useT();
  return (
    <div className="commit-bar" role="group" aria-label={t('定案')}>
      <p className="commit-what">
        <strong>{what}</strong>
      </p>
      <p className="commit-cost small">{prose(cost)}</p>
      {detail && <div className="commit-detail">{detail}</div>}
      <CommitButton onClick={onCommit}>{action}</CommitButton>
      {keep && (
        <button className="secondary keep" onClick={keep.onKeep}>
          {keep.label}
        </button>
      )}
    </div>
  );
}
