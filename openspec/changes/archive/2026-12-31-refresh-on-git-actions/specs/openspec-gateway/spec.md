# Spec Delta

## ADDED Requirements

### Requirement: git 變動通知
系統 SHALL 提供 git 變動的訂閱通道，與「檔案變動通知」分開：目標專案的 `.git` 資料夾有變動時，SHALL 於短暫延遲後通知所有訂閱者，通知 MUST NOT 帶細節。短時間內的連環變動 SHALL 合併為一則；變動一直不停時 SHALL 至少每 2 秒通知一次。系統自己讀取 git MUST NOT 引發通知；系統自己寫入 git（例如 commit、推送、抓取遠端）時 MAY 引發通知。切換目標專案後 SHALL 跟隨新專案。專案沒有 `.git` 資料夾或監看建立失敗時，SHALL 只失去這個通知，MUST NOT 影響檔案變動通知，MUST NOT 顯示錯誤。專案打開之後才建立 `.git` 時，SHALL 於切換專案或重新開啟 App 後才開始通知。

#### Scenario: 在別處 commit
- **WHEN** 使用者在終端機完成 `git commit`
- **THEN** 訂閱者於短暫延遲後收到一則 git 變動通知，不會另外收到檔案變動通知

#### Scenario: 推送與抓取遠端
- **WHEN** 使用者在終端機完成 `git push` 或 `git fetch`，電腦上記錄的遠端分支因此改變
- **THEN** 訂閱者收到一則 git 變動通知

#### Scenario: 連續好幾個動作
- **WHEN** Claude Code 用一行指令連續完成 commit、切換分支、合併與刪除分支
- **THEN** 訂閱者收到合併後的一則通知，而非每個動作一則

#### Scenario: 變動一直不停
- **WHEN** 一個很長的 rebase 持續改寫 `.git` 超過 2 秒
- **THEN** 訂閱者在過程中至少每 2 秒收到一則通知，結束後再收到最後一則

#### Scenario: 自己讀取不算變動
- **WHEN** 系統收到通知後重新讀取 git 狀態與樹狀圖，期間沒有別的 git 動作
- **THEN** 訂閱者不再收到新的通知

#### Scenario: 只改了程式碼
- **WHEN** 外部工具修改 `src/` 底下的檔案，沒有執行 git
- **THEN** 不發出通知

#### Scenario: 切換專案
- **WHEN** 使用者從專案 A 切換至專案 B 後，在終端機分別對 A 與 B commit
- **THEN** 只有 B 的 commit 觸發通知

#### Scenario: 沒有 .git 資料夾
- **WHEN** 目標專案不是 git repo，或 `.git` 是檔案而不是資料夾
- **THEN** 沒有 git 變動通知，檔案變動通知照常送達，環境診斷仍回報自動更新正常

#### Scenario: 打開之後才建立 git repo
- **WHEN** 目標專案打開時還沒有 `.git`，使用者之後在終端機執行 `git init` 並 commit
- **THEN** 沒有 git 變動通知；使用者切換到別的專案再切回來之後，下一次 commit 才觸發通知

#### Scenario: 系統自己寫入 git
- **WHEN** 使用者在 App 裡 commit 或推送
- **THEN** 動作結束後可以多收到一則通知，重新讀取之後不再有新的通知

#### Scenario: 通道斷線後重連
- **WHEN** 通知經由會斷線的傳輸通道傳遞，斷線期間使用者完成 commit，其後通道重連成功
- **THEN** 訂閱者依「通知通道之韌性」補一次重新讀取，內容包含 git 的狀態
