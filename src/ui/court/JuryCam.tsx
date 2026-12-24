import { useMemo } from 'react';
import { useEpisode } from '../../engine/game';
import { lookOf } from '../jury/JuryBox';
import { useQuery } from '../useQuery';
import { CourtCamera } from './CourtCamera';

/**
 * 陪審席鏡頭 B（court-cams-system §2：遴選、開場陳述）：桌機鋪滿整個畫面，手機放在 Shell 的 plate（最上面的 16:9）。陪審員照入座順序坐進 juror0–11（前排 0–5、後排 6–11）；還沒選出人就是空的陪審席。
 */
export function JuryCam({
  scene,
  seated,
  full,
}: {
  scene: string;
  seated: readonly string[];
  /** 桌機鋪滿整個畫面（放在 StageShell 裡），不是鏡頭條。 */
  full?: boolean;
}) {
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
      mode={full ? 'full' : narrow ? 'insert' : 'strip'}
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
