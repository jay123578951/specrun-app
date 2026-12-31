# change-list Specification

## Purpose

change 清單的規則：沒有進行中的 change 時，Changes 頁列出的 Parked 清單每一筆寫什麼；change 的時間怎麼寫、怎麼搬移；以及 Specs、Archived、Roadmap 三頁清單共用的載入、刷新、錯誤與空狀態行為。另含側欄的組成。Changes 頁本身的版面見 `changes-page`。

## Requirements

### Requirement: 清單每一筆的內容
沒有進行中的 change 時，主區 SHALL 以清單列出 Parked 的 change（何時出現見 `changes-page`）。每一筆由左到右 SHALL 為：狀態圖示、名稱與其下一行摘要、進度數字、時間、Restore 按鈕。Restore 按鈕 SHALL 一直看得到。每一筆 MUST NOT 有自己的底色塊或外框，滑鼠移上去時才浮出圓角底色。進度數字 SHALL 為 `n/m`，沒有任務時為 `No tasks`。點擊一筆 SHALL 打開它的內容，按下按鈕 MUST NOT 打開。MUST NOT 有刪除，也 MUST NOT 能拖曳。UI 文案 SHALL 一律使用英文。

#### Scenario: 做到一半的 change
- **WHEN** 某筆 Parked 有 2/4 個任務完成
- **THEN** 該筆顯示填了一半的灰色狀態圖示、名稱、`2/4` 與時間，沒有進度條

#### Scenario: 做完的 change
- **WHEN** 某筆 Parked 的任務全部完成
- **THEN** 該筆顯示灰色實心圓打勾，n/m 不是綠色

#### Scenario: 不顯示建立時刻
- **WHEN** 某筆 Parked 的建立時刻已可取得
- **THEN** 該筆只顯示 park 的時間

#### Scenario: 沒有任務的 change
- **WHEN** 某筆 Parked 的任務總數為 0
- **THEN** 該筆顯示虛線圓與 `No tasks`，不顯示 n/m

#### Scenario: 滑鼠移上去
- **WHEN** 使用者把滑鼠移到某一筆
- **THEN** 該筆浮出圓角底色，其他筆沒有底色，各筆的位置與高度不變

#### Scenario: 打開
- **WHEN** 使用者點擊某一筆，或以鍵盤聚焦後按 Enter
- **THEN** 主區顯示該筆的內容，為唯讀

### Requirement: 清單每一筆的摘要
摘要 SHALL 取自該 change proposal 的 `## Why` 第一段（取得規則見 `openspec-gateway`），SHALL 只顯示一行，放不下時以省略號截斷，截斷處 MUST NOT 保證落在句界。摘要 MUST NOT 經生成式加工。Changes 頁只有 Parked 清單顯示摘要，切換選單的第二行改寫狀態與分段（見 `changes-page`）。沒有摘要時該筆 SHALL 只有一行高，MUST NOT 保留空白，也 MUST NOT 呈現為錯誤或缺件。

#### Scenario: 顯示摘要
- **WHEN** 某 change 的 proposal 有 `## Why`，第一段可抽出
- **THEN** 名稱下方顯示一行該段文字，放不下的部分以省略號取代

#### Scenario: 沒有摘要
- **WHEN** 某 change 沒有 proposal，或 proposal 沒有 `## Why`
- **THEN** 該筆只有名稱那一行，高度比有摘要的低，沒有空白佔位或錯誤提示

#### Scenario: Parked 同樣顯示摘要
- **WHEN** 某 parked change 的 proposal 有可抽出的 `## Why` 第一段
- **THEN** 名稱下方顯示一行摘要

### Requirement: 清單的時間欄位
時間欄位在進行中的 change 為最後修改，在 Parked 為 park 的時點，兩者格式相同，MUST NOT 加前綴。Parked 清單、切換選單與右欄 SHALL 使用同一套格式。park 的時點不明時 SHALL 顯示 `time unknown`。該時刻與當下同一個日曆日（本機時區）時 SHALL 顯示 24 小時制時分，不同日時 SHALL 為單一單位的相對寫法。分界 SHALL 以日曆日判定，MUST NOT 用固定時長的滾動區間。時刻落在未來時 SHALL 沿用同一套判定，跨日者用相對寫法的最小一階，MUST NOT 呈現為錯誤或加註提示。

跨日後的相對寫法 SHALL 依經過時間為：未滿 1 分鐘顯示 `just now`，未滿 1 小時用分，未滿 1 天用時，未滿 14 天用天，滿 14 天起用週，滿 30 天起用月，滿 365 天起用年。

#### Scenario: parked 的時間欄位
- **WHEN** 某 change 於三週前被 park
- **THEN** 該筆的時間欄位顯示 park 相對時間「3w ago」，而非檔案最後修改時間

#### Scenario: 今天動過的 active change 顯示時刻
- **WHEN** 某 active change 的最後修改時刻為今日 18:38，使用者於今日稍晚展開切換選單
- **THEN** 該筆的時間欄位顯示「18:38」，而非「just now」或其他相對寫法

#### Scenario: 同一天開的兩個 change 可分辨
- **WHEN** 兩個 active change 分別於今日 16:38 與 16:41 建立且其後皆未再變動
- **THEN** 兩筆的時間欄位分別顯示「16:38」與「16:41」，MUST NOT 同時顯示為相同字串

#### Scenario: 今天停放的 change
- **WHEN** 某 change 於今日 14:22 被 park
- **THEN** 該筆的時間欄位顯示「14:22」

#### Scenario: 昨天以前維持相對寫法
- **WHEN** 某 change 的時刻落在兩日前
- **THEN** 該筆的時間欄位顯示「2d ago」，MUST NOT 顯示不帶日期的裸時刻

#### Scenario: 跨過午夜後改回相對寫法
- **WHEN** 某一筆的時間欄位於昨日顯示為「18:38」，使用者於午夜之後再次檢視同一筆
- **THEN** 該欄位改以相對寫法呈現，MUST NOT 繼續顯示「18:38」

#### Scenario: 時刻落在未來
- **WHEN** 某一筆的時間來源因時鐘偏移而落在呈現當下之後，且與呈現當下同屬一個日曆日
- **THEN** 該欄位顯示該時刻本身，不呈現錯誤、不加註未來提示

#### Scenario: 滿兩週改用週
- **WHEN** 某 change 於 14 天前最後修改
- **THEN** 該筆的時間欄位顯示 `2w ago`；13 天前則顯示 `13d ago`

### Requirement: 詳情開啟時清單每一筆的內容
本需求適用 Specs、Archived、Roadmap 三頁。詳情開啟、清單變窄時，每一筆 SHALL 保留狀態圖示、名稱、摘要與進度數字，SHALL 隱藏時間、`part of` 標籤與動作按鈕。每一筆的高度 MUST NOT 因清單變窄而改變。Specs 頁的數量 SHALL 只留數字、省略 `requirements` 這個字。

#### Scenario: 清單變窄
- **WHEN** 使用者在 Archived 頁打開一筆的詳情
- **THEN** 清單各筆仍看得到圖示、名稱、摘要與 n/m，時間消失，各筆的上下位置不變

#### Scenario: 收合後恢復
- **WHEN** 使用者收合詳情
- **THEN** 時間與標籤重新出現，滑鼠移上去時動作按鈕照常浮現

### Requirement: 首次載入顯示佔位列
Specs、Archived、Roadmap 三頁的清單首次載入期間，主區 SHALL 顯示 6 筆佔位列，每筆有一個圓點與兩條長短不一的橫條，排法與真正的清單相同。MUST NOT 顯示空白、轉圈或空狀態文案。三頁 SHALL 使用同一種佔位列，沒有狀態圖示的 Specs 頁省略圓點。Changes 頁直接顯示內容，載入中的樣子見 `changes-page`。

#### Scenario: 載入中
- **WHEN** 清單資料尚未回傳
- **THEN** 主區顯示 6 筆佔位列，頁名與 Refresh 照常顯示

#### Scenario: 換成真正的清單
- **WHEN** 資料到達
- **THEN** 佔位列換成真正的清單，第一筆的圖示與名稱落在佔位列圓點與第一條橫條的位置上

### Requirement: 搬移進行中不能再搬另一筆
一筆 change 的 park 或 unpark 還沒完成時，系統 MUST NOT 開始搬移另一筆，並 SHALL 讓使用者看得出來：標題列、切換選單與 Parked 清單上其他各筆的 Park／Restore 按鈕 SHALL 呈現停用的樣子，滑鼠停留時說明正在搬移哪一筆。搬移完成或失敗後 SHALL 立即恢復。

專案不能 Park 與正在搬移同時成立時，說明 SHALL 先寫正在搬移哪一筆。

#### Scenario: 連續按兩筆的 Park
- **WHEN** 使用者在切換選單按下 A 的 Park，搬移完成前把滑鼠移到 B
- **THEN** B 的 Park 按鈕為停用的樣子，提示文字寫出正在搬移 A，按下沒有作用

#### Scenario: 搬移中拖曳另一筆
- **WHEN** A 的搬移尚未完成，使用者在切換選單按住 B 移動
- **THEN** B 留在原位，沒有任何搬移發生

#### Scenario: 完成後恢復
- **WHEN** A 的搬移完成
- **THEN** B 的 Park 按鈕恢復可按

### Requirement: 側欄的組成
側欄由上到下 SHALL 為：品牌記號與 App 名、專案清單、貼在底部的 Add project 與 Settings。Add project 與 Settings SHALL 在同一排：Add project 靠左，有圖示與文字，圖示後面有一塊淡色的圓底，文字與專案名稱左緣對齊；Settings 靠右，只有齒輪圖示，停留時 SHALL 說明是 `Settings`，輔助工具也 SHALL 讀得到。兩者靜止時 MUST NOT 有整排的底色，滑鼠移上去才有。有更新卡片時（見 `app-update`），卡片 SHALL 在這一排的上方。目前專案底下 SHALL 列出四頁的入口（見 `page-navigation`）。各段之間 MUST NOT 畫分隔線。專案清單太長時 SHALL 只有清單自己捲動，底部的項目留在原位。Settings 是覆蓋層：點擊 SHALL 開啟 Settings，MUST NOT 改變目前的頁，該項也 MUST NOT 有目前頁的底色。

#### Scenario: 由上到下的順序
- **WHEN** 使用者開啟 App，側欄有兩個專案
- **THEN** 由上到下為品牌記號與 `Specrun`、`Projects` 標題、專案清單、貼底的一排，左邊是 Add project、右邊是 Settings；目前專案底下多出四頁

#### Scenario: Add project 的外觀
- **WHEN** 側欄呈現
- **THEN** Add project 的加號在淡色圓底裡，文字對齊上面的專案名稱，沒有整排的底色，也沒有外框

#### Scenario: 專案很多
- **WHEN** 專案清單長到側欄放不下
- **THEN** 專案清單自己捲動，Add project 與 Settings 仍在底部

#### Scenario: 開啟 Settings
- **WHEN** 使用者在 Specs 頁點擊 Settings
- **THEN** Settings 開啟，主區仍為 Specs 頁，側欄目前頁的底色仍在 Specs

#### Scenario: Settings 的齒輪
- **WHEN** 使用者把滑鼠停在底部右側的齒輪上
- **THEN** 齒輪變亮並出現圓形底色，說明文字為 `Settings`

### Requirement: 時間欄位隨時間更新
App 開著且資料沒有變動時，切換選單、Parked 清單與右欄的時間 SHALL 仍隨時間更新：從時間流逝到欄位反映新寫法，延遲 SHALL 不超過一分鐘。視窗從看不見變回看得見時，時間欄位 SHALL 立即依當下時刻重算，MUST NOT 等到下一次例行更新。時間欄位的格式規則（見「清單的時間欄位」）、時間來源與清單排序 MUST NOT 因本需求而改變。

#### Scenario: 開著不動跨過午夜
- **WHEN** 使用者看著的 change 在右欄顯示「18:38」，App 一直開著、該 change 無任何變動，時間來到隔日 00:01
- **THEN** 一分鐘內該欄位改為相對寫法（如「5h ago」），MUST NOT 繼續顯示「18:38」

#### Scenario: parked 卡片天數自己往上跳
- **WHEN** 某筆 Parked 顯示「11d ago」，App 一直開著、資料沒有變動，經過的時間滿 12 天
- **THEN** 一分鐘內該欄位改為「12d ago」

#### Scenario: 跨日後的分鐘數持續更新
- **WHEN** 某一筆的時刻為前一日 23:58，當下為 00:01，欄位顯示「3m ago」，App 開著不動
- **THEN** 每過一分鐘，欄位的分鐘數隨之增加

#### Scenario: 視窗切回來立即重算
- **WHEN** App 視窗被隱藏或電腦睡眠期間跨過午夜，使用者之後讓視窗重新可見
- **THEN** 視窗可見的當下，時間欄位即依當下時刻顯示，不等待下一次例行更新

### Requirement: 手動刷新
Specs、Archived、Roadmap 三頁 SHALL 在頁名同一行的右端提供圓形的手動 refresh 控制。Changes 頁平常 MUST NOT 有 refresh，何時出現見 `changes-page`。詳情開啟時，同一顆 SHALL 同時更新清單與詳情；刷新期間 SHALL 保留既有清單內容、僅於控制項上顯示進行中狀態，MUST NOT 清空清單或改回佔位列。除掛載時載入一次、手動刷新、變動通知觸發的自動重載（見「變動時自動重載」）與切回視窗時的重新讀取（見 `changes-page`）外，系統 MUST NOT 自動重新載入。

#### Scenario: 刷新期間保留舊資料
- **WHEN** 使用者觸發 refresh 且新資料尚未回傳
- **THEN** 畫面持續顯示原有的清單，refresh 控制項呈現進行中狀態

#### Scenario: 詳情開啟時刷新
- **WHEN** 詳情開啟中，使用者按下 refresh
- **THEN** 清單與詳情都重新取得資料，完成前兩邊都維持原有內容，只有 refresh 圖示在轉

### Requirement: 變動時自動重載
收到 gateway 變動通知後，清單 SHALL 自動重新載入。重載期間與完成後 SHALL 保留既有清單內容——MUST NOT 清空清單、顯示佔位列或造成版面跳動，資料有差異時原地更新。自動重載失敗 SHALL 完全靜默：MUST NOT 顯示 toast、banner 或錯誤畫面，既有清單保留，由下一次通知或手動 refresh 自然重試。

#### Scenario: 外部新增 change
- **WHEN** 外部工具於 `openspec/changes/` 建立新的 change
- **THEN** 清單於短暫延遲後自動出現該筆，畫面其餘部分不變

#### Scenario: 外部更新任務進度
- **WHEN** 外部工具勾選某 change 的 tasks.md 項目
- **THEN** 該筆的狀態圖示與 n/m 數字於短暫延遲後自動更新

#### Scenario: 自動重載失敗靜默
- **WHEN** 通知觸發的清單重載因 spawn 或解析失敗
- **THEN** 無任何錯誤提示出現，既有清單維持顯示

### Requirement: 錯誤呈現分層
錯誤呈現 SHALL 對應 gateway 的三類錯誤：CLI 不可用 → 主區常駐 banner；目標路徑不是 openspec 專案 → 主區明確提示（與「沒有 change」的空狀態可區分）；呼叫或解析失敗 → 附有錯誤原因的 toast（保留既有清單內容，停留多久見 `toast-notices`）。呼叫或解析失敗而沒有既有清單可保留時（例如首次載入），主區 SHALL 於卡片區改為顯示可重試的提示，MUST NOT 另外顯示 toast；四種提示（CLI 不可用／非 openspec 專案／載入失敗／無 change 空狀態）的文案 SHALL 互相可區分。本需求的失敗提示適用於掛載首次載入與手動刷新；變動通知觸發的自動重載失敗 SHALL 依「變動時自動重載」完全靜默。

#### Scenario: CLI 不可用
- **WHEN** gateway 回報 CLI 不可用
- **THEN** 主區顯示常駐 banner 說明問題

#### Scenario: 路徑不是 openspec 專案
- **WHEN** gateway 回報目標路徑不是 openspec 專案
- **THEN** 主區顯示明確提示，且其文案與「專案內無 change」的空狀態不同

#### Scenario: 暫時性失敗
- **WHEN** 已有清單顯示中且一次手動 refresh 因 spawn 或解析失敗
- **THEN** 顯示附有錯誤原因的 toast，既有卡片不消失

#### Scenario: 首次載入即失敗
- **WHEN** 首次載入因 spawn 或解析失敗，畫面沒有任何既有清單可保留
- **THEN** 卡片區顯示可重試的提示（文案與空狀態、非 openspec 專案提示均不同），不出現 toast

### Requirement: 專案清單放不下時淡出
清單下方還有內容時，清單最底下 SHALL 逐漸淡出，捲到底時 MUST NOT 淡出。下方剩不到 1px 時 SHALL 視為捲到底。清單 MUST NOT 顯示捲軸。用鍵盤選到的項目 MUST NOT 停在淡出的範圍裡。

#### Scenario: 捲到底
- **WHEN** 清單放不下，使用者往下捲到最後一個專案
- **THEN** 捲動前清單最底下逐漸淡出；捲到底後最後一個專案是完整的亮度

#### Scenario: 放得下
- **WHEN** 所有專案都看得到
- **THEN** 清單沒有任何地方淡出

#### Scenario: 用鍵盤往下選
- **WHEN** 清單放不下，使用者用 Tab 選到畫面最底下的專案
- **THEN** 清單往上捲，該專案不在淡出的範圍裡
