import type { Page } from '@playwright/test';

/**
 * 兩頁規則（art/print-style/rules/）裡可以自動檢查的四條，看得到的東西都量，違規的列出來：
 * - 整個介面沒有黃（取代「一格一黃」）；
 * - 單獨的黑條裡一定有字；
 * - 不能按的按鈕要寫原因（按鈕上的第二行，或用 aria-describedby 指到旁邊那句；按鈕上的字本身就是原因時標 data-why）；
 * - 畫面上沒有鎖頭（玩家會以為是不能按）。
 * 瀏覽器測試（print-rules.spec.ts）和全站掃描（sweep/bible.ts）用同一份。
 */
export function printRules(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // 黃＝色相 35–60°、夠飽和；紙色 #ece2cf 飽和度低，不算。
    const yellow = (c: string | null) => {
      if (!c || !/^rgb/.test(c)) return false;
      const [r, g, b, al = 1] = (c.match(/[\d.]+/g) ?? []).map(Number);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (al < 0.05 || max < 120 || max !== r || (max - min) / max < 0.4) return false;
      const hue = (60 * (g - b)) / (max - min);
      return hue >= 35 && hue <= 60;
    };
    const anyYellow = (s: string) => (s.match(/rgba?\([^)]*\)/g) ?? []).some(yellow);
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''}「${(e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 16)}」`;
    const out: string[] = [];
    for (const e of document.querySelectorAll('body *')) {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const s = getComputedStyle(e);
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      const inks = [e, '::before', '::after'].flatMap((x) => {
        const p = typeof x === 'string' ? getComputedStyle(e, x) : s;
        if (typeof x === 'string' && (p.content === 'none' || p.display === 'none')) return [];
        const text = typeof x === 'string' ? p.content !== '""' : own;
        return [
          p.backgroundColor,
          text ? p.color : '',
          ...['top', 'right', 'bottom', 'left'].map((d) =>
            parseFloat(p.getPropertyValue(`border-${d}-width`)) > 0
              ? p.getPropertyValue(`border-${d}-color`)
              : '',
          ),
          p.outlineStyle !== 'none' ? p.outlineColor : '',
          p.boxShadow,
          p.backgroundImage,
        ];
      });
      if (e instanceof SVGGeometryElement) inks.push(s.fill, s.stroke);
      if (inks.some(anyYellow)) out.push(`黃 ${name(e)}`);
      if (e.matches('.redact, .cork-redact, .photolog-redact') && !e.textContent?.trim())
        out.push(`空的黑條 ${name(e)}`);
      if (e instanceof HTMLButtonElement && e.disabled) {
        const said = (e.getAttribute('aria-describedby') ?? '')
          .split(' ')
          .some((id) => id && document.getElementById(id)?.textContent?.trim());
        if (
          !said &&
          !e.matches('[data-why]') &&
          !e.querySelector('.commit-note')?.textContent?.trim()
        )
          out.push(`不能按卻沒寫原因 ${name(e)}`);
      }
      if ((own && /[🔒🔐🔓]/u.test(e.textContent ?? '')) || e.matches('svg[class*="lock"]'))
        out.push(`鎖頭 ${name(e)}`);
    }
    return [...new Set(out)];
  });
}
