"""wardrobe.npz 的來源：MakeHuman 系統與社群服裝（CC0 1.0），套到 bodies.npz 的體型上，存成沒擺姿勢時的網格和骨架權重。
只有要加衣服或換體型時才重跑：pip install anny torch，再下載 npm ara3d-data 1.4.0（只讀資料檔）。
  python3 make_wardrobe.py 解開後的/package/assets"""
import gzip, json, os, struct, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SUIT, DBL, FSUIT, FDBL = 'outfit_male_elegantsuit01', 'outfit_toigo_male_double-breasted_suit', 'outfit_toigo_female_suit', 'outfit_toigo_female_double-breasted_suit'
FSKIRT, WORK, FIELD, TEE = 'outfit_female_elegantsuit01', 'outfit_male_casualsuit01', 'outfit_male_casualsuit05', 'outfit_male_casualsuit06'
SHOE, PUMP = 'shoes_shoes01', 'shoes_shoes05'
WEAR = {   # 體型 → 用得到的衣服
    'lucas': (SUIT, SHOE), 'man': (SUIT, DBL, WORK, SHOE), 'bigman': (DBL, SUIT, SHOE), 'ethan': (SUIT, WORK, FIELD, TEE, SHOE),
    'woman': (FSUIT, FSKIRT, FDBL, SHOE, PUMP), 'morrow': (FDBL, FSUIT, SHOE, PUMP), 'rachel': (FSUIT, FDBL, SHOE, PUMP)}
TYPES = dict(Float32Array='<f4', Uint32Array='<u4', Uint16Array='<u2', Int16Array='<i2', Int8Array='i1', Uint8Array='u1')

def pack(path):
    b = gzip.open(path).read(); n = struct.unpack('<I', b[4:8])[0]; m = json.loads(b[8:8 + n]); d = b[8 + n:]
    return m['meta'], {a['name']: np.frombuffer(d, TYPES[a['type']], a['length'], a['offset']) for a in m['arrays']}

def full_bodies():
    """和 bodies.npz 同一組體型，但留下衣服要對位的輔助點（19158 點）"""
    import anny, torch
    from make_bodies import B
    m = anny.Anny(topology='anny-full').to(dtype=torch.float32); P = torch.eye(4)[None, None].repeat(1, m.bone_count, 1, 1)
    v = {n: m(pose_parameters=P, phenotype_kwargs={k: torch.tensor([x]) for k, x in zip(m.phenotype_labels, B[n])})['rest_vertices'][0].numpy() for n in WEAR}
    return v, m.vertex_bone_indices.numpy(), m.vertex_bone_weights.numpy()

def fit(v, wi, ww, meta, a):
    u = np.c_[v[:, 0], v[:, 2], -v[:, 1]] * 10   # MakeHuman：公寸、y 向上
    s = np.array([abs(u[q[0]][k] - u[q[1]][k]) / q[2] if q else 1 for k, q in enumerate(meta.get('scale') or [None] * 3)])
    r = a['refs'].reshape(-1, 3).astype(int); w = a['weights'].reshape(-1, 3)
    p = (u[r] * w[..., None]).sum(1) + a['offsets'].reshape(-1, 3) * s; p = np.c_[p[:, 0], -p[:, 2], p[:, 1]] / 10
    W = np.zeros((len(p), wi.max() + 1)); c = np.clip(w, 0, None); c = c / c.sum(1, keepdims=True); row = np.arange(len(p))
    for k in range(3):
        for j in range(wi.shape[1]): np.add.at(W, (row, wi[r[:, k], j]), c[:, k] * ww[r[:, k], j])
    i = np.argsort(-W, 1)[:, :6]; x = np.take_along_axis(W, i, 1); return p, i.astype(np.uint8), (x / x.sum(1, keepdims=True)).astype(np.float16)

def no_sock(p, f):
    """女鞋去掉襪筒：裙裝露出的是腿，不是短襪"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.vstack([f[:, :2], f[:, 1:]]).astype(int); lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(p),) * 2), directed=False)[1]
    top = np.array([p[lab == k, 2].max() - p[:, 2].min() for k in range(lab.max() + 1)]); return f[top[lab[f[:, 0]]] < .13]

def triangles(a):
    f, i, t = a['faceVerts'].astype(int), 0, []
    for n in a['faceSizes'].astype(int):
        q = f[i:i + n]; i += n; t += [[q[0], q[j], q[j + 1]] for j in range(1, n - 1) if len({q[0], q[j], q[j + 1]}) == 3]
    return np.array(t, np.uint16)

if __name__ == '__main__':
    from scipy.spatial import cKDTree
    D = np.load(os.path.join(HERE, 'bodies.npz')); V, wi, ww = full_bodies(); idx = cKDTree(V['lucas']).query(D['lucas_v'])[1]; out = {}
    for f in sorted({f for fs in WEAR.values() for f in fs}):
        meta, a = pack(os.path.join(sys.argv[1], 'proxies', f + '.pack')); hide = np.zeros(19158, bool); hide[a['deleteVerts'].astype(int)] = True
        out[f + '|f'] = triangles(a); out[f + '|hide'] = np.flatnonzero(hide[idx]).astype(np.uint16)
        for b, fs in WEAR.items():
            if f in fs: p, i, w = fit(V[b], wi, ww, meta, a); out[f'{f}|{b}|v'] = p.astype(np.float32); out[f + '|i'] = i; out[f + '|w'] = w
        if f == PUMP: out[f + '|f'] = no_sock(p, out[f + '|f'])
    np.savez_compressed(os.path.join(HERE, 'wardrobe.npz'), **out); print(len(out), os.path.getsize(os.path.join(HERE, 'wardrobe.npz')) // 1024, 'KB')
