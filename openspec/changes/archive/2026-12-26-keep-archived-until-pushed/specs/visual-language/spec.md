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

這四種鮮明的顏色 MUST NOT 用於裝飾，也 MUST NOT 用於表中以外的意思。顏色 MUST NOT 是分辨狀態的唯一依據，旁邊 SHALL 有數字、圖示或文字表達同一件事。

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
- **THEN** 該按鈕的圖示短暫變成綠色的勾，之後恢復原樣

#### Scenario: 同一筆在兩頁
- **WHEN** 封存的 `add-report` 全部做完、還沒推，使用者先後在 Changes 頁與 Archived 頁看到它
- **THEN** Changes 頁為綠色，因為這件工作還沒收尾；Archived 頁為灰色

### Requirement: 狀態圖示
change、封存的 change 與規劃檔的進度 SHALL 以同一套圖示表達，放在清單與切換選單每一筆的最左側、切換按鈕、右欄的 `Status`、側欄非目前專案的右側，與另外三頁詳情的狀態列：

| 狀態 | 圖示 |
|------|------|
| 做了一部分 | 圓圈裡有一塊扇形，做越多填越滿 |
| 全部做完 | 實心圓打勾 |
| 有任務但還沒開始 | 空心圓 |
| 沒有任務 | 虛線圓 |
| Blocked | 橘色實心圓加一條橫線 |

顏色 SHALL 依「狀態顏色的意思」。Parked 的圖示 SHALL 為灰色。任務數改變時，扇形 SHALL 從舊的大小平順地變到新的大小。

Parked 而且全部做完的圖示 SHALL 為灰色實心圓打勾。封存的 change 有任務但一項都沒做時，SHALL 為橘色空心圓，因為它同樣是封存時未完成。封存後還留在 Changes 頁的 change（見 `changes-page`），全部做完時 SHALL 為綠色實心圓打勾，沒做完時跟 Archived 頁一樣為橘色。

#### Scenario: 不靠顏色也分得出來
- **WHEN** 清單有做到一半、做完、還沒開始、沒有任務的 change 各一筆，畫面以灰階顯示
- **THEN** 四個圖示的形狀各不相同

#### Scenario: 扇形的大小
- **WHEN** 兩筆 change 的進度分別為 1/8 與 7/8
- **THEN** 兩者都是圓圈加扇形，7/8 的扇形明顯較大，接近填滿

#### Scenario: Parked 的 change
- **WHEN** 一筆做到一半的 change 被 park
- **THEN** 圖示維持圓圈加扇形，顏色改為灰色

#### Scenario: 封存的 change
- **WHEN** 封存頁有 7/8 與 8/8 各一筆
- **THEN** 7/8 為橘色的圓圈加扇形，8/8 為灰色實心圓打勾

#### Scenario: 勾選任務
- **WHEN** 使用者在詳情把一個任務打勾，進度由 3/8 變成 4/8
- **THEN** 切換按鈕與右欄的扇形都平順地變大，MUST NOT 跳一下

#### Scenario: 封存時一項都沒做
- **WHEN** 封存頁有一筆進度為 0/8
- **THEN** 圖示為橘色的空心圓

#### Scenario: 側欄的專案
- **WHEN** 非目前專案有一筆做到 3/8 的 change
- **THEN** 該專案右側的圖示與切換到該專案後看到的同一筆圖示，形狀與顏色相同

#### Scenario: 還留在 Changes 頁的封存
- **WHEN** 切換選單有兩筆還沒推的封存，進度分別為 8/8 與 7/8
- **THEN** 前者為綠色實心圓打勾，後者為橘色的圓圈加扇形
