import type { ReactNode } from 'react';
import type { Line } from '../../engine/episode/schema';
import { useEpisode } from '../../engine/game';
import { PlateLines } from '../ReportPlate';
import { OnPlate } from '../scenePlate';
import { ID } from '../jury/cast';
import { CourtPlate } from './CourtPlate';
import { courtSlot } from './courtSlot';

/**
 * 開庭前那幾句（遴選、開場陳述、傳喚證人）：鏡頭鋪滿、逐句播，說話的人在畫面裡（設計師 steam-1080p/rest/spec.md）。
 * 法官的話切到法官席；其餘在辯方席；來交代事情的海爾、羅根坐第三張椅子（#734）。
 * 辯方席上坐的是盧卡斯和伊森，所以只有第 1 集用；其他集照舊一頁列完。
 */
export function useCourtIntro(scene: string) {
  const loaded = useEpisode((s) => !!s.progress.episode);
  return loaded && courtSlot(scene) !== undefined;
}

const CAMS = ['defense', 'bench'] as const;
const BENCH = ['bench'] as const;
const STAND = ['witness'] as const;
const COUNSEL = new Set(['marcus', 'logan']);
const NONE = { scrim: false };

export function CourtIntro({
  scene,
  text,
  lines,
  done,
  onDone,
  witness,
  room,
}: {
  scene: string;
  text: string;
  lines: readonly Line[];
  done: string;
  onDone: () => void;
  /** 證人席上的人：給了就整段留在證人席（對方反問辯方證人）。 */
  witness?: string;
  /** 不是法官說話時的畫面：給了就用它，不切辯方席（結辯的寬鏡）。 */
  room?: ReactNode;
}) {
  // 辯方席上坐的是盧卡斯和伊森：只有第 1 集切得過去，其他集整段在法官席。
  const ep1 = useEpisode((s) => s.progress.episode === 'ep1');
  const table = (who?: string) => ep1 && !(who && ID[who] === 'augustus');
  // 整段都坐著，不在他開口那一句才冒出來；一段開場只有一個人來。
  const beside = lines.find((l) => l.who && COUNSEL.has(ID[l.who] ?? ''))?.who;
  return (
    <OnPlate.Provider value={NONE}>
      <PlateLines
        id={scene}
        text={text}
        lines={lines}
        done={done}
        onDone={onDone}
        behind={(l) =>
          room && table(l?.who) ? (
            room
          ) : (
            <CourtPlate
              cam={witness ? 'witness' : table(l?.who) ? 'defense' : 'bench'}
              slot={courtSlot(scene) ?? ''}
              witness={witness ?? ''}
              beside={beside}
              cams={witness ? STAND : ep1 ? CAMS : BENCH}
            />
          )
        }
      />
    </OnPlate.Provider>
  );
}
