# ai-tools Specification

## Purpose

讓使用者用自己的帳號，在 App 裡使用電腦上的 AI 工具。包含檢查安裝與登入的狀態、從 App 登入，以及選擇使用哪一家。

## Requirements

### Requirement: 列出支援的工具與狀態

App 的所有畫面 SHALL 把 Claude Code 寫成 `Claude`、把 Codex 寫成 `OpenAI`（安裝說明與終端機裡的文字除外）；規格裡的 Claude Code 與 Codex 指電腦上的工具本身。Settings 的 `AI tools` SHALL 依序列出 `Claude` 與 `OpenAI`，每個工具各寫出一種狀態：`Checking…`、`Logged in`、`Not logged in`、`Not installed`、`Couldn't check`。`Couldn't check` SHALL 附上原因，MUST NOT 寫成 `Not logged in` 或 `Not installed`。原因 SHALL 優先使用工具印出的錯誤，工具沒有印出文字時寫出檢查為什麼沒有答案（超過 15 秒、中途停止、啟動不了，或結束代碼）。工具名稱 SHALL 只用文字，MUST NOT 使用這些工具或其公司的標誌。沒有任何工具登入時，左邊的 `AI tools` MUST NOT 顯示警示圖示。

#### Scenario: 一家登入、一家沒安裝

- **WHEN** Claude Code 已登入，Codex 沒有安裝，使用者打開 `AI tools`
- **THEN** `Claude` 寫 `Logged in`，`OpenAI` 寫 `Not installed`

#### Scenario: 檢查沒有得到答案

- **WHEN** 檢查超過時間上限仍沒有結束
- **THEN** 工具寫 `Couldn't check` 並附上原因，不出現 `Log in` 與安裝指令

#### Scenario: 一家檢查失敗不影響另一家

- **WHEN** Codex 執行時出錯，Claude Code 已登入
- **THEN** Codex 寫 `Couldn't check`，Claude Code 仍寫 `Logged in`

#### Scenario: 都沒登入

- **WHEN** 兩個工具都沒有登入，使用者打開 Settings
- **THEN** 左邊的 `AI tools` 沒有警示圖示，Settings 照舊停在 `openspec`

#### Scenario: 工具啟動不了

- **WHEN** App 沒辦法啟動檢查
- **THEN** 兩個工具都寫 `Couldn't check`，原因為 `The check could not start: …`

### Requirement: 檢查狀態的時機

App SHALL 在使用者打開 `AI tools`、停在這一頁時切回 App、按下 `Check again`、從 App 啟動的登入結束時檢查狀態。commit 的彈窗需要知道用哪一家、AI 沒寫成，或彈窗裡列著工具清單時切回 App，也 SHALL 檢查（見 `git-commit`）。在 Ask 送出問題時還沒選過用哪一家、沒有回答成功而且可能是登入過期，或 Ask 頁列著工具清單時切回 App，也 SHALL 檢查（見 `ask`）。在 `Project intros` 視窗按 `Rewrite` 時還沒選過用哪一家、`Rewrite` 沒寫成而且可能是登入過期，或視窗裡列著工具清單時切回 App，也 SHALL 檢查（見 `project-intros`）。其他時候 MUST NOT 檢查。重新檢查期間 SHALL 保留原本的狀態，只有還沒有結果時才寫 `Checking…`。檢查進行中 `Check again` SHALL 顯示進行中，再按 MUST NOT 多檢查一次。

#### Scenario: 在終端機登入後切回來

- **WHEN** 使用者停在 `AI tools`，到終端機登入 Codex 後切回 App
- **THEN** 不用按任何按鈕，Codex 變成 `Logged in`

#### Scenario: 重新檢查時不閃動

- **WHEN** Claude Code 寫著 `Logged in`，使用者按下 `Check again`
- **THEN** 檢查期間仍寫 `Logged in`，`Check again` 顯示進行中

#### Scenario: 沒打開這一頁

- **WHEN** 使用者啟動 App 並瀏覽 Changes 頁，沒有打開 `AI tools`
- **THEN** App 沒有執行 Claude Code 或 Codex

#### Scenario: 已經選過
- **WHEN** 使用者選過 Claude Code，按下 `Commit`
- **THEN** 直接請 Claude Code 寫，不先檢查兩家的狀態

#### Scenario: 還沒選過
- **WHEN** 使用者沒選過，按下 `Commit`
- **THEN** 先檢查狀態，只有一家登入時直接用那一家寫

#### Scenario: 在終端機登入後切回彈窗
- **WHEN** commit 的彈窗列著兩家都沒登入，使用者到終端機登入 Codex 後切回 App
- **THEN** Codex 變成 `Logged in`，訊息是空的時候開始寫

#### Scenario: 打開 Ask 頁
- **WHEN** 使用者打開 Ask 頁，沒有送出問題
- **THEN** App 沒有執行 Claude Code 或 Codex

#### Scenario: 在終端機登入後切回 Ask
- **WHEN** Ask 頁列著兩家都沒登入，使用者到終端機登入 Codex 後切回 App
- **THEN** Codex 變成 `Logged in`，打的問題還在

#### Scenario: 打開 Project intros 視窗
- **WHEN** 使用者打開 `Project intros` 視窗，沒有按 `Rewrite`
- **THEN** App 沒有為此檢查 Claude Code 或 Codex 的狀態

### Requirement: 跟終端機使用相同的設定

在 macOS 上，App 執行這些工具時 SHALL 使用與使用者的終端機相同的環境設定，包含工具的位置、API key 與第三方雲端的設定。這些設定 MUST NOT 用於執行 openspec 與 git。只用 alias 設定、不在 `PATH` 裡的工具 SHALL 寫 `Not installed`。沒有 `/bin/sh` 的系統（例如 Windows）SHALL 寫 `Couldn't check`。

#### Scenario: 從 Finder 打開 App

- **WHEN** 使用者在終端機可以執行 `claude`，從 Finder 打開 App 後進入 `AI tools`
- **THEN** Claude Code 不會寫 `Not installed`

#### Scenario: 用 API key

- **WHEN** 使用者沒有用帳號登入 Claude Code，但在 `~/.zshrc` 設定了 `ANTHROPIC_API_KEY`
- **THEN** Claude Code 寫 `Logged in`

#### Scenario: 終端機啟動時會印出文字

- **WHEN** 使用者的終端機設定會在啟動時印出歡迎文字
- **THEN** 狀態仍正確，畫面上看不到那段文字

### Requirement: 不保管帳號資料

登入 SHALL 完全由官方工具與它打開的網頁處理。App MUST NOT 要求使用者在 App 裡輸入帳號、密碼或 API key，MUST NOT 儲存、顯示或記錄 API key、登入憑證與帳號的 email。

#### Scenario: 設定檔的內容

- **WHEN** 使用者從 App 登入 Claude Code 並改用它
- **THEN** App 的設定檔只多了選擇哪一家，沒有帳號、email 與憑證

### Requirement: 選擇使用哪一家

每個工具左邊 SHALL 有單選圓點，選取的是 App 使用的那一家。只有 `Logged in` 的工具可以改選，其他工具的圓點 SHALL 比較淡，看得出不能點；目前選定的那一家除外。選擇 SHALL 立即生效、重開 App 後仍然保留、所有專案共用，網頁版與桌面版 SHALL 使用同一個選擇。commit 的彈窗與 Ask 頁裡的工具清單 SHALL 跟 Settings 的是同一個選擇。App 沒辦法送出改選時 SHALL 保留原本的選擇並跳出紅色提示。App 收到支援清單以外的工具時 SHALL 拒絕；是否已登入由畫面限制，收到改選的一方不再檢查。

#### Scenario: 換一家

- **WHEN** 兩個工具都已登入，目前使用 Claude Code，使用者點 Codex 的圓點
- **THEN** 圓點移到 Codex，重開 App 後仍是 Codex

#### Scenario: 還沒登入的工具

- **WHEN** App 使用 Claude Code，Codex 寫著 `Not logged in`
- **THEN** Codex 的圓點比較淡、不能點，右邊有 `Log in`

#### Scenario: 寫不進設定檔

- **WHEN** 設定檔不能寫入，使用者改選 Codex
- **THEN** 這次執行期間使用 Codex，重開 App 後回到原本的選擇

#### Scenario: 改選時連不上本機伺服器

- **WHEN** 網頁版的本機伺服器已經停止，使用者點 Codex 的圓點
- **THEN** 圓點回到原本的那一家，跳出紅色提示

#### Scenario: 寫不進設定檔後另一種版本又改選

- **WHEN** 桌面版改選 Codex 但寫不進設定檔，之後網頁版改選 Claude Code
- **THEN** 桌面版這次執行期間仍使用 Codex，直到下一次成功改選或重開 App

#### Scenario: 在 commit 的彈窗換一家
- **WHEN** 使用者在 commit 的彈窗改選 Codex，再打開 Settings
- **THEN** `AI tools` 的圓點在 Codex

#### Scenario: 在 Ask 頁換一家
- **WHEN** 使用者在 Ask 頁的工具清單改選 Codex，再打開 Settings
- **THEN** `AI tools` 的圓點在 Codex

#### Scenario: 選定的那家登出了

- **WHEN** App 使用 Codex，之後 Codex 寫著 `Not logged in`
- **THEN** 圓點仍在 Codex，而且不變淡

### Requirement: 沒選過時的預設

使用者還沒選過，且只有一個工具登入時，App SHALL 使用那一個。兩個都登入時 MUST NOT 代為決定。另一個工具為 `Couldn't check` 時，SHALL 使用已登入的那一個。

#### Scenario: 只有一家登入

- **WHEN** 使用者沒選過，只有 Claude Code 登入
- **THEN** 圓點在 Claude Code

#### Scenario: 兩家都登入

- **WHEN** 使用者沒選過，兩個工具都已登入
- **THEN** 兩個圓點都是空的，使用者點其中一個後才有選擇

#### Scenario: 一家登入、另一家查不出來

- **WHEN** 使用者沒選過，Claude Code 登入，Codex 寫 `Couldn't check`
- **THEN** 圓點在 Claude Code

#### Scenario: 沒選過時又登入第二家

- **WHEN** 使用者沒選過，圓點因為只有 Claude Code 登入而在 Claude Code，之後使用者在終端機登入 Codex
- **THEN** 兩個圓點都變成空的，等使用者選

### Requirement: 不自動改用另一家

使用者選過之後，選定的工具變成無法使用時，App SHALL 保留原本的選擇，MUST NOT 自動改用另一個工具。

#### Scenario: 選定的那家登入過期

- **WHEN** 使用者選了 Claude Code，之後它的登入過期，Codex 仍然登入
- **THEN** 圓點仍在 Claude Code，寫 `Not logged in` 並有 `Log in`；使用者可以自己改選 Codex

### Requirement: 從 App 登入

`Not logged in` 的工具 SHALL 有 `Log in`。按下後 SHALL 啟動該工具自己的登入，由它打開瀏覽器。登入完成後 App SHALL 重新檢查，確認已登入才寫 `Logged in`，並改用這個工具。官方的登入正常結束，但重新檢查後仍沒登入或查不出來時，SHALL 當作登入失敗，MUST NOT 改變選擇。

#### Scenario: 登入另一家

- **WHEN** 目前使用 Claude Code，使用者按 Codex 的 `Log in` 並在瀏覽器完成登入
- **THEN** Codex 變成 `Logged in`，圓點移到 Codex

#### Scenario: 登入唯一的一家

- **WHEN** 兩個工具都沒登入，使用者完成 Claude Code 的登入
- **THEN** Claude Code 變成 `Logged in`，圓點在 Claude Code

#### Scenario: 登入結束但檢查沒有確認

- **WHEN** 官方的登入正常結束，App 重新檢查時沒有得到答案
- **THEN** 該工具寫出登入失敗與檢查的原因，圓點不變

### Requirement: 等待登入完成

等待期間按鈕 SHALL 寫 `Waiting for browser…`，旁邊有 `Cancel`，另一個工具的 `Log in` SHALL 不能按。按 `Cancel` 或等待超過 10 分鐘時 SHALL 停止這次登入並恢復 `Log in`。切換分類、關閉 Settings 與關閉 commit 的彈窗 MUST NOT 中斷登入。按下 `Cancel` 到登入真的停止之間，按鈕 SHALL 寫 `Cancelling…`，`Cancel` SHALL 不能再按。按下 `Cancel` 時官方的登入已經完成、App 還在重新檢查，SHALL 仍當作取消，MUST NOT 改變選擇。等待期間另一次檢查發現該工具已登入時，SHALL 寫 `Logged in`，並保留等待中的按鈕與 `Cancel` 直到登入結束。桌面版的取消發生錯誤時 SHALL 跳出紅色提示，並可以再按一次。登入程式印出的內容超過 1 MiB 時，桌面版 SHALL 停止這次登入並當作失敗，網頁版 SHALL 忽略多出的內容並繼續等待。

#### Scenario: 取消

- **WHEN** 使用者按 `Log in` 後關掉瀏覽器，回到 App 按 `Cancel`
- **THEN** 恢復成 `Log in`，不顯示錯誤，圓點不變，電腦上沒有留下等待登入的程式

#### Scenario: 超過 10 分鐘

- **WHEN** 等待 10 分鐘仍沒有完成登入
- **THEN** 恢復成 `Log in`，並寫出等太久而停止

#### Scenario: 等待時關掉 Settings

- **WHEN** 使用者在等待時關掉 Settings，在瀏覽器完成登入後再打開 `AI tools`
- **THEN** 該工具寫 `Logged in`，圓點在這個工具

#### Scenario: 等待時關掉 App

- **WHEN** 使用者在等待時關掉 App
- **THEN** 電腦上沒有留下等待登入的程式

#### Scenario: 剛按下就取消

- **WHEN** 使用者按 `Log in` 後馬上按 `Cancel`，登入還沒停止
- **THEN** 按鈕寫 `Cancelling…`，停止後恢復成 `Log in`

#### Scenario: 確認狀態時取消

- **WHEN** 瀏覽器裡已經登入完成，App 還在重新檢查，使用者按 `Cancel`
- **THEN** 圓點不變，不顯示錯誤；工具已經登入，所以下一次檢查後寫 `Logged in`

#### Scenario: 等待時重新載入畫面

- **WHEN** 使用者在等待時重新載入畫面，之後才在瀏覽器完成登入
- **THEN** 畫面不再顯示等待中；下次檢查後該工具寫 `Logged in`。網頁版會改用這個工具，桌面版的選擇不變

#### Scenario: 等待時關掉 commit 的彈窗
- **WHEN** 使用者在 commit 的彈窗按 `Log in` 後按彈窗下方的 `Cancel` 關閉彈窗，再在瀏覽器完成登入
- **THEN** 登入照常完成，下次按 `Commit` 時直接用這一家寫

### Requirement: 登入失敗時的說明

登入沒有成功時，該工具 SHALL 就地寫出原因與可以複製到終端機執行的登入指令，並恢復 `Log in`。原因 MUST NOT 包含登入網址與憑證。原因 SHALL 只取工具印出的一行錯誤，最長 500 個字，略過含網址、email 或 API key 的行；沒有這樣的一行時，SHALL 寫出登入指令沒有完成與它的結束代碼。兩個工具 SHALL 各自保留失敗的說明。之後變成 `Not installed` 或 `Couldn't check` 時，失敗的說明 SHALL 保留；`Not installed` 時指令 SHALL 換成安裝指令。再按 `Log in` 或重新檢查後已登入時，說明 SHALL 消失。使用者自己按 `Cancel` 時 MUST NOT 顯示說明。

#### Scenario: 登入失敗

- **WHEN** Claude Code 的登入因為連不上網路而失敗
- **THEN** 該工具下方寫出原因與 `claude auth login`，旁邊有複製按鈕

#### Scenario: 改在終端機登入

- **WHEN** 登入失敗後，使用者複製指令到終端機登入，再切回 App
- **THEN** 該工具變成 `Logged in`，失敗的說明消失

#### Scenario: 工具沒有印出錯誤

- **WHEN** Claude Code 的登入以結束代碼 1 結束，只印出 `Opening browser to sign in`
- **THEN** 原因寫 `"claude auth login" stopped before the login finished (exit code 1).`

### Requirement: 沒有安裝時的說明

`Not installed` 的工具 SHALL 顯示官方的安裝指令與複製按鈕，MUST NOT 顯示 `Log in`。指令前的說明 SHALL 寫出要安裝的工具名稱 `Claude Code` 或 `Codex`，因為裝的是工具。App MUST NOT 自行安裝工具。安裝指令 MUST NOT 要求使用者先安裝其他軟體。

#### Scenario: 說明寫工具的名稱

- **WHEN** Codex 沒有安裝，使用者打開 `AI tools`
- **THEN** `OpenAI` 下面寫 `To install Codex, run this in your terminal:` 與安裝指令

#### Scenario: 安裝後切回來

- **WHEN** 使用者複製 Codex 的安裝指令到終端機安裝，再切回停在 `AI tools` 的 App
- **THEN** Codex 變成 `Not logged in`，安裝指令換成 `Log in`
