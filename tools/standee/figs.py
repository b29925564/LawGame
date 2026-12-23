"""人形的外輪廓：figs3d.json（3D 人體在每場的鏡頭裡擺姿勢、投影出來，human/scenes.py export 產生；名字是 3d/<場>/<人>）。
以前手畫的版本在 git 歷史裡（PR 600 以前的 figs.py、figs2.py）。單位公尺，y 向上，[(類別, [(x, y), …]), …]。"""
import json
import os

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'figs3d.json')) as f:
    FIG = {n: [(k, [tuple(p) for p in pts]) for k, pts in parts] for n, parts in json.load(f).items()}


def top_of(parts):
    return max(y for _, pts in parts for _, y in pts)
