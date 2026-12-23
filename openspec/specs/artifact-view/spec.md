# artifact-view Specification

## Purpose

change 的詳情：點開清單的一筆後，在清單旁並排顯示它的名稱、狀態、分頁與 Markdown 內容，讓使用者在 App 內直接閱讀 proposal／design／specs／tasks，並勾選任務。其他三頁的詳情沿用這裡的版面、開合與切換規則。

## Requirements

### Requirement: 詳情與清單並排
點擊清單的一筆後，清單 SHALL 縮窄到左側，詳情 SHALL 出現在它右側，兩者同時看得到、都可以操作，MUST NOT 互相覆蓋，也 MUST NOT 使用遮罩或彈窗。縮窄後的清單寬度 SHALL 為 320px，且不超過主區的 40%，其餘寬度給詳情。按 Esc、按收合鈕、或再點一次目前這一筆，SHALL 收合詳情，清單恢復全寬，捲動位置與開啟前一致。收合鈕 SHALL 用收合語意的圖示，MUST NOT 用「✕」。

詳情未開啟時點開一筆，該筆只露出一部分，清單 MUST NOT 捲動；完全在捲動範圍外時（例如由引用連結跳轉過來）SHALL 捲進視野。詳情已開啟時換到另一筆，該筆沒有完整露出時 SHALL 捲到完整可見。

#### Scenario: 打開詳情
- **WHEN** 使用者在 1280px 寬的視窗點擊某筆 change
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

### Requirement: 詳情開合的動畫
打開時，清單 SHALL 平順地縮窄，詳情 SHALL 從略偏右的位置邊淡入邊移到定位，兩者同時進行，總長 SHALL 不超過 350ms。收合時詳情 SHALL 立即消失，清單 SHALL 平順地變回全寬。過程中途再次開合 SHALL 從當下的位置接續，MUST NOT 跳動或排隊。系統設為減少動態效果時 SHALL 只保留淡入，寬度立即到位。

#### Scenario: 打開的過程
- **WHEN** 使用者打開詳情
- **THEN** 清單變窄與詳情淡入同時發生，看得出詳情是從右側進來的

#### Scenario: 收合的過程
- **WHEN** 使用者收合詳情
- **THEN** 詳情先消失，清單接著平順變寬，過程中詳情不疊在清單上

#### Scenario: 連續開合
- **WHEN** 使用者在動畫結束前再點一次同一筆
- **THEN** 清單從當下的寬度往回變，沒有跳到起點再重播

#### Scenario: 減少動態效果
- **WHEN** 系統設為減少動態效果，使用者打開詳情
- **THEN** 清單立即變窄，詳情只以淡入出現，沒有移動

### Requirement: 詳情的版面
詳情 SHALL 由上下兩塊組成。上面一排只放按鈕，由左到右為收合、分頁、批次勾選（有的時候）、複製名稱，MUST NOT 有手動 refresh，也 MUST NOT 隨內容捲動。下面整塊是內容，依序為名稱、一行狀態、內文，三者一起捲動並置中，最寬 680px。兩塊之間 MUST NOT 畫線，內容捲到上緣時 SHALL 淡出。

複製名稱複製的 SHALL 是畫面上的名稱；封存的 change 不含日期前綴。

#### Scenario: 打開一筆 change
- **WHEN** 使用者打開一筆 7/8 完成的 change
- **THEN** 最上面一排左起為收合鈕與各分頁，最右為複製鈕；下方依序為大字名稱、狀態圖示與 `7 of 8 tasks done`、`Created …`、內文

#### Scenario: 往下捲
- **WHEN** 使用者把內文往下捲
- **THEN** 名稱與狀態列跟著捲走，按鈕那一排留在原位，沒有出現分隔線

#### Scenario: 分頁太多
- **WHEN** 封存的 change 有很多份 delta spec，分頁一行放不下
- **THEN** 分頁在那一排裡橫向捲動，收合鈕與複製鈕不被擠出畫面，目前的分頁看得到

### Requirement: 詳情的狀態列
名稱下方 SHALL 有一行狀態。change 為狀態圖示加 `n of m tasks done`（沒有任務時為 `No tasks`）與建立時刻，parked 時另加 `Parked, read-only`。打開或刷新時重新取得失敗、畫面仍是舊內容時，SHALL 在這一行加上 `Not refreshed`。取不到的項目 MUST NOT 呈現，也 MUST NOT 留空位。這一行 MUST NOT 含可以按的東西。

#### Scenario: parked 的 change
- **WHEN** 使用者打開一筆 6/10 的 parked change
- **THEN** 狀態列為灰色圖示、`6 of 10 tasks done`、`Created …`、`Parked, read-only`

#### Scenario: 勾選任務後
- **WHEN** 使用者在 tasks 分頁勾選一項
- **THEN** 狀態列的數字與圖示跟著更新，與清單上那一筆一致

#### Scenario: 背景更新失敗
- **WHEN** 畫面已有內容，打開或刷新時重新取得失敗
- **THEN** 內容不變，狀態列多出 `Not refreshed`，滑鼠停留時說明目前顯示的是先前取得的內容

### Requirement: 詳情開啟時切換到另一筆
詳情開啟期間，目前這一筆 SHALL 在清單上以選中的底色標示。點擊清單的另一筆，或按 ↑↓，SHALL 原地換成該筆，MUST NOT 收合再打開。↑↓ SHALL 依清單順序移動，目標在捲動範圍外時 SHALL 捲進視野。換內容時內容區 SHALL 以短淡入呈現，清單的選中底色 SHALL 立即更新。連續快速切換 SHALL 直接呈現最新一筆，MUST NOT 排隊播放。內容區 MUST NOT 左右位移。

Changes 頁的順序為 Active 接 Parked，兩組之間連續。Active 與 Parked 有同名的 change 時，兩筆 SHALL 視為不同的兩筆：只有詳情開啟中的那一筆標示為選中，點擊另一筆 SHALL 換成該筆，MUST NOT 收合。開啟中的那一筆正在搬到另一組時，SHALL 從它在畫面上的新位置起算。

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
- **WHEN** Active 與 Parked 各有一筆 `add-x`，詳情開著 Active 的那一筆，使用者點擊 Parked 的那一筆
- **THEN** 詳情換成 Parked 的 `add-x`，為唯讀；只有 Parked 的那一筆是選中的底色

#### Scenario: 從 Active 進到 Parked
- **WHEN** 詳情開著 Active 的最後一筆，使用者按 ↓
- **THEN** 換成 Parked 的第一筆，詳情為唯讀

### Requirement: 分頁的外觀與切換
分頁 SHALL 為兩端半圓的按鈕，與收合鈕、複製鈕同一排且同高。目前的分頁 SHALL 以最亮的底色與白字標示；還沒建立檔案的分頁 SHALL 只有外框、沒有底色。切換時只有底色與字色變化，MUST NOT 有移動的指示線。各分頁 SHALL 可用鍵盤操作，並讓輔助工具讀得出哪一個是目前的分頁。

#### Scenario: 還沒建立的檔案
- **WHEN** 某 change 還沒有 tasks
- **THEN** tasks 分頁只有外框，其他分頁有底色，不用點進去就分得出來

#### Scenario: 切換分頁
- **WHEN** 使用者在 proposal 點擊 design
- **THEN** design 的底色變亮、proposal 變回一般底色，各分頁的位置與大小不變

#### Scenario: 選中還沒建立的分頁
- **WHEN** 使用者點擊還沒建立的 tasks 分頁
- **THEN** 該分頁為選中的底色，內容區顯示尚未建立的說明

### Requirement: 重複的標題不顯示
內文的第一行是一級標題，而且只由該筆的名稱與 `proposal`、`design`、`tasks`、`spec`、`specs`、`delta`、`specification` 這些字（不分大小寫）和標點組成時，詳情 MUST NOT 顯示它，因為上方已有名稱與分頁。含有其他字時 SHALL 照常顯示。此規則 SHALL 適用於四頁的詳情，MUST NOT 修改檔案，也 MUST NOT 影響任務勾選寫回的行號。

名稱的比對 SHALL 不分大小寫，且名稱的前後緊接其他文字或數字時 MUST NOT 視為相符，例如名稱為 `li` 時 `# list` 照常顯示。

#### Scenario: 只有檔案種類
- **WHEN** design.md 的第一行是 `# Design`
- **THEN** 詳情不顯示這一行，內文從下一段開始

#### Scenario: 名稱加種類
- **WHEN** `change-list` 這份 spec 的第一行是 `# change-list Specification`
- **THEN** 詳情不顯示這一行

#### Scenario: 有自己的標題
- **WHEN** proposal.md 的第一行是 `# 重新設計清單`
- **THEN** 詳情照常顯示這一行

#### Scenario: 勾選不受影響
- **WHEN** tasks.md 的第一行是 `# Tasks` 而沒有顯示，使用者勾選第一項任務
- **THEN** 檔案中被改寫的是該任務所在的那一行

### Requirement: 詳情的載入與新鮮度
每次打開或切換到一筆，系統 SHALL 重新取得它的詳情。有先前內容時 SHALL 立即顯示，取得後有差異才更新並保留捲動位置，沒有差異 MUST NOT 重繪。先前內容 SHALL 跨 session 保留，保留失敗時 SHALL 靜默改為只存在記憶體。清單載入後 SHALL 依序在背景預載各 active change，使用者先點開的那一筆 SHALL 優先取得。除此、手動刷新、變動通知與下述搬移完成外，MUST NOT 自動重新載入。沒有內容可顯示時 SHALL 顯示佔位的文字行，MUST NOT 顯示前一筆的內容。

使用者在 Park 或 Restore 還沒完成時，從新的那一組點開正在搬移的那一筆，檔案可能還沒搬到。此時讀不到內容 MUST NOT 顯示為錯誤，SHALL 顯示佔位的文字行，搬移完成後 SHALL 自動取得內容。搬移失敗時，那一筆回到原來那一組，詳情 SHALL 關閉，由搬移失敗的提示說明原因。搬移前就開著詳情、途中再點清單上的那一筆，SHALL 視為從新的那一組點開。搬移完成後仍讀不到內容時，SHALL 照一般讀取失敗呈現。

#### Scenario: 搬完之前就點開
- **WHEN** 使用者把一筆拖到 Parked，在搬移完成前點開 Parked 裡的那一筆
- **THEN** 詳情顯示佔位的文字行，搬移完成後自動顯示內容，過程中沒有出現讀取失敗的畫面

#### Scenario: 搬完之前就點開，但搬移失敗
- **WHEN** 同上，但搬移失敗
- **THEN** 那一筆回到 Active，詳情關閉，只出現搬移失敗的提示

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
詳情 MUST NOT 有自己的 refresh。使用者按下清單的 refresh 時，開啟中的詳情 SHALL 一起重新取得，四頁相同。取得期間 SHALL 保留既有內容，完成後有差異才更新並保留捲動位置。取得失敗時既有內容 SHALL 留著。

清單本身讀取失敗時，開啟中的詳情 SHALL 留著，MUST NOT 收合。使用者按 refresh 後詳情沒有取得最新內容時，四頁 SHALL 都在狀態列加上 `Not refreshed`。

#### Scenario: 一起更新
- **WHEN** 外部工具改了開啟中的 change 的 design.md 與另一筆的任務，使用者按下 refresh
- **THEN** 詳情與清單都更新成最新內容，過程中詳情不清空

#### Scenario: Specs 與 Archived 也一起更新
- **WHEN** Specs 頁開著一份 spec，外部工具改了它，使用者按下 refresh
- **THEN** 詳情更新成新內容，捲動位置不變

#### Scenario: 開啟中的項目已不存在
- **WHEN** 開啟中的項目已被刪除，使用者按下 refresh
- **THEN** 詳情收合，清單不再含該筆，不顯示錯誤

#### Scenario: 清單讀取失敗
- **WHEN** 詳情開啟中，使用者在 Specs 頁按 refresh，清單讀取失敗
- **THEN** 左側顯示讀取失敗的說明，右側的詳情留著

### Requirement: 詳情面板顯示建立時刻
詳情 SHALL 在名稱下方的狀態列顯示所檢視 change 的建立時刻，位置在任務進度之後。文案 SHALL 為 `Created ` 接不含年份的月日與時分（如 `Created 09-15 16:38`），時分 SHALL 為 24 小時制。滑鼠停留於該欄位時 SHALL 提供含年份的完整時刻（如 `2026-09-15 16:38`）——省略年份是為版面精簡，跨年後的判讀須仍有出處。

該欄位 MUST NOT 呈現為可互動元素：MUST NOT 可聚焦、MUST NOT 有 hover 或 press 的外觀變化、MUST NOT 帶邊框或按鈕底色。其文字 SHALL 為最淡的一階。

active 與 parked 兩種 change 的詳情面板 SHALL 一致顯示此欄位。建立時刻取不到時（來源未提供或讀取失敗），面板 MUST NOT 顯示該欄位、MUST NOT 保留佔位、也 MUST NOT 呈現為錯誤或缺件提示。

封存 change 的詳情 MUST NOT 顯示此欄位；其狀態列的排法與本面板相同。

搬移前就開著的詳情，在那一筆被 park 或 unpark 時 SHALL 關閉，因為它已經換到另一組、可以做的事也不同。搬移完成但清單沒有成功重新取得時，面板 SHALL 留到下一次成功取得才關閉。清單更新落地到面板關閉之間，建立時刻欄位可以比面板先消失，也可以同時消失，MUST NOT 顯示錯誤或缺件提示。

#### Scenario: active change 的詳情顯示建立時刻
- **WHEN** 使用者點開某 active change，該 change 建立於 2026-09-15 16:38
- **THEN** 名稱下方的狀態列顯示「Created 09-15 16:38」，位置在任務進度之後

#### Scenario: parked change 的詳情同樣顯示
- **WHEN** 使用者點開某 parked change
- **THEN** 面板以與 active change 相同的位置與文案顯示其建立時刻

#### Scenario: 滑鼠停留取得含年份的完整值
- **WHEN** 使用者將指標停留於建立時刻欄位
- **THEN** 顯示含年份的完整時刻

#### Scenario: 不被誤認為可點擊控制
- **WHEN** 使用者將指標移入建立時刻欄位
- **THEN** 該欄位不出現任何 hover 外觀變化、不可點擊、不可由鍵盤聚焦

#### Scenario: 取不到建立時刻時整欄不出現
- **WHEN** 某 change 的建立時刻無法取得
- **THEN** 狀態列不顯示該欄位、不留空白佔位、不顯示錯誤或缺件提示

#### Scenario: 檢視中的 parked change 被 restore
- **WHEN** 使用者開著某 parked change 的詳情，把那一筆拖回 Active，搬移完成
- **THEN** 詳情關閉，清單恢復全寬，該筆在 Active；搬移失敗時詳情維持開啟

#### Scenario: 檢視中的 change 被 park 的過渡
- **WHEN** 使用者正開著某 active change 的詳情面板，該 change 於此時被 park
- **THEN** 面板關閉，過渡期間不顯示錯誤或缺件提示

#### Scenario: 歸檔詳情不顯示建立時刻
- **WHEN** 使用者於歸檔頁點開某已歸檔 change
- **THEN** 其狀態列不含建立時刻

### Requirement: artifact tabs 動態列出
內容面板 SHALL 依 gateway 回傳的 artifact 清單動態列出 tabs，MUST NOT 寫死 artifact 名稱（custom schema 必須可用）；首次進入詳情 SHALL 預設選 proposal tab；切換 change SHALL 保持當前 tab，目標 change 無同名 artifact 時 SHALL fallback 至 proposal（無 proposal 時取清單第一個）。

#### Scenario: custom schema 的 tabs
- **WHEN** 某 change 的 schema 定義了非預設的 artifact 集合
- **THEN** tabs 完整反映該集合，不出現寫死的預設名稱

#### Scenario: 切換 change 保持 tab
- **WHEN** 使用者在 design tab 下切換至另一個也有 design 的 change
- **THEN** 內容面板顯示新 change 的 design，tab 選取不變

#### Scenario: 目標無同名 artifact 的 fallback
- **WHEN** 使用者在 design tab 下切換至沒有 design 的 change
- **THEN** tab 選取 fallback 至 proposal 並顯示其內容

### Requirement: 缺件 artifact 的空狀態
尚未建立檔案的 artifact，其 tab SHALL 可點擊，點擊後內容區 SHALL 顯示空狀態提示；MUST NOT 以灰化禁用呈現；其 tab 的外觀 SHALL 與已建立的不同（見「分頁的外觀與切換」）。空狀態文案 SHALL 與錯誤提示可區分。

#### Scenario: 點擊缺件 tab
- **WHEN** 某 change 的 tasks 尚未建立，使用者點擊 tasks tab
- **THEN** 內容區顯示「此 artifact 尚未建立」語意的空狀態（英文文案），無錯誤樣式

### Requirement: Markdown 唯讀渲染
artifact 內容 SHALL 以 Markdown 渲染，支援 GFM 表格與 task list；code block SHALL 有語法高亮。詳情檢視 SHALL 為唯讀、MUST NOT 提供任何編輯能力，唯一例外為 tasks artifact tab 內的 task list checkbox 勾選（見「tasks checkbox 勾選」）；tasks 以外的 artifact，其 task list checkbox SHALL 呈現勾選狀態但 MUST NOT 可互動。tasks artifact 含多個檔案時（非預設 schema 的罕見情形）SHALL 同樣維持唯讀——勾選僅於單檔 tasks 開放。已勾選的 task list 項目 SHALL 以刪除線與降階字色與未完成項目區辨，此呈現 SHALL 一致套用於所有 artifact，不隨 checkbox 是否可互動而異。不能勾選的 checkbox SHALL 比可勾選的淡，四頁的所有內容相同。

#### Scenario: 非 tasks artifact 的唯讀 checkbox
- **WHEN** proposal 或 custom schema artifact 的內容含 task list 項目
- **THEN** 畫面呈現對應的勾選狀態，點擊 checkbox 無任何效果

#### Scenario: tasks 的唯讀 checkbox
- **WHEN** 某 change 的 tasks artifact 含多個既存檔案且其內容含 task list 項目
- **THEN** 畫面呈現對應的勾選狀態，點擊 checkbox 無任何效果

#### Scenario: 已完成項目的視覺區辨
- **WHEN** 任一 artifact 的內容含已勾選的 task list 項目
- **THEN** 該項目的文字以刪除線與降階字色呈現，與未完成項目一眼可分；此區辨不因 artifact 是否可互動而不同

#### Scenario: code block 高亮
- **WHEN** artifact 內容含標註語言的 code fence
- **THEN** 該區塊以語法高亮呈現

### Requirement: tasks checkbox 勾選
tasks artifact tab 內的 task list checkbox SHALL 可互動：點擊 SHALL 觸發該 task 勾選狀態的翻轉並經 gateway 寫回檔案。UI SHALL 採樂觀更新——點擊當下 checkbox 立即呈現目標狀態，MUST NOT 等待寫入完成；單顆 checkbox 寫入進行中 SHALL 鎖定該顆、忽略對它的再次點擊，其他 checkbox 不受影響。寫入成功後 MUST NOT 額外重繪或提示——畫面已呈現目標狀態，後續刷新由既有變動通知機制吸收。

#### Scenario: 點擊立即翻轉
- **WHEN** 使用者點擊 tasks tab 內某未勾選的 checkbox
- **THEN** 該 checkbox 立即顯示為已勾選，不出現載入等待，寫入於背景完成

#### Scenario: in-flight 連點忽略
- **WHEN** 某 checkbox 的寫入尚未完成，使用者再次點擊同一顆
- **THEN** 該次點擊無任何效果，不產生第二次寫入請求

#### Scenario: 勾選反映至清單進度
- **WHEN** 勾選寫入成功，變動通知觸發清單與詳情重取
- **THEN** 清單上該筆的進度數字更新為引擎重算的結果，詳情畫面無可見閃爍

### Requirement: 勾選失敗的彈回與提示
勾選寫入失敗時，該 checkbox SHALL 彈回實際檔案狀態，並 SHALL 以非阻斷提示（toast）告知；衝突（目標行已被外部修改）與其他失敗的文案 SHALL 可區分，衝突提示 SHALL 傳達「內容已更新、請重新確認」語意。失敗 MUST NOT 以錯誤畫面打斷閱讀，既有內容維持顯示。

#### Scenario: 衝突彈回
- **WHEN** 點擊後寫入因目標行已被外部修改而遭放棄
- **THEN** 該 checkbox 彈回未寫入前的狀態，出現衝突語意的 toast，內容隨變動通知更新為最新版本

#### Scenario: 一般寫入失敗
- **WHEN** 寫入因 IO 或通道錯誤失敗
- **THEN** 該 checkbox 彈回原狀態，出現與衝突可區分的失敗 toast，詳情畫面不被錯誤畫面取代

### Requirement: tasks 全部勾選
tasks artifact tab SHALL 提供一個批次勾選入口，一次將當前 tasks 檔案中所有未勾選的 task 行標記為完成；已勾選的項目 MUST NOT 因此變動。批次為單向操作：系統 MUST NOT 提供「全部取消勾選」的反向入口，亦 MUST NOT 提供批次的復原（undo）——個別項目仍可由使用者單點改回。

入口 SHALL 與 artifact tabs 同列，位於該列右端複製名稱控制的左邊，且 SHALL 位於不隨 artifact 內容捲動的區域——tasks 內容捲至任何位置時入口皆保持可見。入口 SHALL 標示文字，MUST NOT 僅以圖示呈現。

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

### Requirement: 批次勾選的樂觀更新與失敗彈回
批次勾選 SHALL 採與單顆點擊一致的樂觀更新——觸發當下所有目標項目立即呈現已勾選，MUST NOT 等待寫入完成。批次寫入進行中 SHALL 鎖定該批次涵蓋的項目與入口本身，忽略對它們的再次觸發；寫入成功後 MUST NOT 額外提示，後續刷新由既有變動通知機制吸收。

批次寫入失敗時，該批次涉及的所有項目 SHALL 一併彈回寫入前的狀態，MUST NOT 留下部分項目已勾、部分未勾的畫面；並 SHALL 以非阻斷提示（toast）告知，衝突（目標行已被外部修改）與其他失敗的文案 SHALL 可區分。失敗 MUST NOT 以錯誤畫面打斷閱讀。

#### Scenario: 立即全部翻轉
- **WHEN** 使用者觸發批次勾選
- **THEN** 所有未勾選項目立即顯示為已勾選，不出現載入等待，寫入於背景完成

#### Scenario: 進行中不重複觸發
- **WHEN** 批次寫入尚未完成，使用者再次觸發入口或點擊該批次涵蓋的任一 checkbox
- **THEN** 該次操作無任何效果，不產生第二次寫入請求

#### Scenario: 批次衝突整片彈回
- **WHEN** 批次寫入因其中某一行已被外部修改而遭放棄
- **THEN** 該批次涉及的項目全部彈回觸發前的狀態，出現衝突語意的 toast，內容隨變動通知更新為最新版本

#### Scenario: 批次一般寫入失敗
- **WHEN** 批次寫入因 IO 或通道錯誤失敗
- **THEN** 該批次涉及的項目全部彈回原狀態，出現與衝突可區分的失敗 toast，詳情畫面不被錯誤畫面取代

### Requirement: specs 多檔串接
specs artifact 含多個檔案時，SHALL 串接為單頁連續捲動呈現，各檔內容前 SHALL 顯示其檔名（或 capability 路徑）標頭。只有一個檔案時 SHALL 同樣顯示標頭。

#### Scenario: 兩個 capability 的 specs
- **WHEN** 某 change 的 specs 下有兩個 spec 檔
- **THEN** specs tab 內兩檔依序串接，各自前方有可辨識的標頭

#### Scenario: 只有一個 capability 的 specs
- **WHEN** 某 change 的 specs 下只有一個 spec 檔
- **THEN** 內容前方同樣顯示該檔的路徑

### Requirement: 連結行為
渲染內容中的外部 URL 連結 SHALL 於系統的預設瀏覽器開啟（在瀏覽器中執行時為新分頁）；相對路徑連結 SHALL 渲染為非互動樣式，點擊無反應（artifact 互跳與編輯器開啟為刻意延後範圍）。

外部連結的點擊 SHALL 由 App 自己接住後交給當前執行形態開啟，MUST NOT 依賴執行環境對連結的預設處理——桌面視窗形態不處理「開新視窗」，依賴它等於點下去什麼都不會發生。

各執行形態 SHALL 走同一條開啟路徑，且點擊 MUST NOT 因鍵盤修飾鍵（如 Cmd／Ctrl）而改走執行環境的原生處理——形態之間的行為差異不得由使用者按了什麼鍵決定。

可被視為外部連結的 URL SHALL 限於 http、https 與 mailto；其餘 SHALL 比照相對路徑連結，渲染為非互動樣式。

scheme 的比對 SHALL 不分大小寫，且交給執行形態開啟之前 SHALL 先將 scheme 正規化為小寫；URL 的其餘部分 MUST NOT 被更動（路徑與查詢字串的大小寫在某些伺服器上有意義）。正規化後仍不在允許範圍內的 URL MUST NOT 被交給執行形態。

開啟失敗時 SHALL 以非阻斷提示（toast）告知，MUST NOT 靜默——靜默與「這個連結本來就不能點」在畫面上分不出來。失敗 MUST NOT 以錯誤畫面打斷閱讀，既有內容維持顯示。

外部連結開啟後，App 當前檢視的 change、artifact tab 與內容捲動位置 SHALL 維持不變。

#### Scenario: 外部連結
- **WHEN** 使用者點擊內容中的 https 連結
- **THEN** 連結於系統的預設瀏覽器開啟（在瀏覽器中執行時為新分頁），App 畫面不變

#### Scenario: 桌面視窗形態的外部連結
- **WHEN** 以桌面視窗形態檢視 artifact，使用者點擊內容中的 https 連結
- **THEN** 該網址於系統的預設瀏覽器開啟，MUST NOT 在 App 視窗內開啟，也 MUST NOT 毫無反應

#### Scenario: 按修飾鍵點擊不改道
- **WHEN** 使用者按著 Cmd 或 Ctrl 點擊內容中的 https 連結
- **THEN** 行為與一般點擊相同，仍由 App 接住後交給當前執行形態開啟

#### Scenario: 開啟失敗
- **WHEN** 使用者點擊一個外部連結，而系統開不起來
- **THEN** 出現非阻斷提示說明開不起來，正在檢視的內容維持顯示，MUST NOT 毫無反應

#### Scenario: 開啟後檢視狀態不變
- **WHEN** 使用者在某 change 的某個 artifact tab 捲到中段後點擊一個外部連結
- **THEN** 開啟動作完成後，仍停在同一個 change、同一個 tab、同一個捲動位置

#### Scenario: 相對路徑連結
- **WHEN** 內容含指向 ./design.md 的相對連結且使用者點擊
- **THEN** 無任何導航或開啟行為發生

#### Scenario: 大小寫不同的 scheme
- **WHEN** 內容含 `HTTPS://example.com` 這類 scheme 為大寫或混合大小寫的連結且使用者點擊
- **THEN** 行為與小寫 scheme 的同一網址相同，於系統的預設瀏覽器開啟；交給執行形態的網址其 scheme 已為小寫，路徑部分的大小寫維持原樣

#### Scenario: 允許範圍以外的 scheme
- **WHEN** 內容含 `file:` 或 `javascript:` 開頭的連結
- **THEN** 該連結渲染為非互動樣式，點擊無任何導航或開啟行為發生

### Requirement: 詳情錯誤呈現
詳情資料取得失敗且畫面無可顯示的快取內容時，內容面板 SHALL 顯示可重試的錯誤提示（含 change 已不存在的情形），MUST NOT 永久停留在載入提示；文案（英文）SHALL 與缺件空狀態可區分。背景重取失敗但畫面已有快取內容時，SHALL 繼續顯示既有內容，MUST NOT 以錯誤畫面打斷閱讀（至多小型非阻斷提示）。CLI 不可用與非 openspec 專案的呈現 SHALL 沿用既有清單層的分層（常駐 banner／主區提示）。

#### Scenario: 詳情載入失敗（無快取）
- **WHEN** session 內首次點開某 change，取得詳情因 spawn 或讀檔失敗
- **THEN** 內容面板顯示可重試提示，重試後成功則正常渲染

#### Scenario: 背景重取失敗（有快取）
- **WHEN** 使用者切換至已看過的 change，畫面已顯示上次內容，背景重取失敗
- **THEN** 既有內容維持顯示，閱讀不被錯誤畫面打斷

#### Scenario: change 已被移除
- **WHEN** 使用者點開的 change 在開啟瞬間已被 archive 或刪除
- **THEN** 內容面板顯示可重試的錯誤提示，App 不崩潰

### Requirement: 變動時自動重載當前詳情
詳情開啟期間收到 gateway 變動通知，系統 SHALL 重新取得當前 change 的詳情。重取結果 SHALL 沿用既有靜默更新語意：內容有差異才換上並保留捲動位置，無差異 MUST NOT 重繪。自動重取失敗 SHALL 完全靜默——MUST NOT 顯示任何提示（含小型非阻斷提示），既有內容保留，由下一次通知或手動 refresh 自然重試。唯一的例外是使用者自己發起的讀取還沒回來就收到通知：兩者的結果 SHALL 合併呈現，失敗時 SHALL 照使用者發起的讀取顯示錯誤或 `Not refreshed`，MUST NOT 停在讀取中（搬移還沒完成的情形見「詳情的載入與新鮮度」）。通知 MUST NOT 觸發對未開啟 change 的詳情請求；未開啟 change 的快取過期交由下次點開時的既有重取處理。

#### Scenario: 檢視中內容被外部修改
- **WHEN** 使用者正在閱讀某 artifact，外部工具修改了該檔案
- **THEN** 內容於短暫延遲後靜默更新為最新版本，捲動位置保留

#### Scenario: 無差異不重繪
- **WHEN** 通知觸發詳情重取，但該 change 內容未變（變動發生在其他 change）
- **THEN** 內容面板無任何可見變化，無重繪造成的閃爍

#### Scenario: 自動重取失敗靜默
- **WHEN** 通知觸發的詳情重取因寫檔瞬間的暫態失敗
- **THEN** 無任何提示出現，既有內容維持顯示

#### Scenario: 不對未開啟 change 發出請求
- **WHEN** 詳情開啟於 change A 時收到變動通知
- **THEN** 系統僅重取清單與 A 的詳情，不對其他 change 發出詳情請求

#### Scenario: 第一次讀取還沒回來就收到通知
- **WHEN** 使用者剛點開一筆，內容還沒回來，此時收到變動通知
- **THEN** 取得內容後照常顯示，佔位的文字行消失；取得失敗則顯示錯誤

### Requirement: 檢視中 change 消失自動關閉
詳情開啟期間，若清單重載結果顯示當前 change 已不存在（被 archive 或刪除），詳情 SHALL 自動關閉並回到全寬清單，清單捲動位置 SHALL 依既有返回語意還原；MUST NOT 顯示錯誤提示或內容過期警告——這是正常消失，不是錯誤。

#### Scenario: 檢視中被 archive
- **WHEN** 使用者正在檢視某 change，外部執行 `openspec archive` 將其移除
- **THEN** 短暫延遲後詳情自動關閉、畫面回到全寬清單（該卡片已不在），全程無錯誤提示
