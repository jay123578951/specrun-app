# Spec Delta

## MODIFIED Requirements

### Requirement: 切換選單的內容
選單 SHALL 依序分為 `Active`、`Archived, not committed`、`Archived, not pushed`、`Parked`，沒有項目的組不顯示。Active 與封存的各組依最近修改、Parked 依 park 時間，都是新的在前。封存清單還沒列出正在看的那一筆時，它 SHALL 排在那一組的最上面。每一筆 SHALL 有狀態圖示、名稱、進度數字與時間，第二行寫狀態與目前走到的分段；Parked 的第二行只寫分段。封存的 change 沒有第二行。分段還不知道時 SHALL 省略。還沒勾任何一項時 MUST NOT 寫分段，Parked 這時 SHALL 沒有第二行。正在看的那一筆 SHALL 以選中的底色標示。按下一筆 SHALL 換過去並收起選單。

#### Scenario: 展開
- **WHEN** `add-report` 完成 22/37、走到「前端：提報」這一段，使用者展開選單
- **THEN** 該筆第一行為名稱、`22/37` 與時間，第二行為 `In progress` 與「前端：提報」

#### Scenario: 還沒勾任何一項
- **WHEN** 進行中的 `fix-login` 為 0/8，Parked 的 `add-search` 為 0/5，使用者展開選單
- **THEN** `fix-login` 的第二行只有 `Not started`，`add-search` 只有一行，兩筆都不寫分段名稱

#### Scenario: 做到一半的 Parked
- **WHEN** Parked 的 `add-search` 為 2/5、走到「後端」這一段，使用者展開選單
- **THEN** 它的第二行為「後端」

#### Scenario: 換到另一筆
- **WHEN** 使用者在 design 分頁展開選單，按下也有 design 的 `fix-login`
- **THEN** 主區換成 `fix-login` 的 design 並從最上面開始，選單收起

#### Scenario: 選單很長
- **WHEN** 項目多到超過主區的高度
- **THEN** 選單自己捲動，不超出主區

#### Scenario: 按下正在看的那一筆
- **WHEN** 使用者在選單按下正在看的那一筆，包含它正在 Park 或 Restore 的時候
- **THEN** 選單收起，內容與捲動位置不變

#### Scenario: 還沒讀過內容的 change
- **WHEN** 使用者展開選單，其中一筆進行中的 change 從沒讀過內容
- **THEN** 該筆先不寫分段，系統在背景讀取，讀到後補上

#### Scenario: 四組都有
- **WHEN** 有 1 筆進行中、1 筆封存後還沒 commit、2 筆 commit 後還沒推、1 筆 Parked，使用者展開選單
- **THEN** 由上到下為 `Active` 1 筆、`Archived, not committed` 1 筆、`Archived, not pushed` 2 筆、`Parked` 1 筆

#### Scenario: 換走已經推上去的
- **WHEN** 使用者正在看的 `add-report` 推上遠端，主區換成 `fix-login`，使用者再展開選單
- **THEN** 選單裡沒有 `add-report`

#### Scenario: 封存的進度數字
- **WHEN** 選單裡有一筆 8/8 與一筆 7/8 的封存
- **THEN** `8/8` 為綠色，與做完的進行中 change 相同；`7/8` 為灰色

#### Scenario: 封存清單還沒讀回來
- **WHEN** 正在看的 `add-report` 剛被封存，git 已讀到、封存清單還沒讀回來
- **THEN** 它依 git 的狀態列在 `Archived, not committed` 或 `Archived, not pushed`，排在那一組的最上面

#### Scenario: 之後讀不到 git
- **WHEN** 正在看的 `add-report` 列在 `Archived, not pushed`，之後 git 讀取失敗
- **THEN** 它仍列在 `Archived, not pushed`

#### Scenario: 讀不到修改時間
- **WHEN** 封存的 change 讀不到最後修改時間
- **THEN** 時間寫 `time unknown`，排在同一組的最後

### Requirement: 右欄的進度
右欄 SHALL 有 `Progress`，以 tasks 檔案的 `##` 標題為分段，標題開頭的編號省略，沒有任務的分段不計。SHALL 寫出目前在第幾段（`Section 8 of 11`），並以一條分成各段的橫條表示走到哪一段：做完的為綠色，目前這段不論完成多少都整格為黃色，後面的分段依完成比例填黃色，一項都沒做的只有未完成的底色。勾了任何一項之後，目前這段 SHALL 為第一個還沒做完的分段。還沒勾任何一項時 SHALL 沒有目前這段：橫條每一格都只有未完成的底色，旁邊只寫共有幾段（`3 sections`）。進行中、Parked 與封存的 change 都 SHALL 照這個規則。MUST NOT 列出個別任務。沒有任務時 SHALL 只顯示 `No tasks yet`。

#### Scenario: 還沒勾任何一項
- **WHEN** 使用者打開 0/8、共 3 段的 change
- **THEN** `Status` 為 `Not started`，`Progress` 旁寫 `3 sections`，橫條 3 格都只有未完成的底色，沒有黃色

#### Scenario: 還沒勾任何一項，只有一段
- **WHEN** 使用者打開 0/4、只有 1 段的 change
- **THEN** `Progress` 旁寫 `1 section`

#### Scenario: 還沒勾任何一項的 Parked 與封存
- **WHEN** 使用者打開 0/8、共 3 段的 Parked，或同樣進度、還沒推的封存
- **THEN** `Progress` 旁寫 `3 sections`，橫條 3 格都只有未完成的底色

#### Scenario: 勾了第一項
- **WHEN** 共 3 段、還沒勾任何一項，使用者勾了第 1 段 3 項中的 1 項
- **THEN** 橫條第 1 格整格變黃，旁邊改寫 `Section 1 of 3`

#### Scenario: 一次勾完第 1 段
- **WHEN** 共 3 段、還沒勾任何一項，外部工具一次勾完第 1 段
- **THEN** 橫條第 1 格為綠色、第 2 格整格為黃色，旁邊寫 `Section 2 of 3`

#### Scenario: 先勾了後面的分段
- **WHEN** 共 3 段、還沒勾任何一項，外部工具勾了第 3 段的其中一項
- **THEN** 目前這段為第 1 段，旁邊寫 `Section 1 of 3`

#### Scenario: 取消唯一勾選的一項
- **WHEN** 共 3 段、只勾了 1 項，使用者取消那一項
- **THEN** 橫條回到每一格都只有未完成的底色，旁邊寫 `3 sections`

#### Scenario: 走到第 8 段
- **WHEN** tasks.md 有 11 段，前 7 段做完，第 8 段做了一部分
- **THEN** 顯示 `Section 8 of 11`，橫條前 7 格為綠色，第 8 格整格為黃色，後 3 格一項都沒做，只有未完成的底色

#### Scenario: 後面的分段先做了一部分
- **WHEN** 目前在第 2 段，第 3 段的 4 項任務已經做了 2 項
- **THEN** 橫條第 2 格整格為黃色，第 3 格的左半為黃色

#### Scenario: 全部做完
- **WHEN** 4 段都做完
- **THEN** `Progress` 旁不寫第幾段，橫條全部為綠色，下方只有一行 `All 4 sections done`，按下展開各段

#### Scenario: 沒有分段
- **WHEN** tasks.md 有任務但沒有任何 `##` 標題
- **THEN** 視為一段，名稱為 `Tasks`

#### Scenario: 勾選後立即更新
- **WHEN** 使用者在 tasks 分頁勾完目前這段的最後一項
- **THEN** 進度立即移到下一段，不等檔案寫完

#### Scenario: 標題的編號
- **WHEN** 分段標題為 `1. 後端`、`2.1. 前端`、`3) 測試`、`4、文件`
- **THEN** 顯示為 `後端`、`前端`、`測試`、`文件`；`2.1 標題` 與 `3 retries on failure` 照原文顯示

#### Scenario: 標題含 markdown 記號
- **WHEN** 分段標題為 ``更新 `src/**/*.ts` 的**檢查** ``
- **THEN** 顯示為 `更新 src/**/*.ts 的檢查`；去掉記號後沒有文字時顯示標題原文

#### Scenario: 第一個標題之前的任務
- **WHEN** tasks.md 在第一個 `##` 標題之前就有任務
- **THEN** 這些任務自成第一段，名稱為 `Tasks`

#### Scenario: 內容還沒讀到
- **WHEN** 還沒有內容可以顯示（正在讀取，或讀取失敗）
- **THEN** 右欄沒有 `Progress`，不寫 `No tasks yet`

### Requirement: 進度列出的分段
做完的分段 SHALL 收成一行 `7 sections done`，按下展開。下方 SHALL 列出目前這段與接下來的每一段，MUST NOT 收起其中任何一段。目前這段 SHALL 以黃色圓圈與較粗的字標示。還沒勾任何一項時 SHALL 從第 1 段列起，每一段都 SHALL 為灰色圓圈與一般字重。分段名稱 SHALL 照檔案原文（開頭的編號與 markdown 記號不顯示），放不下時換行。右欄高度不夠時 SHALL 只有這份清單自己捲動，MUST NOT 顯示捲軸。清單下方還有內容時，清單最底下 SHALL 逐漸淡出，樣子與左側的專案清單相同；捲到底時 MUST NOT 淡出，下方剩 1px 以內時 SHALL 視為捲到底。清單放不下時 SHALL 可以用鍵盤移到清單上捲動；內容只比清單高出 1px 以內時 SHALL 視為放得下。換到另一筆時，清單 SHALL 回到最上面。

#### Scenario: 中間的分段
- **WHEN** 11 段中做完 3 段
- **THEN** 由上到下為 `3 sections done`、第 4 到第 11 段，第 4 段為黃色圓圈與粗體

#### Scenario: 還沒勾任何一項
- **WHEN** 使用者打開共 6 段、還沒勾任何一項的 change
- **THEN** 由上到下為第 1 到第 6 段，6 段都是灰色圓圈與一般字重，沒有做完的那一行

#### Scenario: 清單放不下
- **WHEN** 視窗矮到清單放不下所有分段，使用者往下捲到最後一段
- **THEN** 捲動前清單最底下逐漸淡出；捲到底後最後一段是完整的亮度

#### Scenario: 清單放得下
- **WHEN** 所有分段都看得到
- **THEN** 清單沒有任何地方淡出

#### Scenario: 展開後放不下
- **WHEN** 清單原本放得下，使用者展開做完的分段後變成放不下
- **THEN** 下方還有內容時，清單最底下立即開始淡出；收起後不再淡出

#### Scenario: 用鍵盤捲動
- **WHEN** 清單放不下，使用者用 Tab 移到清單上，按 ↓
- **THEN** 清單往下捲，內文不動

#### Scenario: 換到另一筆
- **WHEN** 使用者展開做完的分段並把清單往下捲，再換到另一筆 change
- **THEN** 另一筆的分段為收起的狀態，清單在最上面

#### Scenario: Restore 之後
- **WHEN** 使用者看著 Parked 並展開了分段，按下 Restore 且搬移完成
- **THEN** 分段維持展開
