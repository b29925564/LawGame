import { useEffect, useLayoutEffect, useState } from 'react';
import type { JurorLook, Pose } from '../jury/silhouette';
import {
  CourtCamera,
  camManifest,
  fullCrop,
  type Crop,
  type Shot,
  type WitnessState,
} from './CourtCamera';
import { tokensFrom } from './beat';
import { SPEAKER_CAMS, type CourtCam } from './speakerCam';

const PHONE = '(max-width: 767px)';

export function useView() {
  const read = () => ({
    w: globalThis.innerWidth || 1440,
    h: globalThis.innerHeight || 900,
    phone: globalThis.matchMedia?.(PHONE).matches ?? false,
  });
  const [v, setV] = useState(read);
  useEffect(() => {
    const on = () => setV(read());
    globalThis.addEventListener?.('resize', on);
    return () => globalThis.removeEventListener?.('resize', on);
  }, []);
  return v;
}

/**
 * 這個機位在這個畫面上的裁切框（16:9 原圖的比例）。
 * 桌機：整頁的背景，裁成畫面的長寬比（cover），左右以機位裡的人為中心、眼線在上三分之一。
 * 手機：直式鋪滿，和手機法庭同一套裁法（Issue #593、#694）；橫著拿的小手機照桌機。
 */
export function plateCrop(cam: CourtCam, view: { w: number; h: number; phone: boolean }): Crop {
  const m = camManifest(cam);
  const a = view.w / Math.max(1, view.h);
  if (view.phone && a < 1) return fullCrop(cam, a, true) ?? [0, 0, 1, 1];
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  if (a >= 16 / 9) {
    const h = 16 / 9 / a;
    return [0, clamp((m?.eye ?? 0.4) - h / 3, 0, 1 - h), 1, h];
  }
  const w = (9 * a) / 16;
  const sds = m?.standees ? Object.values(m.standees) : m?.standee ? [m.standee] : [];
  const l = Math.min(...sds.map((s) => s.x));
  const r = Math.max(...sds.map((s) => s.x + s.w));
  const cx = sds.length ? (l + r) / 2 : 0.5;
  return [clamp(cx - w / 2, 0, 1 - w), 0, w, 1];
}

/**
 * 法庭機位的對話場（第 1 集預審）：鏡頭是整頁的背景，每句照說話的人硬切機位，中間一刀黑
 * （--dur-cut-black；減少動態一樣切，設計師 #3 裁定）。字幕和其他有底圖的對話場同一套（Dialogue 的字幕模式）。
 */
export function CourtPlate({
  cam,
  slot,
  witness,
  cams = SPEAKER_CAMS,
  state = 'default',
  patience = 5,
  jurors,
  poses,
  rachelUp = false,
  place,
}: {
  cam: CourtCam;
  slot: string;
  witness: string;
  /** 這一段會用到的機位（先解碼好）。 */
  cams?: readonly CourtCam[];
  state?: WitnessState;
  patience?: number;
  /** 陪審席機位裡坐的人。 */
  jurors?: readonly (JurorLook | undefined)[];
  poses?: readonly Pose[];
  /** 旁聽席：瑞秋也站起來了。 */
  rachelUp?: boolean;
  /** 不鋪滿整個視窗時：這張圖多高、上緣在哪裡（px）。 */
  place?: { height: number; top: number };
}) {
  const view = useView();
  const [shot, setShot] = useState<Shot>(cam);
  useLayoutEffect(() => {
    if (shot === cam) return;
    const cut = () => setShot('black');
    cut();
    const ms = tokensFrom(document.documentElement)('cut-black');
    const id = setTimeout(() => setShot(cam), ms);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam]);
  // 一刀黑的那一格就換成新機位的裁切（黑格蓋著，看不到舊機位跳位置）。
  const crop = plateCrop(
    shot === 'black' ? cam : shot,
    place ? { ...view, h: place.height } : view,
  );
  return (
    <div
      className="court-plate"
      data-cam={cam}
      data-rachel-up={rachelUp || undefined}
      style={place && { bottom: 'auto', ...place }}
    >
      <CourtCamera
        mode="strip"
        shot={shot}
        witness={witness}
        state={state}
        patience={patience}
        jurors={jurors}
        poses={poses}
        scene={`court:${slot}`}
        slot={slot}
        cams={cams}
        crop={crop}
      />
    </div>
  );
}
