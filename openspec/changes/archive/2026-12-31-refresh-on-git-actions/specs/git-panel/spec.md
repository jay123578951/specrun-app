# Spec Delta

## ADDED Requirements

### Requirement: git 動作後自動更新
在別的工具對目前專案 commit、合併、推送、切換分支、刪除分支或抓取遠端之後，Git 區 SHALL 於短暫延遲後自動更新，MUST NOT 要求使用者切回 App 視窗。更新的方式與「Git 區的更新時機」相同，MUST NOT 閃動，捲動位置與鍵盤焦點 MUST NOT 改變。App 自己的合併或推送進行中時，MUST NOT 因此中途改變畫面。只修改檔案而沒有執行 git 時 SHALL NOT 保證立即更新。收不到 git 的變動時 SHALL 維持切回視窗時更新，MUST NOT 顯示錯誤或 `Not live`。

#### Scenario: 並排時 commit
- **WHEN** App 與終端機並排，Git 區寫著有 3 個檔案還沒 commit，使用者在終端機把它們 commit
- **THEN** 不用點 App，約 1 秒後 Git 區不再寫有檔案還沒 commit

#### Scenario: 並排時推送
- **WHEN** App 與終端機並排，使用者在終端機推送目前分支
- **THEN** 約 1 秒後 Git 區寫著 `Everything is committed and pushed`

#### Scenario: 並排時切換分支
- **WHEN** App 與終端機並排，使用者在終端機從 `dev` 切到 `feat/x`
- **THEN** 約 1 秒後 Git 區的分支名稱變成 `feat/x`

#### Scenario: 只改了程式碼
- **WHEN** App 與終端機並排，外部工具改了 3 個 `src/` 底下的檔案，沒有執行 git，也沒有動到 openspec 檔案
- **THEN** 還沒 commit 的檔案數可以維持不變，切回 App 後更新

#### Scenario: 合併的彈窗開著
- **WHEN** 合併的彈窗開著、已選好目標 `dev`，使用者在終端機完成一次 commit
- **THEN** 彈窗留著，選好的目標仍是 `dev`

#### Scenario: App 自己在推送
- **WHEN** 使用者按下 Git 區的 `Push`，推送還在進行
- **THEN** 畫面維持 `Pushing…` 到推送結束，中途不出現別的狀態

#### Scenario: 收不到變動
- **WHEN** App 無法留意這個專案的 `.git`，使用者在終端機 commit
- **THEN** 畫面沒有錯誤，也沒有 `Not live`；切回 App 後 Git 區更新
