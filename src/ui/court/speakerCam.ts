import { ID } from '../jury/cast';

export type CourtCam = 'witness' | 'bench' | 'defense' | 'prosecution' | 'gallery' | 'jury';

/** 照說話的人會切到的機位。 */
export const SPEAKER_CAMS: readonly CourtCam[] = ['witness', 'bench', 'defense', 'prosecution'];

/**
 * 法庭機位的場（第 1 集預審）：一句話用哪個機位（court-cams-system.md §2，設計師 #3 12-10 裁定）。
 * - 法官 → 法官席 C；證人 → 證人席 A；檢察官 → 檢方席反打。
 * - 盧卡斯問證人的話和交互詰問同一套：證人席 A（盧卡斯在鏡頭外）。
 * - 跟伊森商量的話、旁白、玩家的抉擇 → 辯方席 D。
 * 只有劇本寫了 cam 才會切到：陪審席（沒坐人）、旁聽席（檢方席同一個機位，拍站起來的人，沒有檢察官）。
 * 劇本那一句寫了 cam 就照它（例如盧卡斯回檢察官的話留在檢方席）。
 */
export function speakerCam(who: string | undefined, witness: string, cam?: CourtCam): CourtCam {
  if (cam) return cam;
  if (!who) return 'defense';
  const id = ID[who];
  if (id === 'augustus') return 'bench';
  if (who === witness || (id && id === ID[witness])) return 'witness';
  if (id === 'catherine') return 'prosecution';
  if (id === 'ethan' || who === '旁白') return 'defense';
  return 'witness';
}
