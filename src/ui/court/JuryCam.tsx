import { useMemo } from 'react';
import { useEpisode } from '../../engine/game';
import { lookOf } from '../jury/JuryBox';
import { useQuery } from '../useQuery';
import { CourtCamera } from './CourtCamera';
import { CourtPlate, useView } from './CourtPlate';
import { courtSlot } from './courtSlot';
import { aboveFloor } from './juryFloor';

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
  const jurors = useLooks(seated);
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

/** 盧卡斯對著陪審團說話、整頁都是陪審席：手機直拿只有一張借據的開場陳述，和沒有案件理論時那一句（字幕模式）。 */
export function JuryPlate({
  scene,
  seated,
  floor,
}: {
  scene: string;
  seated: readonly string[];
  /** 陪審員的頭要在這條線（px）上面。 */
  floor?: number;
}) {
  const view = useView();
  return (
    <CourtPlate
      cam="jury"
      cams={JURY_ONLY}
      slot={courtSlot(scene) ?? ''}
      witness=""
      jurors={useLooks(seated)}
      place={floor ? aboveFloor(floor, view) : undefined}
    />
  );
}

function useLooks(seated: readonly string[]) {
  const episode = useEpisode((s) => s.progress.episode);
  const key = seated.join(',');
  return useMemo(
    () => seated.map((id) => lookOf(episode, id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [episode, key],
  );
}

const JURY_ONLY = ['jury'] as const;
