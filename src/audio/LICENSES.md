# 音訊素材授權清單

規則：只收 CC0 與 CC-BY。CC-BY 的素材要在遊戲製作群頁署名（見最下方「署名文字」）。來源檔為 Freesound 的高品質預覽檔（與原檔同授權）。所有檔案 AAC .m4a、48 kHz 單聲道；音效峰值約 −3 dBFS，環境音約 −28 LUFS。

| 檔名                 | 來源                                                                                                      | 作者         | 授權      | 需署名 | 處理                                                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------- | ------------ | --------- | ------ | -------------------------------------------------------------------- |
| amb_office_day.m4a   | [Busy Office No People Loop](https://freesound.org/people/Fupicat/sounds/534123/)                         | Fupicat      | CC0 1.0   | 否     | 整檔，作者標明可無縫循環，+2 dB                                      |
| amb_office_night.m4a | 自製                                                                                                      | LawGame 專案 | 專案自有  | 否     | 自製合成（src/synth.py），28 秒無縫循環                              |
| amb_court_bed.m4a    | 自製                                                                                                      | LawGame 專案 | 專案自有  | 否     | 自製合成（src/synth.py），28 秒無縫循環                              |
| amb_court_murmur.m4a | [Indoor adult murmur, medium group.wav](https://freesound.org/people/SpliceSound/sounds/260122/)          | SpliceSound  | CC0 1.0   | 否     | 整檔，作者標明可無縫循環，+16 dB 加限幅；和 amb_court_bed 疊在一起播 |
| ui_page_1.m4a        | [Turned page](https://freesound.org/people/MBPL/sounds/667180/)                                           | MBPL         | CC0 1.0   | 否     | 整檔                                                                 |
| ui_page_2.m4a        | [Magazine Page](https://freesound.org/people/mosaichorse/sounds/437121/)                                  | mosaichorse  | CC0 1.0   | 否     | 整檔                                                                 |
| ui_folder.m4a        | [document folder open-close.flac](https://freesound.org/people/Timbre/sounds/511639/)                     | Timbre       | CC0 1.0   | 否     | 0.18–0.68 秒（開卷宗一下）                                           |
| ui_pin.m4a           | [Tacking paper to a cork board](https://freesound.org/people/pfranzen/sounds/266894/)                     | pfranzen     | CC BY 4.0 | 是     | 整檔（圖釘按進軟木板）                                               |
| ui_mark_1.m4a        | [Pencil Scribble (20)](https://freesound.org/people/JellyDaisies/sounds/761658/)                          | JellyDaisies | CC0 1.0   | 否     | 整檔                                                                 |
| ui_mark_2.m4a        | [Pencil Scribble (4)](https://freesound.org/people/JellyDaisies/sounds/761660/)                           | JellyDaisies | CC0 1.0   | 否     | 整檔                                                                 |
| ui_found.m4a         | [Stamp](https://freesound.org/people/kermite607/sounds/362622/)                                           | kermite607   | CC0 1.0   | 否     | 0.03–0.58 秒（蓋章，用於新發現／論點成立）                           |
| ui_phone_buzz.m4a    | 自製                                                                                                      | LawGame 專案 | 專案自有  | 否     | 自製合成（src/synth.py），兩次短震                                   |
| court_gavel_1.m4a    | [Wooden Gavel Hits](https://freesound.org/people/Stefan021/sounds/798872/)                                | Stefan021    | CC0 1.0   | 否     | 10.30–11.20 秒（一下）                                               |
| court_gavel_2.m4a    | [Wooden Gavel Hits](https://freesound.org/people/Stefan021/sounds/798872/)                                | Stefan021    | CC0 1.0   | 否     | 12.50–14.10 秒（兩下）                                               |
| court_rise.m4a       | [Wooden Chair, Stand Up](https://freesound.org/people/Kinoton/sounds/656033/)                             | Kinoton      | CC0 1.0   | 否     | 0.85–2.35 秒（木椅起身，用於異議）                                   |
| court_murmur.m4a     | [R25-05-Crowd Murmurs and Gasps in Courtroom.wav](https://freesound.org/people/craigsmith/sounds/480773/) | craigsmith   | CC0 1.0   | 否     | 4.5–11.5 秒（驚呼後低語，用於彈劾成功）                              |

## 標題畫面與片頭音軌（2026-12-23）

三個檔都是多個素材混成的，素材**全部 CC0 1.0**，不需署名。沒有配樂（使用者 2026-10-02：音樂只在庭審、結辯、判決、片尾）。AAC .m4a、48 kHz 立體聲、80 kbps。混音程式在專案檔案 `audio/src/title_intro.py`，用同一批素材可以重做。

| 檔名                               | 內容                                                      | 用到的素材                                                                                                                             |
| ---------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| amb_title.m4a                      | 標題畫面：深夜港口，48 秒無縫循環，約 −28 LUFS            | 392664、501340、507471                                                                                                                 |
| intro_desktop.m4a、intro_phone.m4a | 片頭 38 秒加尾音，約 −27.5 LUFS；兩條只差行號和黑條的數目 | 392664、353159、181054、181053、380137、257517、850820、145385、450041、574100、637542、454378、389467；手機震動、低頻、殘響為自製合成 |

| Freesound 編號 | 素材                                                                                                                                                                    | 作者           | 用在                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------------------- |
| 392664         | [Ambience EXT night subcity from balcony distant traffic and container harbor port (lisbon portugal xabregas).flac](https://freesound.org/people/corkob/sounds/392664/) | corkob         | 港口城市夜晚的底     |
| 501340         | [Harbor during the night (Valparaiso, Chile)](https://freesound.org/people/felix.blume/sounds/501340/)                                                                  | felix.blume    | 遠處港口（只留低頻） |
| 507471         | [Long Distant Foghorn.aiff](https://freesound.org/people/Danjocross/sounds/507471/)                                                                                     | Danjocross     | 很遠的霧笛           |
| 353159         | [Room Tone, Sci Fi, Large Hall](https://freesound.org/people/Kinoton/sounds/353159/)                                                                                    | Kinoton        | 房間與空法庭的底     |
| 181054         | [handle_paper_2.wav](https://freesound.org/people/jakobhandersen/sounds/181054/)                                                                                        | jakobhandersen | 紙攤平               |
| 181053         | [handle_paper_3.wav](https://freesound.org/people/jakobhandersen/sounds/181053/)                                                                                        | jakobhandersen | 全文出現             |
| 380137         | [Typewriter - single key - type 2.wav](https://freesound.org/people/yottasounds/sounds/380137/)                                                                         | yottasounds    | 行號逐行打上         |
| 257517         | [Scribble_long_strokes.wav](https://freesound.org/people/waldram/sounds/257517/)                                                                                        | waldram        | 紅邊線               |
| 850820         | [Sharpie Straight lines](https://freesound.org/people/Sadiquecat/sounds/850820/)                                                                                        | Sadiquecat     | 黑條與螢光筆         |
| 145385         | [Blinds Open.aif](https://freesound.org/people/timgormly/sounds/145385/)                                                                                                | timgormly      | 百葉窗立起           |
| 450041         | [venetian blinds bend down to look through and let go snap back into place.wav](https://freesound.org/people/kyles/sounds/450041/)                                      | kyles          | 百葉窗晃動           |
| 574100         | [Light switch fluorescent flickering electric bulb BANFF 190107.flac](https://freesound.org/people/TRP/sounds/574100/)                                                  | TRP            | 燈管開關             |
| 637542         | [fluorescent light hum buzz2.flac](https://freesound.org/people/kyles/sounds/637542/)                                                                                   | kyles          | 燈管嗡聲             |
| 454378         | [wood creak low sit down on loose park bench and get up.flac](https://freesound.org/people/kyles/sounds/454378/)                                                        | kyles          | 木椅                 |
| 389467         | [Paper_Handling.wav](https://freesound.org/people/lzmraul/sounds/389467/)                                                                                               | lzmraul        | 盧卡斯手上的紙       |

## 署名文字（製作群頁照抄）

- "Suspension: Mellow Electro-Ambient Soundscape" by kjartan_abel (https://freesound.org/people/kjartan_abel/sounds/531854/), CC BY 4.0
- "Ambient Documentary Build Up #02" by tyops (https://freesound.org/people/tyops/sounds/437317/), CC BY 4.0
- "Tacking paper to a cork board" by pfranzen (https://freesound.org/people/pfranzen/sounds/266894/), CC BY 4.0

## 已選定配樂

| 檔名                | 來源                                                                                                      | 作者             | 授權      | 需署名 | 處理                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------- | ---------------- | --------- | ------ | -------------------------------------------------------------------------------------------- |
| mus_closing.m4a     | [Ambient Documentary Build Up #02](https://freesound.org/people/tyops/sounds/437317/)                     | tyops            | CC BY 4.0 | 是     | = music-audition/mus_closing_A，使用者 2026-10-03 選定                                       |
| mus_court.m4a       | [PROJECT 323](https://freesound.org/people/MadGravityStudio/sounds/726276/)                               | MadGravityStudio | CC0 1.0   | 否     | = music-audition/mus_court_B，使用者 2026-10-03 定為法庭常態曲                               |
| mus_tragic.m4a      | [Bittersweet Piano #1 (With Intro/Outro) (A Major)](https://freesound.org/people/kanaizo/sounds/755823/)  | kanaizo          | CC0 1.0   | 否     | = music-audition/mus_closing_B，使用者說有悲劇色彩、留作他用（例如有罪判決後、片尾）         |
| mus_court_tense.m4a | [Suspension: Mellow Electro-Ambient Soundscape](https://freesound.org/people/kjartan_abel/sounds/531854/) | kjartan_abel     | CC BY 4.0 | 是     | = music-audition/mus_court_D，使用者 2026-10-03 定為法庭施壓／緊張曲；10 秒起取 54.81 秒循環 |

## 配樂候選（music-audition/，等使用者各選一首）

| 檔名              | 來源                                                                                                     | 作者             | 授權      | 需署名 | 處理                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------- | ---------------- | --------- | ------ | ---------------------------------------------------------------------- |
| mus_court_A.m4a   | [OUTCOME](https://freesound.org/people/MadGravityStudio/sounds/785093/)                                  | MadGravityStudio | CC BY 4.0 | 是     | 40.00 秒起取 42.67 秒（90 BPM 的 16 小節），1.5 秒交叉淡入做成無縫循環 |
| mus_court_B.m4a   | [PROJECT 323](https://freesound.org/people/MadGravityStudio/sounds/726276/)                              | MadGravityStudio | CC0 1.0   | 否     | 20.00 秒起取 46.15 秒，1.5 秒交叉淡入做成無縫循環，−3 dB               |
| mus_closing_A.m4a | [Ambient Documentary Build Up #02](https://freesound.org/people/tyops/sounds/437317/)                    | tyops            | CC BY 4.0 | 是     | 整首 110 秒，播一次；最後 4 秒淡出。前半平靜、後段弦樂墊起來           |
| mus_closing_B.m4a | [Bittersweet Piano #1 (With Intro/Outro) (A Major)](https://freesound.org/people/kanaizo/sounds/755823/) | kanaizo          | CC0 1.0   | 否     | 整首 99 秒，播一次，作者已附前奏與尾奏                                 |

選用 CC-BY 的那首時，署名文字加上：

- （若選用 mus_court_A）"OUTCOME" by MadGravityStudio (https://freesound.org/people/MadGravityStudio/sounds/785093/), CC BY 4.0
- （若選用 mus_closing_A）"Ambient Documentary Build Up #02" by tyops (https://freesound.org/people/tyops/sounds/437317/), CC BY 4.0

第二輪法庭候選（2026-10-03）：

| 檔名            | 來源                                                                                                      | 作者         | 授權      | 需署名 | 處理                                                     |
| --------------- | --------------------------------------------------------------------------------------------------------- | ------------ | --------- | ------ | -------------------------------------------------------- |
| mus_court_C.m4a | [Ongoing investigation - Orchestra music](https://freesound.org/people/Darkash28/sounds/725393/)          | Darkash28    | CC0 1.0   | 否     | 2 秒起取 42.01 秒，3 秒交叉淡入循環                      |
| mus_court_D.m4a | [Suspension: Mellow Electro-Ambient Soundscape](https://freesound.org/people/kjartan_abel/sounds/531854/) | kjartan_abel | CC BY 4.0 | 是     | 10 秒起取 54.81 秒，1.5 秒交叉淡入循環                   |
| mus_court_E.m4a | [mr. mist.wav](https://freesound.org/people/Qleq/sounds/677673/)                                          | Qleq         | CC BY 4.0 | 是     | 10 秒起取 48.61 秒，4 秒交叉淡入循環（無固定節拍的音景） |

選用 CC-BY 的那首時，署名文字加上：

- "Suspension: Mellow Electro-Ambient Soundscape" by kjartan_abel (https://freesound.org/people/kjartan_abel/sounds/531854/), CC BY 4.0
- "mr. mist.wav" by Qleq (https://freesound.org/people/Qleq/sounds/677673/), CC BY 4.0
