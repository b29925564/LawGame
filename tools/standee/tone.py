"""站立人像身上的明暗（Issue 592）：把場景的光打在人身上的亮度（people592.py 算、mix592.py 加總）換成人身上的顏色，給 render.py 當剪影的內部。
  python3 tools/standee/tone.py 組 亮度.npy [最亮的 L*：白天 10、室內 7、夜景 5] [人,…]
輸出 cfg 裡 tone 寫的檔（算圖解析度）。人維持剪影：布料底色就是 #07090c，只有受光側最亮的兩成和領口、下襬的稜線加中性灰，
布料平均不超過 L* 4；頭髮和皮膚一律是底色。輪廓外側用最近的身體顏色補滿，邊緣才不會帶到別的顏色。"""
import json, os, sys
import cv2
import numpy as np
from standee import SS, fig_mask, srgb2lin, lin2srgb, hex2rgb

HERE = os.path.dirname(os.path.abspath(__file__))


def main(sid, src, top=10.0, who=''):
    cfg = json.load(open(os.path.join(HERE, f'cfg-{sid}.json'))); P = [p for p in cfg['people'] if 'tone' in p and (not who or p['name'] in who.split(','))]; W, H = cfg['frames_res']
    M = []
    for p in P:
        k, x0, y0, *_ = fig_mask(p['fig'], p['feet_px'], p['crown_px'], p['h'], (W, H)); k = k.reshape(k.shape[0] // SS, SS, -1, SS).mean((1, 3)); m = np.zeros((H, W), np.float32)
        ya, yb, xa, xb = max(0, y0), min(H, y0 + k.shape[0]), max(0, x0), min(W, x0 + k.shape[1]); m[ya:yb, xa:xb] = k[ya - y0:yb - y0, xa - x0:xb - x0]; M.append(m)
    body = srgb2lin(hex2rgb(cfg['people'][0]['body'])); yb = float(body @ [.2126, .7152, .0722]); Lb, cap = 903.3 * yb, float(top); out = np.empty((H, W, 3), np.uint8); out[:] = (np.array(hex2rgb(cfg['people'][0]['body'])) * 255 + .5).astype(np.uint8)
    y = cv2.GaussianBlur(np.load(src).astype(np.float32), (0, 0), 1.0); rep = []
    for p, m in zip(P, M):
        s = cv2.erode((m > .99).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0; cloth = s & (y > np.percentile(y[s], 97) * .004)   # 皮膚和頭髮在算圖時是全黑
        lo, hi = np.percentile(y[cloth], [82, 99.3]); lit = np.clip((y - lo) / max(hi - lo, 1e-9), 0, 1) ** .8                      # 只有最亮的兩成：受光側的肩線、袖子外側、褲管前緣
        soft = cv2.GaussianBlur(y, (0, 0), 3.5); edge = np.clip((y - soft) / np.maximum(soft, hi * .02) - .10, 0, .5) * 2 * np.clip(y / lo - .35, 0, 1)   # 領口、翻領、下襬、口袋的稜線
        L = Lb + (cap - Lb) * np.clip(lit + .38 * edge, 0, 1) * cloth
        L = Lb + (L - Lb) * min(1, (4 - Lb) / max(L[cloth].mean() - Lb, 1e-6))                                                       # 布料平均不超過 L* 4
        Y = np.where(L > 8, ((L + 16) / 116) ** 3, L / 903.3); c = body + (Y - yb)[..., None] * np.array([1.01, .99, 1.03])          # 加上去的光是中性灰
        q = (lin2srgb(c) * 255 + .5).astype(np.uint8); lab = cv2.distanceTransformWithLabels(1 - s.astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)[1]; ys, xs = np.nonzero(s); idx = np.zeros(lab.max() + 1, int); idx[lab[ys, xs]] = np.arange(len(ys)); k = idx[lab]
        near = cv2.dilate((m > 0).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0; out[near] = q[ys[k], xs[k]][near]; rep.append((p['name'], round(float(L[cloth].mean()), 2), round(float(np.percentile(L[cloth], 99.5)), 1), round(float((L[cloth] > Lb + 1).mean()), 2)))
    os.makedirs(os.path.join(HERE, 'tone'), exist_ok=True); cv2.imwrite(os.path.join(HERE, P[0]['tone']), out[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 9]); print(sid, '上限', top, '（人, 布料平均 L*, 最亮, 受光比例）', *rep)


if __name__ == '__main__':
    main(*sys.argv[1:3], float((sys.argv[3:4] or [10])[0]), *sys.argv[4:5])
