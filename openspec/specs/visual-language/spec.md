# visual-language Specification

## Purpose

規範全 App 共用的外觀規則：主區與側欄怎麼分開、選中的項目怎麼標示、每種狀態用什麼顏色、強調色可以用在哪裡、按鈕長什麼樣子、文字至少要多清楚、哪些文字用等寬字體。各頁與各面板的內容和操作由各自的 capability 規範。

## Requirements

### Requirement: 主區是一塊圓角面板
視窗底與側欄 SHALL 為同一片底色，且是全 App 最深的一階。主區 SHALL 為一塊較亮的圓角面板，與視窗的上、下、右緣各保留 8px。側欄與主區之間 MUST NOT 畫分隔線。Changes、Specs、Archived、Roadmap 四頁 SHALL 使用同一塊面板，詳情沒有開啟時，切換頁面 MUST NOT 改變面板的位置與大小。Changes 頁 SHALL 一直是同一塊面板，右欄是面板裡一塊稍亮的圓角區塊。其他三頁詳情開啟時，主區 SHALL 分成並排的兩塊圓角面板，左邊是清單、右邊是詳情，底色相同，中間以 8px 間隔分開，MUST NOT 畫分隔線。

#### Scenario: 主區與側欄的分界
- **WHEN** 使用者開啟 App 並停在 Changes 頁
- **THEN** 主區四角為圓角、底色比側欄亮，上下右三邊露出視窗底色，側欄與主區之間沒有線

#### Scenario: 切換頁面
- **WHEN** 使用者自 Changes 頁切換到 Specs 頁
- **THEN** 圓角面板的位置與大小不變，只有裡面的內容更換

#### Scenario: 內容比面板長
- **WHEN** 清單長度超過面板高度，使用者往下捲
- **THEN** 內容在面板內捲動，面板的圓角與四周留白不動，內容不會蓋到圓角之外

#### Scenario: 詳情開啟時的兩塊面板
- **WHEN** 使用者在 Specs 頁打開一份 spec
- **THEN** 清單與詳情各為一塊四角為圓角的面板，中間露出 8px 的視窗底色

### Requirement: 詳情不超出主區
詳情面板 SHALL 只在主區的範圍內出現與移動，MUST NOT 蓋到側欄或主區四周的留白。詳情面板的四角 SHALL 為圓角。

#### Scenario: 開啟詳情
- **WHEN** 使用者在 Archived 頁點擊一筆
- **THEN** 詳情面板停住後，上、下、右緣與開啟前的主區切齊，視窗邊緣的 8px 留白仍看得見

#### Scenario: 進出場途中
- **WHEN** 詳情面板正在出現或收合
- **THEN** 側欄上看不到詳情面板，視窗也不出現捲軸

### Requirement: 選中的項目用中性灰底
側欄目前的頁、清單中詳情開啟的那一筆、切換選單中正在看的那一筆，SHALL 以中性灰底標示，MUST NOT 以強調色或狀態顏色作為底色。選中的底色 SHALL 比同一處滑鼠移上去的底色更明顯。目前的專案 SHALL 以最亮的文字與較粗的字重標示，靜止時 MUST NOT 有底色，因為底色已經用來標示它底下目前的頁。

滑鼠移到目前專案時 SHALL 有很淡的底色。

#### Scenario: 詳情開啟中的那一筆
- **WHEN** 使用者在 Archived 頁開啟某一筆的詳情，再把滑鼠移到清單的另一筆
- **THEN** 開啟中的那一筆為較明顯的灰底，滑鼠所在的那一筆底色較淡，兩者分得出來

#### Scenario: 目前的專案
- **WHEN** 側欄有三個專案，其中一個是目前的專案
- **THEN** 該專案的文字最亮且較粗、沒有底色，它底下目前的頁為灰底；另外兩個專案的文字較暗

#### Scenario: 切換選單
- **WHEN** 使用者展開切換選單，把滑鼠移到另一筆
- **THEN** 正在看的那一筆為較明顯的灰底，滑鼠所在的那一筆底色較淡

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

### Requirement: 強調色的用途
藍綠強調色 SHALL 只用於：連結與可點的引用、鍵盤選取框，以及提示類圖示（有新版本、拆分表的「接下來」）。其他介面元素 MUST NOT 使用強調色，任務進度也不使用。

品牌記號 SHALL 使用自己的藍與橘，MUST NOT 使用強調色。這組藍與橘 MUST NOT 用在品牌記號以外的介面元素。

#### Scenario: 詳情面板的 tab
- **WHEN** 使用者在詳情面板切換到 design tab
- **THEN** 選中的標示為中性的灰或白，不是藍綠色

#### Scenario: 連結仍為強調色
- **WHEN** proposal 內文含一個外部連結
- **THEN** 該連結以藍綠色呈現，與一般內文分得出來

#### Scenario: 拖曳時的落點
- **WHEN** 使用者在側欄拖曳專案調整順序
- **THEN** 拖曳中的專案與它將落下的位置都不使用藍綠色

#### Scenario: 記號旁邊的狀態圖示
- **WHEN** 側欄同時看得到品牌記號與專案旁黃色的進行中圖示
- **THEN** 記號的橘只出現在企鵝身上，狀態圖示的顏色不變

### Requirement: 按鈕看得出是按鈕
面板工具列、頁首、提示訊息、Settings 與清單上的動作按鈕，靜止時 SHALL 就有比周圍亮的底色與一圈淡邊，MUST NOT 只有圖示或文字。只有圖示的按鈕 SHALL 為圓形，終端機指令框裡的複製按鈕除外，它 SHALL 為圓角的方形；有文字的按鈕兩端 SHALL 為半圓。滑鼠移上去、按下、停用、鍵盤選取四種狀態 SHALL 分得出來，且 MUST NOT 改變按鈕佔用的空間或推動旁邊的內容。按鈕按下時 MAY 輕微縮小。

滑鼠移上去時底色 SHALL 亮一階，文字或圖示 SHALL 一起變亮；按下時底色 SHALL 再亮一階。停用的按鈕 SHALL 變淡，滑鼠移上去與按下 MUST NOT 有任何變化。只有圖示的按鈕正在轉圈時 MUST NOT 變淡，因為轉圈已經說明它在忙。同一種按鈕在每一頁與 Settings 的文字亮度 SHALL 相同。亮底深字與紅字的按鈕只換底色，文字不變。

同一組按鈕彼此相距 SHALL 為 6px，視窗窄到放不進一行時 MAY 縮成 4px。會一次改很多東西的按鈕跟其他按鈕 SHALL 相距 20px。

鍵盤選取的外框 SHALL 只在最近一次操作是鍵盤時出現，由程式移動焦點時也一樣，按鈕以外的控制項也照這條。最近一次操作是滑鼠時 MUST NOT 出現，焦點仍 SHALL 移到該去的地方。單獨按修飾鍵，或按帶 Cmd、Ctrl 的組合鍵，不算鍵盤操作。文字輸入框不受這條限制，用滑鼠點選時 MAY 有外框。控制項整個看得到時，外框的四邊也 SHALL 完整，MUST NOT 被可捲動的區塊切掉。

詳情的分頁 SHALL 也是兩端半圓的按鈕。亮底深字的實心按鈕 SHALL 只用於那一區唯一需要使用者動手的事：Settings 更新落後流程檔的 Update、Changes 頁 Git 區在合併做到一半或有衝突時的 `Copy`，合併的彈窗裡的 Merge 或 `Copy`、推送的彈窗裡的 `Push`，以及 commit 的彈窗裡的 `Commit`。

下列控制項不在此限：側欄的項目（包含底部的 Add project 與 Settings，靜止時沒有整顆的底色，移上去才有）、側欄更新卡片的按鈕（有底色，沒有淡邊）、toast 的關閉鈕與 `Show details`（加底線的文字）、Git 區失敗訊息的關閉鈕、`Show details` 與 `Copy`（加底線的文字）、側欄專案旁的移除鈕、展開或收合一段清單的整列、Git 區的 `History`、Settings 左邊的分類（目前的那一個有底色，其他移上去才有）、Settings 的 `Check again`、錯誤原因彈窗的 `Close` 與合併彈窗的 `Cancel`（靜止時只有文字，移上去才有底色）。

#### Scenario: 詳情面板的圖示按鈕
- **WHEN** 使用者開啟詳情，滑鼠不在任何按鈕上
- **THEN** 收合與複製按鈕都是圓形、有灰底與淡邊

#### Scenario: 卡片上的按鈕
- **WHEN** 滑鼠移到一筆 change 上，複製與 Park 按鈕浮現
- **THEN** 兩顆按鈕的底色比該筆當時的底色亮，看得出按鈕的範圍

#### Scenario: 停用的按鈕
- **WHEN** Git 區正在推送，滑鼠移到不能按的 `Merge`
- **THEN** `Merge` 維持變淡的樣子，底色與文字都不變

#### Scenario: 選中的那一筆上的按鈕
- **WHEN** 滑鼠移到詳情開啟中的那一筆
- **THEN** 按鈕的底色仍比選中的灰底亮，看得出按鈕的範圍

#### Scenario: 分頁是按鈕
- **WHEN** 使用者打開有 proposal、specs、design、tasks 的 change
- **THEN** 四個分頁都是兩端半圓的按鈕，目前的那一個底色最亮、文字為白色

#### Scenario: 提示上的 Show details
- **WHEN** 出現一則附有錯誤原因的 toast
- **THEN** `Show details` 為加底線的文字，沒有按鈕底色；它開啟的彈窗裡，`Copy` 有按鈕底色，`Close` 只有文字，滑鼠移上去才出現底色

#### Scenario: 用滑鼠開關彈窗
- **WHEN** 使用者用滑鼠按 `Merge`，再用滑鼠關閉彈窗
- **THEN** 焦點先在彈窗的關閉鈕、再回到 `Merge`，兩處都沒有外框；彈窗開著時改按 Tab，選到的控制項出現外框

#### Scenario: 彈窗裡的選單
- **WHEN** 使用者在合併的彈窗裡用鍵盤選到合併目標的選單
- **THEN** 外框四邊都看得到

#### Scenario: Git 區的按鈕
- **WHEN** Git 區有 `Merge` 與 `Push`，之後使用者在終端機合併而發生衝突
- **THEN** 原本兩顆外觀相同，都不是亮底深字；發生衝突後只剩一顆亮底深字的 `Copy`

### Requirement: 文字的對比下限
主要、次要、最淡三階文字 SHALL 在主區、卡片、滑鼠移上去、選中這幾種底色上都達到 4.5:1 以上的對比。三階之間 SHALL 仍看得出深淺差別。以狀態顏色呈現的文字，SHALL 在它實際出現的底色上達到 4.5:1 以上。停用中的控制項不在此限。

側欄另有更暗的一階，SHALL 只用於不能點的文字，見「側欄的明暗」。它在側欄的底色上 SHALL 達到 4.5:1 以上；所在的項目有底色時，SHALL 換成對比足夠的一階。

#### Scenario: 最淡的文字在選中的底色上
- **WHEN** 某一筆以選中的灰底呈現
- **THEN** 該筆第二行的文字與底色的對比不低於 4.5:1

#### Scenario: 狀態文字在選中的底色上
- **WHEN** 正在看的 change 任務全部完成，使用者展開切換選單
- **THEN** 綠色的 n/m 與它底下的底色對比不低於 4.5:1

#### Scenario: 四頁的數量有底色時
- **WHEN** 使用者把滑鼠移到 Specs，或 Specs 是目前的頁
- **THEN** Specs 右側的數量比平常亮，與當時底色的對比不低於 4.5:1

### Requirement: 等寬字體只用於程式文字
用來指認一樣東西的名稱與一般說明 SHALL 使用一般介面字體，包含 change、spec、專案、分支的名稱，以及檔名、資料夾、檔案路徑與版本號。輸入檔案路徑的格子、還沒有值時代替的 `—` SHALL 跟檔案路徑相同。程式碼、文件裡以反引號標示的文字、指令、commit 編號與錯誤訊息原文 SHALL 使用等寬字體，檔案前面表示新增、修改、刪除的字母也是。檔案路徑或版本號出現在這些內容裡時 SHALL 跟著那段內容使用等寬字體。Settings 與 AI 工具清單裡的失敗原因 SHALL 使用一般介面字體，因為它跟狀態與提示寫在一起。數量與進度數字 SHALL 使用一般介面字體，並維持等寬數字以便上下對齊。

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

#### Scenario: Settings 裡的失敗原因
- **WHEN** Settings 顯示更新專案失敗的原因，或 commit 的彈窗裡的工具清單顯示登入失敗的原因
- **THEN** 原因是一般介面字體；終端機指令仍是等寬字體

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

### Requirement: 名稱太長時的省略方式
清單與切換選單每一筆、以及 Changes 頁標題列的名稱 SHALL 維持一行。由英數字與連字號組成的名稱放不下時，SHALL 省略中間、保留最後一段（最後一個 `-` 之後的字，含該連字號，不超過 15 個字元）；其餘名稱 SHALL 省略結尾。滑鼠停留時 SHALL 顯示完整名稱。Specs、Archived、Roadmap 三頁詳情的名稱 SHALL 完整換行顯示，MUST NOT 截斷。

#### Scenario: 同一系列的名稱
- **WHEN** 清單變窄，`add-tauri-gateway-watch` 與 `add-tauri-gateway-reads` 都放不下
- **THEN** 兩筆分別以 `-watch` 與 `-reads` 結尾，中間為省略號，看得出是不同的兩筆

#### Scenario: 中文標題
- **WHEN** 規劃檔標題為一長串中文而放不下
- **THEN** 該筆顯示開頭的部分，結尾為省略號

#### Scenario: 放得下就不省略
- **WHEN** 名稱在可用寬度內放得下
- **THEN** 完整顯示，沒有省略號，最後一段與前面之間沒有空隙

#### Scenario: 詳情的名稱
- **WHEN** 使用者在 Archived 頁打開一筆名稱超過一行的 change
- **THEN** 詳情的名稱換行後完整顯示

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

### Requirement: 側欄的明暗
側欄 SHALL 用明暗分出能不能點與層次，由亮到暗為：

| 明暗 | 用在哪裡 |
|------|---------|
| 最亮 | 目前的專案、目前的頁、停在 Ask 頁時的 Ask |
| 次亮 | 其他專案的名稱、不在 Ask 頁時的 Ask |
| 較暗 | 目前專案底下的其他三頁、Add project、Settings、沒有專案時的 `No projects yet.` |
| 最暗 | 不能點的文字：`Projects` 標題、四頁的數量、暫時項的標記 |

`Projects` 標題、四頁的數量與暫時項的標記 MUST NOT 跟任何可以點的項目一樣亮。其他專案的圖示 SHALL 比名稱暗。滑鼠移到可以點的項目時，名稱與圖示 SHALL 一起變亮並出現底色；移到不能點的文字時 MUST NOT 有變化。

#### Scenario: 標題不像可以點
- **WHEN** 使用者看著側欄，滑鼠移到 `Projects` 標題
- **THEN** 標題比專案名稱暗、字也比較小，移上去沒有任何變化

#### Scenario: 專案與四頁
- **WHEN** 目前專案為 `demo`，主區在 Changes 頁，另有一個專案 `side`
- **THEN** `demo` 與 Changes 最亮，`side` 次之，Specs、Archived、Roadmap 再暗一階，它們的數量最暗

#### Scenario: 滑鼠移到其他專案
- **WHEN** 滑鼠移到 `side`
- **THEN** 名稱與資料夾圖示一起變亮，並出現很淡的底色
