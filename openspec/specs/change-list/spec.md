# change-list Specification

## Purpose

App 的主畫面：以清單呈現目標專案的 change，每一筆一行名稱加一行摘要，以狀態圖示與數字表示任務進度，並可在 Active 與 Parked 之間搬移。涵蓋載入、刷新、錯誤與空狀態行為，以及側欄的組成。

## Requirements

### Requirement: 清單每一筆的內容
主區 SHALL 以清單列出每個 change。每一筆由左到右 SHALL 為：狀態圖示、名稱與其下一行摘要、進度數字、時間。每一筆 MUST NOT 有自己的底色塊或外框，滑鼠移上去時才浮出圓角底色。進度數字 SHALL 為 `n/m`，沒有任務時為 `No tasks`；全部做完且不是 Parked 時 SHALL 為綠色。MUST NOT 顯示建立時刻。UI 文案 SHALL 一律使用英文。

#### Scenario: 做到一半的 change
- **WHEN** 某 change 有 2/4 個任務完成
- **THEN** 該筆顯示填了一半的狀態圖示、名稱、`2/4` 與時間，沒有進度條

#### Scenario: 沒有任務的 change
- **WHEN** 某 change 的任務總數為 0
- **THEN** 該筆顯示虛線圓與 `No tasks`，不顯示 n/m

#### Scenario: 做完的 change
- **WHEN** 某 active change 的任務全部完成
- **THEN** 該筆顯示綠色實心圓打勾，n/m 為綠色

#### Scenario: 滑鼠移上去
- **WHEN** 使用者把滑鼠移到某一筆
- **THEN** 該筆浮出圓角底色，其他筆沒有底色，各筆的位置與高度不變

#### Scenario: 不顯示建立時刻
- **WHEN** 某 change 的建立時刻已可取得
- **THEN** 該筆只顯示最後修改或 park 的時間

### Requirement: 清單每一筆的摘要
摘要 SHALL 取自該 change proposal 的 `## Why` 第一段（取得規則見 `openspec-gateway`），SHALL 只顯示一行，放不下時以省略號截斷，截斷處 MUST NOT 保證落在句界。摘要 MUST NOT 經生成式加工。active 與 parked SHALL 以相同方式顯示。沒有摘要時該筆 SHALL 只有一行高，MUST NOT 保留空白，也 MUST NOT 呈現為錯誤或缺件。

#### Scenario: 顯示摘要
- **WHEN** 某 change 的 proposal 有 `## Why`，第一段可抽出
- **THEN** 名稱下方顯示一行該段文字，放不下的部分以省略號取代

#### Scenario: 沒有摘要
- **WHEN** 某 change 沒有 proposal，或 proposal 沒有 `## Why`
- **THEN** 該筆只有名稱那一行，高度比有摘要的低，沒有空白佔位或錯誤提示

#### Scenario: Parked 同樣顯示摘要
- **WHEN** 某 parked change 的 proposal 有可抽出的 `## Why` 第一段
- **THEN** 該筆以與 active 相同的方式顯示摘要

### Requirement: 清單的時間欄位
時間欄位在 active 為最後修改，在 parked 為 park 的時點並帶 `parked ` 前綴。該時刻與當下同一個日曆日（本機時區）時 SHALL 顯示 24 小時制時分，不同日時 SHALL 為單一單位的相對寫法。分界 SHALL 以日曆日判定，MUST NOT 用固定時長的滾動區間。時刻落在未來時 SHALL 沿用同一套判定，跨日者用相對寫法的最小一階，MUST NOT 呈現為錯誤或加註提示。

跨日後的相對寫法 SHALL 依經過時間為：未滿 1 分鐘顯示 `just now`，未滿 1 小時用分，未滿 1 天用時，未滿 14 天用天，滿 14 天起用週，滿 30 天起用月，滿 365 天起用年。

#### Scenario: parked 的時間欄位
- **WHEN** 某 change 於三週前被 park
- **THEN** 該筆的時間欄位顯示 park 相對時間「parked 3w ago」，而非檔案最後修改時間

#### Scenario: 今天動過的 active change 顯示時刻
- **WHEN** 某 active change 的最後修改時刻為今日 18:38，使用者於今日稍晚檢視清單
- **THEN** 該筆的時間欄位顯示「18:38」，而非「just now」或其他相對寫法

#### Scenario: 同一天開的兩個 change 可分辨
- **WHEN** 兩個 active change 分別於今日 16:38 與 16:41 建立且其後皆未再變動
- **THEN** 兩筆的時間欄位分別顯示「16:38」與「16:41」，MUST NOT 同時顯示為相同字串

#### Scenario: 今天停放的 change
- **WHEN** 某 change 於今日 14:22 被 park
- **THEN** 該筆的時間欄位顯示「parked 14:22」

#### Scenario: 昨天以前維持相對寫法
- **WHEN** 某 change 的時刻落在兩日前
- **THEN** 該筆的時間欄位顯示「2d ago」（parked 為「parked 2d ago」），MUST NOT 顯示不帶日期的裸時刻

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
詳情開啟、清單變窄時，每一筆 SHALL 保留狀態圖示、名稱、摘要與進度數字，SHALL 隱藏時間、`part of` 標籤與動作按鈕。每一筆的高度 MUST NOT 因清單變窄而改變。Specs 頁的數量 SHALL 只留數字、省略 `requirements` 這個字。

#### Scenario: 清單變窄
- **WHEN** 使用者打開一筆 change 的詳情
- **THEN** 清單各筆仍看得到圖示、名稱、摘要與 n/m，時間消失，各筆的上下位置不變

#### Scenario: 收合後恢復
- **WHEN** 使用者收合詳情
- **THEN** 時間與標籤重新出現，滑鼠移上去時動作按鈕照常浮現

### Requirement: 首次載入顯示佔位列
清單資料首次載入期間，主區 SHALL 顯示 6 筆佔位列，每筆有一個圓點與兩條長短不一的橫條，排法與真正的清單相同。MUST NOT 顯示空白、轉圈或空狀態文案。四頁 SHALL 使用同一種佔位列，沒有狀態圖示的 Specs 頁省略圓點。

#### Scenario: 載入中
- **WHEN** 清單資料尚未回傳
- **THEN** 主區顯示 6 筆佔位列，頁名與 Refresh 照常顯示

#### Scenario: 換成真正的清單
- **WHEN** 資料到達
- **THEN** 佔位列換成真正的清單，第一筆的圖示與名稱落在佔位列圓點與第一條橫條的位置上

### Requirement: 搬移進行中不能再搬另一筆
一筆 change 的 park 或 unpark 還沒完成時，系統 MUST NOT 開始搬移另一筆，並 SHALL 讓使用者看得出來：其他各筆的 Park／Restore 按鈕 SHALL 呈現停用的樣子，滑鼠停留時說明正在搬移哪一筆，且各筆 MUST NOT 能開始拖曳。搬移完成或失敗後 SHALL 立即恢復。

搬移中的那一筆自己也 MUST NOT 能拖曳。專案不能 Park 與正在搬移同時成立時，說明 SHALL 先寫正在搬移哪一筆。

#### Scenario: 連續按兩筆的 Park
- **WHEN** 使用者按下 A 的 Park，搬移完成前把滑鼠移到 B
- **THEN** B 的 Park 按鈕為停用的樣子，提示文字寫出正在搬移 A，按下沒有作用

#### Scenario: 搬移中拖曳另一筆
- **WHEN** A 的搬移尚未完成，使用者拖曳 B
- **THEN** B 不浮起，也不出現落點標示

#### Scenario: 完成後恢復
- **WHEN** A 的搬移完成
- **THEN** B 的 Park 按鈕恢復可按，B 可以拖曳

### Requirement: 側欄的組成
側欄由上到下 SHALL 為：品牌記號與 App 名、專案清單、貼在底部的 Add project 與 Settings。目前專案底下 SHALL 列出四頁的入口（見 `page-navigation`）。各段之間 MUST NOT 畫分隔線。專案清單太長時 SHALL 只有清單自己捲動，Add project 與 Settings 留在原位。Settings 是覆蓋層：點擊 SHALL 開啟 Settings，MUST NOT 改變目前的頁，該項也 MUST NOT 有目前頁的底色。

#### Scenario: 由上到下的順序
- **WHEN** 使用者開啟 App，側欄有兩個專案
- **THEN** 由上到下為品牌記號與 `specrun`、`Projects` 標題、專案清單、貼底的 Add project、Settings；目前專案底下多出四頁

#### Scenario: Add project 的外觀
- **WHEN** 側欄呈現
- **THEN** Add project 與 Settings 的外觀相同，都是圖示加文字，沒有虛線框

#### Scenario: 專案很多
- **WHEN** 專案清單長到側欄放不下
- **THEN** 專案清單自己捲動，Add project 與 Settings 仍在底部

#### Scenario: 開啟 Settings
- **WHEN** 使用者在 Specs 頁點擊 Settings
- **THEN** Settings 開啟，主區仍為 Specs 頁，側欄目前頁的底色仍在 Specs

### Requirement: 時間欄位隨時間更新
App 開著且資料沒有變動時，active 與 parked 各筆的時間欄位 SHALL 仍隨時間更新：從時間流逝到欄位反映新寫法，延遲 SHALL 不超過一分鐘。視窗從看不見變回看得見時，時間欄位 SHALL 立即依當下時刻重算，MUST NOT 等到下一次例行更新。時間欄位的格式規則（見「清單的時間欄位」）、時間來源與清單排序 MUST NOT 因本需求而改變。

#### Scenario: 開著不動跨過午夜
- **WHEN** 某 active change 那一筆於今日 18:38 顯示「18:38」，App 一直開著、該 change 無任何變動，時間來到隔日 00:01
- **THEN** 一分鐘內該欄位改為相對寫法（如「5h ago」），MUST NOT 繼續顯示「18:38」

#### Scenario: parked 卡片天數自己往上跳
- **WHEN** 某 parked change 那一筆顯示「parked 11d ago」，App 一直開著、未按 Refresh，經過的時間滿 12 天
- **THEN** 一分鐘內該欄位改為「parked 12d ago」

#### Scenario: 跨日後的分鐘數持續更新
- **WHEN** 某一筆的時刻為前一日 23:58，當下為 00:01，欄位顯示「3m ago」，App 開著不動
- **THEN** 每過一分鐘，欄位的分鐘數隨之增加

#### Scenario: 視窗切回來立即重算
- **WHEN** App 視窗被隱藏或電腦睡眠期間跨過午夜，使用者之後讓視窗重新可見
- **THEN** 視窗可見的當下，時間欄位即依當下時刻顯示，不等待下一次例行更新

### Requirement: 群組、排序與恆常呈現
清單 SHALL 分為「Active」與「Parked」兩群組同頁呈現，各群組標題含數量；Active 卡片順序 SHALL 為資料來源回傳的順序（lastModified 新→舊），前端不重排；Parked 卡片 SHALL 依 park 時間新→舊排序。

只要兩群組中存在任何一張卡片，兩群組 SHALL 皆呈現（含標題與數量），MUST NOT 因其中一個群組無卡片而隱藏——拖曳切換狀態需要恆常存在的落點（見「拖曳卡片切換狀態」）。

兩群組皆無卡片時為例外：該狀態下沒有任何可拖曳的卡片，落點無作用，此時 Parked 群組 SHALL 整段不顯示（標題與落點區塊皆不呈現），主區只呈現 Active 群組及其引導空狀態。群組為空時的內容呈現見「空狀態」。

首次載入中，以及讀取失敗而沒有清單可顯示時，MUST NOT 顯示群組標題。

#### Scenario: 群組標題數量
- **WHEN** 有 3 個進行中 change 與 2 個 parked change
- **THEN** 群組標題分別顯示「Active 3」與「Parked 2」，數字比標題淡

#### Scenario: 無 parked 時仍顯示群組
- **WHEN** 專案有 active change 但沒有任何 parked change
- **THEN** 主區仍顯示「Parked 0」群組標題與其空狀態內容

#### Scenario: 無 active 時仍顯示群組
- **WHEN** 專案所有 change 均已 park，Active 群組無卡片
- **THEN** 主區仍顯示「Active 0」群組標題與其空狀態內容

#### Scenario: 完全無 change 時只呈現引導
- **WHEN** 專案的 active 與 parked 群組皆無卡片
- **THEN** 主區只呈現 Active 群組及其引導空狀態，Parked 群組整段不顯示

### Requirement: 卡片點擊與 hover 動作
清單的每一筆 SHALL 可點擊，點擊後開啟該 change 的詳情（與清單並排，行為見 `artifact-view`；parked 卡片開啟唯讀詳情，行為見 `park-mechanism`）。詳情開啟期間再次點擊當前開啟的那一筆 SHALL 收合詳情。點擊與拖曳為互斥的兩種指標互動，判定規則見「拖曳卡片切換狀態」。滑鼠移上去或鍵盤聚焦時 SHALL 在名稱右側浮現動作按鈕：複製名稱，以及 active 的 Park 或 parked 的 Restore。刪除 MUST NOT 出現。點擊動作按鈕 MUST NOT 開啟或收合詳情。清單因詳情開啟而變窄時，動作按鈕 MUST NOT 出現，收合後恢復。動作按鈕 SHALL 保留為狀態切換的等價操作（含鍵盤可及路徑），MUST NOT 因拖曳可用而移除。

#### Scenario: 點擊卡片
- **WHEN** 使用者點擊某張卡片
- **THEN** 清單縮窄到左側，該 change 的詳情出現在右側

#### Scenario: 再次點擊當前卡片收合
- **WHEN** 面板開啟於 change A，使用者再次點擊 A 那一筆
- **THEN** 面板收合，畫面回到完整清單

#### Scenario: hover 浮現動作
- **WHEN** 使用者把滑鼠移到一筆 active change
- **THEN** 名稱右側浮現複製與 Park 兩顆圓形按鈕，沒有刪除按鈕

#### Scenario: 動作點擊不開詳情
- **WHEN** 使用者點擊 Park／Restore 按鈕
- **THEN** 執行對應操作，詳情不開啟也不收合

#### Scenario: 鍵盤仍可切換狀態
- **WHEN** 使用者以鍵盤聚焦於某一筆的 Park 按鈕並按下確認鍵
- **THEN** 執行 park 操作，不需使用拖曳

### Requirement: 拖曳卡片切換狀態
卡片 SHALL 可用拖曳在 Active 與 Parked 兩群組之間搬移，放入對面群組即觸發對應的 park 或 unpark 操作（操作語意與前置條件見 `park-mechanism`）。整張卡片 SHALL 為拖曳來源；卡片上的動作按鈕（複製、Park、Restore）範圍 MUST NOT 啟動拖曳。在清單的某一筆上按住移動 MUST NOT 選取文字；不能拖曳時 MUST NOT 顯示可抓取的游標。清單 MUST NOT 為此新增常駐的拖曳把手圖示。

拖曳 SHALL 僅在指標按下後位移超過一個小門檻時啟動；未超過門檻即放開 SHALL 視為點擊並沿用既有的開啟／收合詳情行為。拖曳啟動後，該次指標互動 MUST NOT 觸發詳情的開啟或收合。

由於群組內順序由資料來源決定、清單不提供手動排序，卡片落入群組內的哪個位置 MUST NOT 影響結果：落點的唯一意義是「哪一個群組」。拖曳 MUST NOT 提供群組內重新排序。

#### Scenario: 拖曳 active 卡片至 Parked
- **WHEN** 使用者將 active 卡片拖入 Parked 群組並放手
- **THEN** 觸發該 change 的 park 操作，卡片呈現於 Parked 群組

#### Scenario: 拖曳 parked 卡片至 Active
- **WHEN** 使用者將 parked 卡片拖入 Active 群組並放手
- **THEN** 觸發該 change 的 unpark 操作，卡片呈現於 Active 群組

#### Scenario: 微小位移視為點擊
- **WHEN** 使用者在卡片上按下指標、位移未超過門檻即放開
- **THEN** 該 change 的詳情面板開啟（或收合），不發生任何拖曳或狀態切換

#### Scenario: 拖曳後不開詳情
- **WHEN** 使用者拖曳卡片至對面群組並放手
- **THEN** 執行狀態切換，詳情面板不開啟也不收合

#### Scenario: 動作按鈕不啟動拖曳
- **WHEN** 使用者在卡片的 Park／Restore 按鈕上按下並拖移
- **THEN** 不進入拖曳狀態，卡片不浮起

#### Scenario: 群組內落點不影響結果
- **WHEN** 使用者將 active 卡片放在 Parked 群組中既有卡片之間的任一位置
- **THEN** 結果與放在該群組任何其他位置相同，卡片依 Parked 群組既有排序規則呈現

#### Scenario: 不能拖曳時按住移動
- **WHEN** 專案沒有 `.git` 目錄，或有另一筆正在搬移，使用者按住一筆往下移動
- **THEN** 清單不動，沒有文字被選取，游標不是可抓取的樣子

### Requirement: 拖曳中的落點與原位標示
拖曳啟動時，系統 SHALL 立即標示該筆唯一的合法目的地群組，MUST NOT 要求指標先移入該群組才顯示標示。來源群組 MUST NOT 被標示為目的地。

目的地標示 MUST NOT 造成任何版面位移——標示 MUST NOT 改變群組內各筆的位置或尺寸。群組內有 change 時標示 SHALL 施加於群組整體範圍；群組為空時，該群組的空內容區塊本身 SHALL 為標示載體（Parked 為落點區塊、Active 為空狀態說明區塊，見「空狀態」），此時 MUST NOT 另外疊加群組範圍標示（同一群組同時出現兩層標示為不允許）。

拖曳期間，被拖走的原位置 SHALL 顯示一個凹槽佔位，其高度 SHALL 等於被拖走那一筆的實際高度（各筆高度不一致，見「清單每一筆的摘要」），位置 SHALL 固定不動直到拖曳結束。凹槽 SHALL 在視覺上可與真實的清單項目區分。

群組整體範圍 SHALL 包含群組標題，放在標題上也算放進該群組。

#### Scenario: 拿起即顯示目的地
- **WHEN** 使用者在 active change 那一筆上啟動拖曳，指標尚未離開 Active 群組範圍
- **THEN** Parked 群組已呈現目的地標示

#### Scenario: 來源群組不標示
- **WHEN** 拖曳進行中，指標位於來源群組上方
- **THEN** 來源群組無目的地標示，僅對面群組有標示

#### Scenario: 標示不造成版面位移
- **WHEN** 目的地群組（內有 change）出現標示
- **THEN** 該群組內各筆的位置與尺寸與標示前完全相同

#### Scenario: 空群組只有單層標示
- **WHEN** 目的地群組為空且出現標示
- **THEN** 畫面僅呈現一層標示（空落點區塊本身），不出現兩個嵌套的標示框

#### Scenario: 原位凹槽
- **WHEN** 使用者拖曳某一筆離開其原位置
- **THEN** 原位置顯示與該筆同高的凹槽佔位，且該凹槽在拖曳期間不移動

### Requirement: 拖曳落地為樂觀移動
放手於合法目的地時，卡片 SHALL 立即呈現於目的地群組，狀態切換操作 SHALL 於背景進行，MUST NOT 令使用者等待操作完成才看到卡片落位。操作進行中的卡片 SHALL 有可辨識的進行中標示。

操作失敗時，卡片 SHALL 以動畫返回原群組的原位置，並顯示失敗提示（提示規則見 `park-mechanism`）。操作成功後，清單 SHALL 以重新載入的實際結果為準，MUST NOT 保留樂觀狀態。

#### Scenario: 放手立即落位
- **WHEN** 使用者放手於合法目的地，搬移操作尚未完成
- **THEN** 卡片已呈現於目的地群組並帶進行中標示，畫面不停留等待

#### Scenario: 操作失敗回滾
- **WHEN** 樂觀落位後，park 操作因目標已有殘留而被拒絕
- **THEN** 卡片返回原群組的原位置，並顯示失敗提示

#### Scenario: 操作成功後以實際結果為準
- **WHEN** 搬移操作成功完成
- **THEN** 清單依重新列舉的結果呈現，該卡片在目的地群組中的位置遵循該群組的排序規則

### Requirement: 拖曳取消與禁用
在來源群組內放手、或在任何非合法目的地放手時，SHALL 視為取消：卡片以動畫返回原位置，MUST NOT 觸發任何狀態切換，且 MUST NOT 呈現為錯誤。

park 不可用時（見 `park-mechanism`「無正常 git 目錄時 park 降級」），卡片拖曳 SHALL 整體關閉：卡片 MUST NOT 進入拖曳狀態，兩群組 MUST NOT 顯示任何落點標示。

#### Scenario: 同群組內放手取消
- **WHEN** 使用者拖曳卡片後在來源群組內放手
- **THEN** 卡片返回原位置，狀態不變，無錯誤提示

#### Scenario: 群組外放手取消
- **WHEN** 使用者拖曳卡片至清單以外的區域放手
- **THEN** 卡片返回原位置，狀態不變，無錯誤提示

#### Scenario: park 不可用時不可拖曳
- **WHEN** 目標專案無正常 `.git/` 目錄，使用者嘗試拖曳卡片
- **THEN** 卡片不浮起、無落點標示出現，狀態不變

### Requirement: 拖曳的動效降級
使用者偏好減少動態效果時，拖曳 SHALL 降級而非關閉——指標帶動卡片的直接操作 MUST NOT 被停用。此時 SHALL 保留純顏色與透明度的變化（原位凹槽、目的地標示、落點區塊底色與文案切換），並 SHALL 移除位移與縮放類效果（拖曳中的卡片放大、返回原位的補間動畫改為即時）。

#### Scenario: 減少動態下仍可拖曳
- **WHEN** 系統偏好為減少動態效果，使用者拖曳卡片
- **THEN** 卡片仍跟隨指標並可完成狀態切換

#### Scenario: 減少動態下的標示保留
- **WHEN** 系統偏好為減少動態效果，拖曳進行中
- **THEN** 原位凹槽與目的地標示照常呈現，卡片不放大，返回原位無補間動畫

### Requirement: 手動刷新
主區 SHALL 在頁名同一行的右端提供圓形的手動 refresh 控制，四頁相同。詳情開啟時，同一顆 SHALL 同時更新清單與詳情；刷新期間 SHALL 保留既有清單內容、僅於控制項上顯示進行中狀態，MUST NOT 清空清單或改回佔位列。除掛載時載入一次、手動刷新與變動通知觸發的自動重載（見「變動時自動重載」）外，系統 MUST NOT 自動重新載入。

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

### Requirement: 空狀態
目標專案為有效 openspec 專案時，沒有 change 的群組 SHALL 顯示該群組的空狀態內容（英文），MUST NOT 顯示佔位列或錯誤。

Active 群組為空時 SHALL 呈現既有的空狀態說明區塊（含圖示與文案）。其文案 SHALL 隨是否存在 parked change 而異：存在時 SHALL 同時涵蓋兩種取得 change 的途徑（以 openspec CLI 建立、自 Parked 群組拖回）；不存在時 MUST NOT 提及拖回——該狀態下沒有任何 change 可拖，提及即為無效指引。

Parked 群組為空且 Active 群組有 change 時，SHALL 呈現一個落點區塊，並依狀態區分三種呈現：park 可用且未拖曳中為低強度的常駐提示；拖曳中且為目的地時提升對比並改為放手動作語意的文案；park 不可用時（見 `park-mechanism`）呈現不可用樣式、說明不可用原因（沿用該降級提示文案），且 MUST NOT 接受拖曳落點。兩群組皆空時該區塊 MUST NOT 呈現（見「群組、排序與恆常呈現」）。

空群組的內容區塊 SHALL 自身作為目的地標示的載體：成為拖曳目的地時，由該區塊自己的邊框與底色改變來表達標示，MUST NOT 於其外層另加一層標示框——Active 的說明區塊靜止時沒有外框與底色，成為目的地時才出現自己的虛線框；Parked 的落點區塊本身就是虛線框。外加標示會使畫面出現兩層嵌套框而無從判斷落點。

#### Scenario: 無進行中 change
- **WHEN** Active 群組回傳 0 筆且無錯誤
- **THEN** 主區顯示 Active 空狀態說明（英文），不顯示佔位列或錯誤

#### Scenario: 有 parked 時文案涵蓋拖回
- **WHEN** Active 群組為空且存在至少一個 parked change
- **THEN** 其文案同時說明可用 openspec CLI 建立 change，以及可自 Parked 群組拖回

#### Scenario: 無 parked 時文案不提拖回
- **WHEN** Active 與 Parked 群組皆為空
- **THEN** 其文案只說明可用 openspec CLI 建立 change，不提及拖回

#### Scenario: Active 說明區塊作為落點只有單層標示
- **WHEN** 使用者拖曳 parked change，Active 群組為空且其說明區塊成為目的地
- **THEN** 該區塊自身的邊框與底色改變以表達標示，畫面不出現兩層嵌套的標示框

#### Scenario: Parked 空落點常駐提示
- **WHEN** park 可用、Parked 群組沒有 change 且無拖曳進行中
- **THEN** Parked 群組顯示低強度的落點提示區塊

#### Scenario: Parked 空落點拖曳中強調
- **WHEN** Parked 群組為空且成為拖曳的目的地
- **THEN** 該落點區塊提升對比，文案改為放手動作語意

#### Scenario: park 不可用時的空落點
- **WHEN** 目標專案無正常 `.git/` 目錄
- **THEN** Parked 群組的落點區塊呈不可用樣式並說明原因，拖曳落點不被接受
