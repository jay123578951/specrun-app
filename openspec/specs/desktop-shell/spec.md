# desktop-shell Specification

## Purpose

App 的桌面外殼形態：桌面視窗的啟動與開發通路、外殼提供給前端的平台通道（外部指令執行、檔案存取授權）及其安全邊界。只管形態與通道，不含任何規格語意——引擎仍完全外包 openspec CLI。

## Requirements

### Requirement: 桌面視窗形態啟動

App SHALL 可以桌面視窗形態啟動並載入完整既有 UI。既有各 capability 的行為 SHALL 不因執行形態改變——改變的只有資料取得的路徑，不是使用者看到的結果；視窗按鈕與拖動視窗除外（見「視窗按鈕併進側欄」「拖動視窗」）。

桌面形態的設定讀寫、CLI 執行檔解析、change 與 spec 的讀取（清單與詳情）、檔案操作面（tasks 勾選寫入、park／unpark、parked 與 archived 的清單與詳情）、檔案變動通知、加入專案的原生資料夾選擇、開啟檔案所在位置，以及把外部網址交給系統開啟 SHALL 由外殼自持，MUST NOT 經由本地 API server。

桌面形態的資料取得路徑 SHALL 全數由外殼自持，MUST NOT 有任何一條仍經本地 API server。桌面開發通路仍併跑本地 API server，但它此時只服務在瀏覽器中執行的那一份；桌面形態 MUST NOT 依賴它是否在跑。

桌面形態 MUST NOT 為了讓本地 API server 跟上目前目標專案而回頭呼叫它——需要知道目標專案的路徑已全數由這個形態自持，而打包形態下那一趟呼叫必定失敗。

桌面形態把路徑交給作業系統開啟時，SHALL 僅在它實際需要開啟的範圍內取得授權，MUST NOT 為了取得開啟能力而擴大既有的檔案可讀範圍。

檔案操作面以 change 名定位目錄時，SHALL 先確認該名稱為單一路徑片段，含路徑分隔符或上層參照者 SHALL 被拒絕且不觸及檔案系統。讀取某個 change 的檔案時，實際讀取的路徑 SHALL 限於該 change 目錄之內；逸出者 SHALL 被拒絕，且拒絕的理由 SHALL 陳述為「不讀取此 change 目錄以外的檔案」，MUST NOT 呈現為該檔案不存在或讀取失敗——後兩者會讓使用者誤以為自己的檔案出了問題。

#### Scenario: 開發通路啟動

- **WHEN** 開發者以桌面開發指令啟動 App
- **THEN** 桌面視窗開啟並顯示 Changes 主頁，內容、切換選單、tasks 勾選、Park、頁切換與 Settings 均可正常操作

#### Scenario: 不經本地 API server 也讀得出專案與 CLI 狀態

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行
- **THEN** 側欄列出已加入的專案且可切換，Settings 呈現 CLI 解析結果

#### Scenario: 不經本地 API server 也加得了專案

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，專案清單為空，使用者點擊空狀態的加入專案按鈕並選定一個含 `openspec/` 目錄的資料夾
- **THEN** 原生資料夾選擇 dialog 正常開啟，該專案加入清單並成為目前專案，主區顯示它的 change 內容

#### Scenario: 不經本地 API server 也讀得出 change 與 spec

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行
- **THEN** 主區顯示最近修改的那一筆 change，各 artifact 內容都讀得到，切換選單列出所有 change 與進度，Specs 頁列得出 capability 清單並開得出 spec 全文

#### Scenario: 不經本地 API server 也勾得動任務

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者於某 change 的 tasks 檢視點擊一個 checkbox
- **THEN** 該行的勾選標記翻轉並寫回專案的 tasks 檔案，畫面上的 checkbox 呈現新狀態

#### Scenario: 不經本地 API server 也 park 得動

- **WHEN** 以打包後的桌面 App 啟動，本地 API server 未執行，使用者對某 active change 觸發 park，隨後對它觸發 unpark
- **THEN** 該 change 先移入 Parked 群組（打開後讀得到 artifact），再移回 Active 群組，兩次操作皆不顯示失敗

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

### Requirement: 外部指令執行通道

外殼 SHALL 提供前端可呼叫的外部指令執行通道，接受動態的程式路徑、參數與工作目錄，回傳 exit status、stdout 與 stderr。程式路徑不存在或不可執行時 SHALL 回傳可辨識的錯誤結果，MUST NOT 使 App 崩潰。

通道 SHALL 接受呼叫端指定的逾時上限。指令未於上限內結束時，外殼 SHALL 終止該行程並回傳可辨識的逾時結果，MUST NOT 無限期等待、MUST NOT 使 App 失去反應——通道會被用來執行使用者自己的 shell 設定檔，那裡面卡住不能拖垮 App。

通道 SHALL 接受呼叫端指定的輸出位元組上限。輸出達到上限時，外殼 SHALL 停止累積並回傳可辨識的截斷結果，MUST NOT 無上限地把輸出收在記憶體裡。呼叫端 SHALL 將截斷結果視同該次呼叫失敗，MUST NOT 把被截斷的輸出當成完整結果解析。

#### Scenario: 以設定的 CLI 路徑對指定專案執行

- **WHEN** 前端以使用者設定的 openspec 執行檔路徑、cwd 指向某已加入專案，呼叫執行通道跑 `list --json`
- **THEN** 回傳該專案目錄下執行的結果（root path 為該專案路徑）

#### Scenario: 程式路徑不存在

- **WHEN** 前端以不存在的程式路徑呼叫執行通道
- **THEN** 得到錯誤結果（含原因），App 與視窗維持正常運作

#### Scenario: 指令超過逾時上限

- **WHEN** 前端以某逾時上限呼叫執行通道，而該指令不會在上限內結束
- **THEN** 該行程被終止，呼叫端得到逾時結果，且視窗於等待期間與其後皆維持可操作

#### Scenario: 指令輸出超過上限

- **WHEN** 前端以某輸出上限呼叫執行通道，而該指令印出的量超過該上限
- **THEN** 呼叫端得到帶截斷標記的結果並視同該次呼叫失敗，不以被截斷的輸出解析出答案

### Requirement: 取消執行中的外部指令

外部指令執行通道 SHALL 讓呼叫端取消還在執行的指令。取消後外殼 SHALL 終止該行程，原本的呼叫 SHALL 得到可辨識的取消結果，與逾時、執行失敗區分。取消已經結束或不存在的指令時 MUST NOT 出錯。App 結束時，可以取消的指令 SHALL 一併終止。App 結束時最多 SHALL 等 1 秒讓這些指令自己結束，之後強制終止。同一個代號的指令還在執行時，外殼 SHALL 拒絕用這個代號再執行一個。呼叫端可以指定行程結束後最多再讀多久的輸出；沒有指定時 SHALL 讀到輸出關閉。

#### Scenario: 取消等待中的指令

- **WHEN** 指令執行到一半，前端取消它
- **THEN** 該行程結束，原本的呼叫得到取消結果，不必等到逾時

#### Scenario: 取消已經結束的指令

- **WHEN** 指令已經結束，前端才取消它
- **THEN** 沒有錯誤，原本得到的結果不變

#### Scenario: 同時執行多個指令

- **WHEN** 兩個指令同時執行，前端取消其中一個
- **THEN** 另一個繼續執行到結束

#### Scenario: 指令執行中關掉 App

- **WHEN** 可以取消的指令還在執行，使用者關掉 App
- **THEN** 該行程一併結束

#### Scenario: 代號重複

- **WHEN** 帶某個代號的指令還在執行，前端用同一個代號再執行一個
- **THEN** 第二個呼叫得到錯誤，第一個繼續執行

#### Scenario: 背景程式占住輸出

- **WHEN** 呼叫端指定行程結束後最多再讀 0.5 秒，行程已經結束，但它在背景啟動的程式還占住輸出
- **THEN** 外殼在約 0.5 秒後回傳行程的結束代碼與已經讀到的輸出，不等到逾時

### Requirement: 路徑正規化通道

外殼 SHALL 提供前端可呼叫的路徑正規化通道：給定一個路徑，回傳解開其中 symlink 後的實際位置。該通道 SHALL 為前端取得 canonical 路徑的唯一手段——webview 沒有檔案系統可問，字串層的正規化解不開 symlink。

路徑不存在或無法解析時 SHALL 回傳可辨識的錯誤結果，MUST NOT 自行編造一個路徑，也 MUST NOT 使 App 崩潰。

#### Scenario: 解開 symlink

- **WHEN** 前端以一個指向某資料夾的 symlink 路徑呼叫正規化通道
- **THEN** 回傳該 symlink 實際指向的資料夾路徑

#### Scenario: 一般路徑原樣回傳

- **WHEN** 前端以一個不含 symlink 的既存資料夾路徑呼叫正規化通道
- **THEN** 回傳的路徑與傳入者指向同一個位置

#### Scenario: 路徑不存在

- **WHEN** 前端以一個不存在的路徑呼叫正規化通道
- **THEN** 得到錯誤結果（含原因），App 與視窗維持正常運作

### Requirement: 原生資料夾選擇視窗附屬於主視窗

桌面形態開啟原生資料夾選擇 dialog 時，該 dialog SHALL 以 App 主視窗的附屬視窗形態呈現：開啟期間主視窗 SHALL 不接受輸入，dialog 結束後 SHALL 自動恢復。

因此同一時間 MUST NOT 存在兩個資料夾選擇 dialog——重複開啟的入口在 dialog 開啟期間即不可觸及，系統 MUST NOT 另行維護「已有 dialog 開著」的狀態來擋第二次觸發。

從使用者點擊入口到 dialog 實際呈現之間有一段跨行程延遲，這段期間內主視窗尚未進入前一段所述的附屬視窗保證。加入專案入口 SHALL 在這段延遲與 dialog 開啟期間呈現為不可點，選定、取消或失敗任一者發生後 SHALL 恢復可點。這是入口按鈕自身的「選擇進行中」狀態，作用僅止於讓按鈕不可點；它與前一段禁止的「系統維護已有 dialog 開著的狀態」不是同一件事——後者是指在第二次呼叫進來時把它攔下並回一個結果（例如回傳取消或忙碌），前一段的禁令對此仍然成立，不因這裡新增的按鈕狀態而鬆動。

取不到主視窗時，dialog SHALL 仍照常開啟，僅失去附屬關係——「開不出選擇視窗」與「開得出但沒有附屬關係」是嚴重程度不同的兩件事，後者 MUST NOT 升級成前者。

#### Scenario: dialog 開啟期間主視窗不接受輸入

- **WHEN** 使用者點擊加入專案入口，原生資料夾選擇 dialog 開啟
- **THEN** 主視窗的側欄與主區不回應點擊，畫面上不出現第二個資料夾選擇 dialog

#### Scenario: 點擊入口到 dialog 呈現之間，入口自身不可點

- **WHEN** 使用者點擊加入專案入口，從該次點擊到選擇流程結束（選定、取消或失敗）之前
- **THEN** 加入專案入口呈現為不可點，流程結束後恢復可點

#### Scenario: dialog 結束後主視窗恢復

- **WHEN** 使用者在 dialog 中選定資料夾或取消，dialog 關閉
- **THEN** 主視窗恢復接受輸入，側欄與主區可正常操作

#### Scenario: 取不到主視窗時仍開得出 dialog

- **WHEN** 開啟原生資料夾選擇 dialog 時取不到 App 主視窗
- **THEN** dialog 仍照常開啟供使用者選擇，不因此回報為開啟失敗；此時不保證附屬視窗的呈現與主視窗不接受輸入

### Requirement: 專案路徑的檔案存取授權

外殼 SHALL 提供前端可呼叫的目錄授權通道：授權後該目錄（遞迴）SHALL 可由前端讀寫。授權一個專案路徑時 MUST 同時使其 `.git` 子目錄（遞迴）可存取——遞迴授權不涵蓋 dotfile 目錄，而 park 機制依賴 `.git/specrun-app/` 的讀寫。授權一個專案路徑時 MUST 同時使其 `.claude/skills` 子目錄（遞迴）可存取——流程檔版本讀取依賴其下 skill 檔；`.claude` 底下的其他目錄 MUST NOT 因此可存取。

授權範圍 SHALL 涵蓋查詢檔案與目錄的基本資訊（是否為目錄、建立時刻等），不限於內容的讀寫——清單的建立時刻欄位依賴該查詢。

#### Scenario: 授權後可讀寫專案檔案

- **WHEN** 前端對某專案路徑呼叫授權通道，隨後讀寫該專案內的一般檔案
- **THEN** 讀寫成功

#### Scenario: 授權涵蓋 .git 子目錄

- **WHEN** 前端對某專案路徑呼叫授權通道，隨後在該專案 `.git/specrun-app/` 下建目錄與寫檔
- **THEN** 操作成功，無需前端另行對 `.git` 發起授權

#### Scenario: 授權涵蓋基本資訊查詢

- **WHEN** 前端對某專案路徑呼叫授權通道，隨後查詢該專案某個 change 目錄的建立時刻
- **THEN** 查得該目錄的建立時刻，MUST NOT 因權限而落入讀不到的降級

#### Scenario: 授權涵蓋 .claude/skills 子目錄

- **WHEN** 前端對某專案路徑呼叫授權通道，隨後讀取該專案 `.claude/skills/openspec-explore/SKILL.md`
- **THEN** 讀取成功，無需前端另行對 `.claude/skills` 發起授權

#### Scenario: .claude 其他目錄仍不可存取

- **WHEN** 前端對某專案路徑呼叫授權通道，隨後讀取該專案 `.claude/settings.json`
- **THEN** 讀取被拒絕

### Requirement: 選定尚未驗證的資料夾不擴大讀取範圍

外殼的檔案存取授權只能加不能減——放行過的路徑在該次執行期間 MUST NOT 被撤回。因此以原生 dialog 選定一個尚未通過專案驗證的資料夾時，該次選定本身 MUST NOT 使該資料夾內任何檔案的內容變為可讀；此階段授予的範圍 SHALL 僅足以列出該資料夾的內容。

整個目錄樹（遞迴）的讀寫 SHALL 於驗證通過、確認該資料夾為專案之後才授予。

#### Scenario: 選到非專案資料夾不換來其內容的讀取權

- **WHEN** 使用者以原生 dialog 選定一個不含 `openspec/` 目錄的資料夾，該次加入因驗證失敗而終止
- **THEN** 前端讀取該資料夾內任一檔案內容的嘗試 SHALL 被拒絕

#### Scenario: 驗證通過後整棵樹可讀寫

- **WHEN** 使用者以原生 dialog 選定一個含 `openspec/` 目錄的資料夾，驗證通過並加入清單
- **THEN** 前端可讀寫該專案目錄樹內的檔案，無需另行發起授權

### Requirement: 檔案存取的靜態邊界

前端檔案存取的靜態授權範圍 MUST 僅含 App 自身資料目錄；任何未經授權通道放行的路徑，前端的讀寫嘗試 SHALL 被拒絕並得到可辨識的錯誤。

#### Scenario: 未授權路徑被拒

- **WHEN** 前端未經授權通道，直接嘗試寫入 App 資料目錄以外的任意路徑
- **THEN** 寫入被拒絕，錯誤訊息指明路徑不在允許範圍

### Requirement: 桌面 webview 呈現無退化

既有各頁與互動（Changes、Specs、Archived、Roadmap、詳情、Settings、拖曳專案與動畫）在桌面視窗的 webview（WKWebView）中 SHALL 與瀏覽器呈現一致，無 Chrome-only 樣式導致的破版或互動失效。側欄頂端放視窗按鈕的那一段與拖動視窗只屬桌面形態（見「視窗按鈕併進側欄」「拖動視窗」）。

#### Scenario: 逐頁檢視

- **WHEN** 在桌面視窗中逐頁走過 Changes（含切換選單、右欄、勾選、Park）、Specs、Archived、Roadmap（含詳情與引用跳轉）與 Settings
- **THEN** 版面與互動皆與瀏覽器中一致，無破版、無失效

### Requirement: 兩種執行形態共用同一份設定

同一台機器上，桌面形態與 web 形態 SHALL 讀寫同一份應用程式設定——專案清單、最後啟用的專案、CLI 執行檔的明示覆寫皆然。切換執行形態 MUST NOT 改變使用者看到的清單與設定內容。

同一份設定 MUST NOT 同時由兩個行程持有可寫的執行期狀態。設定的寫入權在任一時刻 SHALL 只屬於一個持有者，避免整檔寫回時互相覆蓋。

「同一時刻只有一個持有者」SHALL 以先後使用為前提——兩種形態同時開著時，系統不保證兩邊的設定不互相覆蓋，後寫的會蓋掉先寫的。開發期間同時開啟兩種形態時，使用者 SHALL 以最後一次寫入為準，不倚賴兩邊各自累積的修改。

設定寫入失敗時，系統 SHALL 讓當下的操作照常完成，MUST NOT 因寫不進去而讓操作失敗或中斷——代價是該次修改不會保留到下次啟動。

#### Scenario: 一形態加入，另一形態看得到

- **WHEN** 使用者以其中一種形態加入一個專案，隨後以另一種形態開啟 App
- **THEN** 側欄列出該專案

#### Scenario: 一形態設定 CLI 路徑，另一形態沿用

- **WHEN** 使用者以其中一種形態指定 openspec 執行檔路徑，隨後以另一種形態開啟 App
- **THEN** Settings 顯示同一個覆寫路徑，且資料請求以該執行檔進行

#### Scenario: 兩形態同時開著

- **WHEN** 使用者同時開著兩種形態，並在兩邊各自修改設定
- **THEN** 設定檔內容為最後一次寫入的那一份，先寫的修改不保證保留

#### Scenario: 設定寫不進去

- **WHEN** 設定檔所在位置不可寫，使用者加入一個專案
- **THEN** 該專案在本次執行期間照常出現在側欄且可切換，下次啟動時不在清單中

### Requirement: 打包產物的身分

打包後的 App SHALL 以單一名稱 `Specrun` 對外呈現，第一個字母大寫，其餘小寫：作業系統的程式集、應用程式切換器與系統視窗選單裡的視窗標題 SHALL 顯示同一個名稱。發佈產物的檔名與發佈頁面的標題 SHALL 使用同一個名稱。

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

#### Scenario: 從名稱是小寫的舊版更新

- **WHEN** 使用者在顯示名稱為 `specrun` 的舊版裡按下更新，並重新開啟
- **THEN** App 以新版開啟，選單列顯示 `Specrun`，先前加入的專案與設定都還在，「應用程式」資料夾裡沒有多出第二份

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
桌面版 SHALL 能從視窗頂端的空白處拖動視窗，範圍包含側欄最上方、主區頁首、詳情按鈕那一排與 Changes 頁標題列的空白處。在空白處連按兩下 SHALL 依系統習慣放大或還原。從按鈕、分頁、清單或文字上按下 MUST NOT 拖動視窗，這些控制項的操作 MUST NOT 受影響。

主區面板四周的留白、三頁的清單與詳情之間的間隔、品牌列的空白處 SHALL 也能拖動視窗。Settings 開啟時遮罩蓋住整個視窗，此時 MUST NOT 能拖動。沒有目標專案時主區沒有頁首，可以拖動的範圍只有側欄最上方、品牌列的空白處與面板四周的留白。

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
- **WHEN** 使用者按住切換選單裡的一筆移動
- **THEN** 視窗不動，那一筆也留在原位

#### Scenario: 從 Changes 頁的標題列拖
- **WHEN** 使用者按住分頁與右邊按鈕之間的空白處移動
- **THEN** 整個視窗跟著移動

### Requirement: App 內的名稱寫法

App 的畫面、提示與要複製給 AI 的文字提到自己時，SHALL 一律寫成 `Specrun`。路徑、資料夾名稱、專案名稱與網址 SHALL 維持原本的寫法。

#### Scenario: 找不到 openspec 資料夾

- **WHEN** 使用者開啟的專案裡沒有 `openspec/`
- **THEN** 說明以 `Specrun found no openspec/ directory at this path.` 開頭

#### Scenario: 專案剛好叫 specrun-app

- **WHEN** 側欄裡有一個資料夾名稱是 `specrun-app` 的專案
- **THEN** 該專案的名稱維持 `specrun-app`

### Requirement: 傳內容給外部指令
外部指令執行通道 SHALL 讓呼叫端選擇傳一段文字給指令的 stdin，傳完後關閉 stdin。沒有傳內容時行為 MUST NOT 改變。指令沒有讀完就結束時 MUST NOT 視為執行失敗，結果照指令自己的結束代碼。傳送期間逾時、取消與輸出上限 SHALL 照常有效。

#### Scenario: 傳很長的內容
- **WHEN** 前端傳 2 MB 的中文給一個會把 stdin 原樣印出來的指令
- **THEN** 印出的內容跟傳入的完全相同

#### Scenario: 指令不讀 stdin
- **WHEN** 前端傳 2 MB 給一個不讀 stdin、馬上以 0 結束的指令
- **THEN** 得到結束代碼 0，沒有錯誤

#### Scenario: 指令一直不讀
- **WHEN** 前端傳 2 MB 給一個不讀 stdin、也不結束的指令
- **THEN** 到了逾時上限時行程被終止，呼叫端得到逾時結果

### Requirement: 讀取個人的 AI 規則文件
外殼 SHALL 提供讀取使用者個人的 `~/.claude/CLAUDE.md` 與 `~/.codex/AGENTS.md` 的通道，只能讀這兩個檔案，MUST NOT 因此讓前端能讀取同一個資料夾的其他檔案。檔案不存在時 SHALL 回傳沒有內容，MUST NOT 視為錯誤。

#### Scenario: 只有其中一份
- **WHEN** 使用者有 `~/.claude/CLAUDE.md`，沒有 `~/.codex/AGENTS.md`
- **THEN** 前者回傳內容，後者回傳沒有內容

#### Scenario: 其他檔案
- **WHEN** 前端要求讀取 `~/.claude/settings.json`
- **THEN** 該要求被拒絕

### Requirement: 邊執行邊傳回輸出
外部指令執行通道 SHALL 讓呼叫端選擇在指令執行期間逐行收到 stdout，不必等指令結束。每次傳回的 SHALL 是完整的一行，中文等多位元組文字 MUST NOT 被切斷，順序 SHALL 跟印出的相同；最後一行沒有換行時，指令結束後 SHALL 仍然傳回。最後一行 SHALL 在呼叫得到結果之前傳回。選擇逐行傳回時，外殼 MUST NOT 另外累積整份 stdout，輸出上限改為限制全部行的總長度。沒有選擇時行為 MUST NOT 改變。逾時、取消、傳內容與 stderr SHALL 照常有效。總長度 SHALL 包含換行，剛好等於上限時不算超過。逾時、取消或超過上限時，印到一半的那一行 MUST NOT 傳回。選擇逐行傳回的指令被停止時，它啟動的其他行程 SHALL 一起結束。

#### Scenario: 執行中就收到
- **WHEN** 指令印出一行後等 3 秒，再印第二行
- **THEN** 呼叫端在指令結束前就收到第一行

#### Scenario: 很長的中文
- **WHEN** 指令印出一行 200 KB 的中文
- **THEN** 呼叫端收到完整的一行，沒有亂碼

#### Scenario: 超過上限
- **WHEN** 全部行的總長度超過呼叫端指定的上限
- **THEN** 該行程被終止，呼叫端得到帶截斷標記的結果

#### Scenario: 執行中取消
- **WHEN** 已經傳回三行，呼叫端取消這個指令
- **THEN** 該行程結束，呼叫端得到取消結果，之後不再收到任何一行

#### Scenario: 停止時一起結束
- **WHEN** 逐行傳回的指令又啟動了另一個行程，呼叫端取消這個指令
- **THEN** 兩個行程都結束
