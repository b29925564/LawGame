import { useEffect, useState } from 'react';

/** 視窗符不符合這個寬度條件（隨視窗變動）。 */
export function useQuery(q: string) {
  const [on, setOn] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const m = matchMedia(q);
    const fn = () => setOn(m.matches);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [q]);
  return on;
}

/** 手機與窄視窗（版面變一欄的寬度）。 */
export const useNarrow = () => useQuery('(max-width: 1023px)');
