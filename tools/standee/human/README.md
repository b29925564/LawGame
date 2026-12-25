# 3D 人體 → 剪影

第一集所有人物立牌和法庭鏡頭的半身，都是真的 3D 人體擺姿勢後投影出來的輪廓，不是手畫的。

## 授權

| 東西                                                 | 來源                                | 授權                      | 用在哪                                              |
| ---------------------------------------------------- | ----------------------------------- | ------------------------- | --------------------------------------------------- |
| 人體網格、體型變化、骨架與權重（`bodies.npz`）       | MakeHuman／MPFB2 的資料             | CC0 1.0，可商用、不必署名 | 進 repo；遊戲裡只有投影出來的輪廓                   |
| Anny 程式（`make_bodies.py` 用它把體型參數變成網格） | NAVER Corp.，2025                   | Apache-2.0                | 只在重做 `bodies.npz` 時用，不進 repo、不隨遊戲出貨 |
| 頭髮、衣服、道具                                     | 本作自製（`people.py`、`cloth.py`） | 自製                      |                                                     |

**不要**用 Anny 的 `smpl`／`smplx` 拓樸：那兩套不可商用。

## 檔案

- `body3d.py`：骨架、姿勢、鏡頭投影。`cloth.py`：西裝、外套、鞋。`people.py`：每個角色的體型、髮型、服裝。
- `cams.py`、`cameras.json`：每場底圖的鏡頭（公尺、z 向上，和場景的 .blend 同一套座標）。`solve_camera.py` 是沒有鏡頭資料的場怎麼從 cfg 的腳底與頭頂反推，已經算好，平常不用跑（要用換成 3D 以前的 cfg）。
- `scenes.py`：每場每個人的位置和姿勢。`bust.py`：法庭鏡頭的 56 個半身。
- `jury.py`：陪審席鏡頭的坐姿。每人兩個角度（near、far），`bust.py` 會一起算，另存 seated.json（只跟法庭鏡頭載入，不進主程式）；也能預覽、輸出每張椅子的 OBJ。
- 盧卡斯在每個場景都是狐狸（使用者 2026-12-25）：`people.py` 的 `fox()` 在頭骨上長一顆低面數的狐狸頭，毛色、淺色、墨色三種面記在 `b.fur`，`dress.py` 照著分色；改了臉要重跑對話場景的立牌、`bust.py` 和 `closing.py … c1 c2`。片頭的背影在 `tools/print/intro.py`。
- `closing.py`：結辯四個機位的人（盧卡斯、莫羅、法官、十二位不同的陪審員），輸出 OBJ、疊底圖預覽、出透明人物圖層（layer）。
- `export_obj.py`：把每場的人輸出成 OBJ，給場景算影子、倒影和遮擋。

## 重做

需要 numpy、scipy、opencv-python、Pillow（`make_bodies.py` 另外要 torch 和 anny）。

```
python3 tools/standee/human/scenes.py export [場 …]        # → figs3d.json，並更新 cfg 的 fig／h／crown_px
python3 tools/standee/render.py                            # → src/ui/plates/standee/*.png、standees.json
python3 tools/standee/human/bust.py [預覽.png]             # → src/ui/jury/drawn.json（改了 cast.json／jurors.json 就要重跑）
python3 tools/standee/human/parts.py                       # → tools/standee/parts3d.json（場景立牌的皮膚、頭髮、襯衫領、外套領，tools/print 分塊印；改了 scenes.py 就跑）
python3 tools/standee/human/cards.py                       # → src/ui/jury/cards.json（人像小卡的髮、臉、領口分塊；bust.py 之後跑）
npx prettier --write src/ui/plates/standees.json tools/standee/cfg-*.json
OUT=/tmp python3 tools/standee/human/scenes.py jail-visit-1630   # 只看預覽：/tmp/sc.png，疊在底圖上
```
