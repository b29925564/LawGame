# 人物立牌：把示意圖用的人形（figs.py、standee.py，場景光影 #2 的 standee-mock v2）各畫成一張透明 PNG，
# 遊戲裡照 src/ui/plates/standees.json 疊在底圖上。
#   python3 tools/standee/render.py [組 …]   （給了組就只重畫那幾組，其他照舊）
# 輸出：src/ui/plates/standee/<組>-<人>-<desktop|phone>.png 和 src/ui/plates/standees.json
# 座標（feet_px / crown_px）是 2304×1440 算圖解析度；桌機底圖 1440×900，手機底圖是裁切 phone_crop_px 之後縮成 720×1280。
# 顏色、邊光是 cfg-*.json（身體 #07090c、每人最多一條邊光）。線性光裡疊、4 倍超取樣再縮小，和示意圖一樣；
# 這裡只輸出人（預乘色除回 alpha），底圖由瀏覽器疊。
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from standee import SS, fig_mask, shade, lin2srgb  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'src', 'ui', 'plates')
# 瀏覽器在 sRGB 裡疊圖，示意圖是在線性光裡疊：半透明的邊緣像素（深色身體疊在較亮的底上）會比示意圖暗一點。
# alpha 取 1-(1-a)^0.55 補回來（對 #07090c 這種近黑的身體，疊出來的值最接近線性光；對示意圖逐點比，離群像素減半）。
EDGE = 0.55
SIZE = {'desktop': (1440, 900), 'phone': (720, 1280)}


def layer(person, tag, cfg):
    R = cfg['frames_res']
    if tag == 'desktop':
        sc, ox = 1440 / R[0], 0
    else:
        x0c, _, x1c, _ = cfg['phone_crop_px']
        sc, ox = 720 / (x1c - x0c), x0c
    f = dict(person)
    f['_feet'] = ((person['feet_px'][0] - ox) * sc, person['feet_px'][1] * sc)
    f['_crown'] = ((person['crown_px'][0] - ox) * sc, person['crown_px'][1] * sc)
    mk, x0, y0, f['_hm'], f['_hip'], f['_foot'] = fig_mask(f['fig'], f['_feet'], f['_crown'], f['h'], SIZE[tag], f.get('flip', False))
    f['_mask'] = mk
    f['_reach'] = 0.30 * (f['_feet'][1] - f['_crown'][1]) / 1.78 * SS
    if 'rim_above' in person:   # 底圖 y（算圖像素）：這條線以下照不到燈（桌面底下的腿和鞋），不畫邊光
        f['_rim_rows'] = int((person['rim_above'] * sc - y0) * SS)
    if 'tone' in person:   # 身上的明暗（tone.py，算圖解析度）：每個超取樣點取底圖上同一個位置的顏色
        im = Image.open(os.path.join(HERE, person['tone'])).convert('RGB'); k = im.size[0] / R[0]
        xs = ((x0 + (np.arange(mk.shape[1]) + .5) / SS) / sc + ox) * k; ys = (y0 + (np.arange(mk.shape[0]) + .5) / SS) / sc * k
        f['_tone'] = np.asarray(im)[np.clip(ys, 0, im.size[1] - 1).astype(int)[:, None], np.clip(xs, 0, im.size[0] - 1).astype(int)[None]] / 255
    col, m = shade(f, sc / (1440 / R[0]))
    hs, ws = m.shape
    h, w = hs // SS, ws // SS
    prem = (col * m[..., None]).reshape(h, SS, w, SS, 3).mean((1, 3))
    al = m.reshape(h, SS, w, SS).mean((1, 3))
    straight = np.where(al[..., None] > 1e-6, prem / np.maximum(al[..., None], 1e-6), 0)
    rgb = (lin2srgb(straight) * 255 + 0.5).astype(np.uint8)
    edge = 1 - (1 - al) ** EDGE
    if person.get('occ'):   # 桌椅擋在人前面的地方（場景深度比人近，occ/*.png 是算圖解析度的 2 倍，白＝擋住）：照面積比例扣掉 alpha
        om = Image.open(os.path.join(HERE, person['occ'])).convert('L'); k = om.size[0] / R[0]
        box = ((x0 / sc + ox) * k, y0 / sc * k, ((x0 + w) / sc + ox) * k, (y0 + h) / sc * k)
        pad = int(max(0, -box[0], -box[1], box[2] - om.size[0], box[3] - om.size[1])) + 2   # 畫面外：沒有東西擋
        if pad > 2:
            big = Image.new('L', (om.size[0] + 2 * pad, om.size[1] + 2 * pad), 0); big.paste(om, (pad, pad)); om = big
            box = tuple(v + pad for v in box)
        occ = np.asarray(om.resize((w, h), Image.BOX, box=box), np.float64) / 255
        edge = edge * (1 - occ)
    rgba = np.dstack([rgb, (edge * 255 + 0.5).astype(np.uint8)])
    # 裁到底圖框內（近景的人可以比畫面大：只留畫面裡的部分）
    W_, H_ = SIZE[tag]; cx0, cy0, cx1, cy1 = max(0, x0), max(0, y0), min(W_, x0 + w), min(H_, y0 + h)
    if cx1 <= cx0 or cy1 <= cy0:
        return None, None, f
    rgba = rgba[cy0 - y0:cy1 - y0, cx0 - x0:cx1 - x0]
    if cy1 == H_ and len(rgba) > 2:   # 身體走出畫面下緣：輪廓只到畫面為止，最後一列會半透明，露出一條底圖
        rgba = rgba.copy(); cut = (rgba[-3, :, 3] > 200) & (rgba[-1, :, 3] < rgba[-3, :, 3]); rgba[-2:, cut] = rgba[-3, cut]
    return Image.fromarray(np.ascontiguousarray(rgba), 'RGBA'), (cx0, cy0, cx1 - cx0, cy1 - cy0), f


def main():
    os.makedirs(os.path.join(OUT, 'standee'), exist_ok=True)
    sets, only = {}, sys.argv[1:]
    old = json.load(open(os.path.join(OUT, 'standees.json')))['sets'] if only else {}
    for name in sorted(os.listdir(HERE)):
        if not (name.startswith('cfg-') and name.endswith('.json')):
            continue
        cfg = json.load(open(os.path.join(HERE, name)))
        sid = cfg['id']
        if only and sid not in only:
            sets.update({sid: old[sid]} if sid in old else {}); continue
        people = []
        for p in cfg['people']:  # 遠到近
            entry = {'id': p['name'], 'fig': p['fig']}
            if 'when' in p: entry['when'] = p['when']   # 分支立牌（介面與操作 #4）：這場第 step 步選了第 option 個選項後才出現
            if 'until' in p: entry['until'] = p['until']   # 中途離場：這場演到第 until 步就不在了（會議室：維多莉亞走出去）
            for k in ('from', 'unless', 'cue', 'uncue'):   # 中途上場、做了選擇就換掉（scenePlate.tsx 的說明）
                if k in p: entry[k] = p[k]
            for tag in ('desktop', 'phone'):
                if p.get('only', tag) != tag: continue   # 這一版的框外（會議室手機版沒有盧卡斯，不留邊上一條黑）
                img, xywh, f = layer(p, tag, cfg)
                fn = f"{sid}-{p['name']}-{tag}.png"
                a = None if img is None else np.asarray(img)[..., 3]
                if a is None or not (a > 40).any():   # 這個版本的畫面裡沒有這個人（手機裁切外）：不出檔
                    if os.path.exists(os.path.join(OUT, 'standee', fn)): os.remove(os.path.join(OUT, 'standee', fn))
                    continue
                x, y, w, h = xywh
                img.save(os.path.join(OUT, 'standee', fn), optimize=True)
                cols = np.where((a > 40).any(axis=0))[0]
                top = int(round(f['_crown'][1] - y)); hh = int(round(0.13 * (f['_feet'][1] - f['_crown'][1])))
                hc = np.where((a[max(0, top):max(0, top + hh)] > 40).any(axis=0))[0]
                if not len(hc): hc = cols   # 頭在畫面外（過肩的近景）
                entry[tag] = {
                    'file': fn,
                    'ink': [int(x + cols.min()), int(x + cols.max() + 1)],
                    'head': [int(x + hc.min()), int(x + hc.max() + 1)],
                    'box': [x, y, w, h],
                    'feet': [round(f['_feet'][0], 1), round(f['_feet'][1], 1)],
                    'crown': [round(f['_crown'][0], 1), round(f['_crown'][1], 1)],
                }
            people.append(entry)
        # 手機／窄視窗照 cover 裁左右時，舞台怎麼對齊視窗：at = 圖上的那一點（圖寬的比例）要落在視窗寬的 to 處。
        # 預設 at＝人群外框中心、to＝0.5（置中）；cfg 的 fit.<版本> 可改成 edge=right：人群右緣離右邊 margin，
        # 不夠的寬度全部從左邊那一側扣（羈押室手機：三個人佔圖寬 85%，放不下，優先頭、遠景的人完整，前景盧卡斯的身體可被左緣切）。
        anchor = {}
        for tag in ('desktop', 'phone'):
            # 過肩的前景（cfg 的 anchor: false，影印室倫理版的盧卡斯肩膀）不算進人群：舞台對齊後面那個人
            ins = [p[tag]['ink'] for p, c in zip(people, cfg['people']) if tag in p and c.get('anchor', True)]
            fit = cfg.get('fit', {}).get(tag, {})
            # fit.<版本>.include：圖上不是人、但也要留在畫面裡的東西（大廳的銅牌），[左, 右] 輸出圖的 px，併進人群外框一起置中
            ins += [fit['include']] if 'include' in fit else []
            lo = min(i[0] for i in ins)
            hi = max(i[1] for i in ins)
            if fit.get('edge') == 'right':
                anchor[tag] = {'at': round(hi / SIZE[tag][0], 4), 'to': round(1 - fit['margin'], 4)}
            else:
                anchor[tag] = {'at': round((lo + hi) / 2 / SIZE[tag][0], 4), 'to': 0.5}
        sets[sid] = {'plates': cfg['plates'], 'size': {k: list(v) for k, v in SIZE.items()}, 'anchor': anchor, 'people': people}
    json.dump({'sets': sets}, open(os.path.join(OUT, 'standees.json'), 'w'), ensure_ascii=False, indent=1)
    print('ok', {k: [p['id'] for p in v['people']] for k, v in sets.items()})


if __name__ == '__main__':
    main()
