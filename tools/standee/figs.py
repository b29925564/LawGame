# full-body standee silhouettes v2 (designer review v1 of the mock): built from a 2D skeleton instead of fixed outlines, so each
# figure has a weight leg and a relaxed leg, shoulder and pelvis lines tilted against each other, bent elbows with a gap at the
# waist, hands, shoes with a toe, a jacket hem wider than the waist, a trouser break, a narrowing neck, ears and an uneven hairline.
# Units: metres, x to screen right of the feet centre, y up from the floor. Parts are closed outlines (Catmull-Rom through the
# points) drawn into one mask; a part named 'forearm' is also kept apart for the J3-style lit line on top of cuffed forearms.
import math

def V(a, b): return (b[0] - a[0], b[1] - a[1])
def L(v): return math.hypot(*v)
def N(v): l = L(v) or 1.0; return (v[0] / l, v[1] / l)
def P(v): return (-v[1], v[0])                       # perpendicular (left of travel)
def A(p, v, k=1.0): return (p[0] + v[0] * k, p[1] + v[1] * k)
def lerp(a, b, t): return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
def flip(pts): return [(-x, y) for x, y in pts]
def mv(pts, dx=0.0, dy=0.0): return [(x + dx, y + dy) for x, y in pts]

def disc(c, r, n=10): return [(c[0] + r * math.cos(2 * math.pi * i / n), c[1] + r * math.sin(2 * math.pi * i / n)) for i in range(n)]

def seg(a, b, wa, wb, bulge=0.0, at=0.4, lean=0.0):
    """tapered limb a->b (full widths wa, wb), a muscle bulge of `bulge` m at fraction `at`; lean>0 puts more of the bulge on the
    left of travel (calf behind the shin, biceps in front)"""
    d = N(V(a, b)); n = P(d); m = lerp(a, b, at); wm = (wa + (wb - wa) * at) + bulge
    l1, r1 = wm / 2 * (1 + lean), wm / 2 * (1 - lean)
    return [A(a, n, wa / 2), A(m, n, l1), A(b, n, wb / 2), A(b, d, wb * 0.12), A(b, n, -wb / 2), A(m, n, -r1), A(a, n, -wa / 2), A(a, d, -wa * 0.12)]

def place(tmpl, origin, d):
    """template (u along d, v to the left of d) -> world"""
    d = N(d); n = P(d); return [(origin[0] + d[0] * u + n[0] * v, origin[1] + d[1] * u + n[1] * v) for u, v in tmpl]

# relaxed hanging hand seen edge-on (front/back view): wrist, palm, the thumb's bump on the body side, curled fingers
def hand(side, scale=1.0):   # side: +1 thumb to the left of travel, -1 to the right
    s = side
    t = [(0.0, 0.022), (0.035, 0.026), (0.08, 0.026), (0.125, 0.021), (0.165, 0.013), (0.186, 0.003), (0.182, -0.01), (0.15, -0.017),
         (0.112, -0.021), (0.098, -0.024), (0.088, -0.038), (0.07, -0.046), (0.05, -0.04), (0.025, -0.027), (0.0, -0.022)]   # thumb on -v
    return [(u * scale, -v * s * scale) for u, v in t]

def shoe_front(cx, out=0.0, w=0.10, toe=0.03):
    """shoe seen from the front: instep up to the trouser, a wider rounded toe cap, flat sole. out>0 turns the toe outward (+x)"""
    h = w / 2
    return [(cx - h * 0.62, 0.075), (cx + h * 0.62, 0.075), (cx + h * 0.95 + out, 0.045), (cx + h + out + toe * 0.3, 0.018),
            (cx + h + out + toe * 0.25, 0.0), (cx - h + out * 0.4, 0.0), (cx - h + out * 0.3, 0.018), (cx - h * 0.95, 0.045)]

def shoe_back(cx, out=0.0, w=0.09):
    """from behind: the heel counter, and the toe peeking past it on the side the foot turns to (out = +/- toe length)"""
    h = w / 2; tx = cx + (h + abs(out)) * (1 if out >= 0 else -1)
    pts = [(cx - h * 0.7, 0.08), (cx + h * 0.7, 0.08), (cx + h, 0.03), (cx + h * 0.9, 0.0), (cx - h * 0.9, 0.0), (cx - h, 0.03)]
    toe = [(cx, 0.045), (tx - 0.01 * (1 if out >= 0 else -1), 0.035), (tx, 0.016), (tx - 0.004 * (1 if out >= 0 else -1), 0.0), (cx, 0.0)]
    return [pts, toe]

def head(c, w=0.152, h=0.232, jaw=0.82, ears=True, tilt=0.0):
    """front/back head: cranium, jaw narrowing to the chin, ear bumps"""
    hw, hh = w / 2, h / 2; pts = []
    for i in range(24):
        a = 2 * math.pi * i / 24; x, y = math.cos(a), math.sin(a)
        k = 1.0 if y >= 0 else 1 - (1 - jaw) * (-y) ** 0.8          # narrower towards the chin
        yy = y * hh if y >= 0 else y * hh * 1.0
        pts.append((x * hw * k, yy))
    out = [(c[0] + x * math.cos(tilt) - y * math.sin(tilt), c[1] + x * math.sin(tilt) + y * math.cos(tilt)) for x, y in pts]
    parts = [out]
    if ears:
        for s in (-1, 1):
            e = (c[0] + s * (hw + 0.006), c[1] - 0.005)
            parts.append([(e[0] - s * 0.012, e[1] + 0.03), (e[0] + s * 0.004, e[1] + 0.026), (e[0] + s * 0.008, e[1]), (e[0] + s * 0.002, e[1] - 0.028),
                          (e[0] - s * 0.014, e[1] - 0.032)])
    return parts

def wavy(pts, amp, n, seed=0.0):
    """uneven hair edge: push each outline point out by a small irregular amount"""
    cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts); out = []
    for i, (x, y) in enumerate(pts):
        r = amp * (0.6 * math.sin(i * 2.399 + seed) + 0.4 * math.sin(i * 5.17 + seed * 1.7))
        d = N((x - cx, y - cy)); out.append((x + d[0] * r, y + d[1] * r))
    return out

def curls(path, d, amp=0.6, seed=0.0, k=5):
    """curly hair edge (cast: devon curly): walk `path` in irregular steps around d m and bulge each step outward (left of
    travel) as a flattened arc of its own size, so the outline reads as loose curls rather than a smooth helmet or a row of beads"""
    L = [0.0]
    for a, b in zip(path, path[1:]): L.append(L[-1] + math.dist(a, b))
    def at(s):
        for i in range(len(path) - 1):
            if s <= L[i + 1] or i == len(path) - 2:
                return lerp(path[i], path[i + 1], (s - L[i]) / max(1e-9, L[i + 1] - L[i]))
    ss, i = [0.0], 0
    while ss[-1] < L[-1]:
        ss.append(ss[-1] + d * (1.0 + 0.45 * math.sin(i * 2.399 + seed) * math.cos(i * 1.31 + seed)))
        i += 1
    ss[-1] = L[-1]
    if ss[-1] - ss[-2] < d * 0.4: ss.pop(-2)
    q = [at(s) for s in ss]; pts = []
    for i, (a, b) in enumerate(zip(q, q[1:])):
        m = lerp(a, b, 0.5); h = (a[0] - m[0], a[1] - m[1]); u = N(V(a, b)); o = (-u[1], u[0])
        r = math.hypot(*h) * amp * (1.0 + 0.35 * math.sin(i * 3.7 + seed * 2.1))
        sk = 0.25 * math.sin(i * 1.9 + seed)   # lean the curl forward or back along the edge
        pts.append(a)
        for j in range(1, k):
            g = math.pi * j / k; c = math.cos(g) - sk * math.sin(g)
            pts.append((m[0] + h[0] * c + o[0] * r * math.sin(g), m[1] + h[1] * c + o[1] * r * math.sin(g)))
    pts.append(q[-1])
    return pts

def neck(base_c, top_c, wb=0.13, wt=0.098, wn=0.088):
    """neck: narrowest under the jaw, flaring into the trapezius"""
    m = lerp(base_c, top_c, 0.55)
    return [(top_c[0] - wt / 2, top_c[1]), (top_c[0] + wt / 2, top_c[1]), (m[0] + wn / 2, m[1]), (base_c[0] + wb / 2, base_c[1]),
            (base_c[0] - wb / 2, base_c[1]), (m[0] - wn / 2, m[1])]

# ---------------------------------------------------------------- skeleton -> figure
def figure(sk, kind):
    """sk: joints and options. kind: 'suit' | 'casual' | 'uniform' | 'coat'"""
    parts = []
    sl, sr = sk['shoulder_l'], sk['shoulder_r']; hl, hr = sk['hip_l'], sk['hip_r']; nb = sk['neck_base']
    # torso: padded square shoulders (rounded corner), waist, hips; jacket hem flares wider than the waist
    pad = 0.035 if kind in ('suit', 'uniform') else 0.025
    wl, wr = sk['waist_l'], sk['waist_r']
    hem = sk.get('hem')                                                # jacket / coat hem y and half-width (relative to pelvis)
    tor = [(nb[0] - 0.06, nb[1] + 0.005), (lerp(nb, sl, 0.55)[0], lerp(nb, sl, 0.55)[1] + (0.012 if kind != 'suit' else 0.008)),
           (sl[0] + 0.004, sl[1] + 0.014), (sl[0] - pad * 0.55, sl[1] + 0.007), (sl[0] - pad * 0.95, sl[1] - 0.012), (sl[0] - pad, sl[1] - 0.04),
           (sl[0] - pad + 0.004, sl[1] - 0.08), (wl[0], wl[1] + 0.10), wl]
    if hem:
        hy, hw_l, hw_r = hem
        hl_, hr_ = (sk['pelvis'][0] - hw_l, hy + 0.012), (sk['pelvis'][0] + hw_r, hy + 0.012)
        if sk.get('hem_line'):   # the side runs straight from the waist to the hem corner (no point pulled in at the hip joint)
            tor += [lerp(wl, hl_, 0.5), hl_, (sk['pelvis'][0] - hw_l * 0.5, hy - 0.004), (sk['pelvis'][0] + hw_r * 0.5, hy - 0.004), hr_, lerp(sk['waist_r'], hr_, 0.5)]
        else:
            tor += [(hl[0] - 0.02, hl[1] + 0.02), hl_, (sk['pelvis'][0] - hw_l * 0.5, hy - 0.004),
                    (sk['pelvis'][0] + hw_r * 0.5, hy - 0.004), hr_, (hr[0] + 0.02, hr[1] + 0.02)]
    else:
        tor += [(hl[0] - 0.01, hl[1]), (sk['pelvis'][0], sk['pelvis'][1] - sk.get('crotch', 0.11)), (hr[0] + 0.01, hr[1])]
    tor += [wr, (wr[0], wr[1] + 0.10), (sr[0] + pad - 0.004, sr[1] - 0.08), (sr[0] + pad, sr[1] - 0.04), (sr[0] + pad * 0.95, sr[1] - 0.012),
            (sr[0] + pad * 0.55, sr[1] + 0.007), (sr[0] - 0.004, sr[1] + 0.014),
            (lerp(nb, sr, 0.55)[0], lerp(nb, sr, 0.55)[1] + (0.012 if kind != 'suit' else 0.008)), (nb[0] + 0.06, nb[1] + 0.005)]
    parts.append(('torso', tor))
    if kind == 'uniform':   # epaulettes and the duty belt's pouches (review v1: keep)
        for s, sh in ((-1, sl), (1, sr)):
            parts.append(('acc', [(sh[0] - s * 0.078, sh[1] + 0.028), (sh[0] - s * 0.002, sh[1] + 0.012), (sh[0] + s * 0.006, sh[1] + 0.02),
                                  (sh[0] - s * 0.075, sh[1] + 0.037)]))
        for s, w in ((-1, wl), (1, wr)):
            b = (w[0] + s * 0.018, w[1] - 0.085)
            parts.append(('acc', [(b[0] - s * 0.03, b[1] + 0.03), (b[0] + s * 0.012, b[1] + 0.03), (b[0] + s * 0.016, b[1] - 0.04), (b[0] - s * 0.03, b[1] - 0.045)]))
    # legs: trousers hip->knee->hem with a break over the shoe
    tw = sk.get('trouser', (0.175, 0.125, 0.105))
    for side in ('l', 'r'):
        H, K, An = sk['hip_' + side], sk['knee_' + side], sk['ankle_' + side]
        if kind == 'coat':   # tights under a knee-length coat: the thigh is under the coat, the calf shows
            parts.append(('leg', seg(H, K, 0.13, 0.085)))
            parts.append(('leg', seg(K, An, 0.085, 0.052, bulge=0.012, at=0.3)))
            parts.append(('leg', disc(K, 0.042)))
        else:
            parts.append(('leg', seg(H, K, tw[0], tw[1], bulge=0.008, at=0.3)))
            parts.append(('leg', disc(K, tw[1] / 2)))
            hemc = (An[0], 0.035)
            parts.append(('leg', seg(K, hemc, tw[1], tw[2], bulge=0.004, at=0.5)))
            # break: the cloth stacks a little over the shoe, wider for 3 cm
            parts.append(('leg', [(hemc[0] - tw[2] / 2, 0.1), (hemc[0] + tw[2] / 2, 0.1), (hemc[0] + tw[2] / 2 + 0.004, 0.06),
                                  (hemc[0] + tw[2] / 2 + 0.002, 0.035), (hemc[0] - tw[2] / 2 - 0.002, 0.035), (hemc[0] - tw[2] / 2 - 0.004, 0.06)]))
    for s in sk['shoes']: parts.append(('shoe', s))
    # arms: shoulder -> elbow (slightly bent) -> wrist -> hand
    aw = sk.get('arm', (0.105, 0.088, 0.072))
    for side, sgn in (('l', -1), ('r', 1)):
        S, E, W = sk['sj_' + side], sk['elbow_' + side], sk['wrist_' + side]
        name = 'forearm' if sk.get('cuffed') else 'arm'
        parts.append(('arm', seg(S, E, aw[0], aw[1], bulge=0.01, at=0.35)))
        parts.append(('arm', disc(E, aw[1] / 2)))
        parts.append((name, seg(E, W, aw[1], aw[2], bulge=0.008, at=0.3)))
        hd = sk.get('hand_dir_' + side, V(E, W))
        parts.append((name, place(hand(sgn if not sk.get('cuffed') else -sgn, sk.get('hand_scale', 1.0)), A(W, N(hd), -0.012), hd)))
    # neck and head
    parts.append(('neck', neck(nb, sk['neck_top'], wb=sk.get('neck_w', (0.13, 0.098, 0.088))[0], wt=sk.get('neck_w', (0.13, 0.098, 0.088))[1],
                               wn=sk.get('neck_w', (0.13, 0.098, 0.088))[2])))
    for h in sk['head']: parts.append(('head', h))
    for h in sk.get('hair', []): parts.append(('hair', h))
    for x in sk.get('extra', []): parts.append(x)
    return parts

def stance(weight='l', pelvis_x=-0.025, hip_y=0.93, tilt=0.018, sh_y=1.445, sh_w=0.205, sh_tilt=0.016, knee_bend=0.06, feet=(0.10, 0.13),
           elbow=(0.225, 1.115), wrist=(0.205, 0.86), sj_in=0.03, waist=(0.148, 1.06), hip_w=0.1, neck_x=None):
    """contrapposto: the weight leg's hip is higher and the pelvis sits over that foot; the shoulder line tilts the other way;
    the free knee is bent and comes in, its foot a little out and forward"""
    w = -1 if weight == 'l' else 1
    pel = (pelvis_x if weight == 'l' else -pelvis_x, hip_y)   # pelvis over the weight foot
    hl = (pel[0] - hip_w, hip_y + (tilt if weight == 'l' else -tilt)); hr = (pel[0] + hip_w, hip_y + (tilt if weight == 'r' else -tilt))
    fl, fr = -feet[0], feet[1]
    if weight == 'l': fl = pel[0] - 0.035
    else: fr = pel[0] + 0.035
    al, ar = (fl, 0.085), (fr, 0.085)
    kl = lerp(hl, al, 0.5); kr = lerp(hr, ar, 0.5)
    if weight == 'l': kr = (kr[0] - knee_bend * 0.4, kr[1] - knee_bend * 0.5)
    else: kl = (kl[0] + knee_bend * 0.4, kl[1] - knee_bend * 0.5)
    shl = (-sh_w, sh_y + (-sh_tilt if weight == 'l' else sh_tilt)); shr = (sh_w, sh_y + (sh_tilt if weight == 'l' else -sh_tilt))
    nx = neck_x if neck_x is not None else pel[0] * 0.3
    sk = dict(pelvis=pel, hip_l=hl, hip_r=hr, knee_l=kl, knee_r=kr, ankle_l=al, ankle_r=ar, shoulder_l=shl, shoulder_r=shr,
              neck_base=(nx, sh_y + 0.055), neck_top=(nx + 0.004, sh_y + 0.17),
              sj_l=(shl[0] + sj_in, shl[1] - 0.025), sj_r=(shr[0] - sj_in, shr[1] - 0.025),
              elbow_l=(-elbow[0] + pel[0] * 0.3, elbow[1] + (shl[1] - sh_y)), elbow_r=(elbow[0] + pel[0] * 0.3, elbow[1] + (shr[1] - sh_y)),
              wrist_l=(-wrist[0] + pel[0] * 0.5, wrist[1] + (shl[1] - sh_y)), wrist_r=(wrist[0] + pel[0] * 0.5, wrist[1] + (shr[1] - sh_y)),
              waist_l=(-waist[0] + pel[0] * 0.6, waist[1]), waist_r=(waist[0] + pel[0] * 0.6, waist[1]))
    return sk

# ---------------------------------------------------------------- characters
def lucas_back():
    # weight on his right leg = screen right from behind; jacket hem flares; hair: thick from behind, layered nape
    sk = stance(weight='r', pelvis_x=-0.028, tilt=0.016, sh_y=1.452, sh_w=0.2, sh_tilt=0.014, feet=(0.105, 0.10),
                elbow=(0.207, 1.11), wrist=(0.19, 0.865), waist=(0.158, 1.07))
    sk['hem'] = (0.775, 0.178, 0.172); sk['trouser'] = (0.18, 0.13, 0.112); sk['arm'] = (0.112, 0.095, 0.082)
    al, ar = sk['ankle_l'], sk['ankle_r']
    sk['shoes'] = shoe_back(al[0], out=-0.035) + shoe_back(ar[0], out=0.03)
    hc = (sk['neck_top'][0] - 0.004, 1.672)
    sk['head'] = head(hc, w=0.150, h=0.226, ears=True)
    hair = [(hc[0] - 0.086, 1.615), (hc[0] - 0.093, 1.66), (hc[0] - 0.094, 1.705), (hc[0] - 0.087, 1.745), (hc[0] - 0.068, 1.775),
            (hc[0] - 0.04, 1.793), (hc[0] - 0.008, 1.80), (hc[0] + 0.03, 1.797), (hc[0] + 0.062, 1.782), (hc[0] + 0.085, 1.752),
            (hc[0] + 0.095, 1.71), (hc[0] + 0.094, 1.66), (hc[0] + 0.086, 1.615),
            (hc[0] + 0.07, 1.585), (hc[0] + 0.058, 1.572), (hc[0] + 0.045, 1.578), (hc[0] + 0.03, 1.566), (hc[0] + 0.012, 1.574),
            (hc[0] - 0.006, 1.562), (hc[0] - 0.024, 1.573), (hc[0] - 0.04, 1.566), (hc[0] - 0.056, 1.578), (hc[0] - 0.072, 1.588)]
    sk['hair'] = [wavy(hair[:13], 0.0035, 13, 1.3) + hair[13:]]
    sk['hand_scale'] = 1.0
    return figure(sk, 'suit')

def lucas_front():
    sk = stance(weight='l', pelvis_x=-0.026, sh_y=1.452, sh_w=0.2, feet=(0.10, 0.105), elbow=(0.207, 1.11), wrist=(0.19, 0.865), waist=(0.158, 1.07))
    sk['hem'] = (0.775, 0.172, 0.178); sk['trouser'] = (0.18, 0.13, 0.112); sk['arm'] = (0.112, 0.095, 0.082)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.02), shoe_front(sk['ankle_r'][0], out=0.025)]
    hc = (sk['neck_top'][0], 1.672); sk['head'] = head(hc, w=0.150, h=0.226)
    # centre-parted curtain fringe: volume on top, the curtains end at the brow and flick past the temples
    fr = [(hc[0] - 0.081, 1.66), (hc[0] - 0.092, 1.648), (hc[0] - 0.095, 1.70), (hc[0] - 0.086, 1.748), (hc[0] - 0.06, 1.783), (hc[0] - 0.025, 1.797),
          (hc[0], 1.792), (hc[0] + 0.025, 1.798), (hc[0] + 0.06, 1.784), (hc[0] + 0.086, 1.748), (hc[0] + 0.095, 1.70), (hc[0] + 0.092, 1.648),
          (hc[0] + 0.081, 1.66), (hc[0] + 0.07, 1.70), (hc[0], 1.72), (hc[0] - 0.07, 1.70)]
    sk['hair'] = [wavy(fr, 0.003, len(fr), 0.7)]
    return figure(sk, 'suit')

def ethan_cuffed():
    # holding door, facing the camera: hands cuffed in front at the waist (ep1: 手銬扣在他身前), shoulders a little hunched (cast 'hunch')
    sk = stance(weight='r', pelvis_x=-0.02, tilt=0.014, sh_y=1.44, sh_w=0.192, sh_tilt=0.012, feet=(0.10, 0.10), waist=(0.15, 1.06))
    sk['trouser'] = (0.17, 0.12, 0.10); sk['arm'] = (0.098, 0.084, 0.066)
    # elbows out a little, forearms angled in to the wrists together in front of the belt
    sk['elbow_l'] = (-0.196, 1.085); sk['elbow_r'] = (0.19, 1.078)
    sk['wrist_l'] = (-0.04, 0.905); sk['wrist_r'] = (0.034, 0.9)
    sk['hand_dir_l'] = (0.25, -1.0); sk['hand_dir_r'] = (-0.25, -1.0); sk['cuffed'] = True; sk['hand_scale'] = 0.92
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.025), shoe_front(sk['ankle_r'][0], out=0.02)]
    sk['neck_base'] = (sk['neck_base'][0], sk['neck_base'][1] + 0.012); sk['neck_top'] = (sk['neck_top'][0], 1.585)
    hc = (sk['neck_top'][0] - 0.006, 1.655); sk['head'] = head(hc, w=0.150, h=0.228)   # head lowered (hunch)
    m = [(hc[0] - 0.084, 1.63), (hc[0] - 0.095, 1.675), (hc[0] - 0.092, 1.72), (hc[0] - 0.08, 1.755), (hc[0] - 0.058, 1.776), (hc[0] - 0.035, 1.774),
         (hc[0] - 0.018, 1.788), (hc[0] + 0.004, 1.782), (hc[0] + 0.026, 1.79), (hc[0] + 0.05, 1.779), (hc[0] + 0.072, 1.765), (hc[0] + 0.088, 1.735),
         (hc[0] + 0.097, 1.692), (hc[0] + 0.09, 1.632), (hc[0] + 0.074, 1.672), (hc[0], 1.694), (hc[0] - 0.072, 1.672)]
    sk['hair'] = [wavy(m, 0.006, len(m), 2.1)]     # messy, a little curly: an uneven crown, tufts over the ears
    return figure(sk, 'casual')

def ethan_lookback():
    # S6: halfway down the steps, body facing down (the camera), head turned back up to Lucas. Lucas stands up and to the screen
    # RIGHT of him (world +x = Ethan's own left), so the profile faces screen right and tips up ~12 deg
    sk = stance(weight='l', pelvis_x=-0.022, tilt=0.014, sh_y=1.44, sh_w=0.192, sh_tilt=0.012, feet=(0.10, 0.10), waist=(0.15, 1.06),
                elbow=(0.2, 1.11), wrist=(0.186, 0.865))
    sk['trouser'] = (0.17, 0.12, 0.10); sk['arm'] = (0.098, 0.084, 0.066)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.022), shoe_front(sk['ankle_r'][0], out=0.022)]
    # turning back: the upper body twists ~40 deg towards Lucas (screen right), so the shoulders read narrower and the far
    # (screen-left) arm swings half behind the torso; the near arm hangs a little back. Hunched more than at the door.
    sk['shoulder_l'] = (-0.15, sk['shoulder_l'][1] - 0.012); sk['shoulder_r'] = (0.168, sk['shoulder_r'][1] + 0.006)
    sk['sj_l'] = (-0.128, sk['shoulder_l'][1] - 0.03); sk['sj_r'] = (0.14, sk['shoulder_r'][1] - 0.03)
    # designer review v2: the far (screen-left) hand goes fully behind the body, the near hand hangs straight like Lucas's (it
    # angled forward and read as holding something), and the hem runs on over the hip in one line (the hip read as a holster)
    sk['elbow_l'] = (-0.09, 1.12); sk['wrist_l'] = (-0.052, 0.92); sk['hand_dir_l'] = (0.15, -1.0)
    sk['elbow_r'] = (0.186, 1.11); sk['wrist_r'] = (0.176, 0.865); sk['hand_dir_r'] = (-0.03, -1.0)
    sk['waist_l'] = (-0.15, 1.06); sk['waist_r'] = (0.145, 1.06); sk['hem_line'] = True
    pel = sk['pelvis']; sk['hip_l'] = (pel[0] - 0.068, sk['hip_l'][1]); sk['hip_r'] = (pel[0] + 0.078, sk['hip_r'][1])   # pelvis turns less than the chest
    sk['knee_l'] = lerp(sk['hip_l'], sk['ankle_l'], 0.5); sk['trouser'] = (0.148, 0.116, 0.10)
    sk['hem'] = (0.835, 0.142, 0.15)    # jacket hem from the waist line straight over the hips (no step at the hip joint)
    sk['neck_base'] = (sk['neck_base'][0] + 0.01, sk['neck_base'][1] + 0.012)
    sk['neck_top'] = (sk['neck_top'][0] + 0.022, 1.588)
    hc = (sk['neck_top'][0] + 0.004, 1.66); t = math.radians(12)
    # profile: back of the skull on the left, brow, nose, lips, chin on the right; rotated up by t about the neck
    prof = [(-0.098, 0.0), (-0.1, 0.045), (-0.085, 0.09), (-0.05, 0.118), (0.0, 0.122), (0.045, 0.105), (0.075, 0.07), (0.088, 0.035), (0.086, 0.01),
            (0.094, -0.012), (0.106, -0.04), (0.094, -0.047), (0.092, -0.06), (0.097, -0.072), (0.088, -0.082), (0.084, -0.095), (0.06, -0.112),
            (0.025, -0.112), (0.0, -0.09), (-0.03, -0.075), (-0.07, -0.06), (-0.092, -0.035)]
    rot = lambda p: (hc[0] + p[0] * math.cos(t) - p[1] * math.sin(t), hc[1] + p[0] * math.sin(t) + p[1] * math.cos(t))
    sk['head'] = [[rot(p) for p in prof]]
    hair = [(-0.104, -0.01), (-0.11, 0.04), (-0.098, 0.088), (-0.075, 0.118), (-0.048, 0.132), (-0.02, 0.128), (0.005, 0.138), (0.03, 0.126),
            (0.055, 0.115), (0.072, 0.092), (0.066, 0.075), (0.04, 0.09), (0.0, 0.085), (-0.04, 0.06), (-0.06, 0.0), (-0.078, -0.05)]
    sk['hair'] = [[rot(p) for p in wavy(hair, 0.004, len(hair), 0.4)]]
    return figure(sk, 'casual')

def bailiff():
    # crew cut (review v1 §2): flat top, rounded corners, sides narrowing; shoulders wide, epaulettes, duty belt pouches
    sk = stance(weight='l', pelvis_x=-0.02, tilt=0.012, sh_y=1.465, sh_w=0.226, sh_tilt=0.01, feet=(0.11, 0.115), elbow=(0.226, 1.12),
                wrist=(0.212, 0.872), waist=(0.172, 1.07), hip_w=0.108)
    sk['trouser'] = (0.19, 0.135, 0.112); sk['arm'] = (0.118, 0.098, 0.078)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.02, w=0.105), shoe_front(sk['ankle_r'][0], out=0.025, w=0.105)]
    sk['neck_w'] = (0.15, 0.115, 0.108)
    hc = (sk['neck_top'][0], 1.69); sk['head'] = head(hc, w=0.158, h=0.236, jaw=0.86)
    c = [(hc[0] - 0.074, 1.66), (hc[0] - 0.081, 1.715), (hc[0] - 0.079, 1.765), (hc[0] - 0.066, 1.797), (hc[0] - 0.04, 1.81), (hc[0] + 0.04, 1.81),
         (hc[0] + 0.066, 1.797), (hc[0] + 0.079, 1.765), (hc[0] + 0.081, 1.715), (hc[0] + 0.074, 1.66), (hc[0], 1.70)]
    sk['hair'] = [c]
    return figure(sk, 'uniform')

def sister():
    # back view, 1.68 m (scaled at draw time): long straight hair past the shoulders, knee-length coat, shoulder bag at her right hip
    sk = stance(weight='r', pelvis_x=-0.02, hip_y=0.90, tilt=0.016, sh_y=1.40, sh_w=0.178, sh_tilt=0.012, feet=(0.08, 0.085),
                elbow=(0.172, 1.07), wrist=(0.162, 0.83), waist=(0.128, 1.03), hip_w=0.09)
    sk['hem'] = (0.56, 0.20, 0.205); sk['arm'] = (0.095, 0.08, 0.062); sk['hand_scale'] = 0.88
    sk['shoes'] = shoe_back(sk['ankle_l'][0], out=-0.028, w=0.075) + shoe_back(sk['ankle_r'][0], out=0.03, w=0.075)
    sk['neck_w'] = (0.11, 0.085, 0.075)
    hc = (sk['neck_top'][0], 1.615); sk['head'] = head(hc, w=0.142, h=0.215)
    hr = [(0, 1.735), (0.05, 1.725), (0.08, 1.69), (0.09, 1.63), (0.092, 1.56), (0.098, 1.49), (0.106, 1.42), (0.098, 1.398), (0.078, 1.406),
          (0.052, 1.394), (0.022, 1.40), (0, 1.396)]
    hair = hr + [(-x, y) for x, y in reversed(hr[1:-1])]
    sk['hair'] = [mv(wavy(hair, 0.002, len(hair), 0.9), hc[0])]
    # the bag hangs at her LEFT hip (screen left from behind): on the right it pushed her outline 1.5 cm past the arm, and the
    # S6 phone crop needs every figure 12 % of the crop width from the edges (review v1 §4)
    wl = sk['waist_l']
    bag = [(wl[0] + 0.02, 0.985), (wl[0] + 0.14, 0.99), (wl[0] + 0.155, 0.94), (wl[0] + 0.152, 0.81), (wl[0] + 0.136, 0.79), (wl[0] + 0.024, 0.79)]
    sk['extra'] = [('acc', [(2 * wl[0] - x + 0.0, y) for x, y in bag]), ('acc', [(-0.11, 1.385), (-0.14, 1.385), (wl[0] - 0.1, 0.99), (wl[0] - 0.083, 0.99)])]
    return figure(sk, 'coat')

FIG = {'lucas_back': lucas_back(), 'lucas_front': lucas_front(), 'ethan_cuffed': ethan_cuffed(), 'ethan_lookback': ethan_lookback(),
       'bailiff': bailiff(), 'sister': sister()}

# ---------------------------------------------------------------- seated and new cast (#447 S1 / Ep2)
def sit(sk, seat=0.47, knee=(0.11, 0.53), ankle=0.12, back=False):
    """standing skeleton -> seated: everything from the pelvis up drops onto a seat at `seat` m; the thighs run toward (front) or
    away from (back) the camera, so in a front/back view they read as a short block from the hips to the knees, the shins hang
    straight down to the shoes"""
    d = sk['pelvis'][1] - (seat + 0.03)
    for k in ('pelvis', 'hip_l', 'hip_r', 'shoulder_l', 'shoulder_r', 'neck_base', 'neck_top', 'sj_l', 'sj_r', 'elbow_l', 'elbow_r',
              'wrist_l', 'wrist_r', 'waist_l', 'waist_r'):
        sk[k] = (sk[k][0], sk[k][1] - d)
    px = sk['pelvis'][0]
    sk['knee_l'] = (px - knee[0], knee[1]); sk['knee_r'] = (px + knee[0], knee[1] - 0.006)
    sk['ankle_l'] = (px - ankle, 0.085); sk['ankle_r'] = (px + ankle + 0.01, 0.085)
    sk['hem'] = None; sk['crotch'] = 0.035
    # the lap: thighs foreshortened toward/away from the camera fill the space between the hips and the knees (no crotch gap)
    hl, hr = sk['hip_l'], sk['hip_r']; kl, kr = sk['knee_l'], sk['knee_r']; tw = 0.09
    sk.setdefault('extra', []).append(('leg', [(hl[0] - 0.012, hl[1] + 0.04), (hr[0] + 0.012, hr[1] + 0.04), (kr[0] + tw * 0.75, kr[1] + 0.01),
                                               (kr[0] + tw * 0.62, kr[1] - 0.05), (kr[0] - 0.03, kr[1] - 0.06), (kl[0] + 0.03, kl[1] - 0.06), (kl[0] - tw * 0.62, kl[1] - 0.05), (kl[0] - tw * 0.75, kl[1] + 0.01)]))
    return sk

def slick_back(hc, w=0.152):
    """front view, hair combed straight back: a smooth dome a little above and wider than the cranium, neat (flat) at the
    temples, no fringe; the hairline shows as a shallow widow's peak against the forehead"""
    h = [(hc[0] - 0.079, 1.0), (hc[0] - 0.084, 1.045), (hc[0] - 0.08, 1.09), (hc[0] - 0.066, 1.125), (hc[0] - 0.04, 1.15), (hc[0] - 0.012, 1.158),
         (hc[0] + 0.016, 1.157), (hc[0] + 0.044, 1.148), (hc[0] + 0.068, 1.122), (hc[0] + 0.081, 1.087), (hc[0] + 0.085, 1.042), (hc[0] + 0.079, 1.0),
         (hc[0] + 0.06, 1.06), (hc[0] + 0.02, 1.082), (hc[0], 1.072), (hc[0] - 0.02, 1.082), (hc[0] - 0.06, 1.06)]
    return [mv(wavy(h, 0.0015, len(h), 0.5), 0, hc[1] - 1.0)]

def hale_seated():
    # S1 A1: Marcus at the far (east) head of the table, facing the camera, forearms on the table (0.76 m). Wide build, padded
    # three-piece suit (cast: build wide, slick; 6.1: 銀灰後梳＋口袋巾三角). Below the table top the table hides him.
    sk = stance(weight='l', pelvis_x=-0.01, tilt=0.008, sh_y=1.455, sh_w=0.218, sh_tilt=0.008, waist=(0.165, 1.07), hip_w=0.108)
    sit(sk, seat=0.47)
    sk['trouser'] = (0.19, 0.135, 0.112); sk['arm'] = (0.118, 0.1, 0.082)
    # forearms forward onto the table: elbows out beside the waist, wrists in toward the middle, hands resting flat (foreshortened)
    sk['elbow_l'] = (-0.232, 0.80); sk['elbow_r'] = (0.236, 0.805)
    sk['wrist_l'] = (-0.075, 0.79); sk['wrist_r'] = (0.07, 0.795); sk['hand_dir_l'] = (1.0, -0.15); sk['hand_dir_r'] = (-1.0, -0.15)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.02, w=0.105), shoe_front(sk['ankle_r'][0], out=0.02, w=0.105)]
    sk['neck_w'] = (0.142, 0.106, 0.098)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.05); sk['head'] = head(hc, w=0.156, h=0.236, jaw=0.84)
    sk['hair'] = slick_back(hc)
    return figure(sk, 'suit')

def lucas_seated_back():
    # S1 A1: Lucas in the near chair, from behind (camera behind his left shoulder): forearms on the table, so from behind the
    # upper arms angle forward and the elbows sit lower and close to the waist; the chair back covers most of the torso
    sk = stance(weight='r', pelvis_x=-0.01, tilt=0.008, sh_y=1.452, sh_w=0.2, sh_tilt=0.01, waist=(0.158, 1.07))
    sit(sk, seat=0.47, back=True)
    sk['trouser'] = (0.18, 0.13, 0.112); sk['arm'] = (0.112, 0.095, 0.082)
    sk['elbow_l'] = (-0.19, 0.805); sk['elbow_r'] = (0.192, 0.80)
    sk['wrist_l'] = (-0.085, 0.80); sk['wrist_r'] = (0.085, 0.795); sk['hand_dir_l'] = (1.0, 0.0); sk['hand_dir_r'] = (-1.0, 0.0)
    sk['shoes'] = shoe_back(sk['ankle_l'][0], out=-0.03) + shoe_back(sk['ankle_r'][0], out=0.03)
    hc = (sk['neck_top'][0] - 0.004, sk['neck_top'][1] + 0.05)
    sk['head'] = head(hc, w=0.150, h=0.226, ears=True)
    dy = hc[1] - 1.672
    base = FIG_SRC['lucas_back_hair'](hc)
    sk['hair'] = [mv(base, 0, dy)]
    return figure(sk, 'suit')

def lucas_seated_phone():
    # #447 盧卡斯的辦公室 09:40（看守所來電）: the same seated back view, the desk phone's handset at his right ear (screen right
    # from behind; the phone sits at his right so its LCD stays clear of him): the right upper arm swings out and forward, so from
    # behind the elbow stands out beside the ribs a little under the shoulder and the forearm climbs to the ear; the left forearm
    # stays on the desk by the legal pad
    sk = stance(weight='l', pelvis_x=-0.01, tilt=0.008, sh_y=1.452, sh_w=0.2, sh_tilt=0.004, waist=(0.158, 1.07))
    sit(sk, seat=0.47, back=True)
    sk['shoulder_r'] = (sk['shoulder_r'][0], sk['shoulder_r'][1] + 0.012)   # the raised arm lifts that shoulder a little
    sk['trouser'] = (0.18, 0.13, 0.112); sk['arm'] = (0.112, 0.095, 0.082)
    hc = (sk['neck_top'][0] + 0.012, sk['neck_top'][1] + 0.05)   # head tipped a touch toward the phone
    sk['elbow_r'] = (0.255, sk['shoulder_r'][1] - 0.11); sk['wrist_r'] = (hc[0] + 0.084, hc[1] - 0.05); sk['hand_dir_r'] = (-0.35, 1.0)
    sk['elbow_l'] = (-0.19, 0.805); sk['wrist_l'] = (-0.085, 0.80); sk['hand_dir_l'] = (1.0, 0.0)
    sk['shoes'] = shoe_back(sk['ankle_l'][0], out=-0.03) + shoe_back(sk['ankle_r'][0], out=0.03)
    sk['head'] = head(hc, w=0.150, h=0.226, ears=True, tilt=-0.06)
    sk['hair'] = [mv(FIG_SRC['lucas_back_hair'](hc), 0, hc[1] - 1.672)]
    return figure(sk, 'suit')

def _lucas_back_hair(hc):
    hair = [(hc[0] - 0.086, 1.615), (hc[0] - 0.093, 1.66), (hc[0] - 0.094, 1.705), (hc[0] - 0.087, 1.745), (hc[0] - 0.068, 1.775),
            (hc[0] - 0.04, 1.793), (hc[0] - 0.008, 1.80), (hc[0] + 0.03, 1.797), (hc[0] + 0.062, 1.782), (hc[0] + 0.085, 1.752),
            (hc[0] + 0.095, 1.71), (hc[0] + 0.094, 1.66), (hc[0] + 0.086, 1.615),
            (hc[0] + 0.07, 1.585), (hc[0] + 0.058, 1.572), (hc[0] + 0.045, 1.578), (hc[0] + 0.03, 1.566), (hc[0] + 0.012, 1.574),
            (hc[0] - 0.006, 1.562), (hc[0] - 0.024, 1.573), (hc[0] - 0.04, 1.566), (hc[0] - 0.056, 1.578), (hc[0] - 0.072, 1.588)]
    return wavy(hair[:13], 0.0035, 13, 1.3) + hair[13:]
FIG_SRC = {'lucas_back_hair': _lucas_back_hair}

def victoria_front():
    # S1 A1: Victoria Whitlock standing by the corridor wall, about to leave (她走出會議室). Narrow build (cast), 1.66 m.
    # 6.1: 貼耳銀白短髮 — a close crop with a little lift on top swept to one side, tapered tight at the ears and nape (the ears
    # show); camel turtleneck (a straight column up to the jaw), charcoal fitted jacket — soft shoulders, a nipped waist — over a
    # knee-length pencil skirt (the silhouette reads her at a glance where trousers read as one more suit)
    sk = stance(weight='l', pelvis_x=-0.022, hip_y=0.89, tilt=0.016, sh_y=1.37, sh_w=0.166, sh_tilt=0.012, feet=(0.06, 0.075),
                elbow=(0.168, 1.045), wrist=(0.152, 0.81), waist=(0.112, 1.03), hip_w=0.092)
    sk['hem'] = (0.47, 0.118, 0.12); sk['hem_line'] = True; sk['arm'] = (0.086, 0.074, 0.058); sk['hand_scale'] = 0.86
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.012, w=0.072, toe=0.018), shoe_front(sk['ankle_r'][0], out=0.016, w=0.072, toe=0.018)]
    sk['neck_w'] = (0.122, 0.104, 0.102)                   # turtleneck: no taper under the jaw
    sk['neck_top'] = (sk['neck_top'][0], sk['neck_top'][1] - 0.02)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.05); sk['head'] = head(hc, w=0.142, h=0.214, jaw=0.78)
    cap = [(hc[0] - 0.07, hc[1] - 0.02), (hc[0] - 0.076, hc[1] + 0.025), (hc[0] - 0.072, hc[1] + 0.063), (hc[0] - 0.058, hc[1] + 0.094),
           (hc[0] - 0.03, hc[1] + 0.118), (hc[0] + 0.004, hc[1] + 0.128), (hc[0] + 0.04, hc[1] + 0.124), (hc[0] + 0.066, hc[1] + 0.106),
           (hc[0] + 0.082, hc[1] + 0.078), (hc[0] + 0.083, hc[1] + 0.04), (hc[0] + 0.074, hc[1] + 0.0), (hc[0] + 0.07, hc[1] - 0.02),
           (hc[0] + 0.05, hc[1] + 0.045), (hc[0] + 0.0, hc[1] + 0.065), (hc[0] - 0.052, hc[1] + 0.048)]
    sk['hair'] = [wavy(cap, 0.0015, len(cap), 0.3)]
    # the pencil skirt is the coat-kind hem; below it the calves in sheer tights
    return figure(sk, 'coat')

def hale_front():
    # Ep2 hale-civil: Marcus standing in his lit doorway at the far end of the corridor, facing down it. Wide build, slick back
    sk = stance(weight='l', pelvis_x=-0.024, tilt=0.014, sh_y=1.47, sh_w=0.218, sh_tilt=0.012, feet=(0.105, 0.11), elbow=(0.226, 1.12),
                wrist=(0.208, 0.872), waist=(0.168, 1.08), hip_w=0.108)
    sk['hem'] = (0.78, 0.182, 0.186); sk['trouser'] = (0.19, 0.135, 0.112); sk['arm'] = (0.118, 0.1, 0.082)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.02, w=0.105), shoe_front(sk['ankle_r'][0], out=0.024, w=0.105)]
    sk['neck_w'] = (0.142, 0.106, 0.098)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.05); sk['head'] = head(hc, w=0.156, h=0.236, jaw=0.84)
    sk['hair'] = slick_back(hc)
    return figure(sk, 'suit')

def curly(hc, w=0.17, top=0.15, seed=0.0):
    """Devin: a soft mop of short curls — volume all round the crown and over the ears, a lumpy edge"""
    pts = []
    for i in range(22):
        a = math.pi * (-0.12 + 1.24 * i / 21)                     # from the right ear over the top to the left ear
        pts.append((hc[0] + math.cos(a) * w / 2 * 1.06, hc[1] + 0.012 + math.sin(a) * top))
    pts += [(hc[0] - w * 0.46, hc[1] - 0.035), (hc[0] - w * 0.3, hc[1] + 0.05), (hc[0], hc[1] + 0.07), (hc[0] + w * 0.3, hc[1] + 0.05), (hc[0] + w * 0.46, hc[1] - 0.035)]
    # 11-27 (#471): the outer edge as separate curls, the same curls() as the profile, so the two copy-room shots read as one head
    return [curls(pts[:22][::-1], 0.03, seed=seed) + pts[22:][::-1]]

def devin_front():
    # Ep2 ethics: Devin turned to the door, facing the camera. Narrow, wide head (cast), 24; short fluffy curls, big round glasses
    # (the hinges stand just proud of the temples), an oatmeal cardigan — soft shoulders, hem at the hip — over a shirt
    sk = stance(weight='r', pelvis_x=-0.02, tilt=0.014, sh_y=1.43, sh_w=0.182, sh_tilt=0.012, feet=(0.095, 0.1), elbow=(0.188, 1.095),
                wrist=(0.17, 0.85), waist=(0.142, 1.05), hip_w=0.096)
    sk['hem'] = (0.8, 0.165, 0.168); sk['hem_line'] = True; sk['trouser'] = (0.162, 0.118, 0.1); sk['arm'] = (0.1, 0.086, 0.068)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.02), shoe_front(sk['ankle_r'][0], out=0.02)]
    sk['neck_w'] = (0.12, 0.092, 0.084)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.045); sk['head'] = head(hc, w=0.162, h=0.226, jaw=0.86)
    sk['hair'] = curly(hc, w=0.184, top=0.14, seed=1.1)
    ey = hc[1] + 0.005
    sk['extra'] = [('acc', [(hc[0] + s * 0.076, ey + 0.016), (hc[0] + s * 0.091, ey + 0.016), (hc[0] + s * 0.091, ey + 0.004), (hc[0] + s * 0.076, ey + 0.004)]) for s in (-1, 1)]
    return figure(sk, 'casual')

def devin_profile():
    # Ep2 copy room 22:10: Devin at the copier, right profile (faces screen right, the copier), head bowed to the scan glass
    # (cast lift -20), forearm forward to the glass at ~1.0 m. Profile parts drawn directly (x forward, y up, metres).
    P_ = []
    # far leg (behind), near leg a little forward; trousers with a break, shoes in profile (heel left, toe right)
    for kx, ax, w in ((-0.02, -0.035, 1.0), (0.035, 0.03, 1.0)):
        P_.append(('leg', seg((0.0, 0.9), (kx, 0.49), 0.165, 0.112, bulge=0.01, at=0.3, lean=-0.3)))
        P_.append(('leg', disc((kx, 0.49), 0.056)))
        P_.append(('leg', seg((kx, 0.49), (ax, 0.04), 0.112, 0.095, bulge=0.012, at=0.35, lean=0.4)))
        P_.append(('shoe', [(ax - 0.06, 0.095), (ax + 0.03, 0.095), (ax + 0.1, 0.06), (ax + 0.185, 0.04), (ax + 0.2, 0.018), (ax + 0.195, 0.0),
                            (ax - 0.065, 0.0), (ax - 0.072, 0.03)]))
    # torso: back of the neck, shoulder blade, small of the back, seat; cardigan hem at the hip (longer at the back), chest
    P_.append(('torso', [(-0.035, 1.505), (-0.09, 1.465), (-0.112, 1.39), (-0.11, 1.27), (-0.088, 1.13), (-0.092, 1.02), (-0.112, 0.93),
                         (-0.118, 0.8), (-0.06, 0.785), (0.02, 0.79), (0.1, 0.8), (0.098, 0.9), (0.085, 1.02), (0.095, 1.15),
                         (0.112, 1.27), (0.108, 1.37), (0.08, 1.45), (0.045, 1.5)]))
    # neck leaning forward (head bowed), head profile tipped down ~14 deg about the neck
    nb, nt = (0.0, 1.47), (0.03, 1.56)
    P_.append(('neck', [(nb[0] - 0.055, nb[1]), (nb[0] + 0.05, nb[1]), (nt[0] + 0.045, nt[1]), (nt[0] - 0.045, nt[1])]))
    hc = (nt[0] + 0.01, 1.625); t = math.radians(-14)
    # wide head; profile points close together so the spline keeps the brow, nose, lips and chin as single smooth turns
    prof = [(-0.108, 0.0), (-0.106, 0.05), (-0.088, 0.095), (-0.05, 0.122), (0.0, 0.128), (0.045, 0.113), (0.074, 0.08), (0.087, 0.045),
            (0.089, 0.028), (0.084, 0.012), (0.096, -0.01), (0.108, -0.03), (0.114, -0.039), (0.108, -0.047), (0.094, -0.05),
            (0.094, -0.058), (0.09, -0.067), (0.093, -0.076), (0.084, -0.087), (0.091, -0.1), (0.084, -0.115), (0.055, -0.124),
            (0.018, -0.12), (-0.03, -0.09), (-0.075, -0.066), (-0.1, -0.036)]
    rot = lambda p: (hc[0] + p[0] * math.cos(t) - p[1] * math.sin(t), hc[1] + p[0] * math.sin(t) + p[1] * math.cos(t))
    P_.append(('head', [rot(p) for p in prof]))
    # big round glasses seen edge-on: the lens stands proud of the brow-nose dip and rests on the bridge
    P_.append(('head', [rot(p) for p in [(0.082, 0.048), (0.106, 0.047), (0.117, 0.026), (0.116, 0.002), (0.108, -0.014), (0.09, -0.013)]]))
    hair = [(-0.112, -0.03), (-0.124, 0.03), (-0.118, 0.09), (-0.092, 0.135), (-0.05, 0.158), (0.0, 0.16), (0.045, 0.148), (0.078, 0.118),
            (0.09, 0.085), (0.07, 0.07), (0.03, 0.085), (-0.02, 0.07), (-0.06, 0.02), (-0.075, -0.04), (-0.095, -0.06)]
    # outer edge (nape, crown, fringe) as separate curls; the inner edge (hairline over the temple and ear) stays smooth
    P_.append(('hair', [rot(p) for p in curls(hair[:10], 0.03, seed=2.3) + hair[10:]]))
    # near (right) arm: upper arm down the side, forearm forward to the scan glass, hand flat on it
    S, E, W = (-0.005, 1.4), (0.025, 1.13), (0.225, 1.015)
    P_.append(('arm', seg(S, E, 0.1, 0.086, bulge=0.012, at=0.35)))
    P_.append(('arm', disc(E, 0.043)))
    P_.append(('forearm', seg(E, W, 0.086, 0.066, bulge=0.008, at=0.3)))
    P_.append(('forearm', place(hand(1, 0.85), A(W, N(V(E, W)), -0.012), V(E, W))))
    # shoulder cap of the cardigan over the arm
    P_.append(('torso', disc((0.0, 1.405), 0.062, 14)))
    return P_

def side_part(hc):
    """front view, Logan's short side part: the part high on his right (screen left), the top swept across to his left with a
    little lift at the front, tight at the temples (cast: 側分)"""
    h = [(hc[0] - 0.078, 1.0), (hc[0] - 0.083, 1.045), (hc[0] - 0.079, 1.088), (hc[0] - 0.064, 1.118), (hc[0] - 0.046, 1.134),
         (hc[0] - 0.040, 1.133), (hc[0] - 0.030, 1.143), (hc[0] - 0.004, 1.154), (hc[0] + 0.03, 1.156), (hc[0] + 0.058, 1.145),
         (hc[0] + 0.077, 1.122), (hc[0] + 0.086, 1.084), (hc[0] + 0.086, 1.04), (hc[0] + 0.079, 1.0),
         (hc[0] + 0.064, 1.058), (hc[0] + 0.03, 1.08), (hc[0] - 0.01, 1.083), (hc[0] - 0.05, 1.07), (hc[0] - 0.066, 1.05)]
    return [mv(wavy(h, 0.0012, len(h), 0.9), 0, hc[1] - 1.0)]

def logan_front():
    # Ep1 firm-morning: Logan Price facing the camera. The squarest shoulders in the cast (padded, nearly level), navy suit,
    # short side part; weight on his left leg, standing straighter than Lucas
    sk = stance(weight='l', pelvis_x=-0.02, tilt=0.012, sh_y=1.475, sh_w=0.222, sh_tilt=0.004, feet=(0.10, 0.105), elbow=(0.228, 1.125),
                wrist=(0.206, 0.876), waist=(0.162, 1.085), hip_w=0.104)
    sk['hem'] = (0.78, 0.176, 0.18); sk['trouser'] = (0.18, 0.128, 0.108); sk['arm'] = (0.114, 0.096, 0.08)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.018, w=0.102), shoe_front(sk['ankle_r'][0], out=0.022, w=0.102)]
    sk['neck_w'] = (0.138, 0.102, 0.094)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.05); sk['head'] = head(hc, w=0.152, h=0.232, jaw=0.84)
    sk['hair'] = side_part(hc)
    return figure(sk, 'suit')

def ethan_seated():
    # #447 看守所會見室 週日 16:30（ethan-testify）: across the table from Lucas, facing the camera, both forearms on the table
    # (0.76 m) and the hands together in the middle, fingers laced (緊). Narrower than Hale, shoulders up and a little forward, the
    # head lowered as at the holding door; his own messy crown (ethan_cuffed). Below the table top the table hides him.
    sk = stance(weight='r', pelvis_x=-0.01, tilt=0.008, sh_y=1.44, sh_w=0.19, sh_tilt=0.01, waist=(0.148, 1.06))
    sit(sk, seat=0.45)
    sk['trouser'] = (0.17, 0.12, 0.10); sk['arm'] = (0.10, 0.095, 0.088)   # thick forearms: they read as two bars on the table
    sk['shoulder_l'] = (sk['shoulder_l'][0] + 0.006, sk['shoulder_l'][1] + 0.012)   # hunched: shoulders lifted toward the ears
    sk['shoulder_r'] = (sk['shoulder_r'][0] - 0.006, sk['shoulder_r'][1] + 0.016)
    # elbows on the table, just in front of its far edge (07b: the far edge sits at ~0.71 m on Ethan's plane), so the upper arms hang
    # straight down the sides and the torso keeps its width down to the edge (the table hides the rest). The forearms run toward
    # the camera along the table top, so on the standee plane they come in and down from the elbows as two bars on the table's grey,
    # meeting at the clasped hands: one block with knuckles on top, thick enough to read as hands (07b review: not a thin X)
    sk['elbow_l'] = (-0.2, 0.70); sk['elbow_r'] = (0.197, 0.702)
    sk['wrist_l'] = (-0.075, 0.618); sk['wrist_r'] = (0.072, 0.62); sk['hand_dir_l'] = (1.0, -0.15); sk['hand_dir_r'] = (-1.0, -0.15)
    sk['hand_scale'] = 0.55
    cx, cy = 0.0, 0.603
    clasp = [(cx - 0.088, cy + 0.012), (cx - 0.08, cy + 0.034), (cx - 0.058, cy + 0.044), (cx - 0.04, cy + 0.04), (cx - 0.026, cy + 0.047),
             (cx - 0.01, cy + 0.042), (cx + 0.006, cy + 0.048), (cx + 0.022, cy + 0.043), (cx + 0.038, cy + 0.047), (cx + 0.056, cy + 0.043),
             (cx + 0.078, cy + 0.034), (cx + 0.088, cy + 0.012), (cx + 0.082, cy - 0.02), (cx + 0.06, cy - 0.036), (cx + 0.02, cy - 0.042),
             (cx - 0.02, cy - 0.042), (cx - 0.06, cy - 0.036), (cx - 0.082, cy - 0.02)]
    sk.setdefault('extra', []).append(('arm', clasp))
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.02), shoe_front(sk['ankle_r'][0], out=0.02)]
    sk['neck_top'] = (sk['neck_top'][0], sk['neck_top'][1] - 0.04)                  # head lowered (as ethan_cuffed)
    hc = (sk['neck_top'][0] - 0.006, sk['neck_top'][1] + 0.07); sk['head'] = head(hc, w=0.150, h=0.228)
    dy = hc[1] - 1.655
    m = [(hc[0] - 0.084, 1.63), (hc[0] - 0.095, 1.675), (hc[0] - 0.092, 1.72), (hc[0] - 0.08, 1.755), (hc[0] - 0.058, 1.776), (hc[0] - 0.035, 1.774),
         (hc[0] - 0.018, 1.788), (hc[0] + 0.004, 1.782), (hc[0] + 0.026, 1.79), (hc[0] + 0.05, 1.779), (hc[0] + 0.072, 1.765), (hc[0] + 0.088, 1.735),
         (hc[0] + 0.097, 1.692), (hc[0] + 0.09, 1.632), (hc[0] + 0.074, 1.672), (hc[0], 1.694), (hc[0] - 0.072, 1.672)]
    sk['hair'] = [mv(wavy(m, 0.006, len(m), 2.1), 0, dy)]
    return figure(sk, 'casual')

def ethan_free():
    # court-3 corridor 09:20 (epilogue-dismissed, "That's it? I can... go?"): facing the camera, nothing in his hands, arms hanging
    # loose a little away from the body (no cuffs any more); still the hunch and the messy hair of ethan_cuffed, head up a touch
    sk = stance(weight='l', pelvis_x=-0.022, tilt=0.014, sh_y=1.44, sh_w=0.192, sh_tilt=0.012, feet=(0.10, 0.105), waist=(0.15, 1.06),
                elbow=(0.212, 1.105), wrist=(0.205, 0.862))
    sk['trouser'] = (0.17, 0.12, 0.10); sk['arm'] = (0.098, 0.084, 0.066)
    sk['hand_dir_l'] = (0.06, -1.0); sk['hand_dir_r'] = (-0.06, -1.0)   # open hands hanging, fingers a touch in toward the thigh (turned out they read as flippers)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.022), shoe_front(sk['ankle_r'][0], out=0.025)]
    sk['neck_base'] = (sk['neck_base'][0], sk['neck_base'][1] + 0.01); sk['neck_top'] = (sk['neck_top'][0], 1.592)
    hc = (sk['neck_top'][0] - 0.004, 1.662); sk['head'] = head(hc, w=0.150, h=0.228)
    m = [(hc[0] - 0.084, 1.637), (hc[0] - 0.095, 1.682), (hc[0] - 0.092, 1.727), (hc[0] - 0.08, 1.762), (hc[0] - 0.058, 1.783), (hc[0] - 0.035, 1.781),
         (hc[0] - 0.018, 1.795), (hc[0] + 0.004, 1.789), (hc[0] + 0.026, 1.797), (hc[0] + 0.05, 1.786), (hc[0] + 0.072, 1.772), (hc[0] + 0.088, 1.742),
         (hc[0] + 0.097, 1.699), (hc[0] + 0.09, 1.639), (hc[0] + 0.074, 1.679), (hc[0], 1.701), (hc[0] - 0.072, 1.679)]
    sk['hair'] = [wavy(m, 0.006, len(m), 2.1)]     # the same messy crown as at the holding door
    return figure(sk, 'casual')

FIG.update({'hale_seated': hale_seated(), 'lucas_seated_back': lucas_seated_back(), 'lucas_seated_phone': lucas_seated_phone(), 'victoria_front': victoria_front(),
            'hale_front': hale_front(), 'devin_front': devin_front(), 'devin_profile': devin_profile(),
            'logan_front': logan_front(), 'ethan_seated': ethan_seated(), 'ethan_free': ethan_free()})

def ethan_back():
    # sentencing 10:00 (epilogue-deal-*): standing at the defence table for the sentence, back to the gallery. The grey court suit
    # (court.py ethan #5b5f63) — a jacket hem, unlike the holding-door casual — and the same hunch and messy crown, seen from behind
    sk = stance(weight='l', pelvis_x=-0.022, tilt=0.014, sh_y=1.44, sh_w=0.192, sh_tilt=0.012, feet=(0.10, 0.10), waist=(0.15, 1.06),
                elbow=(0.2, 1.105), wrist=(0.188, 0.862))
    sk['hem'] = (0.775, 0.168, 0.164); sk['trouser'] = (0.17, 0.12, 0.10); sk['arm'] = (0.098, 0.084, 0.066)
    sk['shoes'] = shoe_back(sk['ankle_l'][0], out=-0.03) + shoe_back(sk['ankle_r'][0], out=0.028)
    sk['neck_base'] = (sk['neck_base'][0], sk['neck_base'][1] + 0.012); sk['neck_top'] = (sk['neck_top'][0], 1.585)
    hc = (sk['neck_top'][0] - 0.004, 1.652); sk['head'] = head(hc, w=0.150, h=0.228, ears=True)   # head lowered (hunch)
    m = [(hc[0] - 0.086, 1.59), (hc[0] - 0.095, 1.64), (hc[0] - 0.097, 1.69), (hc[0] - 0.09, 1.732), (hc[0] - 0.074, 1.762), (hc[0] - 0.05, 1.778),
         (hc[0] - 0.026, 1.776), (hc[0] - 0.008, 1.79), (hc[0] + 0.014, 1.783), (hc[0] + 0.036, 1.791), (hc[0] + 0.06, 1.776), (hc[0] + 0.08, 1.756),
         (hc[0] + 0.094, 1.722), (hc[0] + 0.099, 1.68), (hc[0] + 0.094, 1.632), (hc[0] + 0.084, 1.59),
         (hc[0] + 0.068, 1.562), (hc[0] + 0.048, 1.57), (hc[0] + 0.026, 1.556), (hc[0] + 0.004, 1.566), (hc[0] - 0.02, 1.553), (hc[0] - 0.042, 1.568),
         (hc[0] - 0.062, 1.558), (hc[0] - 0.076, 1.574)]
    sk['hair'] = [wavy(m[:16], 0.006, 16, 2.1) + m[16:]]     # uneven curly crown, a ragged nape over the collar
    return figure(sk, 'suit')

def judge_seated():
    # sentencing 10:00: the judge on the bench, facing the gallery; seated, only the head and the robe's shoulders clear the bench.
    # A robe: broad soft shoulders, wide sleeves; short grey hair combed back (court.py judge), no fringe
    sk = stance(weight='l', pelvis_x=-0.01, tilt=0.008, sh_y=1.45, sh_w=0.212, sh_tilt=0.006, feet=(0.10, 0.11), elbow=(0.245, 1.12),
                wrist=(0.2, 0.92), waist=(0.18, 1.07), hip_w=0.11)
    sk['arm'] = (0.15, 0.15, 0.13); sk['trouser'] = (0.19, 0.135, 0.112)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.02), shoe_front(sk['ankle_r'][0], out=0.024)]
    sk['neck_w'] = (0.15, 0.104, 0.096)
    sit(sk, seat=0.5)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.05); sk['head'] = head(hc, w=0.152, h=0.232, jaw=0.84)
    sk['hair'] = slick_back(hc)
    return figure(sk, 'suit')

FIG.update({'ethan_back': ethan_back(), 'judge_seated': judge_seated()})


def logan_back():
    # #433 Ep2 判決 06/04: Logan Price standing at the defence table for the verdict, back to the gallery. Same build as
    # logan_front (the squarest, nearly level padded shoulders, navy suit, standing straighter than Lucas); from behind the short
    # side part reads as a neat, tapered back-and-sides with a clean neckline above the collar (no layered nape, unlike Lucas)
    sk = stance(weight='r', pelvis_x=0.018, tilt=0.01, sh_y=1.475, sh_w=0.222, sh_tilt=0.004, feet=(0.10, 0.105), elbow=(0.228, 1.125),
                wrist=(0.206, 0.876), waist=(0.162, 1.085), hip_w=0.104)
    sk['hem'] = (0.78, 0.18, 0.176); sk['trouser'] = (0.18, 0.128, 0.108); sk['arm'] = (0.114, 0.096, 0.08)
    sk['shoes'] = shoe_back(sk['ankle_l'][0], out=-0.026, w=0.102) + shoe_back(sk['ankle_r'][0], out=0.03, w=0.102)
    sk['neck_w'] = (0.138, 0.102, 0.094)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.05); sk['head'] = head(hc, w=0.152, h=0.232, ears=True)
    y = hc[1]
    h = [(hc[0] - 0.08, y - 0.04), (hc[0] - 0.086, y + 0.0), (hc[0] - 0.084, y + 0.045), (hc[0] - 0.07, y + 0.088), (hc[0] - 0.046, y + 0.114),
         (hc[0] - 0.012, y + 0.126), (hc[0] + 0.026, y + 0.124), (hc[0] + 0.058, y + 0.11), (hc[0] + 0.078, y + 0.084), (hc[0] + 0.087, y + 0.044),
         (hc[0] + 0.086, y + 0.0), (hc[0] + 0.078, y - 0.04),
         (hc[0] + 0.06, y - 0.07), (hc[0] + 0.02, y - 0.082), (hc[0] - 0.02, y - 0.082), (hc[0] - 0.06, y - 0.07)]
    sk['hair'] = [wavy(h, 0.0012, len(h), 0.9)]
    return figure(sk, 'suit')

FIG.update({'logan_back': logan_back()})


# ---------------------------------------------------------------- #447 meeting room B (s1-b deposition, ep1 depo-rachel 週五 10:00)
def _woman_seated_back(sh_w=0.176, arms='table'):
    """a seated woman from behind (camera NE, all three on the corridor side face the window): narrower shoulders and hips than
    the men; arms='table' puts the forearms forward onto the table (elbows low, close to the waist), 'crossed' folds them, so
    from behind only the elbows stand out a little past the ribs at chest height"""
    sk = stance(weight='l', pelvis_x=-0.012, hip_y=0.90, tilt=0.01, sh_y=1.40, sh_w=sh_w, sh_tilt=0.008, feet=(0.08, 0.085),
                elbow=(0.172, 1.07), wrist=(0.162, 0.83), waist=(0.128, 1.03), hip_w=0.092)
    sit(sk, seat=0.47, back=True)
    sk['trouser'] = (0.16, 0.115, 0.095); sk['arm'] = (0.092, 0.078, 0.062); sk['hand_scale'] = 0.88
    sb = sk['shoulder_l'][1]
    if arms == 'table':
        sk['elbow_l'] = (-0.165, 0.79); sk['elbow_r'] = (0.168, 0.785)
        sk['wrist_l'] = (-0.075, 0.785); sk['wrist_r'] = (0.075, 0.78); sk['hand_dir_l'] = (1.0, 0.0); sk['hand_dir_r'] = (-1.0, 0.0)
    else:   # crossed: the forearms lie across the chest in front of her, the hands tucked at the opposite elbows (hidden behind her back)
        sk['elbow_l'] = (-0.212, sb - 0.25); sk['elbow_r'] = (0.214, sb - 0.245)
        sk['wrist_l'] = (0.03, sb - 0.21); sk['wrist_r'] = (-0.03, sb - 0.215); sk['hand_dir_l'] = (1.0, 0.1); sk['hand_dir_r'] = (-1.0, 0.1)
    sk['shoes'] = shoe_back(sk['ankle_l'][0], out=-0.026, w=0.075) + shoe_back(sk['ankle_r'][0], out=0.026, w=0.075)
    sk['neck_w'] = (0.11, 0.085, 0.075)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.045); sk['head'] = head(hc, w=0.142, h=0.215)
    return sk, hc

def rachel_seated_back():
    # 6.1 不對稱鮑伯: chin-length, parted on her left; the side nearest the camera (her right, screen right from behind) tucked
    # behind the ear, so from behind the bob ends level with the jaw on screen left and rises to the ear on screen right
    sk, (x, y) = _woman_seated_back()
    b = [(0.0, 0.124), (0.046, 0.118), (0.076, 0.096), (0.091, 0.06), (0.093, 0.02), (0.088, -0.012), (0.072, -0.03), (0.05, -0.062),
         (0.02, -0.078), (-0.02, -0.084), (-0.06, -0.088), (-0.098, -0.09), (-0.104, -0.05), (-0.1, 0.0), (-0.094, 0.05), (-0.078, 0.092),
         (-0.046, 0.117)]
    sk['hair'] = [wavy([(x + u, y + v) for u, v in b], 0.0015, len(b), 0.8)]
    return figure(sk, 'suit')

def morrow_seated_back():
    # 6.1 赤褐低馬尾, 常見雙臂交抱: the hair pulled smooth to a low tie at the nape, the tail hanging between the shoulder blades
    sk, (x, y) = _woman_seated_back(sh_w=0.18, arms='crossed')
    cap = [(0.0, 0.122), (0.045, 0.116), (0.074, 0.094), (0.084, 0.055), (0.084, 0.01), (0.074, -0.03), (0.04, -0.062), (0.018, -0.07),
           (-0.018, -0.07), (-0.04, -0.062), (-0.074, -0.03), (-0.084, 0.01), (-0.084, 0.055), (-0.074, 0.094), (-0.045, 0.116)]
    # a thick tail, swung a little to her left (screen right from behind, the side the NE camera sees), so it fills the nape
    # beside the neck: from behind, a tail straight down the spine hides inside the neck and back
    tail = [(-0.026, -0.06), (0.03, -0.06), (0.05, -0.1), (0.062, -0.15), (0.056, -0.2), (0.04, -0.235), (0.022, -0.242), (0.006, -0.226),
            (-0.008, -0.19), (-0.022, -0.14), (-0.03, -0.1)]
    tie = [(-0.026, -0.058), (0.026, -0.058), (0.027, -0.078), (-0.027, -0.078)]
    sk['hair'] = [[(x + u, y + v) for u, v in cap], wavy([(x + u, y + v) for u, v in tail], 0.002, len(tail), 1.7), [(x + u, y + v) for u, v in tie]]
    return figure(sk, 'suit')

def steno_seated_back():
    # court reporter at the steno machine (court.py 'bun'): forearms forward and down to the keys, a round bun high on the crown (it has to clear the
    # head's outline to show in silhouette) reads her at a glance against Rachel's bob
    sk, (x, y) = _woman_seated_back(sh_w=0.172)
    sk['elbow_l'] = (-0.16, 0.81); sk['elbow_r'] = (0.162, 0.805); sk['wrist_l'] = (-0.07, 0.74); sk['wrist_r'] = (0.07, 0.735)
    cap = [(0.0, 0.12), (0.044, 0.114), (0.072, 0.092), (0.082, 0.055), (0.082, 0.012), (0.072, -0.028), (0.045, -0.055),
           (-0.045, -0.055), (-0.072, -0.028), (-0.082, 0.012), (-0.082, 0.055), (-0.072, 0.092), (-0.044, 0.114)]
    sk['hair'] = [[(x + u, y + v) for u, v in cap], disc((x + 0.004, y + 0.128), 0.046, 14)]
    return figure(sk, 'casual')

def lucas_seated_front():
    # deposition: Lucas at the window side facing the witness (3/4 to the NE camera), forearms on the table like hale_seated;
    # the same centre-parted curtain fringe as lucas_front
    sk = stance(weight='l', pelvis_x=-0.01, tilt=0.008, sh_y=1.452, sh_w=0.2, sh_tilt=0.008, waist=(0.158, 1.07))
    sit(sk, seat=0.47)
    sk['trouser'] = (0.18, 0.13, 0.112); sk['arm'] = (0.112, 0.095, 0.082)
    sk['elbow_l'] = (-0.2, 0.80); sk['elbow_r'] = (0.204, 0.805)
    sk['wrist_l'] = (-0.07, 0.79); sk['wrist_r'] = (0.066, 0.795); sk['hand_dir_l'] = (1.0, -0.15); sk['hand_dir_r'] = (-1.0, -0.15)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.02), shoe_front(sk['ankle_r'][0], out=0.025)]
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.05); sk['head'] = head(hc, w=0.150, h=0.226)
    fr = [(-0.081, -0.012), (-0.092, -0.024), (-0.095, 0.028), (-0.086, 0.076), (-0.06, 0.111), (-0.025, 0.125), (0.0, 0.12), (0.025, 0.126),
          (0.06, 0.112), (0.086, 0.076), (0.095, 0.028), (0.092, -0.024), (0.081, -0.012), (0.07, 0.028), (0.0, 0.048), (-0.07, 0.028)]
    sk['hair'] = [wavy([(hc[0] + u, hc[1] + v) for u, v in fr], 0.003, len(fr), 0.7)]
    return figure(sk, 'suit')

FIG.update({'rachel_seated_back': rachel_seated_back(), 'morrow_seated_back': morrow_seated_back(), 'steno_seated_back': steno_seated_back(),
            'lucas_seated_front': lucas_seated_front()})


# 會議室 B 乙機位（設計師 12-08：越過盧卡斯的肩拍瑞秋正面）：走廊側三人正面，窗側兩人背影
def _front_of(sk, hair_flip=True):
    """back skeleton -> front: the outline is the same body; shoes turn to the camera and asymmetric hair mirrors (her right
    is screen right from behind, screen left from the front)"""
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.015, w=0.075, toe=0.018), shoe_front(sk['ankle_r'][0], out=0.018, w=0.075, toe=0.018)]
    if hair_flip: sk['hair'] = [flip(h) for h in sk['hair']]
    return sk

def rachel_seated_front():
    # the witness, facing the video camera; forearms on the table, hands together (frame 14). Bob mirrored: the tucked side
    # (her right) is screen left from the front
    sk, (x, y) = _woman_seated_back()
    b = [(0.0, 0.124), (0.046, 0.118), (0.076, 0.096), (0.091, 0.06), (0.093, 0.02), (0.088, -0.012), (0.072, -0.03), (0.05, -0.062),
         (0.02, -0.078), (-0.02, -0.082), (-0.055, -0.084), (-0.082, -0.076), (-0.097, -0.05), (-0.1, 0.0), (-0.094, 0.05), (-0.078, 0.092),
         (-0.046, 0.117)]
    sk['hair'] = [wavy([(x + u, y + v) for u, v in b], 0.0015, len(b), 0.8)]
    sk['elbow_l'] = (-0.17, 0.80); sk['elbow_r'] = (0.172, 0.795)
    sk['wrist_l'] = (-0.05, 0.79); sk['wrist_r'] = (0.05, 0.79); sk['hand_dir_l'] = (1.0, -0.1); sk['hand_dir_r'] = (-1.0, -0.1)
    return figure(_front_of(sk), 'suit')

def morrow_seated_front():
    # 雙臂交抱 from the front: the folded forearms make a level band across the chest, the elbows stand out past the ribs; the low
    # ponytail hides behind her head, so from the front the hair is a smooth pulled-back cap
    sk, (x, y) = _woman_seated_back(sh_w=0.18, arms='crossed')
    cap = [(0.0, 0.122), (0.045, 0.116), (0.074, 0.094), (0.084, 0.055), (0.084, 0.01), (0.078, -0.02), (0.06, -0.03),
           (-0.06, -0.03), (-0.078, -0.02), (-0.084, 0.01), (-0.084, 0.055), (-0.074, 0.094), (-0.045, 0.116)]
    sk['hair'] = [[(x + u, y + v) for u, v in cap]]
    sb = sk['shoulder_l'][1]
    sk['extra'] = sk.get('extra', []) + [('arm', [(-0.2, sb - 0.2), (0.2, sb - 0.205), (0.205, sb - 0.285), (-0.205, sb - 0.28)])]
    return figure(_front_of(sk, hair_flip=False), 'suit')

def steno_seated_front():
    # the court reporter facing the camera (turned toward the witness), forearms down to the steno keys; the bun on the crown
    sk, (x, y) = _woman_seated_back(sh_w=0.172)
    sk['elbow_l'] = (-0.16, 0.81); sk['elbow_r'] = (0.162, 0.805); sk['wrist_l'] = (-0.07, 0.74); sk['wrist_r'] = (0.07, 0.735)
    cap = [(0.0, 0.12), (0.044, 0.114), (0.072, 0.092), (0.082, 0.055), (0.082, 0.012), (0.076, -0.02), (0.06, -0.03),
           (-0.06, -0.03), (-0.076, -0.02), (-0.082, 0.012), (-0.082, 0.055), (-0.072, 0.092), (-0.044, 0.114)]
    sk['hair'] = [[(x + u, y + v) for u, v in cap], disc((x + 0.004, y + 0.128), 0.046, 14)]
    return figure(_front_of(sk, hair_flip=False), 'casual')

def hale_seated_back():
    # Marcus at the window side, from behind: wide build, forearms on the table (elbows low by the waist), silver hair combed back
    sk = stance(weight='l', pelvis_x=-0.01, tilt=0.008, sh_y=1.455, sh_w=0.218, sh_tilt=0.008, waist=(0.165, 1.07), hip_w=0.108)
    sit(sk, seat=0.47, back=True)
    sk['trouser'] = (0.19, 0.135, 0.112); sk['arm'] = (0.118, 0.1, 0.082)
    sk['elbow_l'] = (-0.2, 0.805); sk['elbow_r'] = (0.202, 0.80)
    sk['wrist_l'] = (-0.09, 0.80); sk['wrist_r'] = (0.09, 0.795); sk['hand_dir_l'] = (1.0, 0.0); sk['hand_dir_r'] = (-1.0, 0.0)
    sk['shoes'] = shoe_back(sk['ankle_l'][0], out=-0.03, w=0.1) + shoe_back(sk['ankle_r'][0], out=0.03, w=0.1)
    sk['neck_w'] = (0.142, 0.106, 0.098)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.05); sk['head'] = head(hc, w=0.156, h=0.236, jaw=0.84)
    sk['hair'] = slick_back(hc)
    return figure(sk, 'suit')

FIG.update({'rachel_seated_front': rachel_seated_front(), 'morrow_seated_front': morrow_seated_front(),
            'steno_seated_front': steno_seated_front(), 'hale_seated_back': hale_seated_back()})


# ---------------------------------------------------------------- #447 DA office (ep1 plea-morrow 週五 15:30): both in profile across the table
def _rotp(pts, c, deg):
    t = math.radians(deg); return [(c[0] + (x - c[0]) * math.cos(t) - (y - c[1]) * math.sin(t), c[1] + (x - c[0]) * math.sin(t) + (y - c[1]) * math.cos(t)) for x, y in pts]

def _seated_profile(lean=10.0, arms='table', s=1.0, shoe='man'):
    """a seated figure in right profile (faces screen right, x forward, y up, metres): seat 0.47, hips at the back of the seat,
    thighs level to the knee, shins straight down; the torso pivots `lean` degrees forward (+) or back (-) about the hip.
    arms='table': upper arm down and a little forward, forearm flat on the table top (0.75 m), hand flat; 'crossed': forearm
    across the chest (the far arm hidden behind it), hand tucked at the far elbow"""
    P_ = []; H = (0.0, 0.55); r = lambda pts: _rotp(pts, H, -lean)
    for kx, ax in ((0.02, 0.04), (0.0, 0.0)):   # far leg first (a little forward), then the near leg
        K, An = (0.44 + kx, 0.53), (0.47 + ax, 0.085)
        P_.append(('leg', [(-0.07, 0.62), (0.08, 0.625), (K[0] - 0.02, K[1] + 0.06), (K[0] + 0.05, K[1] + 0.03), (K[0] + 0.055, K[1] - 0.04),
                           (K[0] - 0.03, K[1] - 0.06), (0.05, 0.47), (-0.09, 0.47), (-0.115, 0.53)]))
        P_.append(('leg', seg(K, An, 0.112, 0.092, bulge=0.012, at=0.35, lean=0.4)))
        if shoe == 'man':
            P_.append(('shoe', [(An[0] - 0.06, 0.095), (An[0] + 0.03, 0.095), (An[0] + 0.1, 0.06), (An[0] + 0.185, 0.04), (An[0] + 0.2, 0.018),
                                (An[0] + 0.195, 0.0), (An[0] - 0.065, 0.0), (An[0] - 0.072, 0.03)]))
        else:   # low block heel, pointed toe
            P_.append(('shoe', [(An[0] - 0.05, 0.09), (An[0] + 0.03, 0.085), (An[0] + 0.12, 0.035), (An[0] + 0.17, 0.012), (An[0] + 0.165, 0.0),
                                (An[0] - 0.01, 0.0), (An[0] - 0.03, 0.025), (An[0] - 0.045, 0.025), (An[0] - 0.05, 0.0), (An[0] - 0.065, 0.0), (An[0] - 0.068, 0.04)]))
    # torso: devin_profile's back/chest line moved onto the seat and leaned about the hip (jacket hem over the seat at the back)
    tor = [(-0.035, 1.185), (-0.09, 1.145), (-0.112, 1.07), (-0.11, 0.95), (-0.088, 0.81), (-0.095, 0.70), (-0.12, 0.6), (-0.125, 0.5),
           (-0.06, 0.47), (0.04, 0.47), (0.11, 0.53), (0.1, 0.6), (0.087, 0.70), (0.097, 0.83), (0.112, 0.95), (0.108, 1.05), (0.08, 1.13), (0.045, 1.18)]
    P_.append(('torso', r(tor)))
    nb, nt = r([(0.0, 1.15)])[0], r([(0.03, 1.24)])[0]; nt = (nt[0] - 0.012 * lean / 10, nt[1])   # the head stays nearly upright
    P_.append(('neck', [(nb[0] - 0.055, nb[1]), (nb[0] + 0.05, nb[1]), (nt[0] + 0.045, nt[1]), (nt[0] - 0.045, nt[1])]))
    hc = (nt[0] + 0.01, nt[1] + 0.065)
    S = r([(-0.005, 1.08)])[0]
    if arms == 'table':
        E, W = (S[0] + 0.12, 0.80), (S[0] + 0.36, 0.79)
        P_.append(('arm', seg(S, E, 0.1, 0.086, bulge=0.012, at=0.35)))
        P_.append(('arm', disc(E, 0.043)))
        P_.append(('forearm', seg(E, W, 0.084, 0.064, bulge=0.008, at=0.3)))
        P_.append(('forearm', place([(0.0, 0.024), (0.05, 0.027), (0.11, 0.024), (0.155, 0.018), (0.176, 0.006), (0.174, -0.012),
                                     (0.12, -0.02), (0.05, -0.024), (0.0, -0.024)], W, (1.0, 0.0))))
    else:   # crossed: elbow by the ribs, forearm up across the chest to the far elbow
        E = (S[0] + 0.03, S[1] - 0.22); W = (E[0] + 0.12, E[1] + 0.03)
        P_.append(('arm', seg(S, E, 0.096, 0.082, bulge=0.01, at=0.35)))
        P_.append(('arm', disc(E, 0.041)))
        P_.append(('forearm', seg(E, W, 0.085, 0.08, bulge=0.006, at=0.3)))   # ends just past the chest: the hand is tucked under the far arm
    P_.append(('torso', disc(S, 0.06, 14)))
    if s != 1.0: P_ = [(k, [(x * s, y * s) for x, y in pts]) for k, pts in P_]; hc = (hc[0] * s, hc[1] * s)
    return P_, hc

_PROF = [(-0.108, 0.0), (-0.106, 0.05), (-0.088, 0.095), (-0.05, 0.122), (0.0, 0.128), (0.045, 0.113), (0.074, 0.08), (0.087, 0.045),
         (0.089, 0.028), (0.084, 0.012), (0.096, -0.01), (0.108, -0.03), (0.114, -0.039), (0.108, -0.047), (0.094, -0.05),
         (0.094, -0.058), (0.09, -0.067), (0.093, -0.076), (0.084, -0.087), (0.091, -0.1), (0.084, -0.115), (0.055, -0.124),
         (0.018, -0.12), (-0.03, -0.09), (-0.075, -0.066), (-0.1, -0.036)]

def lucas_seated_profile():
    # leaning in over the table toward Morrow (screen right), forearms on the table; short hair with the curtain fringe
    # (lucas_front) falling to the brow, close at the nape
    P_, hc = _seated_profile(lean=12.0, arms='table')
    P_.append(('head', [(hc[0] + x, hc[1] + y) for x, y in _PROF]))
    hair = [(-0.106, -0.035), (-0.118, 0.03), (-0.112, 0.09), (-0.088, 0.13), (-0.05, 0.152), (0.0, 0.156), (0.045, 0.144), (0.074, 0.116),
            (0.09, 0.08), (0.086, 0.062), (0.066, 0.07), (0.03, 0.09), (-0.02, 0.075), (-0.06, 0.03), (-0.075, -0.035), (-0.092, -0.055)]
    P_.append(('hair', wavy([(hc[0] + x, hc[1] + y) for x, y in hair], 0.0015, len(hair), 0.4)))
    return P_

def morrow_seated_profile():
    # across from Lucas facing screen left (mirrored): sitting back, arms crossed (6.1 常見雙臂交抱); auburn hair pulled smooth
    # to a low tie at the nape, the tail down the back of the neck
    P_, hc = _seated_profile(lean=-4.0, arms='crossed', s=0.94, shoe='woman')
    k = 0.94
    P_.append(('head', [(hc[0] + x * k, hc[1] + y * k) for x, y in _PROF]))
    cap = [(-0.1, -0.06), (-0.114, 0.0), (-0.11, 0.06), (-0.09, 0.105), (-0.05, 0.135), (0.0, 0.142), (0.045, 0.128), (0.072, 0.098),
           (0.082, 0.07), (0.06, 0.088), (0.02, 0.1), (-0.03, 0.085), (-0.07, 0.04), (-0.085, -0.02), (-0.09, -0.06)]
    tail = [(-0.098, -0.05), (-0.13, -0.06), (-0.152, -0.1), (-0.158, -0.16), (-0.148, -0.215), (-0.13, -0.235), (-0.118, -0.2),
            (-0.112, -0.14), (-0.1, -0.085)]
    tie = [(-0.09, -0.042), (-0.132, -0.05), (-0.136, -0.074), (-0.094, -0.068)]
    for kind, pts in (('hair', cap), ('hair', wavy(tail, 0.002, len(tail), 1.7)), ('hair', tie)):
        P_.append((kind, [(hc[0] + x * k, hc[1] + y * k) for x, y in pts]))
    return [(kd, flip(pts)) for kd, pts in P_]

FIG.update({'lucas_seated_profile': lucas_seated_profile(), 'morrow_seated_profile': morrow_seated_profile()})


# ---------------------------------------------------------------- #447 closing (結辯) P: the prosecution's rebuttal
def morrow_front():
    # Morrow on her feet at the prosecution table for the rebuttal, facing the jury (3/4 to the P camera): trouser suit, weight on her
    # left leg; 6.1 赤褐低馬尾 — from the front a smooth pulled-back cap, the low tail just showing past her right jaw
    sk = stance(weight='l', pelvis_x=-0.02, hip_y=0.9, tilt=0.014, sh_y=1.385, sh_w=0.176, sh_tilt=0.01, feet=(0.075, 0.09),
                elbow=(0.172, 1.06), wrist=(0.158, 0.83), waist=(0.118, 1.04), hip_w=0.094)
    sk['trouser'] = (0.16, 0.115, 0.095); sk['arm'] = (0.09, 0.076, 0.06); sk['hand_scale'] = 0.88
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.012, w=0.074, toe=0.02), shoe_front(sk['ankle_r'][0], out=0.016, w=0.074, toe=0.02)]
    sk['neck_w'] = (0.11, 0.085, 0.075)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.045); sk['head'] = head(hc, w=0.142, h=0.215)
    x, y = hc
    cap = [(0.0, 0.122), (0.045, 0.116), (0.074, 0.094), (0.084, 0.055), (0.084, 0.01), (0.078, -0.02), (0.06, -0.03),
           (-0.06, -0.03), (-0.078, -0.02), (-0.084, 0.01), (-0.084, 0.055), (-0.074, 0.094), (-0.045, 0.116)]
    tail = [(-0.07, -0.05), (-0.095, -0.06), (-0.108, -0.1), (-0.106, -0.15), (-0.094, -0.18), (-0.084, -0.15), (-0.08, -0.1)]
    sk['hair'] = [[(x + u, y + v) for u, v in cap], wavy([(x + u, y + v) for u, v in tail], 0.002, len(tail), 1.1)]
    return figure(sk, 'suit')

FIG.update({'morrow_front': morrow_front()})

def rosa_front():
    # #447 事務所回報 19:00（job-rosa）: Rosa back from the field, stopping Lucas in the corridor, facing the camera. Cast 6.1:
    # 貼頭短捲髮＋皮夾克立領 — a short leather jacket (hem at the hip, straight sides, a stand collar that widens the neck), trousers,
    # the phone always in her hand (right hand, held low in front of the hip); 46, a former detective's square stance, weight even
    sk = stance(weight='l', pelvis_x=-0.012, hip_y=0.9, tilt=0.008, sh_y=1.39, sh_w=0.184, sh_tilt=0.006, feet=(0.095, 0.1),
                elbow=(0.186, 1.07), wrist=(0.166, 0.84), waist=(0.13, 1.04), hip_w=0.098)
    sk['hem'] = (0.86, 0.15, 0.152); sk['hem_line'] = True
    sk['trouser'] = (0.162, 0.118, 0.098); sk['arm'] = (0.098, 0.082, 0.066); sk['hand_scale'] = 0.9
    # 手機永遠在手上：she holds it out toward Lucas (screen right), forearm up and out at chest height, so the phone clears the body
    sk['elbow_r'] = (sk['shoulder_r'][0] + 0.03, 1.1); sk['wrist_r'] = (sk['shoulder_r'][0] + 0.19, 1.0); sk['hand_dir_r'] = (0.95, -0.3)
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.016, w=0.08), shoe_front(sk['ankle_r'][0], out=0.02, w=0.08)]
    sk['neck_w'] = (0.15, 0.12, 0.09)                                                             # stand collar
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.045); sk['head'] = head(hc, w=0.144, h=0.214)
    sk['hair'] = curly(hc, w=0.15, top=0.112, seed=2.7)                                          # tight curls close to the head
    px, py = sk['wrist_r']
    sk['extra'] = [('acc', [(px + 0.03, py + 0.012), (px + 0.175, py - 0.012), (px + 0.17, py - 0.045), (px + 0.025, py - 0.022)])]   # phone held out flat, screen up
    return figure(sk, 'casual')

FIG.update({'rosa_front': rosa_front()})

def jade_front():
    # #447 Ep1 epilogue (smear, envelope): Jade Morris, financial reporter, 35 (cast 6.2): short cropped natural hair, an olive utility
    # blazer over a black top — structured shoulders, hip-length, patch pockets that widen the hem a touch — with a press lanyard.
    # Standing across the desk facing the camera, a reporter's notebook in the left hand at the hip; the badge reads only as a
    # small card hanging off-centre below the collar line (silhouette: it breaks the left lapel edge)
    sk = stance(weight='r', pelvis_x=-0.016, hip_y=0.92, tilt=0.012, sh_y=1.4, sh_w=0.19, sh_tilt=0.01, feet=(0.09, 0.1),
                elbow=(0.19, 1.08), wrist=(0.17, 0.85), waist=(0.128, 1.05), hip_w=0.1)
    sk['hem'] = (0.84, 0.162, 0.17); sk['hem_line'] = True
    sk['trouser'] = (0.15, 0.112, 0.094); sk['arm'] = (0.096, 0.08, 0.064); sk['hand_scale'] = 0.88
    sk['shoes'] = [shoe_front(sk['ankle_l'][0], out=-0.018, w=0.078), shoe_front(sk['ankle_r'][0], out=0.018, w=0.078)]
    sk['neck_w'] = (0.118, 0.09, 0.08)
    hc = (sk['neck_top'][0], sk['neck_top'][1] + 0.045); sk['head'] = head(hc, w=0.142, h=0.212)
    sk['hair'] = curly(hc, w=0.148, top=0.1, seed=4.3)                                           # cropped close
    lx, ly = sk['wrist_l']
    sk['extra'] = [('acc', [(lx - 0.035, ly + 0.02), (lx + 0.045, ly + 0.02), (lx + 0.045, ly - 0.1), (lx - 0.035, ly - 0.1)])]   # notebook
    return figure(sk, 'suit')

FIG.update({'jade_front': jade_front()})

def lucas_seated_letter():
    # #447 Ep1 epilogue-letter (two weeks on, 09:10): Lucas at the desk from behind, reading Ethan's letter — the sheet is held up
    # in the right hand beside the shoulder, leaning back, so it clears the silhouette and reads as paper (cfg 'paper' colour)
    parts = list(FIG['lucas_seated_back'])
    parts.append(('paper', [(0.12, 0.80), (0.33, 0.77), (0.38, 1.06), (0.17, 1.09)]))
    return parts

def lucas_back_envelope():
    # #447 Ep1 epilogue-envelope (copy room, Thursday 20:40): Lucas from behind at the copier, the unmarked manila envelope in the
    # right hand at his side, held by one corner so most of it clears the thigh (cfg 'paper' = kraft under the room's light)
    parts = list(FIG['lucas_back'])
    parts.append(('paper', [(0.2, 0.83), (0.43, 0.79), (0.45, 0.63), (0.22, 0.67)]))
    return parts

FIG.update({'lucas_seated_letter': lucas_seated_letter(), 'lucas_back_envelope': lucas_back_envelope()})

# 第二版人形（figs2.py）蓋掉同名的舊骨架版；figs2 沒畫的（第二集專用）照舊
from figs2 import build as _build2  # noqa: E402
FIG.update(_build2())

def top_of(parts): return max(y for _, pts in parts for _, y in pts)
