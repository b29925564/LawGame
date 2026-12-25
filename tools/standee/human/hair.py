"""場景立牌的頭髮（和鬍子）在算圖上的輪廓 → tools/standee/hair3d.json，tools/print 印立牌時把這一塊印成整塊墨色，頭才不會像戴頭套。
座標是 cfg 的算圖像素（2304×1440）。改了 scenes.py 的人就重跑：
  python3 tools/standee/human/hair.py"""
import multiprocessing
import cards
from scenes import *


def hair(job):
    sid, who = job; g = SC[sid][who](); c = CAM[sid]; v, f = g.b.posed(); q = c(v); w, h = RES
    im = cards.paint(np.round(q[:, :2] * SS * 16).astype(np.int32), q[:, 2], f, cards.labels(g.b, getattr(g.b, 'who', {}), len(v)), (h * SS, w * SS)); m = cards.tidy(im); o = render(g, c)
    for k in ('paper', 'front'):
        if k in o: m &= o[k] < 128
    s = max(1., .012 * (np.ptp(np.flatnonzero(m.any(1))) if m.any() else 1)); return [np.round(P, 1).tolist() for P in polys(cv2.GaussianBlur(m.astype(np.uint8) * 255, (0, 0), s), .3)]


def main():
    J = [(s, n) for s in SC for n in SC[s]]
    with multiprocessing.Pool() as pool: H = pool.map(hair, J, 2)
    json.dump({f'{s}-{n}': q for (s, n), q in zip(J, H)}, open(REPO + 'tools/standee/hair3d.json', 'w'), separators=(',', ':'))


if __name__ == '__main__': main()
