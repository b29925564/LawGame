# 桌面版（Steam）

用 Electron 包住同一份網頁遊戲，離線可玩，不連任何伺服器。Steam 首發只收第一集（使用者 2026-12-22）。

企劃書原本寫 Tauri，改用 Electron 的原因：Tauri 在 Windows 上用系統的 WebView2，Steam 疊層畫不上去；Electron 內建的 Chromium 和 CI 測的瀏覽器同一套引擎。外殼和遊戲程式分開，之後要換不必動遊戲。

## 指令

在 `desktop/` 底下，先 `npm ci`（根目錄也要）。

| 指令                                                 | 做什麼                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------ |
| `npm run web`                                        | 建置遊戲到 `web/`。預設只收第一集；`LAWGAME_EPISODES=2` 全收 |
| `npm start`                                          | 開起來玩                                                     |
| `npm test`                                           | 存檔與檔案路徑的單元測試                                     |
| `npm run pack -- win32`                              | 打包到 `out/LawGame-win32-x64/`，Linux、macOS 上也能打包     |
| `npm run smoke -- out/LawGame-win32-x64/LawGame.exe` | 開真的程式：標題、全螢幕、開場、存檔落地、重開接續           |

`npm run web` 要在 Linux 或 macOS（區分大小寫的磁碟）上跑：`src/ui` 有只差大小寫的檔名，Windows 建不起來。CI 的「桌面版」工作在 Linux 建遊戲，再到 Windows 打包、開起來測，成品在那次執行的 artifact `LawGame-windows`。

## Mac 試玩版

CI 的 artifact `LawGame-mac` 是 Apple Silicon 版，只給自己人試玩：沒有 Apple 的簽章和公證，正式發行以 Windows 為主。第一次開會被擋，按「完成」，到「系統設定 → 隱私權與安全性」最下面按「強制打開」（Open Anyway，試開後一小時內才看得到）。存檔在 `~/Library/Application Support/LawGame/saves/`。

## 行為

- **存檔**：`%APPDATA%/LawGame/saves/save.json`，內容是遊戲寫進 localStorage 的所有鍵。啟動時以檔案為準。上次啟動時的版本留在 `save.backup.json`，主檔壞了會用它，壞檔改名保留。關視窗時主程式會等畫面存完檔才真的關（最多等 10 秒），畫面正忙也不會丟進度。
- **視窗**：第一次開是全螢幕；F11 或 Alt+Enter 切換；大小與位置記在 `window.json`。
- **大螢幕**：視窗比 1920×1080 大就等比例放大整個介面。
- **高解析底圖**：`hires/` 是 2304×1440 的場景圖和立牌，建置時換掉網頁版的 1440×900；`hires/court-cam/` 是法庭證人席 2880×1620 的寬圖（換掉 1920，大螢幕才收得緊）；`hires/closing/` 是結辯鏡頭 2880×1620 的底圖和人物圖層；網頁和手機不收。新圖出來後跑 `node scripts/hires.mjs <來源資料夾>`。原圖改過、高解析還沒重出的，建置時照用原圖並印出來。
- **語言**：第一次開時，系統語言不是中文就用英文介面。
- **連結**：製作群的授權連結開在玩家的瀏覽器。
- **給遊戲用的介面**：`window.lawgameDesktop`（`quit`、`isFullscreen`、`setFullscreen`、`onFullscreen`）；網頁版沒有這個物件。

## Steam 設定（有 App ID 之後）

- 上傳：`steam/app_build.vdf.example`。
- 雲端存檔用 Auto-Cloud，不必寫程式：root `WinAppDataRoaming`、子目錄 `LawGame/saves`、檔名 `save.json`。
- 疊層：Chromium 的繪圖在另一個程序，疊層可能抓不到。先在真的 Steam 裡測；出不來就在啟動選項加 `--in-process-gpu` 再測。
