# Spec Delta

## MODIFIED Requirements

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
