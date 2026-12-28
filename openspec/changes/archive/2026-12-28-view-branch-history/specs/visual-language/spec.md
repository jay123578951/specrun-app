# Spec Delta

## MODIFIED Requirements

### Requirement: 狀態顏色的意思
每種狀態 SHALL 在所有頁面、詳情與 Settings 使用同一個顏色：

| 狀態 | 顏色 | 用在哪裡 |
|------|------|---------|
| 進行中 | 黃 | 做了一部分任務的 change 與 Roadmap 項目 |
| 完成 | 綠 | 任務全部做完的 change（包含還留在 Changes 頁的封存）、打勾的任務、確認正常的項目、剛複製成功的複製按鈕 |
| 需要處理 | 橘 | Roadmap 的 Blocked、封存時沒做完的 change、落後的流程檔 |
| 錯誤 | 紅 | 讀取或執行失敗、openspec CLI 版本太舊而無法使用某個功能、找不到專案資料夾、移除專案的確認按鈕 |
| 沒有動靜 | 灰 | 還沒開始、沒有任務、Parked、Archived 頁裡封存時已做完、還沒設定流程檔、流程檔比 CLI 新 |

這四種鮮明的顏色 MUST NOT 用於裝飾，也 MUST NOT 用於表中以外的意思。例外見「History 面板的顏色」。顏色 MUST NOT 是分辨狀態的唯一依據，旁邊 SHALL 有數字、圖示或文字表達同一件事。

#### Scenario: 掃過 Changes 清單
- **WHEN** 切換選單同時有做到一半、做完、還沒開始的 change 各一筆
- **THEN** 三筆的圖示分別為黃色、綠色、灰色，不讀數字也分得出來

#### Scenario: Parked 的 change
- **WHEN** 一筆做到一半的 change 被 park
- **THEN** 該筆的圖示、進度與時間為灰色，名稱比進行中的 change 暗，不出現黃色或橘色

#### Scenario: 封存頁
- **WHEN** 封存清單有一筆 7/8、其餘全部做完
- **THEN** 只有 7/8 那一筆出現橘色，其餘為灰色

#### Scenario: 流程檔落後
- **WHEN** Settings 中一個專案的流程檔落後、另一個已是最新
- **THEN** 前者的狀態文字為橘色，後者為綠色

#### Scenario: 流程檔的其他狀態
- **WHEN** Settings 中三個專案分別為流程檔比 CLI 新、還沒設定流程檔、找不到專案資料夾
- **THEN** 前兩者的狀態文字為灰色，第三者為紅色

#### Scenario: CLI 版本太舊
- **WHEN** 目前的 openspec CLI 版本低於 Archived 頁需要的版本，使用者開啟 Archived 頁或在 Settings 檢查更新
- **THEN** 提示的圖示為紅色，並以文字寫出需要的版本

#### Scenario: 複製成功
- **WHEN** 使用者按下複製按鈕且複製成功
- **THEN** 該按鈕的圖示短暫變成綠色的勾，之後恢復原樣。History 的分支名稱例外，見「History 面板的顏色」

#### Scenario: 同一筆在兩頁
- **WHEN** 封存的 `add-report` 全部做完、還沒推，使用者先後在 Changes 頁與 Archived 頁看到它
- **THEN** Changes 頁為綠色，因為這件工作還沒收尾；Archived 頁為灰色

### Requirement: 等寬字體只用於程式文字
用來指認一樣東西的名稱與一般說明 SHALL 使用一般介面字體，包含 change、spec、專案、分支的名稱，以及檔名、資料夾、檔案路徑與版本號。輸入檔案路徑的格子、還沒有值時代替的 `—` SHALL 跟檔案路徑相同。程式碼、文件裡以反引號標示的文字、指令、commit 編號與錯誤訊息原文 SHALL 使用等寬字體，檔案前面表示新增、修改、刪除的字母也是。檔案路徑或版本號出現在這些內容裡時 SHALL 跟著那段內容使用等寬字體。數量與進度數字 SHALL 使用一般介面字體，並維持等寬數字以便上下對齊。

#### Scenario: change 名稱
- **WHEN** 使用者檢視 Changes 清單與某筆 change 的詳情面板
- **THEN** 兩處的 change 名稱都是一般介面字體

#### Scenario: Settings 的路徑
- **WHEN** 使用者開啟 Settings
- **THEN** openspec 執行檔、目前專案與設定檔的路徑，以及版本號都是一般介面字體，更新指令是等寬字體

#### Scenario: 改動的檔案
- **WHEN** 使用者在 History 點開一筆 commit，或合併的彈窗列出有衝突的檔案
- **THEN** 兩處的檔名與資料夾都是一般介面字體，commit 編號是等寬字體

#### Scenario: 錯誤原文裡的路徑
- **WHEN** `Show details` 的錯誤原文寫到一個檔案路徑
- **THEN** 整段原文都是等寬字體，包含那個路徑

## ADDED Requirements

### Requirement: History 面板的顏色
History 面板的樹狀圖 MAY 以多種顏色分辨不同的線，但 MUST NOT 直接使用狀態顏色的值。一筆 commit 的檔案增加的行數 SHALL 為綠色、減少的 SHALL 為紅色，並附上 `+` 與 `−`。檔案前面表示新增、修改、刪除的字母 `A`、`M`、`D` SHALL 分別為綠色、黃色、紅色，MUST NOT 直接使用狀態顏色的值。這三處的顏色 MUST NOT 是分辨內容的唯一依據。複製分支名稱成功時，勾 SHALL 使用該名稱的文字顏色，因為名稱的底色各不相同，綠色在實心底色上看不清楚。

#### Scenario: 樹狀圖的線
- **WHEN** History 面板有六條線，各為不同顏色
- **THEN** 線的顏色只用來分辨哪一條線，每條分支都寫出名稱，不看顏色也分得出來

#### Scenario: 複製分支名稱成功
- **WHEN** 使用者按下目前分支的名稱且複製成功
- **THEN** 實心底色上短暫出現跟名稱文字同色的勾

#### Scenario: 增減的行數
- **WHEN** 一個檔案增加 12 行、減少 3 行
- **THEN** 顯示綠色的 `+12` 與紅色的 `−3`
