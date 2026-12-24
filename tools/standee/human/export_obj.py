"""每場每個人的網格（公尺、z 向上、場景座標）→ OUT/<set>/<人名>.obj，給場景算影子、反射、遮擋用。
  python3 tools/standee/human/export_obj.py OUT [set …]
cameras.json 裡反推相機的場次，網格先擺在相機座標，再用同一個畫面上的地板點剛體對回場景座標。"""
import sys
from scenes import *

def shifted(c, sx, sy): c.pp = (RES[0] / 2 - sx * RES[0], RES[1] / 2 + sy * RES[0]); return c
WORLD = {   # cameras as the scene scripts set them
    'hale-office-1520': Cam((.25, -2.25, 1.55), (3.3, -.2, 1.25), 24, RES), 's1-a1': Cam((-3.25, 4.55, 1.55), (2.6, 1.7, 1.0), 24, RES),
    'meeting-b-1000': Cam((.05, 1, 1.25), (-.62, 3.51, 1), 20, RES), **{k: Cam((.45, .12, 1.58), (16, 0, 1.38), 28, RES) for k in ('corr-1900', 'corr-1900-hale', 'corr-1900-whitlock')},
    'holding-door': shifted(Cam((1.42, .35, 1.45), (.70, 8.0, 1.30), 28, RES), 0, -.035)}

def to_world(sid):
    if sid not in WORLD: return lambda v: v
    px = [(700, 1250), (1152, 1100), (1500, 1200), (1152, 1400)]; A = [floor(CAM[sid], p)[:2] for p in px]
    w = WORLD[sid]; pp = getattr(w, 'pp', (RES[0] / 2, RES[1] / 2)); B = [floor(w, (p[0] - pp[0] + RES[0] / 2, p[1] - pp[1] + RES[1] / 2))[:2] for p in px]
    T = rigid(A, B); print(sid, '剛體對位誤差 cm', (np.abs(np.array([T(a) for a in A]) - B).max() * 100).round(1)); return lambda v: np.c_[T(v[:, :2]), v[:, 2]]

def write(sid, who, out):
    fg = SC[sid][who](); v, f = fg.b.posed(); T = to_world(sid); v = T(v); os.makedirs(os.path.join(out, sid), exist_ok=True)
    with open(os.path.join(out, sid, who + '.obj'), 'w') as o:
        o.write('# CC0 body (MakeHuman / MPFB2), posed by tools/standee/human\no body\n'); o.writelines('v %.4f %.4f %.4f\n' % tuple(p) for p in v); h = fg.b.head_faces()
        for m, q in (('cloth', f[~h]), ('skin', f[h])): o.write(f'usemtl {m}\n'); o.writelines('f %d %d %d\n' % tuple(t + 1) for t in q)
        if fg.paper is not None: 
            o.write('o paper\n'); n = len(v)
            for q in (fg.paper, *fg.pages): o.writelines('v %.4f %.4f %.4f\n' % tuple(p) for p in T(np.array(q))); o.write('f %d %d %d %d\n' % (n + 1, n + 2, n + 3, n + 4)); n += 4
    print(sid, who, v[:, :2].mean(0).round(2), 'z', v[:, 2].min().round(3), v[:, 2].max().round(3))

if __name__ == '__main__':
    for sid in sys.argv[2:] or SC:
        for who in SC[sid]: write(sid, who, sys.argv[1])
