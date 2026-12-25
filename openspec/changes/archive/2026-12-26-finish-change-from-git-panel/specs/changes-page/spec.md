# Spec Delta

## MODIFIED Requirements

### Requirement: 沒有進行中的 change
沒有進行中的 change，也沒有打開 Parked 時，主區 SHALL 顯示 `No active changes` 與建立方式的說明，MUST NOT 顯示標題列。右側 SHALL 保留右欄，只放 Git 區那張卡片（見 `git-panel`），不受右欄收起的影響；專案不是 git repo 或沒有安裝 git 時 MUST NOT 顯示右欄。有 Parked 時 SHALL 在下方列出，每一筆可以打開，也可以直接 Restore，MUST NOT 自動打開。說明文字 MUST NOT 提到拖曳。

#### Scenario: 有 Parked
- **WHEN** 沒有進行中的 change，有 1 筆 Parked
- **THEN** 主區顯示 `No active changes`，下方的 Parked 列出那一筆的圖示、名稱、摘要、進度與時間

#### Scenario: 什麼都沒有
- **WHEN** 專案沒有任何進行中或 Parked 的 change
- **THEN** 內容區只有 `No active changes` 與說明，沒有 Parked 這個標題

#### Scenario: 從這裡 Restore
- **WHEN** 使用者在這個畫面按下某一筆的 Restore 且搬移完成
- **THEN** 主區打開剛才 Restore 的那一筆

#### Scenario: Restore 途中
- **WHEN** 使用者在這個畫面按下某一筆的 Restore，搬移還沒完成
- **THEN** 該筆留在原位並顯示進行中的圖示，搬完才打開

#### Scenario: 封存之後
- **WHEN** 使用者在 `feat/add-report` 封存並 commit 了唯一一筆 change
- **THEN** 內容區顯示 `No active changes`，右欄只有 Git 區，按鈕為 `Merge`

#### Scenario: 右欄原本是收起的
- **WHEN** 使用者收起右欄後，最後一筆進行中的 change 被封存
- **THEN** 右欄顯示 Git 區；之後打開一筆 change 時右欄恢復收起

#### Scenario: 專案沒有 git
- **WHEN** 沒有進行中的 change，專案不是 git repo
- **THEN** 主區沒有右欄

### Requirement: 收起右欄
標題列最右邊的按鈕 SHALL 收起或展開右欄。收起後內容區 SHALL 用滿寬度。這個選擇 SHALL 對所有 change 與專案生效，重開 App 後仍保留；無法保留時 SHALL 為展開。展開時按鈕 SHALL 為箭頭朝右的面板圖示；收起時 SHALL 改為箭頭朝左的圖示並加上 `Details` 文字，MUST NOT 以狀態顏色或強調色標示，唯一例外是 Git 失敗的紅點（見 `git-panel`）。

#### Scenario: 收起
- **WHEN** 使用者按下右欄的開關
- **THEN** 右欄消失，按鈕變成箭頭朝左的圖示加 `Details`，底色與旁邊的按鈕相同

#### Scenario: 重開 App
- **WHEN** 使用者收起右欄後關閉 App，再重新打開
- **THEN** 右欄仍是收起的，按鈕上看得到 `Details`

#### Scenario: 第一次使用
- **WHEN** 使用者第一次開啟 App
- **THEN** 右欄是展開的

### Requirement: 自動更新沒接上時的提醒
自動更新正常時，Changes 頁 MUST NOT 顯示 Refresh。檔案變動通知沒有接上時，標題列右邊 SHALL 顯示 `Not live` 與 Refresh，滑鼠停留時說明畫面不會自己更新。重新取得內容失敗而畫面仍是舊內容時，SHALL 在同一個位置顯示 `Not refreshed` 與 Refresh。按下 Refresh SHALL 重新取得所有 change 與正在看的內容，過程中內容不清空。

#### Scenario: 平常
- **WHEN** 檔案變動通知已接上
- **THEN** 標題列沒有 `Not live`，也沒有 Refresh

#### Scenario: 沒接上
- **WHEN** 檔案變動通知建立失敗
- **THEN** 標題列出現 `Not live` 與 Refresh

#### Scenario: 啟動途中
- **WHEN** App 剛啟動，檔案變動通知還在建立
- **THEN** 不顯示 `Not live`；確定建立失敗後才出現

#### Scenario: 沒有標題列時
- **WHEN** 畫面為 `No active changes` 而檔案變動通知沒有接上
- **THEN** `Not live` 與 Refresh 出現在內容區右上角，不蓋住右欄

#### Scenario: 切換專案
- **WHEN** 標題列有 `Not live`，使用者切換到另一個專案
- **THEN** 提醒消失，確認新專案也沒接上後才再出現

#### Scenario: 按下 Refresh 時已恢復
- **WHEN** 標題列有 `Not live`，自動更新其實已恢復，使用者按下 Refresh
- **THEN** 重新取得所有內容，`Not live` 與 Refresh 消失

#### Scenario: 其他畫面
- **WHEN** 還沒有專案，或第一次載入失敗
- **THEN** 不顯示 `Not live`

### Requirement: 提示不蓋住右欄
看得到右欄時（包含沒有進行中的 change、只放 Git 的右欄），提示（toast）SHALL 出現在內容區的底部中間，MUST NOT 蓋住右欄。沒有右欄、停在其他三頁或 Settings 開啟時，SHALL 依整個主區置中。

#### Scenario: 右欄展開
- **WHEN** 右欄展開中，使用者點內文的外部連結而開啟失敗
- **THEN** 提示出現在右欄左邊的內容區底部中間，右欄完整看得到

#### Scenario: 只放 Git 的右欄
- **WHEN** 沒有進行中的 change，右欄只放 Git 區，此時出現提示
- **THEN** 提示出現在右欄左邊的內容區底部中間
