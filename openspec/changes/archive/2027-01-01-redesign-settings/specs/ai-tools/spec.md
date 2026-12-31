# Spec Delta

## MODIFIED Requirements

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

### Requirement: 沒有安裝時的說明

`Not installed` 的工具 SHALL 顯示官方的安裝指令與複製按鈕，MUST NOT 顯示 `Log in`。指令前的說明 SHALL 寫出要安裝的工具名稱 `Claude Code` 或 `Codex`，因為裝的是工具。App MUST NOT 自行安裝工具。安裝指令 MUST NOT 要求使用者先安裝其他軟體。

#### Scenario: 說明寫工具的名稱

- **WHEN** Codex 沒有安裝，使用者打開 `AI tools`
- **THEN** `OpenAI` 下面寫 `To install Codex, run this in your terminal:` 與安裝指令

#### Scenario: 安裝後切回來

- **WHEN** 使用者複製 Codex 的安裝指令到終端機安裝，再切回停在 `AI tools` 的 App
- **THEN** Codex 變成 `Not logged in`，安裝指令換成 `Log in`
