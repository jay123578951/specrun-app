# Spec Delta

## MODIFIED Requirements

### Requirement: 檢查狀態的時機

App SHALL 在使用者打開 `AI tools`、停在這一頁時切回 App、按下 `Check again`、從 App 啟動的登入結束時檢查狀態。commit 的彈窗需要知道用哪一家、AI 沒寫成，或彈窗裡列著工具清單時切回 App，也 SHALL 檢查（見 `git-commit`）。其他時候 MUST NOT 檢查。重新檢查期間 SHALL 保留原本的狀態，只有還沒有結果時才寫 `Checking…`。檢查進行中 `Check again` SHALL 顯示進行中，再按 MUST NOT 多檢查一次。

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

### Requirement: 選擇使用哪一家

每個工具左邊 SHALL 有單選圓點，選取的是 App 使用的那一家。只有 `Logged in` 的工具可以改選。選擇 SHALL 立即生效、重開 App 後仍然保留、所有專案共用，網頁版與桌面版 SHALL 使用同一個選擇。commit 的彈窗裡的工具清單 SHALL 跟 Settings 的是同一個選擇。App 沒辦法送出改選時 SHALL 保留原本的選擇並跳出紅色提示。App 收到支援清單以外的工具時 SHALL 拒絕；是否已登入由畫面限制，收到改選的一方不再檢查。

#### Scenario: 換一家

- **WHEN** 兩個工具都已登入，目前使用 Claude Code，使用者點 Codex 的圓點
- **THEN** 圓點移到 Codex，重開 App 後仍是 Codex

#### Scenario: 還沒登入的工具

- **WHEN** Codex 寫著 `Not logged in`
- **THEN** Codex 的圓點不能點，旁邊有 `Log in`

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

### Requirement: 等待登入完成

等待期間按鈕 SHALL 寫 `Waiting for browser…`，旁邊有 `Cancel`，另一個工具的 `Log in` SHALL 不能按。按 `Cancel` 或等待超過 10 分鐘時 SHALL 停止這次登入並恢復 `Log in`。切換分頁、關閉 Settings 與關閉 commit 的彈窗 MUST NOT 中斷登入。按下 `Cancel` 到登入真的停止之間，按鈕 SHALL 寫 `Cancelling…`，`Cancel` SHALL 不能再按。按下 `Cancel` 時官方的登入已經完成、App 還在重新檢查，SHALL 仍當作取消，MUST NOT 改變選擇。等待期間另一次檢查發現該工具已登入時，SHALL 寫 `Logged in`，並保留等待中的按鈕與 `Cancel` 直到登入結束。桌面版的取消發生錯誤時 SHALL 跳出紅色提示，並可以再按一次。登入程式印出的內容超過 1 MiB 時，桌面版 SHALL 停止這次登入並當作失敗，網頁版 SHALL 忽略多出的內容並繼續等待。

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
