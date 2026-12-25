# Spec Delta

## MODIFIED Requirements

### Requirement: 詳情與清單並排
本需求與「詳情開合的動畫」「詳情的版面」「詳情的狀態列」「詳情開啟時切換到另一筆」適用 Specs、Archived、Roadmap 三頁；Changes 頁沒有常駐的清單，版面見 `changes-page`。

點擊清單的一筆後，清單 SHALL 縮窄到左側，詳情 SHALL 出現在它右側，兩者同時看得到、都可以操作，MUST NOT 互相覆蓋，也 MUST NOT 使用遮罩或彈窗。縮窄後的清單寬度 SHALL 為 320px，且不超過主區的 40%，其餘寬度給詳情。按 Esc、按收合鈕、或再點一次目前這一筆，SHALL 收合詳情，清單恢復全寬，捲動位置與開啟前一致。收合鈕 SHALL 用收合語意的圖示，MUST NOT 用「✕」。

詳情未開啟時點開一筆，該筆只露出一部分，清單 MUST NOT 捲動；完全在捲動範圍外時（例如由引用連結跳轉過來）SHALL 捲進視野。詳情已開啟時換到另一筆，該筆沒有完整露出時 SHALL 捲到完整可見。

#### Scenario: 打開詳情
- **WHEN** 使用者在 Archived 頁、1280px 寬的視窗點擊一筆
- **THEN** 清單縮成 320px，詳情佔滿右側其餘寬度，清單各筆的上下順序與高度不變

#### Scenario: 較窄的視窗
- **WHEN** 視窗寬 900px 時打開詳情
- **THEN** 清單寬度為主區的 40%，詳情佔其餘寬度，兩邊都沒有橫向捲軸

#### Scenario: 收合鈕
- **WHEN** 使用者按下詳情左上角的收合鈕
- **THEN** 詳情消失，清單恢復全寬，捲動位置與開啟前一致

#### Scenario: Esc 收合
- **WHEN** 詳情開啟中，使用者按 Esc
- **THEN** 詳情收合，結果與按收合鈕相同

#### Scenario: 清單仍可操作
- **WHEN** 詳情開啟中
- **THEN** 清單沒有變暗，可以捲動，也可以直接點另一筆

#### Scenario: 點開只露出一半的項目
- **WHEN** 清單捲到某一筆只露出一半，使用者點擊它後再收合
- **THEN** 清單的捲動位置跟點擊前相同

### Requirement: 詳情的版面
詳情 SHALL 由上下兩塊組成。上面一排只放按鈕，由左到右為收合、分頁（有的時候）、複製名稱，MUST NOT 有手動 refresh，也 MUST NOT 隨內容捲動。下面整塊是內容，依序為名稱、一行狀態、內文，三者一起捲動並置中，最寬 680px。兩塊之間 MUST NOT 畫線，內容捲到上緣時 SHALL 淡出。

複製名稱複製的 SHALL 是畫面上的名稱；封存的 change 不含日期前綴。

#### Scenario: 打開一筆 change
- **WHEN** 使用者打開一筆 7/8 完成、2026-08-14 封存的 change
- **THEN** 最上面一排左起為收合鈕與各分頁，最右為複製鈕；下方依序為大字名稱、狀態圖示與 `7 of 8 tasks done`、`Archived 2026-08-14`、內文

#### Scenario: 往下捲
- **WHEN** 使用者把內文往下捲
- **THEN** 名稱與狀態列跟著捲走，按鈕那一排留在原位，沒有出現分隔線

#### Scenario: 分頁太多
- **WHEN** 封存的 change 有很多份 delta spec，分頁一行放不下
- **THEN** 分頁在那一排裡橫向捲動，收合鈕與複製鈕不被擠出畫面，目前的分頁看得到

### Requirement: 詳情的狀態列
Specs、Archived、Roadmap 三頁的詳情，名稱下方 SHALL 有一行狀態，各頁寫什麼由該頁的 capability 規範。打開或刷新時重新取得失敗、畫面仍是舊內容時，SHALL 在這一行加上 `Not refreshed`。取不到的項目 MUST NOT 呈現，也 MUST NOT 留空位。這一行 MUST NOT 含可以按的東西。Changes 頁沒有這一行，狀態寫在右欄（見 `changes-page`）。

#### Scenario: parked 的 change
- **WHEN** 使用者在 Changes 頁打開一筆 6/10 的 parked change
- **THEN** 內文上方沒有這一行，右欄的狀態為灰色圖示與 `Parked`

#### Scenario: 勾選任務後
- **WHEN** 使用者在 Changes 頁的 tasks 分頁勾選一項
- **THEN** 右欄的狀態與進度跟著更新，與切換選單上那一筆一致

#### Scenario: 背景更新失敗
- **WHEN** 畫面已有內容，打開或刷新時重新取得失敗
- **THEN** 內容不變，狀態列多出 `Not refreshed`，滑鼠停留時說明目前顯示的是先前取得的內容

### Requirement: 詳情開啟時切換到另一筆
詳情開啟期間，目前這一筆 SHALL 在清單上以選中的底色標示。點擊清單的另一筆，或按 ↑↓，SHALL 原地換成該筆，MUST NOT 收合再打開。↑↓ SHALL 依清單順序移動，目標在捲動範圍外時 SHALL 捲進視野。換內容時內容區 SHALL 以短淡入呈現，清單的選中底色 SHALL 立即更新。連續快速切換 SHALL 直接呈現最新一筆，MUST NOT 排隊播放。內容區 MUST NOT 左右位移。

Changes 頁從切換選單換到另一筆（見 `changes-page`），換內容時的淡入與快速切換 SHALL 照本需求，↑↓ MUST NOT 換到另一筆。Active 與 Parked 有同名的 change 時，兩筆 SHALL 視為不同的兩筆。

#### Scenario: 點另一筆
- **WHEN** 詳情開著 A，使用者點擊清單上的 B
- **THEN** 詳情原地換成 B，B 為選中的底色，清單與詳情的寬度不變

#### Scenario: 鍵盤切換
- **WHEN** 詳情開啟時使用者按 ↓
- **THEN** 換成清單的下一筆，該筆在畫面外時會捲進來

#### Scenario: 按住不放
- **WHEN** 使用者按住 ↓ 連續切換
- **THEN** 詳情直接顯示最新一筆，不逐一播放中間各筆的淡入

#### Scenario: 換分頁
- **WHEN** 使用者在同一筆裡換分頁
- **THEN** 內容以短淡入呈現，並回到最上面

#### Scenario: Active 與 Parked 同名
- **WHEN** Active 與 Parked 各有一筆 `add-x`，使用者看著 Active 的那一筆，在切換選單按下 Parked 的那一筆
- **THEN** 內容換成 Parked 的 `add-x`，為唯讀；選單上只有 Parked 的那一筆是選中的底色

#### Scenario: 從 Active 進到 Parked
- **WHEN** 使用者看著 Active 的最後一筆，按 ↓
- **THEN** 內容往下捲，仍是同一筆；要看 Parked 的 change 從切換選單打開

### Requirement: 詳情的載入與新鮮度
每次打開或切換到一筆，系統 SHALL 重新取得它的詳情。有先前內容時 SHALL 立即顯示，取得後有差異才更新並保留捲動位置，沒有差異 MUST NOT 重繪。先前內容 SHALL 跨 session 保留，保留失敗時 SHALL 靜默改為只存在記憶體。清單載入後 SHALL 依序在背景預載各 active change，使用者先點開的那一筆 SHALL 優先取得。除此、手動刷新、變動通知、切回視窗（見 `changes-page`）與下述搬移完成外，MUST NOT 自動重新載入。沒有內容可顯示時 SHALL 顯示佔位的文字行，MUST NOT 顯示前一筆的內容。

使用者在 Park 或 Restore 還沒完成時，從新的那一組點開正在搬移的那一筆，檔案可能還沒搬到。此時讀不到內容 MUST NOT 顯示為錯誤，SHALL 顯示佔位的文字行，搬移完成後 SHALL 自動取得內容。搬移失敗時，那一筆回到原來那一組，SHALL 改為顯示它在原來那一組的內容，並由搬移失敗的提示說明原因。搬移前就在看的那一筆，途中再從選單按下它，SHALL 視為從新的那一組點開。搬移完成後仍讀不到內容時，SHALL 照一般讀取失敗呈現。

#### Scenario: 搬完之前就點開
- **WHEN** 使用者在切換選單按下某一筆的 Park，在搬移完成前點開 Parked 組裡的那一筆
- **THEN** 內容區顯示佔位的文字行，搬移完成後自動顯示內容，過程中沒有出現讀取失敗的畫面

#### Scenario: 搬完之前就點開，但搬移失敗
- **WHEN** 同上，但搬移失敗
- **THEN** 那一筆回到 Active，主區顯示它的內容並可以勾選任務，只出現搬移失敗的提示

#### Scenario: 切換至有快取的 change
- **WHEN** 使用者自 change A 切換至已有快取的 change B
- **THEN** 內容面板立即顯示 B 上次的內容，背景重取完成後若有差異靜默更新

#### Scenario: 啟動預載後點開
- **WHEN** App 啟動、清單載入完成且預載已抓齊，使用者首次點開某 change
- **THEN** 內容面板立即顯示內容，無任何讀取動畫

#### Scenario: 重開 App 後點開
- **WHEN** 使用者重開 App 後點開上一個 session 看過的 change（背景重取尚未完成）
- **THEN** 內容面板立即顯示上次 session 的內容，重取完成後若有差異靜默更新

#### Scenario: 外部改動後重新點開
- **WHEN** 外部工具修改了某 artifact 檔案後，使用者重新點開該 change
- **THEN** 內容面板先顯示上次內容，重取完成後靜默更新為修改後的最新內容

#### Scenario: 沒有內容可顯示
- **WHEN** 使用者點開一個全新的 change，預載還沒輪到它，也沒有先前內容
- **THEN** 內文區顯示佔位的文字行，該筆優先取得，不顯示前一筆的內容

### Requirement: 清單的刷新一起更新詳情
詳情 MUST NOT 有自己的 refresh。使用者按下清單的 refresh 時，開啟中的詳情 SHALL 一起重新取得。Changes 頁的 Refresh 只在自動更新沒接上或內容沒更新到時出現（見 `changes-page`），按下時同樣一起更新。取得期間 SHALL 保留既有內容，完成後有差異才更新並保留捲動位置。取得失敗時既有內容 SHALL 留著。

清單本身讀取失敗時，開啟中的詳情 SHALL 留著，MUST NOT 收合。使用者按 refresh 後詳情沒有取得最新內容時，SHALL 顯示 `Not refreshed`：Specs、Archived、Roadmap 三頁在狀態列，Changes 頁在標題列。

#### Scenario: 一起更新
- **WHEN** Changes 頁出現 `Not live`，外部工具改了正在看的 change 的 design.md 與另一筆的任務，使用者按下 Refresh
- **THEN** 內容與切換選單都更新成最新的，過程中內容不清空

#### Scenario: Specs 與 Archived 也一起更新
- **WHEN** Specs 頁開著一份 spec，外部工具改了它，使用者按下 refresh
- **THEN** 詳情更新成新內容，捲動位置不變

#### Scenario: 開啟中的項目已不存在
- **WHEN** Specs 頁開啟中的項目已被刪除，使用者按下 refresh
- **THEN** 詳情收合，清單不再含該筆，不顯示錯誤

#### Scenario: 清單讀取失敗
- **WHEN** 詳情開啟中，使用者在 Specs 頁按 refresh，清單讀取失敗
- **THEN** 左側顯示讀取失敗的說明，右側的詳情留著

### Requirement: tasks 全部勾選
tasks artifact tab SHALL 提供一個批次勾選入口，一次將當前 tasks 檔案中所有未勾選的 task 行標記為完成；已勾選的項目 MUST NOT 因此變動。批次為單向操作：系統 MUST NOT 提供「全部取消勾選」的反向入口，亦 MUST NOT 提供批次的復原（undo）——個別項目仍可由使用者單點改回。

入口 SHALL 與 artifact tabs 同列，位於該列右端複製名稱控制的左邊，且 SHALL 位於不隨 artifact 內容捲動的區域——tasks 內容捲至任何位置時入口皆保持可見。入口 SHALL 標示文字；只有視窗寬 960px 以下放不下時，才只留圖示並提供說明文字。

入口的出現條件 SHALL 與該 tab 內 checkbox 可互動的條件同源：唯有非 parked change、當前 tab 為 tasks、且該 artifact 恰有單一檔案時才出現；任一條件不成立時入口 MUST NOT 出現（唯讀情境下 MUST NOT 出現任何批次寫入入口）。當前 tasks 檔案已無未勾選項（含完全沒有 task 行的情形）時，入口 SHALL 呈現為停用狀態，MUST NOT 隱藏。

#### Scenario: 一次勾完剩餘項目
- **WHEN** tasks 檔案有 10 個 task 行、其中 3 個已勾選，使用者觸發批次勾選
- **THEN** 其餘 7 行全部標記為完成，原已勾選的 3 行不變，寫入以單次請求完成

#### Scenario: 捲動後仍可觸發
- **WHEN** 使用者將 tasks 內容捲動至底部
- **THEN** 批次勾選入口仍在畫面上可見且可觸發，MUST NOT 需要先捲回頂端

#### Scenario: 全部已完成時停用
- **WHEN** 當前 tasks 檔案的所有 task 行皆已勾選
- **THEN** 批次勾選入口仍在原位但呈現停用，觸發它不產生任何寫入請求

#### Scenario: 非 tasks tab 不出現
- **WHEN** 使用者切換至 proposal、design 或 specs 等其他 artifact tab
- **THEN** 批次勾選入口不出現，且該列其他控制項的位置 MUST NOT 因此位移

#### Scenario: parked change 不出現
- **WHEN** 使用者檢視 parked change 的 tasks tab
- **THEN** 批次勾選入口不出現，該份 tasks 維持整份唯讀

## REMOVED Requirements

### Requirement: 詳情面板顯示建立時刻
**Reason**: Changes 頁改版後，右欄只留最近更新的時間，建立時刻不再顯示。
**Migration**: 不再提供。要看先後順序時看切換選單的時間。
