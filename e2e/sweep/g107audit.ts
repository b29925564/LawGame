/// <reference lib="dom" />
/** 頁面裡執行：橫捲、按鈕按不按得到（捲到畫面中再查）、整頁是不是深色、字有沒有被切。 */
export const audit = () => {
  const out: string[] = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('橫捲');
  if (getComputedStyle(document.documentElement).colorScheme !== 'dark') out.push('不是深色');
  const boxes = [...document.querySelectorAll<HTMLElement>('body *')]
    .filter((e) => e.scrollTop > 0)
    .map((e) => [e, e.scrollTop] as const);
  const y0 = scrollY;
  for (const b of document.querySelectorAll<HTMLElement>('button, [role=radio]')) {
    const c = getComputedStyle(b);
    if (
      (b as HTMLButtonElement).disabled ||
      b.closest('[inert]') ||
      c.visibility === 'hidden' ||
      !b.offsetWidth ||
      c.pointerEvents === 'none'
    )
      continue;
    b.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = b.getBoundingClientRect();
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const nm = b.innerText.trim().replace(/\s+/g, ' ').slice(0, 14) || b.className;
    if (!t || (!b.contains(t) && !t.contains(b)))
      out.push(
        `按不到「${nm}」${t ? `←${t.tagName}.${String(t.className).slice(0, 24)}` : '（在畫面外）'}`,
      );
    if (b.scrollWidth > b.clientWidth + 2 && c.overflowX === 'hidden') out.push(`字被切「${nm}」`);
  }
  scrollTo(0, y0);
  for (const [e, y] of boxes) e.scrollTop = y;
  return out.slice(0, 6);
};
