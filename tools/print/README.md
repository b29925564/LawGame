# 絹印：場景圖和人物立牌

使用者 2026-12-25 決定整個遊戲改成和盧卡斯頭像一樣的絹印風。這裡把原本的 3D 算圖直接印成絹印，不必重算。

```
pip install numpy pillow pillow-avif-plugin opencv-contrib-python-headless
python3 tools/print/print.py 'src/ui/plates/lobby-0800-*.jpg'
```

- 路徑寫**原本的**檔名（原圖從 `SOURCE` 那一版 git 讀，可以一直重跑）。淺複製要先 `git fetch --unshallow`。
- 原圖之後有改（姿勢、道具），把 `SOURCE` 換成那一版的 commit。
- 顏色、網點、角度、對比都在 `print.py` 開頭，和設定集一致。要改就改那裡，重印全部，不要單張手調。

## 規則

- **輸出**：底圖一律 AVIF，橫圖 2304 寬、直圖 1080 寬，每張約 130–250 KB。印好會刪掉舊的 jpg／webp；`plates.json` 的檔名和大小會自動更新，其他地方的 import 要自己改。立牌仍是 PNG。
- **同一個鏡頭的連續圖**（判決光的每一格、法官不同姿勢、中英文）一定加 `--like <其中一張>`，共用曝光，換圖時才不會忽明忽暗。
- **前景**（`-front`、`-front-back`）跟著底圖自動產生，不要單獨印。`-rim` 是受光圖，不印。
- **圖裡的小字**（法院牆字、門牌、銅牌）印完要放大看，糊掉的重新排字。
- 桌面版的 `desktop/hires/` 靠雜湊對應原圖；印過的圖對不上就自動不用高解析版，不會混到寫實圖。全部印完後刪掉。
