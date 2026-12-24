import { useEffect, useRef, type ComponentProps, type MouseEvent } from 'react';

/** 手指點同一個地方，兩下之間最多差這麼多。 */
const SAME = 24;
const WAIT_MS = 1200;

let last: { x: number; y: number } | null = null;
if (typeof window !== 'undefined')
  window.addEventListener(
    'click',
    (e) => {
      if (e.detail) last = { x: e.clientX, y: e.clientY };
    },
    true,
  );

/**
 * 一組選項。它常常出現在剛按過的「繼續」底下：剛換上來的 1.2 秒內，手沒動的那一下不算，
 * 連點往下讀的人才不會替角色做了決定（Issue 769）。移開手指或游標、用鍵盤，都不擋。
 */
export function PickGroup(props: ComponentProps<'div'>) {
  const shown = useRef(Infinity);
  const before = useRef<typeof last>(null);
  useEffect(() => {
    shown.current = performance.now();
    before.current = last;
  }, []);
  const guard = (e: MouseEvent) => {
    const was = before.current;
    if (!e.detail || !was || performance.now() - shown.current > WAIT_MS) return;
    if (Math.hypot(e.clientX - was.x, e.clientY - was.y) > SAME) return;
    e.preventDefault();
    e.stopPropagation();
  };
  return <div role="group" {...props} onClickCapture={guard} />;
}
