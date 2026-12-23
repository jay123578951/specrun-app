# Spec Delta

## ADDED Requirements

### Requirement: 視窗按鈕併進側欄
macOS 的桌面視窗 MUST NOT 有獨立的標題列：關閉、縮小、放大三顆按鈕 SHALL 位於側欄最上方，在品牌記號之上，內容 SHALL 延伸到視窗頂端。視窗標題文字 MUST NOT 顯示，但系統的視窗選單與切換器仍 SHALL 讀得到。三顆按鈕 MUST NOT 與任何內容重疊。用瀏覽器開啟時 MUST NOT 保留這段位置。

進入全螢幕、系統收起三顆按鈕時，這段位置 SHALL 保留，版面不跳動。Windows 與 Linux 的桌面視窗 SHALL 維持系統原本的標題列，MUST NOT 保留這段位置。

#### Scenario: 桌面視窗
- **WHEN** 使用者在 macOS 開啟桌面版
- **THEN** 三顆視窗按鈕在側欄左上角、品牌記號的上方，上面沒有灰色標題列，三顆都可以按

#### Scenario: 用瀏覽器開啟
- **WHEN** 開發者用瀏覽器開啟同一個畫面
- **THEN** 側欄最上方直接是品牌記號，沒有空白或假的按鈕

#### Scenario: 縮到較窄
- **WHEN** 使用者把視窗縮到 900px 寬
- **THEN** 三顆按鈕仍在側欄內，不壓到主區

### Requirement: 拖動視窗
桌面版 SHALL 能從視窗頂端的空白處拖動視窗，範圍包含側欄最上方、主區頁首與詳情按鈕那一排的空白處。在空白處連按兩下 SHALL 依系統習慣放大或還原。從按鈕、分頁、清單或文字上按下 MUST NOT 拖動視窗，這些控制項的操作 MUST NOT 受影響。

主區面板四周的留白、清單與詳情之間的間隔、品牌列的空白處 SHALL 也能拖動視窗。Settings 開啟時遮罩蓋住整個視窗，此時 MUST NOT 能拖動。沒有目標專案時主區沒有頁首，可以拖動的範圍只有側欄最上方、品牌列的空白處與面板四周的留白。

#### Scenario: 從側欄頂端拖
- **WHEN** 使用者按住視窗按鈕右側的空白處移動
- **THEN** 整個視窗跟著移動

#### Scenario: 從頁首拖
- **WHEN** 使用者按住頁名與 refresh 之間的空白處移動
- **THEN** 整個視窗跟著移動

#### Scenario: 按鈕照常
- **WHEN** 使用者點擊 refresh、收合鈕或分頁
- **THEN** 執行該控制項的動作，視窗不移動

#### Scenario: 拖曳 change 不受影響
- **WHEN** 使用者拖曳清單的一筆到 Parked
- **THEN** 移動的是那一筆，視窗不動

## MODIFIED Requirements

### Requirement: 桌面視窗形態啟動

App SHALL 可以桌面視窗形態啟動並載入完整既有 UI。既有各 capability 的行為 SHALL 不因執行形態改變——改變的只有資料取得的路徑，不是使用者看到的結果；視窗按鈕與拖動視窗除外（見「視窗按鈕併進側欄」「拖動視窗」）。

桌面形態的設定讀寫、CLI 執行檔解析、change 與 spec 的讀取（清單與詳情）、檔案操作面（tasks 勾選寫入、park／unpark、parked 與 archived 的清單與詳情）、檔案變動通知、加入專案的原生資料夾選擇、開啟檔案所在位置，以及把外部網址交給系統開啟 SHALL 由外殼自持，MUST NOT 經由本地 API server。

桌面形態的資料取得路徑 SHALL 全數由外殼自持，MUST NOT 有任何一條仍經本地 API server。桌面開發通路仍併跑本地 API server，但它此時只服務在瀏覽器中執行的那一份；桌面形態 MUST NOT 依賴它是否在跑。

桌面形態 MUST NOT 為了讓本地 API server 跟上目前目標專案而回頭呼叫它——需要知道目標專案的路徑已全數由這個形態自持，而打包形態下那一趟呼叫必定失敗。

桌面形態把路徑交給作業系統開啟時，SHALL 僅在它實際需要開啟的範圍內取得授權，MUST NOT 為了取得開啟能力而擴大既有的檔案可讀範圍。

檔案操作面以 change 名定位目錄時，SHALL 先確認該名稱為單一路徑片段，含路徑分隔符或上層參照者 SHALL 被拒絕且不觸及檔案系統。讀取某個 change 的檔案時，實際讀取的路徑 SHALL 限於該 change 目錄之內；逸出者 SHALL 被拒絕，且拒絕的理由 SHALL 陳述為「不讀取此 change 目錄以外的檔案」，MUST NOT 呈現為該檔案不存在或讀取失敗——後兩者會讓使用者誤以為自己的檔案出了問題。

#### Scenario: 開發通路啟動

- **WHEN** 開發者以桌面開發指令啟動 App
- **THEN** 桌面視窗開啟並顯示 Changes 主頁，清單、詳情、tasks 勾選、park 拖曳、頁切換與 Settings 均可正常操作

#### Scenario: 不經本地 API server 也讀得出專案與 CLI 狀態

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行
- **THEN** 側欄列出已加入的專案且可切換，Settings 呈現 CLI 解析結果

#### Scenario: 不經本地 API server 也加得了專案

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，專案清單為空，使用者點擊空狀態的加入專案按鈕並選定一個含 `openspec/` 目錄的資料夾
- **THEN** 原生資料夾選擇 dialog 正常開啟，該專案加入清單並成為目前專案，主區顯示其 change 清單

#### Scenario: 不經本地 API server 也讀得出 change 與 spec

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行
- **THEN** 主區列出目標專案的 change 清單（含 Why 摘錄、進度與建立時刻），詳情開得出各 artifact 內容，Specs 頁列得出 capability 清單並開得出 spec 全文

#### Scenario: 不經本地 API server 也勾得動任務

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者於某 change 的 tasks 檢視點擊一個 checkbox
- **THEN** 該行的勾選標記翻轉並寫回專案的 tasks 檔案，畫面上的 checkbox 呈現新狀態

#### Scenario: 不經本地 API server 也 park 得動

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者對某 active change 觸發 park，隨後對它觸發 unpark
- **THEN** 該 change 先移入 Parked 群組（詳情開得出 artifact），再移回 Active 群組，兩次操作皆不顯示失敗

#### Scenario: 不經本地 API server 也開得出 Archived 頁

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者切到 Archived 頁並點開一筆
- **THEN** 頁面列出已歸檔的 change（含歸檔日期與進度），詳情開得出各 artifact 內容（含 delta spec）

#### Scenario: 不經本地 API server 也開得了檔案所在位置

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者開啟 Settings 並按下設定檔位置的開啟動作
- **THEN** 該動作可按（不呈現為禁用），按下後該檔所在的資料夾於系統的檔案管理器中開啟並選取該檔

#### Scenario: 不經本地 API server 也開得進目前專案

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者開啟 Settings 並按下目前專案的開啟動作
- **THEN** 該動作可按（不呈現為禁用），按下後該專案資料夾本身於系統的檔案管理器中開啟，使用者看到的是專案的內容，MUST NOT 呈現為它的上一層資料夾

#### Scenario: 開啟動作收到的路徑指向一個應用程式

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，開啟動作收到的路徑指向一個應用程式（macOS 上副檔名為 `.app` 的那種）
- **THEN** 該應用程式所在的資料夾於系統的檔案管理器中開啟並在其中選取它，該應用程式 MUST NOT 被啟動——它在檔案系統上是資料夾，但開啟它等於把它跑起來

#### Scenario: 不經本地 API server 也點得動外部連結

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者在某 artifact 內容中點擊一個 https 連結
- **THEN** 該網址於系統的預設瀏覽器開啟，App 視窗維持在原本的檢視狀態

#### Scenario: 開啟路徑不擴大檔案可讀範圍

- **WHEN** 桌面形態取得把路徑交給作業系統開啟的能力之後，檢視它被授予的檔案存取範圍
- **THEN** 該範圍與取得此能力之前相同，MUST NOT 因此多出任何原本讀不到的路徑

#### Scenario: 不經本地 API server 也會自己刷新

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，外部工具修改目標專案某 change 的 tasks 檔案
- **THEN** 清單於短暫延遲後自行更新該 change 的進度，使用者不需切頁或重開

#### Scenario: 勾選後卡片數字自己更新

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者勾選詳情中的一個 task
- **THEN** 左側清單上該筆的進度數字於短暫延遲後跟著更新，使用者不需切頁

#### Scenario: 切換專案後通知跟著換目標

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者切換目標專案後，外部工具分別修改新舊兩個專案的 `openspec/changes/` 內容
- **THEN** 只有新目標專案的變動觸發刷新，切換過程中不對本地 API server 發出任何請求

#### Scenario: change 名含路徑分隔符

- **WHEN** 檔案操作面收到的 change 名含路徑分隔符或上層參照
- **THEN** 該操作被拒絕並回報失敗，MUST NOT 觸及檔案系統

#### Scenario: 讀取路徑逸出 change 目錄

- **WHEN** 某個 change 的詳情要讀取的路徑落在該 change 目錄之外
- **THEN** 該路徑不被讀取，理由陳述為不讀取此 change 目錄以外的檔案，MUST NOT 呈現為檔案不存在或讀取失敗

### Requirement: 桌面 webview 呈現無退化

既有各頁與互動（Changes、Specs、Archived、Roadmap、詳情、Settings、拖曳與動畫）在桌面視窗的 webview（WKWebView）中 SHALL 與瀏覽器呈現一致，無 Chrome-only 樣式導致的破版或互動失效。側欄頂端放視窗按鈕的那一段與拖動視窗只屬桌面形態（見「視窗按鈕併進側欄」「拖動視窗」）。

#### Scenario: 逐頁檢視

- **WHEN** 在桌面視窗中逐頁走過 Changes（含詳情、勾選、park 拖曳）、Specs、Archived、Roadmap（含詳情與引用跳轉）與 Settings
- **THEN** 版面與互動皆與瀏覽器中一致，無破版、無失效

### Requirement: 打包產物的身分

打包後的 App SHALL 以單一名稱對外呈現：作業系統的程式集、應用程式切換器與系統視窗選單裡的視窗標題 SHALL 顯示同一個名稱。發佈產物的檔名與發佈頁面的標題 SHALL 使用同一個名稱。

作業系統用來識別這個 App 的字串 MUST NOT 隨顯示名稱變動。使用者的設定與專案清單的存放位置繫於該字串，換掉它等於既有設定整批消失、所有專案要重新加入——顯示名稱是給人看的，識別字串是給系統認的，兩者的生命週期不同。

App 版本 SHALL 只有一個真值來源。使用者在 App 內看到的版本與發佈產物對外標示的版本 SHALL 為同一個值：兩處對不起來時，使用者無從判斷自己裝的是哪一版，回報問題時說出來的版本也是錯的。

打包產物內實際執行的程式 SHALL 以可辨識為本 App 的名稱出現在作業系統的行程清單中，MUST NOT 沿用建置工具的預設名稱——使用者查「是誰在吃資源」時看到的是那個名稱。

#### Scenario: 名稱在系統各處一致

- **WHEN** 使用者啟動已安裝的 App，並查看程式集、應用程式切換器與系統的視窗選單
- **THEN** 三處顯示同一個名稱

#### Scenario: 改顯示名稱不動既有設定

- **WHEN** App 的顯示名稱變更後重新打包，使用者以新版本啟動
- **THEN** 先前加入的專案仍在側欄清單中、先前指定的 CLI 路徑仍生效，使用者不需重新加入任何專案

#### Scenario: App 內的版本與下載到的產物一致

- **WHEN** 使用者下載某個版本的發佈產物、安裝後在 App 內查看版本
- **THEN** App 內顯示的版本與該產物對外標示的版本相同

#### Scenario: 行程清單中認得出來

- **WHEN** 使用者在作業系統的行程清單中尋找這個 App
- **THEN** 它以可辨識為本 App 的名稱出現，MUST NOT 呈現為建置工具的預設名稱
