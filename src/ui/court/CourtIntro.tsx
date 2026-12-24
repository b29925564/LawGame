import type { Line } from '../../engine/episode/schema';
import { useEpisode } from '../../engine/game';
import { PlateLines } from '../ReportPlate';
import { OnPlate } from '../scenePlate';
import { ID } from '../jury/cast';
import { CourtPlate } from './CourtPlate';
import { courtSlot } from './courtSlot';

/**
 * 開庭前那幾句（遴選、開場陳述、傳喚證人）：鏡頭鋪滿、逐句播，說話的人在畫面裡（設計師 steam-1080p/rest/spec.md）。
 * 法官的話切到法官席；其餘（海爾、羅根、旁白、盧卡斯）在辯方席，沒有立牌的人是鏡頭外的聲音。
 * 辯方席上坐的是盧卡斯和伊森，所以只有第 1 集用；其他集照舊一頁列完。
 */
export function useCourtIntro(scene: string) {
  const ep1 = useEpisode((s) => s.progress.episode === 'ep1');
  return ep1 && courtSlot(scene) !== undefined;
}

const CAMS = ['defense', 'bench'] as const;
const STAND = ['witness'] as const;
const NONE = { scrim: false };

export function CourtIntro({
  scene,
  text,
  lines,
  done,
  onDone,
  witness,
}: {
  scene: string;
  text: string;
  lines: readonly Line[];
  done: string;
  onDone: () => void;
  /** 證人席上的人：給了就整段留在證人席（對方反問辯方證人）。 */
  witness?: string;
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
            cam={witness ? 'witness' : l?.who && ID[l.who] === 'augustus' ? 'bench' : 'defense'}
            slot={courtSlot(scene) ?? ''}
            witness={witness ?? ''}
            cams={witness ? STAND : CAMS}
          />
        )}
      />
    </OnPlate.Provider>
  );
}
