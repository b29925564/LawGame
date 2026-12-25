# 絹印：場景圖和人物立牌

使用者 2026-12-25 決定整個遊戲改成和盧卡斯頭像一樣的絹印風。這裡把原本的 3D 算圖直接印成絹印，不必重算。

```
pip install numpy pillow pillow-avif-plugin opencv-contrib-python-headless
python3 tools/print/print.py 'src/ui/plates/lobby-0800-*.jpg'
```

- 路徑寫**原本的**檔名（原圖從 `SOURCE` 那一版 git 讀，可以一直重跑）。淺複製要先 `git fetch --unshallow`。
- 原圖要先修再印（窗外碎塊、牆字重排）：修好的原圖用同一個檔名放進 `tools/print/fixed/`，程式會優先用它。
- 原圖之後有改（姿勢、道具），把 `SOURCE` 換成那一版的 commit。
- 顏色、網點、角度、對比都在 `print.py` 開頭，和設定集一致。要改就改那裡，重印全部，不要單張手調。

## 規則

- **輸出**：底圖一律 AVIF，橫圖 2304 寬、直圖 1080 寬，每張約 130–250 KB。印好會刪掉舊的 jpg／webp；`plates.json` 的檔名、大小和驗收數字（最暗處、黃色）會自動更新，印完跑 `npx prettier --write src/ui/plates/plates.json`，其他地方的 import 要自己改。立牌也是 AVIF（透明背景），`standees.json` 一樣自動更新。
- **同一個鏡頭的連續圖**（判決光的每一格、法官不同姿勢、中英文）一定加 `--like <最亮那一張>`（法官耐心用燈管全亮那張，詰問用開場那張），共用曝光。拿暗的當參考，亮的那幾張會整片變成紙色。這樣換圖時才不會忽明忽暗。
- **會熄燈的牆字**（法官席）：加 `--words x0,y0,x1,y1`（比例），筆畫照 `--like` 那張印，暗的那幾張才不會糊。法官席是 `--words .36,.385,.65,.462`，中文、英文（`-en`）各用自己的 `p5` 當參考。
- **對話場景整批重印**：`tools/print/plates.sh`（同鏡位的分組和參考圖都寫在裡面）。
- **夜戲**：窗外的天空印出來像傍晚，就加 `--dim`，整組用同一個值（盧卡斯辦公室夜戲 2、盧卡斯公寓 2.6）。
- **牌子和牆字**：`python3 tools/print/letter.py` 把大廳銅牌、羈押室門牌、法院門楣、量刑庭牆字、法庭門牌用原字型重排。重印這幾張之後一定要再跑一次。
- **法庭、判決光、結辯、片頭**：`bash tools/print/court.sh [bench|cams|vlight|closing|intro]`，參數都寫在裡面。片頭會推近、橫移，用 `--zoom` 照原圖的寬印（不能放大超過原解析度）；起訴書、盧卡斯背影和手機法官席天花板的網點在 `intro.py`。
- **波紋**：電腦 1920／1366 寬、手機 390／320 寬的 2 倍和 3 倍螢幕都看過，沒有波紋。改了網點大小要重看。
- **前景**（`-front`、`-front-back`）跟著底圖自動產生，不要單獨印。`-rim` 是受光圖，不印。
- **圖裡的小字**（法院牆字、門牌、銅牌）印完要放大看，糊掉的重新排字。
- 桌面版和網頁版用同一套圖。印製時的高解析原圖從 git 記錄（`3ac10ff` 的 `desktop/hires/`）讀，不在工作目錄裡。
- **證物照片**：`python3 tools/print/photos.py`。沿用原本的閃光和暗角，不加局部對比；要讀的字和線在檔案上面的表指定，直接印墨。
- **海報、Steam 商店圖、程式圖示**：`python3 tools/print/store.py <輸出資料夾>`，圖示直接寫進 `desktop/`。狐狸用 `tools/lucas/plain.svg`，改了臉就重跑。
