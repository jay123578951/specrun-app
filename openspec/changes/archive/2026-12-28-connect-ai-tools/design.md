# Design

## Context

- 兩種執行形態各自找 openspec 的位置，共用 `src/api/cli-resolve.ts` 的決策。從 Finder 打開的 App 拿不到終端機的環境設定，所以現在會借登入 shell 問回執行檔的位置與 `PATH`，其他變數刻意不帶。
- 桌面版的 `spawn_bin` 可以設逾時與輸出上限。不能中途取消，stdin 固定接 null。
- 設定存在 `config.json`，欄位與格式由 `src/api/app-config.ts` 決定，兩種形態共用。
- Settings 有 `Updates` 與 `Connection` 兩個分頁，狀態在 `src/stores/settings.ts`。

2026-12-28 在使用者的 Mac 上用 Claude Code 2.1.358 實測：

| 情況 | 結果 |
|---|---|
| `claude auth status`，已登入／沒登入 | 結束代碼 0／1，stdout 為 JSON，`loggedIn` 為 `true`／`false` |
| 只設定 `ANTHROPIC_API_KEY`，或只設定 `CLAUDE_CODE_USE_BEDROCK=1` | `loggedIn` 為 `true`，結束代碼 0。不檢查 key 有沒有效 |
| 直接執行一次狀態檢查 | 0.07 到 0.1 秒 |
| 透過登入 shell 執行一次 | 1.8 到 3.2 秒，多出來的是載入使用者的 `.zshrc` |
| `.zshrc` 會印文字、API key 只寫在 `.zshrc` | 透過登入 shell 執行可以讀到 key，印出的文字混在 stdout 前面 |
| 工具不存在 | `command -v` 失敗，可以用結束代碼 127 分辨 |
| 沒有終端機時執行 `claude auth login` | 會嘗試開瀏覽器，並在本機等待登入結果，不需要 stdin |
| 等待登入時送 SIGTERM | 馬上結束，沒有留下行程 |

同一天在同一台電腦上用 Codex 0.180.0 實測：

| 情況 | 結果 |
|---|---|
| `codex login status`，已登入／沒登入 | 結束代碼 0／1，stderr 為 `Logged in using ChatGPT`／`Not logged in`，stdout 是空的 |
| 只設定 `OPENAI_API_KEY` | `Not logged in`，結束代碼 1 |
| 設定讀不到（`CODEX_HOME` 指到不存在的位置） | 印出 `Error loading configuration: …`，沒有 `Not logged in` |
| 直接執行一次狀態檢查 | 0.01 秒 |
| 沒有終端機時執行 `codex login` | 在本機的 1455 埠等待登入結果，不需要 stdin。stderr 會印出登入網址 |
| 等待登入時送 SIGTERM | 馬上結束，沒有留下行程 |
| 一次登入 shell 裡檢查兩個工具 | 共 2.3 秒 |

兩家都用使用者自己的模型設定（使用者都沒有另外設定），對同一筆 55 個檔案、約 29 萬位元組的 commit 寫訊息，各跑三次：Codex 5.2 到 6.5 秒，Claude Code 3.5 到 4.1 秒，用的是 Opus。兩家都寫得出符合格式的訊息。決策 6 不用改。

## Goals / Non-Goals

**Goals:** 檢查、登入、選擇的規則只有一份，網頁版與桌面版共用。工具清單的元件之後可以直接放進 `Commit` 的登入提示。加第三個工具時只要多一份描述。

**Non-Goals:** 不做「執行 AI 並取得回答」的通道。`Commit` 需要從 stdin 傳內容，到時再加。不改 openspec 與 git 的執行方式。

## 決策清單

### 使用者決定的（2026-12-28）

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | 支援哪幾家 | Claude Code 與 Codex | 使用者想換的是 Codex；每一家的登入與呼叫方式都不同，要各自實測 |
| 2 | 怎麼登入 | App 的 `Log in` 啟動官方工具的登入 | 會卡在這裡的多半是第一次使用的人，少一趟終端機 |
| 3 | 什麼時候提示登入 | 用到 AI 時才提示，所有 AI 功能共用一個提示。等 App 有更多與 AI 協作的功能，再考慮一打開就問 | 看專案與進度不需要 AI |
| 4 | Settings 要不要有這一頁 | 要，不放登出與選模型 | 已經登入一家的人不會看到登入提示，沒有這一頁就不能換 |
| 5 | 兩家都登入又沒選過 | 請使用者選一次，之後記住 | 修改內容會傳給那家公司，也會用掉那家的額度 |
| 6 | 用哪個模型 | 跟著使用者在那個工具裡的設定。取代先前「Claude 固定用 Sonnet」 | 兩家規則一致。`Commit` 那筆才會用到 |
| 7 | 在 Settings 登入另一家之後 | 直接改用那一家 | 特地來登入另一家，多半就是想用它 |
| 8 | 要不要帶入終端機的設定 | 要，只限這些工具 | 用 API key 或 Bedrock 的人沒有訂閱可以登入 |

### 討論時講過、使用者沒有反對的

1. 選定的那家失敗或額度用完時，App 不自己改用另一家。
2. 畫面只用文字寫工具名稱，不放標誌。Claude Code 的條款要求使用標誌前先取得書面同意。
3. 登入提示放到 `Commit` 那筆做。
4. 等待登入時有 `Cancel`，最多等 10 分鐘，關掉 Settings 不中斷。
5. 登入失敗時附上可以複製的終端機指令。
6. 不能手動填工具的位置。終端機裡能執行的，App 通常也找得到。
7. 都沒登入時分頁不出現警示圖示。

### 我填的預設，待使用者審閱

1. 同時只能登入一家，等待時另一家的 `Log in` 不能按。
2. 檢查一次約 2 到 3 秒，這段時間保留原本的狀態。
3. 檢查出錯時寫 `Couldn't check` 與原因，不寫成沒登入。
4. 安裝指令用官方不需要 npm 的那一種。

## Decisions

### D1 每次都透過登入 shell 執行工具

macOS 上以登入 shell 執行一段腳本，腳本確認工具存在後用 `exec` 換成該工具。這樣工具拿到的就是終端機的環境，API key 不會經過前端或 App 的記憶體，也不用維護一份「要帶哪些變數」的清單。

- 不把環境讀回來再帶入：桌面版的邏輯在前端執行，等於把使用者所有的金鑰讀進畫面程式。
- 不沿用 `cli-resolve.ts`：那裡刻意只帶 `PATH`，openspec 與 git 也應該維持這樣。
- `exec` 之後行程編號不變，取消與逾時終止的就是工具本身。
- 代價是每次多約 2 秒，所以兩個工具在同一次 shell 裡檢查，不各開一次。

腳本只由寫死在程式裡的內容組成，MUST NOT 放進任何使用者輸入。工具以固定的代號指定，網頁版的 API 收到清單以外的代號一律拒絕。

macOS 以外沒有現成的登入 shell 做法，直接用 App 的環境執行，跟 openspec 現在的處理相同。

### D2 狀態的判斷

`src/api/ai-tools.ts` 放每個工具的描述（代號、名稱、檢查與登入的參數、安裝指令）、腳本的組法，以及輸出的解析。兩種形態只提供「怎麼執行」。

每個工具的輸出前後都有固定的分隔文字與結束代碼，分隔文字以外的都丟掉，`.zshrc` 印出的文字不會影響結果。

| 工具 | `Logged in` | `Not logged in` | 其餘 |
|---|---|---|---|
| Claude Code | JSON 的 `loggedIn` 為 `true` | `loggedIn` 為 `false` | `Couldn't check` |
| Codex | 結束代碼 0 | 文字含 `Not logged in` | `Couldn't check` |

`command -v` 找不到時為 `Not installed`。不看版本：太舊的版本沒有狀態指令，會落在 `Couldn't check` 並附上它印的錯誤。

Claude 的 JSON 含 email 與組織名稱。解析後只留 `loggedIn`，原始輸出不傳出解析函式，也不寫進 log。

整次檢查上限 15 秒。逾時時，已經印完結果的工具照常採用，其餘為 `Couldn't check`。

### D3 選擇存在設定檔

`AppConfig` 多 `aiTool`，值為工具代號或 `null`。認不得的值當作 `null`，舊設定檔不用轉換。

只存使用者選的，不存「只有一家登入所以用它」的結果，跟 openspec 路徑只存手動指定的做法一致。目前使用哪一家由一個函式算出：有選就用選的，沒選且只有一家登入就用那家，否則沒有。`Commit` 也呼叫這個函式。

登入成功等於選擇了那一家，會寫入設定檔。

舊版 App 寫設定檔時會丟掉不認得的欄位，選擇會消失。影響只是要再選一次，不處理。

### D4 登入與取消

登入是一次長時間的執行，上限 10 分鐘。兩家等待時都會印出登入網址（Claude Code 在 stdout，Codex 在 stderr），失敗原因要去掉含網址的那幾行。結束代碼 0 之後再檢查一次狀態，確認登入了才改寫選擇。

桌面版的 `spawn_bin` 多一個選填的代號，並新增用代號取消的指令。Rust 端記住執行中的代號，取消時走跟逾時相同的終止方式（先 SIGTERM，過了寬限時間再強制），回傳多一個 `cancelled`。App 結束時終止所有帶代號的行程，不能只靠 `kill_on_drop`，App 結束時不保證會執行到。

網頁版由本機伺服器持有登入中的行程，另有一個取消的 API。伺服器結束時一併終止。網頁重新整理後畫面會忘記正在等待，再按 `Log in` 時先停掉前一次。

### D5 畫面

`src/stores/ai-tools.ts` 持有狀態、選擇、登入中的工具與失敗原因。登入放在 store，關掉 Settings 時才不會中斷。重新檢查的結果晚到時，用序號丟掉舊的，沿用 `settings.ts` 的做法。

`AiToolList.vue` 是工具清單本身，`SettingsAiTools.vue` 放說明文字、清單與 `Check again`。分開是為了讓 `Commit` 的登入提示直接用前者。

圓點沿用 `Connection` 的單選樣式，按鈕用 `btn`，複製鈕沿用 `CopyNameButton.vue`，失敗原因沿用 `Connection` 驗證失敗的樣式。切回 App 的檢查接在 `App.vue` 現有的 `focus` 處理，只在這一頁開著時執行。

安裝指令：

- Claude Code：`curl -fsSL https://claude.ai/install.sh | bash`
- Codex：`curl -fsSL https://chatgpt.com/codex/install.sh | sh`

## Risks / Trade-offs

- [Claude Code 的條款不允許其他開發者在自己的 App 提供 Claude.ai 登入，也寫明不限制使用者登入沒被改過的 Claude Code。App 的按鈕啟動官方登入，沒有直接寫到] → 登入全程由官方程式與網頁處理，App 不碰憑證，不用標誌。發布前重讀條款，最好向 Anthropic 確認。不允許時把 `Log in` 換成可複製的指令，其他部分不變。
- [Codex 的狀態指令不看 `OPENAI_API_KEY`] → 只設定這個變數的人會看到 `Not logged in`。可以用 `codex login --with-api-key` 登入一次。Claude Code 沒有這個問題。
- [從 App 啟動登入並成功的最後一步，兩家都沒有測過，因為會動到使用者的登入] → 由使用者實際登入一次確認，見任務 5.2。
- [有 API key 但已經失效時仍寫 `Logged in`] → 工具本身就不檢查。實際使用時才會失敗，由 `Commit` 顯示原因。
- [官方安裝程式裝好後，終端機可能還找不到工具] → App 跟終端機的結果一致，安裝程式會說明要怎麼設定。
- [`.zshrc` 很慢時檢查會逾時] → 上限給 15 秒，比找 openspec 的 3 秒寬。逾時寫 `Couldn't check`，可以再按一次。
- [這筆先發布的話，使用者會看到一頁沒有功能在用的設定] → 跟 `Commit` 一起發布。
