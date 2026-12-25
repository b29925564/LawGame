"""場景立牌的皮膚、頭髮（和鬍子）、襯衫領、外套領在算圖上的輪廓 → tools/standee/parts3d.json，tools/print 印立牌時分塊印：
頭髮整塊墨色，衣服比皮膚暗一階，領口看得清楚（設計師 #4）。座標是 cfg 的算圖像素（2304×1440）；head 是頭高。
改了 scenes.py、dress.py 或 cards.json 的人就重跑：
  python3 tools/standee/human/parts.py"""
import multiprocessing
import dress
from scenes import *


def parts(job):
    sid, who = job; g = SC[sid][who](); c = CAM[sid]; v, f = g.b.posed(); q = c(v); w, h = RES; hd = q[:len(g.b.v)][g.b.wsum('head') > .5][:, 1]; tall = float(np.ptp(hd))
    im = dress.paint(g.b, getattr(g.b, 'who', {}), dress.wear(sid, who, g.b), np.c_[q[:, :2] * SS, q[:, 2]], f, (h * SS, w * SS), 3 if tall > 110 else 2); o = render(g, c); hide = np.zeros(im.shape, bool)
    for k in ('paper', 'front'):
        if k in o: hide |= o[k] > 128
    out = {'head': round(tall, 1)}
    M = dress.clean(im)
    for m in M.values(): m[hide] = 0
    if 'paper' in o:   # the letter or envelope in the hand is paper, its flap and folds are lines
        M['white'] = np.maximum(M['white'], np.where(o['front'] > 128, 0, o['paper'])); M['skin'] = np.maximum(M['skin'], o['front'])
        if 'fold' in o: M['deep'] = np.maximum(M['deep'], cv2.dilate(np.where(o['front'] > 128, 0, o['fold']), np.ones((5, 5)))); M['white'] = np.minimum(M['white'], 255 - M['deep'])
    for k, m in M.items():
        s = max(1., (.016 if k == 'hair' else .008) * tall * SS)
        out[k] = [np.round(P, 1).tolist() for P in polys(cv2.GaussianBlur(m, (0, 0), s), .3 if k in ('skin', 'hair', 'ink', 'blue') else max(.3, .014 * tall), 12)]
    return out


def main():
    J = [(s, n) for s in SC for n in SC[s]]
    with multiprocessing.Pool() as pool: H = pool.map(parts, J, 2)
    json.dump({f'{s}-{n}': q for (s, n), q in zip(J, H)}, open(REPO + 'tools/standee/parts3d.json', 'w'), separators=(',', ':'))


if __name__ == '__main__': main()
