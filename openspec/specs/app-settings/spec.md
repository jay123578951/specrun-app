# app-settings Specification

## Purpose

App 與外部環境接線的唯一調整處：指定並驗證 openspec CLI 執行檔，並集中呈現「App 目前連到什麼」的唯讀診斷。這裡只放環境接點，使用者偏好不屬於此 capability。

## Requirements

### Requirement: Settings 為覆蓋層而非頁

Settings SHALL 以覆蓋層（modal）呈現，MUST NOT 成為主區的一個頁：開啟時主區當前頁與其詳情面板 SHALL 維持原狀不被卸載或關閉，關閉 Settings 後 SHALL 回到開啟前完全相同的畫面狀態（含當前頁、已開啟的詳情、清單捲動位置）。Settings 的開啟狀態 MUST NOT 影響專案切換以外的任何既有導覽狀態。

#### Scenario: 詳情開啟時開 Settings

- **WHEN** 使用者開著某個 change 的詳情面板，接著開啟 Settings
- **THEN** 詳情面板不被關閉或擠掉，Settings 疊在其上；關閉 Settings 後詳情仍開在同一個 change

#### Scenario: 非 Changes 頁開 Settings

- **WHEN** 使用者停在 Specs 頁並開啟 Settings，隨後關閉
- **THEN** 主區仍為 Specs 頁，未被切回 Changes

### Requirement: Settings 的開啟入口

側欄的 Settings 項 SHALL 為 Settings 的主要開啟入口。此外，任何頁面因 CLI 不可用而顯示的常駐提示 SHALL 提供前往 Settings 的入口，且該提示的文案 MUST NOT 指示使用者只能透過 PATH 安裝來解決——可設定路徑後該指引即為錯誤。

#### Scenario: 側欄開啟

- **WHEN** 使用者點擊側欄 Settings 項
- **THEN** Settings 開啟

#### Scenario: 自 CLI 不可用提示進入

- **WHEN** Changes 或 Specs 頁顯示 CLI 不可用的常駐提示，使用者點擊其中的前往設定入口
- **THEN** Settings 開啟且停在 CLI 路徑設定處

### Requirement: Settings 的關閉與焦點行為

Settings 開啟期間 SHALL 攔截 Esc：Esc 關閉 Settings 本身，MUST NOT 穿透關閉其背後已開啟的詳情面板。點擊 Settings 以外的遮罩區域 SHALL 關閉 Settings。焦點 SHALL 於開啟期間限制在 Settings 之內，關閉後 SHALL 歸還至開啟它的觸發元素。

#### Scenario: Esc 不穿透

- **WHEN** 使用者開著詳情面板並開啟 Settings，然後按 Esc
- **THEN** Settings 關閉，詳情面板仍為開啟狀態

#### Scenario: 點遮罩關閉

- **WHEN** 使用者點擊 Settings 之外的遮罩區域
- **THEN** Settings 關閉

#### Scenario: 焦點歸還

- **WHEN** 使用者以側欄 Settings 項開啟後關閉 Settings
- **THEN** 焦點回到側欄 Settings 項

### Requirement: CLI 路徑的兩種模式

Settings SHALL 提供「自動偵測」與「手動指定」兩種互斥模式，並 SHALL 標示目前生效的模式。自動偵測模式下 SHALL 顯示實際解析到的執行檔絕對路徑（解析成功時），並提供重新偵測的動作。手動指定模式 SHALL 提供可編輯的路徑輸入欄，並 SHALL 提示使用者取得路徑的方法。系統 MUST NOT 要求使用者透過檔案選擇對話框指定路徑——openspec 常見安裝位置為隱藏目錄，對話框預設不可見。

#### Scenario: 自動偵測成功

- **WHEN** 使用者開啟 Settings 且系統已自動解析到 openspec 執行檔
- **THEN** 模式顯示為自動偵測，並顯示解析到的絕對路徑與其版本

#### Scenario: 重新偵測

- **WHEN** 使用者在自動偵測模式下觸發重新偵測
- **THEN** 系統重跑解析並更新顯示的路徑與狀態

#### Scenario: 切換至手動

- **WHEN** 使用者切換為手動指定
- **THEN** 出現可編輯的路徑輸入欄與取得路徑方式的提示

### Requirement: 驗證與套用為單一動作

手動指定的路徑 SHALL 以單一「驗證並套用」動作生效，MUST NOT 存在「已驗證但尚未儲存」的中間狀態。該動作 SHALL 以執行 `openspec --version` 判定成功：成功時 SHALL 持久化該路徑並使其立即生效；失敗時 MUST NOT 寫入持久化設定，先前生效的解析結果 SHALL 維持不變。

#### Scenario: 驗證成功即套用

- **WHEN** 使用者輸入有效的 openspec 執行檔路徑並觸發驗證並套用
- **THEN** 系統顯示該執行檔版本，路徑被持久化，後續資料請求使用該執行檔

#### Scenario: 驗證失敗不寫入

- **WHEN** 使用者輸入無法執行的路徑並觸發驗證並套用
- **THEN** 系統顯示失敗原因，設定未被寫入，原先生效的執行檔不受影響

### Requirement: 驗證結果就地呈現

驗證與偵測的結果 SHALL 呈現於 Settings 內的狀態位置，MUST NOT 以自動消失的 toast 呈現。狀態 SHALL 可區分為三種：尚未驗證、成功（含版本字串）、失敗（含可據以排除問題的訊息）。

#### Scenario: 成功顯示版本

- **WHEN** 驗證成功
- **THEN** 狀態位置顯示成功態與該執行檔的版本字串

#### Scenario: 失敗就地顯示

- **WHEN** 驗證失敗
- **THEN** 狀態位置顯示失敗態與訊息，且畫面上不出現承載同一訊息的 toast

### Requirement: 套用 CLI 後的資料重載範圍

CLI 執行檔變更並套用成功後，系統 SHALL 重載受該執行檔影響的資料：change 清單、目前所在頁的引擎資料、各專案徽章，以及 archived 資料——archived 清單同樣來自 CLI，舊版換成新版後版本過舊的錯誤須隨之消失。檔案變動通知 MUST NOT 因此重掛——它監看檔案系統、與 CLI 無關。重載期間 Settings SHALL 維持開啟，MUST NOT 因套用成功而自動關閉。

#### Scenario: 套用後清單更新

- **WHEN** 先前 CLI 不可用導致清單為空，使用者於 Settings 指定有效路徑並套用成功
- **THEN** change 清單重新載入並呈現資料，Settings 仍為開啟狀態且顯示成功態

#### Scenario: archived 隨之重載

- **WHEN** Archived 頁因 openspec 1.13.2 顯示版本過舊，使用者於 Settings 套用一個 1.14 以上的執行檔
- **THEN** archived 資料重新載入，Archived 頁改為呈現清單，不再顯示版本過舊

### Requirement: CLI 路徑覆寫的持久化

使用者明示指定的 CLI 路徑 SHALL 持久化於既有的應用程式設定檔，App 重啟後 SHALL 續用該路徑。自動偵測的解析結果 MUST NOT 被寫入持久化設定——偵測結果是機器環境的衍生物，持久化後將成為會過期的資料。設定中無明示覆寫時 SHALL 視為自動偵測模式。設定資料損毀或該欄位形狀不符時 SHALL 降級為自動偵測，MUST NOT 因此無法啟動。

#### Scenario: 重啟續用

- **WHEN** 使用者手動指定路徑並套用成功後重啟 App
- **THEN** 系統仍使用該路徑，Settings 顯示為手動指定模式

#### Scenario: 偵測結果不落地

- **WHEN** 使用者從未手動指定，系統以自動偵測解析到執行檔
- **THEN** 設定檔中不存在 CLI 路徑覆寫，重啟後仍重新偵測

#### Scenario: 覆寫路徑已失效

- **WHEN** 持久化的覆寫路徑在此機器上不存在或無法執行（如設定隨機器更換而失效）
- **THEN** App 正常啟動，狀態呈現為失敗並引導重新指定，MUST NOT 崩潰或空白無提示

### Requirement: 不經終端啟動時仍解析得到 CLI

自動偵測 MUST NOT 依賴 App 是否繼承了使用者終端的環境設定。使用者於作業系統的檔案管理器或應用程式啟動器點開已安裝的 App 時，SHALL 與從終端啟動時解析到同一個 openspec 執行檔——安裝好的 App 是這樣被啟動的，而那條路徑上拿不到終端的環境設定，openspec 的常見安裝位置正是靠那份設定才找得到。

解析出的路徑 SHALL 經實際執行驗證後才採用，MUST NOT 僅因字串形狀像一個路徑就採信。

解析不到時 SHALL 明確呈現為失敗並引導前往手動指定，MUST NOT 讓使用者只看到一份空的 change 清單而無從得知原因——那會被理解成自己的專案有問題。

解析到的執行檔 SHALL 在後續每一次呼叫時都能實際執行，MUST NOT 只在解析當下成立——CLI 可能是一層需要其他執行環境才跑得動的轉接殼，找得到它的位置與跑得動它是兩件事。使用者自行指定路徑時亦同。

解析失敗時呈現的原因 SHALL 指出是哪一段沒過，MUST NOT 以較早一段的失敗訊息代替——「找不到」與「找到了但執行失敗」是兩種不同的處境，指向不同的處理方式。

找到了位置但執行失敗時，該位置 MUST NOT 被呈現為目前生效的執行檔——它跑不動，呈現成生效的會讓使用者以為可以開始用了。該位置 SHALL 出現在失敗原因裡，使用者才知道問題出在哪一個檔案上。

#### Scenario: 自檔案管理器啟動也偵測得到

- **WHEN** 使用者於檔案管理器點開已安裝的 App（不經終端），且該機器上 openspec 已正常安裝
- **THEN** Settings 的 CLI 狀態呈現為自動偵測成功並顯示執行檔的絕對路徑與版本，Changes 頁列得出目標專案的 change 清單

#### Scenario: 兩種啟動方式解析到同一個執行檔

- **WHEN** 同一台機器上分別自終端與自檔案管理器啟動 App，各自查看 Settings 顯示的解析結果
- **THEN** 兩次解析到的執行檔絕對路徑相同

#### Scenario: 機器上沒有 CLI

- **WHEN** 使用者於檔案管理器點開已安裝的 App，而該機器上沒有安裝 openspec
- **THEN** Settings 呈現解析失敗並引導手動指定，Changes 頁顯示 CLI 不可用的常駐提示，MUST NOT 僅呈現為一份空清單

#### Scenario: CLI 是需要其他執行環境的轉接殼

- **WHEN** 使用者於檔案管理器點開已安裝的 App，而該機器上的 openspec 是一層需要其他執行環境才跑得動的轉接殼
- **THEN** App 仍解析成功並列得出 change 清單

#### Scenario: 失敗訊息指得出是哪一段沒過

- **WHEN** 自動偵測解析到了執行檔位置，但實際執行該檔案失敗
- **THEN** 呈現的原因說明的是執行失敗這一段與其原因，MUST NOT 只顯示「找不到」

#### Scenario: 跑不動的位置不算生效

- **WHEN** 自動偵測解析到了執行檔位置，但實際執行該檔案失敗
- **THEN** 該位置不被呈現為目前生效的執行檔，但出現在失敗原因裡

### Requirement: 唯讀診斷資訊

Settings SHALL 呈現一組唯讀診斷資訊，涵蓋：應用程式設定檔位置、目前專案路徑、檔案變動通知（即時刷新）是否已接上。此區 MUST NOT 提供任何修改這些值的操作——它回答「App 連到什麼」，不是設定項。App 版本 SHALL 呈現於「specrun 區塊」，MUST NOT 在此區重複列出。

即時刷新一項 SHALL 在任何執行形態都呈現明確的已接上或未接上，MUST NOT 呈現為未知或佔位符——每個形態都問得到自己的監看有沒有建立起來。

#### Scenario: 診斷資訊呈現

- **WHEN** 使用者開啟 Settings
- **THEN** 診斷區列出設定檔位置、目前專案路徑與即時刷新是否已接上，不列 App 版本

#### Scenario: 即時刷新不呈現未知

- **WHEN** 使用者以桌面形態開啟 Settings，且診斷結果已取得
- **THEN** 即時刷新一項呈現為已接上或未接上，MUST NOT 呈現為佔位符

#### Scenario: 無目前專案

- **WHEN** 目前沒有選定的專案
- **THEN** 診斷區的目前專案項明確標示為無，MUST NOT 顯示空白或誤導的路徑

#### Scenario: 診斷區的版本與下載到的產物一致

- **WHEN** 使用者下載某個版本的發佈產物、安裝後開啟 Settings 查看版本
- **THEN** 版本只出現在 `specrun` 區塊，與該產物對外標示的版本相同，診斷區不重複列出

### Requirement: 開啟所在位置不可用時的呈現

診斷區的設定檔位置與目前專案路徑 SHALL 提供開啟其所在位置的動作。執行環境不支援該動作時，該動作 SHALL 呈現為禁用並說明原因，MUST NOT 直接隱藏——隱藏會使使用者無從得知該能力存在及其不可用的原因。能力判定 SHALL 由當前執行形態進行，前端 MUST NOT 自行判斷平台。

該能力的回答在任何執行形態 SHALL 為明確的可用或不可用，畫面上 MUST NOT 出現「這個執行形態還沒有這個通道」這類措辭——每個形態都持有自己的開啟通道。

該動作按下之後的結果 SHALL 依該項指向的是檔案還是資料夾而分岔：指向檔案時，SHALL 開啟該檔所在的資料夾並在其中選取該檔，MUST NOT 以預設程式開啟該檔——使用者按這顆按鈕是要知道它在哪，不是要編輯它；指向資料夾時，SHALL 直接開啟該資料夾本身，使用者看到的是它的內容，MUST NOT 退到它的上一層。同一個路徑在不同執行形態下 SHALL 得到同一種結果。

指向一個應用程式（macOS 上副檔名為 `.app` 的那種）時，是上一段資料夾那一半的例外：它在檔案系統上雖然是資料夾，按下之後 SHALL 比照檔案那一條——開啟它所在的資料夾並在其中選取它，MUST NOT 啟動它。這顆按鈕要回答的是「那個東西在哪」，按一下不該讓使用者多出一個沒叫過的程式視窗。

例外只有應用程式這一種。macOS 上還有一類東西在檔案系統上同樣是資料夾，但作業系統把它當成一份文件——`.rtfd`、`.xcodeproj`、`.workflow` 這些——按下之後它們走的是資料夾那一條，會被對應的程式開起來，使用者看到的是那個程式和那份文件，不是一個列出檔案的視窗。**本規格承認這個結果並接受它，不要求擋下它。** 理由是後果與代價不成比例：後果限於「一台機器上已經裝著的某個程式被叫起來開一份文件」，與應用程式那條要擋的「把一個程式整個跑起來」不是同一級的事；而要正確認出這一類，必須去問作業系統手上那份「哪個程式負責開哪種東西」的登記（LaunchServices），光看檔案系統辦不到，成本與收穫不成比例。

兩個項目的動作說明 SHALL 各自反映它實際會做的事，彼此 SHALL 分得出來——指向檔案的那一列說的是把它指出來，指向資料夾的那一列說的是把它打開。說明的取得路徑（指標、鍵盤、輔助技術）不因此增減。

原因的說明 SHALL 同時能以指標、鍵盤與輔助技術取得，MUST NOT 只在指標停留時出現；被禁用的動作 SHALL 仍可被鍵盤聚焦。

該動作共有三種禁用成因，SHALL 各自以自己的措辭說明，MUST NOT 互相共用：這個平台辦不到；診斷結果尚未回來、還不知道能不能開；以及那一項本身沒有路徑可開（例如尚未選定專案）。三種成因在說明文字上 SHALL 彼此分得出來。

說明 MUST NOT 佔用診斷區的一項條列——它屬於那兩個路徑項各自旁邊的動作，診斷區的條列不因此增減。

#### Scenario: 不支援平台

- **WHEN** 執行環境不支援開啟檔案所在位置
- **THEN** 該動作呈現為禁用，並可得知不支援的原因

#### Scenario: 桌面視窗形態下可用

- **WHEN** 以桌面視窗形態開啟 Settings，診斷結果已取得，且該項有路徑
- **THEN** 兩個開啟位置的動作皆可按，MUST NOT 呈現為禁用

#### Scenario: 該項指向一個檔案

- **WHEN** 使用者按下設定檔位置那一列的開啟動作
- **THEN** 該檔所在的資料夾於系統的檔案管理器中開啟，該檔在其中呈現為已選取，且該檔 MUST NOT 被任何程式開啟

#### Scenario: 該項指向一個資料夾

- **WHEN** 使用者按下目前專案那一列的開啟動作，且該項指向一個既存的資料夾
- **THEN** 該資料夾本身於系統的檔案管理器中開啟，使用者看到的是它的內容，MUST NOT 呈現為它的上一層資料夾

#### Scenario: 該項指向一個應用程式

- **WHEN** 使用者按下某一列的開啟動作，而該項指向的是一個應用程式（macOS 上副檔名為 `.app` 的那種）
- **THEN** 該應用程式所在的資料夾於系統的檔案管理器中開啟，該應用程式在其中呈現為已選取，且該應用程式 MUST NOT 被啟動

#### Scenario: 兩列的動作說明分得出來

- **WHEN** 使用者以指標停留或以輔助技術讀取兩個項目的開啟動作
- **THEN** 指向檔案那一列的說明表明會把它指出來，指向資料夾那一列的說明表明會把它打開，兩者的措辭彼此不同

#### Scenario: 診斷還沒回來

- **WHEN** 使用者開啟 Settings，診斷結果尚未取得
- **THEN** 兩個開啟位置的動作呈現為禁用，其原因措辭表明還在確認，不說成平台不支援

#### Scenario: 該項沒有路徑可開

- **WHEN** 開啟位置的能力可用，但該項本身沒有路徑（例如尚未選定專案）
- **THEN** 該項的動作呈現為禁用，其原因措辭表明這一項沒有可開的路徑

#### Scenario: 鍵盤與輔助技術取得禁用原因

- **WHEN** 使用者以鍵盤逐項移動到被禁用的開啟位置動作
- **THEN** 該動作可被聚焦，且輔助技術讀得到禁用的原因

### Requirement: 開啟 Settings 時檢查 openspec 新版

每次開啟 Settings，且目前有可用的 openspec 執行檔時，系統 SHALL 以該執行檔檢查有沒有新版（見 openspec-gateway「CLI 更新檢查通道」）。套用新的執行檔成功後 SHALL 針對新執行檔重新檢查。檢查期間 SHALL 在 openspec CLI 區塊就地顯示檢查中，MUST NOT 擋住 Settings 其他操作。系統 MUST NOT 在 Settings 以外的位置提示 openspec 有新版。

#### Scenario: 開啟即檢查

- **WHEN** 使用者開啟 Settings，目前生效的 openspec 為 1.14.1
- **THEN** openspec CLI 區塊先顯示檢查中，取得結果後換成檢查結果

#### Scenario: CLI 不可用時不檢查

- **WHEN** 使用者開啟 Settings，目前沒有可用的 openspec 執行檔
- **THEN** 系統不進行更新檢查，區塊只呈現既有的失敗狀態

#### Scenario: 換執行檔後重新檢查

- **WHEN** 使用者在 Settings 開啟期間套用另一個執行檔且成功
- **THEN** 系統以新執行檔重新檢查，顯示的結果屬於新執行檔

#### Scenario: 切回自動偵測後重新檢查

- **WHEN** 使用者在 Settings 開啟期間切回自動偵測，或按重新偵測，且找到可用的執行檔
- **THEN** 系統以偵測到的執行檔重新檢查

#### Scenario: 套用失敗時保留原結果

- **WHEN** 使用者在 Settings 開啟期間套用另一個執行檔但失敗
- **THEN** 系統不重新檢查，區塊保留原本生效執行檔的檢查結果

#### Scenario: Settings 外不提示

- **WHEN** 檢查結果為 openspec 有新版，使用者關閉 Settings
- **THEN** 側欄與其他頁面不出現任何 openspec 的新版提示

### Requirement: 更新檢查結果的呈現

檢查結果 SHALL 就地呈現在 openspec CLI 區塊，MUST NOT 以自動消失的 toast 呈現，並 SHALL 區分四種：有新版、已是最新版、無法檢查、版本低於 1.14。有新版 SHALL 顯示新版號；CLI 提供升級指令時 SHALL 一併顯示該指令與複製鈕，未提供時只顯示新版號。系統 MUST NOT 代使用者執行升級指令。

#### Scenario: 有新版且附指令

- **WHEN** 檢查回報有新版 1.15.0，並提供升級指令
- **THEN** 區塊顯示新版號 1.15.0、該升級指令與複製鈕，App 不執行該指令

#### Scenario: 有新版但無指令

- **WHEN** 檢查回報有新版 1.15.0，但沒有提供升級指令
- **THEN** 區塊只顯示新版號 1.15.0，不顯示指令與複製鈕

#### Scenario: 已是最新版

- **WHEN** 檢查回報目前版本已是最新
- **THEN** 區塊顯示已是最新版

#### Scenario: 無法檢查

- **WHEN** 檢查因離線、registry 被停用、逾時或輸出無法解析而沒有結果
- **THEN** 區塊顯示目前無法檢查更新，Settings 其他功能照常

#### Scenario: 版本低於 1.14

- **WHEN** 目前生效的 openspec 為 1.13.2
- **THEN** 區塊說明 Archived 頁與檢查更新需要 openspec 1.14 以上，不顯示升級指令

#### Scenario: 手動路徑尚未驗證

- **WHEN** 使用者在手動模式輸入新路徑但還沒驗證套用
- **THEN** 區塊仍顯示目前生效執行檔的檢查結果，不因尚未驗證的路徑而隱藏

### Requirement: 各專案流程檔版本一覽

Settings SHALL 有一區「Project workflow files」，每次開啟 Settings 時讀取 App 專案清單中每個專案的流程檔版本，並 SHALL 與目前生效的 openspec 執行檔版本比較。此區 SHALL 在最上方單獨呈現目前專案那一列；其餘專案 SHALL 收在一行「Other projects」之下，該行顯示其餘專案的數量與其中落後的數量，預設收起，使用者點開才列出各列；每次開啟 Settings 時 SHALL 重新收起。目前專案不在專案清單中、或沒有目前專案時，最上方 SHALL 以一句說明取代該列，「Other projects」列出清單中的全部專案。每列 SHALL 呈現五種狀態之一：落後、已是最新、比 CLI 新、未設定、資料夾不存在。狀態 SHALL 以有顏色的文字接在專案名稱後面，版本號接在狀態後面。目前沒有可用的執行檔時，此區 SHALL 只列專案與版本，MUST NOT 呈現比較結果與 Update 按鈕。此區 MUST NOT 呈現 git 分支或未提交改動等資訊。UI 文案 SHALL 一律使用英文。

#### Scenario: 列出各專案版本

- **WHEN** 專案清單有 6 個專案，CLI 為 1.14.1，各專案流程檔為 1.13.1、1.13.1、1.2.0、1.8.0、1.14.1 與未設定，目前專案為其中流程檔 1.13.1 的 specrun-app
- **THEN** 最上方為 specrun-app 一列、標示落後；其下一行「Other projects (5) · 3 behind」預設收起；點開後列出 5 列：3 列落後、1 列已是最新、1 列未設定

#### Scenario: 每次開啟預設收起

- **WHEN** 使用者點開「Other projects」後關閉 Settings，再次開啟
- **THEN** 「Other projects」為收起狀態

#### Scenario: 目前專案不在清單

- **WHEN** 沒有目前專案，或目前專案是暫時加入、不在專案清單中
- **THEN** 最上方以一句說明取代目前專案那一列，「Other projects」列出清單中的全部專案

#### Scenario: Other projects 的落後數只算其餘專案

- **WHEN** 目前專案與其餘專案中都有落後的
- **THEN** 「Other projects」那一行的落後數只計算其餘專案，不含目前專案；說明句為 `The current project isn't in your project list.`

#### Scenario: 沒有其餘專案

- **WHEN** 專案清單中只有目前專案一個
- **THEN** 不顯示「Other projects」那一行

#### Scenario: 比 CLI 新

- **WHEN** 某專案流程檔為 1.14.1，目前生效的 CLI 為 1.13.2
- **THEN** 該列標示比 CLI 新，不顯示 Update 按鈕

#### Scenario: 資料夾不存在

- **WHEN** 專案清單中某專案的資料夾已被移走
- **THEN** 該列標示找不到資料夾，不顯示 Update 按鈕，其他列照常

#### Scenario: CLI 不可用

- **WHEN** 開啟 Settings 時沒有可用的 openspec 執行檔
- **THEN** 此區列出各專案與其流程檔版本，不顯示落後與否，也不顯示任何 Update 按鈕

#### Scenario: 換了 CLI 後重讀

- **WHEN** 使用者在 Settings 的 openspec CLI 區改用其他執行檔或切回自動偵測
- **THEN** 此區重新讀取並以新的 CLI 版本比較

#### Scenario: 讀取中、讀取失敗與沒有專案

- **WHEN** 此區尚未讀完、整份讀取失敗，或專案清單沒有任何專案
- **THEN** 此區分別就地顯示讀取中、`Can't read project workflow files: …` 加原因、`No projects added yet.`

#### Scenario: 專案名稱

- **WHEN** 此區列出一個專案
- **THEN** 專案名稱取路徑最後一段，滑鼠停在名稱上可看到完整路徑；沒有版本時版本欄顯示 `-`

### Requirement: 逐一更新專案流程檔

落後的專案列 SHALL 有 Update 按鈕，觸發後系統 SHALL 以目前生效的執行檔對該專案更新流程檔（見 openspec-gateway「專案流程檔更新通道」）。此區 MUST NOT 提供一次更新多個專案的操作。更新進行中該列 SHALL 就地顯示進行中且按鈕不可重複觸發，其他列 SHALL 照常可操作。結果 SHALL 就地呈現於該列，MUST NOT 以自動消失的 toast 呈現。

#### Scenario: 更新成功

- **WHEN** 使用者按下某個 1.13.1 專案的 Update，CLI 為 1.14.1
- **THEN** 更新完成後該列改為已是最新、顯示 1.14.1，按鈕消失

#### Scenario: 更新附帶警告

- **WHEN** 更新成功，但 CLI 回報跳過了舊格式檔案的清理
- **THEN** 該列顯示更新後的版本，並就地顯示 CLI 給的警告文字

#### Scenario: 更新失敗

- **WHEN** 更新因 CLI 結束代碼非 0、逾時或執行失敗而沒有完成
- **THEN** 該列顯示失敗與 CLI 的錯誤訊息，Update 按鈕保留可再按

#### Scenario: 不提供全部更新

- **WHEN** 此區共有 4 列落後，使用者點開「Other projects」
- **THEN** 畫面上只有 4 個各自的 Update 按鈕，沒有一次更新多列的操作

#### Scenario: 落後數隨更新同步

- **WHEN** 「Other projects」中某一列更新成功
- **THEN** 該行顯示的落後數量減 1

#### Scenario: 更新中其他列可操作

- **WHEN** 某列更新進行中，使用者按下另一列的 Update
- **THEN** 兩列各自更新，各自顯示結果

#### Scenario: 更新成功但讀不到新版本

- **WHEN** 更新成功，但隨後重讀版本失敗
- **THEN** 該列維持原本的版本與狀態，並就地顯示 `Updated, but the new version could not be read.`

#### Scenario: 重新開啟 Settings

- **WHEN** 使用者關閉再開啟 Settings
- **THEN** 各列上一次的警告與失敗訊息清除；仍在更新中的列保留進行中狀態

### Requirement: 沒有版本號的流程檔的呈現

「Project workflow files」區中，流程檔沒有版本號的專案（openspec 2.0 起），版本欄 SHALL 顯示 `-`，狀態 SHALL 取自 openspec-gateway「流程檔沒有版本號時向 CLI 詢問」的回報：落後或已是最新。落後時 SHALL 照常有 Update 按鈕。通道回報無比較結果時，該列 SHALL 只顯示專案名稱與 `-`，MUST NOT 呈現狀態與 Update 按鈕。

#### Scenario: 已是最新與落後

- **WHEN** CLI 為 2.1.1，某專案的流程檔沒有版本號，通道回報它已是最新；另一個同樣沒有版本號的專案，通道回報落後
- **THEN** 兩列的版本欄都顯示 `-`；前者標示已是最新、沒有 Update 按鈕，後者標示落後、有 Update 按鈕

#### Scenario: 判斷不出狀態

- **WHEN** 某專案的流程檔沒有版本號，而目前的 CLI 答不出它是否落後
- **THEN** 該列只顯示專案名稱與 `-`，不顯示狀態，也不顯示 Update 按鈕

#### Scenario: 更新後流程檔沒有版本號

- **WHEN** 使用者按下某個 1.14.1 專案的 Update，CLI 為 2.1.1，更新後的流程檔不再寫版本號
- **THEN** 更新完成後該列改為已是最新、版本欄顯示 `-`，按鈕消失

### Requirement: specrun 區塊

Settings SHALL 在最上方呈現 `specrun` 區塊，列出執行中的 App 版本與更新狀態（見 app-update）。App 版本 SHALL 與該次發佈產物對外標示的版本相同。更新狀態 SHALL 就地呈現，MUST NOT 以自動消失的 toast 呈現，且 SHALL 與側欄更新列同步。不檢查新版的執行形態 SHALL 只列版本。版本 SHALL 寫成 `Version 0.7.1` 的形式，還沒取得時以 `—` 代替版本號。下載中 SHALL 寫成 `Downloading 0.8.0…`，後面接已下載的大小，知道總大小時再加百分比；大小以 MB 表示到小數一位，1 MB 為 1,000,000 bytes。

#### Scenario: 版本與下載到的產物一致

- **WHEN** 使用者下載某個版本的發佈產物、安裝後開啟 Settings
- **THEN** `specrun` 區塊的 App 版本與該產物對外標示的版本相同

#### Scenario: 檢查中與已是最新版

- **WHEN** 使用者開啟 Settings，目前已是最新版
- **THEN** 區塊先顯示 `Checking for updates…`，取得結果後顯示 `specrun is up to date`

#### Scenario: 有新版

- **WHEN** 查到新版 0.8.0
- **THEN** 區塊顯示 `specrun 0.8.0 is available`、`What's new` 與 `Update`

#### Scenario: 已知有新版時再次檢查

- **WHEN** 已知有新版 0.8.0，使用者開啟 Settings 而觸發檢查
- **THEN** 區塊持續顯示 0.8.0 與 `Update`，不換成檢查中

#### Scenario: 與側欄同步

- **WHEN** 使用者在側欄按下更新，下載途中開啟 Settings
- **THEN** 區塊顯示同一次下載的進度與已下載的大小，沒有另外開始一次下載

#### Scenario: 等待重新開啟

- **WHEN** 0.8.0 已換好而使用者還沒重新開啟
- **THEN** 區塊的 App 版本仍為執行中的舊版，並顯示 `0.8.0 is ready. Restart to finish.` 與 `Restart`

#### Scenario: 無法檢查

- **WHEN** 檢查沒有結果，且先前也沒有查到新版
- **THEN** 區塊顯示 `Can't check for updates right now.`，Settings 其他功能照常

#### Scenario: 瀏覽器形態

- **WHEN** 使用者在瀏覽器中開啟 Settings
- **THEN** 區塊只列 App 版本，沒有更新狀態與按鈕

### Requirement: 看這版改了什麼與手動下載

有新版時 `What's new` SHALL 以系統預設瀏覽器開啟該版本的發佈頁面。更新失敗時區塊 SHALL 顯示原因、目前仍是哪一版、`Retry` 與 `Download manually`，後者 SHALL 開啟最新版的發佈頁面。失敗原因 SHALL 直接呈現更新過程回報的原始訊息，目前的版本 SHALL 寫成 `You're still on 0.7.1.` 的形式。頁面打不開時 SHALL 以非阻斷提示告知。

#### Scenario: 查看這版改了什麼

- **WHEN** 區塊顯示 0.8.0 可用，使用者按下 `What's new`
- **THEN** 瀏覽器開啟 0.8.0 的發佈頁面，App 不開始下載

#### Scenario: 更新失敗後手動下載

- **WHEN** 由 0.7.1 更新失敗，使用者開啟 Settings 並按下 `Download manually`
- **THEN** 區塊寫出失敗原因與目前仍是 0.7.1，瀏覽器開啟最新版的發佈頁面
