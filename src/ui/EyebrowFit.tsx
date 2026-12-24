import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** 手機場景頁的標頭：疊在畫面上，永遠一行；整句放不下就只留短名（Issue #733 規格第 2 條），不縮字。 */
export function EyebrowFit({
  text,
  short,
  children,
}: {
  text: string;
  short: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const probe = document.createElement('span');
      probe.textContent = text;
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
      el.append(probe);
      const cs = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setCut(probe.getBoundingClientRect().width > room);
      probe.remove();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [text]);
  return (
    <p className="eyebrow" ref={ref}>
      <span>{cut ? short : children}</span>
    </p>
  );
}
