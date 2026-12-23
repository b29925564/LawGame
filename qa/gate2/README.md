# 選單鈕顏色逐幀量測（CI 的 camera 工作）

黑底鏡頭層（冷開場、22:33 插入、23:14、場景卡、幕卡、日卡、集尾、尾聲、判決，共 25 個情境）切進切出時，選單鈕不能在黑底上變成淺色。對應 process-v2 第 5 節第 14 項。

- `ci-camera.sh`：入口。repo 根目錄、preview 已在 4173 時執行 `qa/gate2/ci-camera.sh <輸出資料夾> [尺寸]`，需要 numpy 和 Pillow。
- `c/r10-camera.js`：每個 rAF 加上 MutationObserver，讀選單鈕的底色、字色、框色並錄影格。
- `c/frames.py`：像素驗證。`cameraLayerLightToggle` 只算鏡頭層還在的幀。
- `c/lib.js`：開瀏覽器、快取字型。換成 fallback 字型量出來的換行是錯的，所以要用真字型。

第二道關卡其他的手動量測腳本（a、b 和 c 的其餘部分）CI 都沒有用到，已從 repo 移除；原始版本在專案檔案 `qa/gate2-scripts/`，repo 版在 git 歷史（52c58ff 的 `qa/gate2/`）。已經接進 CI 的是 `e2e/rule1.spec.ts`（第 1 項）和 `e2e/a11y-names.spec.ts`（第 10 項）。
