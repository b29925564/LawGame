import { useMemo } from 'react';
import { useEpisode } from '../../engine/game';
import { lookOf } from '../jury/JuryBox';
import { useQuery } from '../useQuery';
import { CourtCamera } from './CourtCamera';

/**
 * 陪審席鏡頭 B（court-cams-system §2：遴選、開場陳述）：桌機眉標下的 2.39:1 鏡頭條，手機頂部常駐的 16:9，
 * 和辯方傳證人（#544）同一套。陪審員照入座順序坐進 juror0–11（前排 0–5、後排 6–11）；還沒選出人就是空的陪審席。
 */
export function JuryCam({ scene, seated }: { scene: string; seated: readonly string[] }) {
  const narrow = useQuery('(max-width: 1023px)');
  const episode = useEpisode((s) => s.progress.episode);
  const key = seated.join(',');
  const jurors = useMemo(
    () => seated.map((id) => lookOf(episode, id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [episode, key],
  );
  return (
    <CourtCamera
      mode={narrow ? 'insert' : 'strip'}
      open
      shot="jury"
      witness=""
      state="default"
      patience={5}
      scene={scene}
      cams={JURY_ONLY}
      jurors={jurors}
    />
  );
}

const JURY_ONLY = ['jury'] as const;
