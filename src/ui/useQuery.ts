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
/** 橫向手機：法庭是左鏡頭右操作，鏡頭不鋪直式。 */
export const useFlat = () => useQuery('(orientation: landscape) and (max-height: 500px)');
