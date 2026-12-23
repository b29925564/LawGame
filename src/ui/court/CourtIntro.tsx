import type { Line } from '../../engine/episode/schema';
import { useEpisode } from '../../engine/game';
import { PlateLines } from '../ReportPlate';
import { OnPlate } from '../scenePlate';
import { useNarrow } from '../useQuery';
import { ID } from '../jury/cast';
import { CourtPlate } from './CourtPlate';
import { courtSlot } from './courtSlot';

/**
 * 桌機開庭前那幾句（遴選、開場陳述、傳喚證人）：鏡頭鋪滿、逐句播，說話的人在畫面裡（設計師 steam-1080p/rest/spec.md）。
 * 法官的話切到法官席；其餘（海爾、羅根、旁白、盧卡斯）在辯方席，沒有立牌的人是鏡頭外的聲音。
 * 辯方席上坐的是盧卡斯和伊森，所以只有第 1 集用；其他集、手機照舊。
 */
export function useCourtIntro(scene: string) {
  const narrow = useNarrow();
  const ep1 = useEpisode((s) => s.progress.episode === 'ep1');
  return !narrow && ep1 && courtSlot(scene) !== undefined;
}

const CAMS = ['defense', 'bench'] as const;
const NONE = { scrim: false };

export function CourtIntro({
  scene,
  text,
  lines,
  done,
  onDone,
}: {
  scene: string;
  text: string;
  lines: readonly Line[];
  done: string;
  onDone: () => void;
}) {
  return (
    <OnPlate.Provider value={NONE}>
      <PlateLines
        id={scene}
        text={text}
        lines={lines}
        done={done}
        onDone={onDone}
        behind={(l) => (
          <CourtPlate
            cam={l?.who && ID[l.who] === 'augustus' ? 'bench' : 'defense'}
            slot={courtSlot(scene) ?? ''}
            witness=""
            cams={CAMS}
          />
        )}
      />
    </OnPlate.Provider>
  );
}
