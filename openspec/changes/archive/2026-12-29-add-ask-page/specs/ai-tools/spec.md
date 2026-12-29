# Spec Delta

## MODIFIED Requirements

### Requirement: 檢查狀態的時機

App SHALL 在使用者打開 `AI tools`、停在這一頁時切回 App、按下 `Check again`、從 App 啟動的登入結束時檢查狀態。commit 的彈窗需要知道用哪一家、AI 沒寫成，或彈窗裡列著工具清單時切回 App，也 SHALL 檢查（見 `git-commit`）。在 Ask 送出問題時還沒選過用哪一家、沒有回答成功而且可能是登入過期，或 Ask 頁列著工具清單時切回 App，也 SHALL 檢查（見 `ask`）。其他時候 MUST NOT 檢查。重新檢查期間 SHALL 保留原本的狀態，只有還沒有結果時才寫 `Checking…`。檢查進行中 `Check again` SHALL 顯示進行中，再按 MUST NOT 多檢查一次。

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

### Requirement: 選擇使用哪一家

每個工具左邊 SHALL 有單選圓點，選取的是 App 使用的那一家。只有 `Logged in` 的工具可以改選。選擇 SHALL 立即生效、重開 App 後仍然保留、所有專案共用，網頁版與桌面版 SHALL 使用同一個選擇。commit 的彈窗與 Ask 頁裡的工具清單 SHALL 跟 Settings 的是同一個選擇。App 沒辦法送出改選時 SHALL 保留原本的選擇並跳出紅色提示。App 收到支援清單以外的工具時 SHALL 拒絕；是否已登入由畫面限制，收到改選的一方不再檢查。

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

#### Scenario: 在 Ask 頁換一家
- **WHEN** 使用者在 Ask 頁的工具清單改選 Codex，再打開 Settings
- **THEN** `AI tools` 的圓點在 Codex
