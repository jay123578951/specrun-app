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

側欄的 Settings 項 SHALL 為 Settings 的主要開啟入口。此外，任何頁面因 CLI 不可用而顯示的常駐提示 SHALL 提供前往 Settings 的入口，且該提示的文案 MUST NOT 指示使用者只能透過 PATH 安裝來解決——可設定路徑後該指引即為錯誤。openspec 無法執行與版本低於 1.14 的提示，其入口 SHALL 停在 `openspec`，因為原因、路徑與需要的版本都寫在那裡。

#### Scenario: 側欄開啟

- **WHEN** 使用者點擊側欄 Settings 項
- **THEN** Settings 開啟

#### Scenario: 自 CLI 不可用提示進入

- **WHEN** Changes 或 Specs 頁顯示 CLI 不可用的常駐提示，使用者點擊其中的前往設定入口
- **THEN** Settings 開啟且停在 `openspec`，看得到失敗原因與路徑設定

#### Scenario: 自版本太舊的提示進入

- **WHEN** Archived 頁說明需要 openspec 1.14 以上，使用者點擊其中的 `Open settings`
- **THEN** Settings 開啟且停在 `openspec`，`Version` 那一項寫著需要 1.14 以上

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

Settings 的 `openspec` SHALL 提供「自動偵測」與「手動指定」兩種互斥模式，並 SHALL 在 `Location` 標示目前生效的是哪一種：`Found automatically` 或 `Set by you`。平常 SHALL 只顯示實際解析到的執行檔絕對路徑與一顆 `Change`；按下後右邊 SHALL 換成只有改路徑的一頁，標題為 `Location`，由上到下為取得路徑的方法、可編輯的路徑輸入欄、驗證失敗的原因，以及同一排的重新偵測、`Cancel` 與 `Verify & apply`；MUST NOT 顯示 `Version`、`Location` 與 `Status` 那三項。輸入欄 SHALL 帶入目前的路徑並全選。手動指定時，重新偵測的動作 SHALL 寫 `Use auto-detect`，按下後改回自動偵測；自動偵測時 SHALL 寫 `Detect again`。自動偵測找不到執行檔時，`Detect again` SHALL 直接出現在 `Change` 旁邊，不用先按 `Change`。套用成功、偵測完成或按 `Cancel` 後 SHALL 回到 `openspec` 的三項，偵測後仍找不到時也是。系統 MUST NOT 要求使用者透過檔案選擇對話框指定路徑——openspec 常見安裝位置為隱藏目錄，對話框預設不可見。

#### Scenario: 自動偵測成功

- **WHEN** 使用者打開 `openspec`，且系統已自動解析到 openspec 執行檔
- **THEN** `Location` 寫 `Found automatically`、解析到的路徑與 `Change`，沒有輸入欄

#### Scenario: 重新偵測

- **WHEN** 使用者在自動偵測模式下按 `Change`，再按 `Detect again`
- **THEN** 系統重跑解析，回到 `openspec` 的三項，顯示新的路徑與狀態

#### Scenario: 找不到執行檔時重新偵測

- **WHEN** 自動偵測找不到 openspec
- **THEN** `Location` 寫 `Not found`，`Detect again` 與 `Change` 並排，不用先按 `Change`

#### Scenario: 切換至手動

- **WHEN** 使用者在自動偵測模式下按 `Change`
- **THEN** 右邊的標題變成 `Location`，下面是取得路徑的方法、帶入目前路徑並全選的輸入欄，以及 `Detect again`、`Cancel`、`Verify & apply`；看不到 `Version` 與 `Status`。還沒套用之前，生效的仍是自動偵測

#### Scenario: 改回自動偵測

- **WHEN** 目前是手動指定，使用者按 `Change` 再按 `Use auto-detect`
- **THEN** 系統重跑解析，回到 `openspec` 的三項，`Location` 改寫 `Found automatically`

#### Scenario: 不改了

- **WHEN** 使用者按 `Change` 改了路徑，再按 `Cancel`
- **THEN** 回到 `openspec` 的三項，焦點在 `Change`，生效的路徑不變；下次按 `Change` 時帶入的是生效的路徑

#### Scenario: 結果晚到，已經開始輸入

- **WHEN** 打開 Settings 後結果還沒取得，使用者按 `Change` 並改了路徑，之後才取得結果
- **THEN** 輸入欄與輸入的內容不變，輸入欄仍有焦點

#### Scenario: 結果晚到，還沒輸入

- **WHEN** 打開 Settings 後結果還沒取得，使用者按 `Change` 但沒有輸入，之後才取得結果
- **THEN** 輸入欄帶入取得的路徑並全選；使用者已移到別的控制項時照樣帶入，但不移動焦點，也不全選

#### Scenario: 路徑空白

- **WHEN** 輸入欄是空白，使用者按 `Verify & apply`
- **THEN** 輸入欄下面要求輸入路徑，不進行驗證

#### Scenario: 解析到的只有指令名稱

- **WHEN** 自動偵測解析到的是指令名稱 `openspec`，不是完整路徑，使用者按 `Change`
- **THEN** 輸入欄是空白，不帶入 `openspec`

#### Scenario: 關掉 Settings

- **WHEN** 使用者按 `Change` 改了路徑但還沒套用，關掉 Settings 再打開
- **THEN** 看到 `openspec` 的三項，剛才輸入的路徑不保留

### Requirement: 驗證與套用為單一動作

手動指定的路徑 SHALL 以單一「驗證並套用」動作生效，MUST NOT 存在「已驗證但尚未儲存」的中間狀態。該動作 SHALL 以執行 `openspec --version` 判定成功：成功時 SHALL 持久化該路徑並使其立即生效；失敗時 MUST NOT 寫入持久化設定，先前生效的解析結果 SHALL 維持不變。

#### Scenario: 驗證成功即套用

- **WHEN** 使用者輸入有效的 openspec 執行檔路徑並觸發驗證並套用
- **THEN** 系統顯示該執行檔版本，路徑被持久化，後續資料請求使用該執行檔

#### Scenario: 驗證失敗不寫入

- **WHEN** 使用者輸入無法執行的路徑並觸發驗證並套用
- **THEN** 系統顯示失敗原因，設定未被寫入，原先生效的執行檔不受影響

### Requirement: 驗證結果就地呈現

驗證與偵測的結果 SHALL 呈現於 Settings 內，MUST NOT 以自動消失的 toast 呈現。`Status` SHALL 呈現目前生效的執行檔能不能用：`Working` 或 `Not working`，不能用時 SHALL 附上可據以排除問題的訊息；結果尚未取得時顯示 `—`。生效的版本 SHALL 呈現於 `Version`。使用者輸入的路徑驗證失敗時，原因 SHALL 呈現在輸入欄下面，畫面 SHALL 留在改路徑的那一頁；按 `Cancel` 回去後，`Status` 仍為原本生效的執行檔的結果；改動輸入的內容後原因 SHALL 消失。

#### Scenario: 成功顯示版本

- **WHEN** 驗證成功
- **THEN** 回到 `openspec` 的三項，`Status` 為 `Working`，`Version` 為該執行檔的版本

#### Scenario: 失敗就地顯示

- **WHEN** 原本的執行檔可用，使用者輸入的路徑驗證失敗
- **THEN** 輸入欄下面寫出原因，畫面上不出現承載同一訊息的 toast；按 `Cancel` 回去後 `Status` 仍為 `Working`

#### Scenario: 還不知道結果

- **WHEN** 剛打開 Settings，解析結果還沒取得
- **THEN** `Version`、`Location`、`Status` 的值都是 `—`，不顯示 `Not working`；`Location` 不寫找到的方式，`Change` 可以按

#### Scenario: 驗證或偵測之後的焦點

- **WHEN** 使用者按下的按鈕或輸入欄在進行中不能用，之後驗證失敗
- **THEN** 焦點回到原本那一個；使用者已移到別的控制項時不移動焦點

#### Scenario: 偵測後仍找不到

- **WHEN** 找不到 openspec，使用者按 `Change` 旁邊的 `Detect again`，結果仍找不到
- **THEN** 焦點留在 `Detect again`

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

Settings 的 `About` SHALL 呈現一組唯讀診斷資訊，涵蓋：應用程式設定檔位置、目前專案路徑、檔案變動通知（即時刷新）是否已接上。此區 MUST NOT 提供任何修改這些值的操作——它回答「App 連到什麼」，不是設定項。App 版本 SHALL 呈現於「Specrun 區塊」，MUST NOT 在此區重複列出。

即時刷新一項 SHALL 說明它的作用，並在任何執行形態都呈現明確的已接上或未接上，MUST NOT 呈現為未知或佔位符——每個形態都問得到自己的監看有沒有建立起來。有目前專案而即時刷新未接上時，該項 SHALL 附上警示圖示。

#### Scenario: 診斷資訊呈現

- **WHEN** 使用者打開 `About`
- **THEN** 診斷區列出設定檔位置、目前專案路徑與即時刷新是否已接上，不列 App 版本

#### Scenario: 即時刷新不呈現未知

- **WHEN** 使用者以桌面形態打開 `About`，且診斷結果已取得
- **THEN** 即時刷新一項呈現為已接上或未接上，MUST NOT 呈現為佔位符

#### Scenario: 無目前專案

- **WHEN** 目前沒有選定的專案
- **THEN** 診斷區的目前專案項明確標示為無，MUST NOT 顯示空白或誤導的路徑；即時刷新沒接上時寫 `Not connected`，沒有警示圖示

#### Scenario: 診斷區的版本與下載到的產物一致

- **WHEN** 使用者下載某個版本的發佈產物、安裝後開啟 Settings 查看版本
- **THEN** 版本只出現在 `Specrun` 區塊，與該產物對外標示的版本相同，診斷區不重複列出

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

每次開啟 Settings，且目前有可用的 openspec 執行檔時，系統 SHALL 以該執行檔檢查有沒有新版（見 openspec-gateway「CLI 更新檢查通道」）。套用新的執行檔成功後 SHALL 針對新執行檔重新檢查。檢查期間 SHALL 在 `openspec` 的 `Version` 就地顯示檢查中，MUST NOT 擋住 Settings 其他操作。系統 MUST NOT 在 Settings 以外的位置提示 openspec 有新版。

#### Scenario: 開啟即檢查

- **WHEN** 使用者開啟 Settings，目前生效的 openspec 為 1.14.1
- **THEN** `Version` 先顯示 `Checking for updates…`，取得結果後換成檢查結果

#### Scenario: CLI 不可用時不檢查

- **WHEN** 使用者開啟 Settings，目前沒有可用的 openspec 執行檔
- **THEN** 系統不進行更新檢查，`Version` 顯示 `—` 與 `Unknown until openspec works`

#### Scenario: 換執行檔後重新檢查

- **WHEN** 使用者在 Settings 開啟期間套用另一個執行檔且成功
- **THEN** 系統以新執行檔重新檢查，顯示的結果屬於新執行檔

#### Scenario: 切回自動偵測後重新檢查

- **WHEN** 使用者在 Settings 開啟期間切回自動偵測，或按重新偵測，且找到可用的執行檔
- **THEN** 系統以偵測到的執行檔重新檢查

#### Scenario: 套用失敗時保留原結果

- **WHEN** 使用者在 Settings 開啟期間套用另一個執行檔但失敗
- **THEN** 系統不重新檢查，`Version` 保留原本生效執行檔的檢查結果

#### Scenario: Settings 外不提示

- **WHEN** 檢查結果為 openspec 有新版，使用者關閉 Settings
- **THEN** 側欄與其他頁面不出現任何 openspec 的新版提示

### Requirement: 更新檢查結果的呈現

檢查結果 SHALL 就地呈現在 `openspec` 的 `Version`：結果寫在名稱下面，目前生效的版本寫在右邊，MUST NOT 以自動消失的 toast 呈現，並 SHALL 區分四種：有新版、已是最新版、無法檢查、版本低於 1.14。有新版 SHALL 顯示新版號；CLI 提供升級指令時 SHALL 在下面寫出說明、完整指令與複製按鈕，MUST NOT 要滑過或按下才看得到；未提供時只顯示新版號。剪貼簿寫入失敗時，按鈕 MUST NOT 顯示已複製。系統 MUST NOT 代使用者執行升級指令。

#### Scenario: 有新版且附指令

- **WHEN** 檢查回報有新版 1.15.0，並提供升級指令
- **THEN** 該項顯示 `1.15.0 available`，下面是 `To upgrade openspec, run this in your terminal:`、升級指令與複製按鈕；按下按鈕後剪貼簿的內容為該升級指令，按鈕短暫顯示已複製；App 不執行該指令

#### Scenario: 看完整的升級指令

- **WHEN** 檢查回報有新版，並提供很長的升級指令
- **THEN** 不用滑過或按下就看得到完整的指令，放不下時換行，沒有被截斷

#### Scenario: 剪貼簿寫入失敗

- **WHEN** 使用者按下升級指令旁的複製按鈕，但系統拒絕寫入剪貼簿
- **THEN** 按鈕維持原樣，不顯示已複製，也不另外提示失敗

#### Scenario: 有新版但無指令

- **WHEN** 檢查回報有新版 1.15.0，但沒有提供升級指令
- **THEN** 該項只顯示 `1.15.0 available`，沒有指令與複製按鈕

#### Scenario: 已是最新版

- **WHEN** 檢查回報目前版本已是最新
- **THEN** 該項顯示 `Up to date`

#### Scenario: 無法檢查

- **WHEN** 檢查因離線、registry 被停用、逾時或輸出無法解析而沒有結果
- **THEN** 該項顯示 `Can't check for updates right now`，Settings 其他功能照常

#### Scenario: 版本低於 1.14

- **WHEN** 目前生效的 openspec 為 1.13.2
- **THEN** 該項說明 Archived 頁與檢查更新需要 openspec 1.14 以上，不顯示升級指令

#### Scenario: 手動路徑尚未驗證

- **WHEN** 使用者按 `Change` 輸入新路徑但還沒驗證套用
- **THEN** 按 `Cancel` 回去後，該項仍顯示目前生效執行檔的檢查結果，不因尚未驗證的路徑而改變

### Requirement: 各專案流程檔版本一覽

Settings 的 `Projects` SHALL 呈現各專案的流程檔，並 SHALL 說明流程檔是什麼、什麼時候要更新。每次開啟 Settings 時 SHALL 讀取 App 專案清單中每個專案的流程檔版本，並 SHALL 與目前生效的 openspec 執行檔版本比較。此區 SHALL 先在 `Current project` 單獨呈現目前專案那一列；其餘專案 SHALL 收在 `Other projects` 之下的一行，該行顯示其餘專案的數量與其中落後的數量，預設收起，使用者點開才列出各列；每次開啟 Settings 時 SHALL 重新收起。目前專案不在專案清單中、或沒有目前專案時，`Current project` SHALL 以一句說明取代該列，「Other projects」列出清單中的全部專案。每列 SHALL 呈現五種狀態之一：落後、已是最新、比 CLI 新、未設定、資料夾不存在。狀態 SHALL 以有顏色的文字寫在專案名稱下面，版本號寫在右邊，沒有版本號時 SHALL 不顯示任何東西。目前沒有可用的執行檔時，此區 SHALL 只列專案與版本，MUST NOT 呈現比較結果、落後的數量與 Update 按鈕。此區 MUST NOT 呈現 git 分支或未提交改動等資訊。UI 文案 SHALL 一律使用英文。

#### Scenario: 列出各專案版本

- **WHEN** 專案清單有 6 個專案，CLI 為 1.14.1，各專案流程檔為 1.13.1、1.13.1、1.2.0、1.8.0、1.14.1 與未設定，目前專案為其中流程檔 1.13.1 的 specrun-app
- **THEN** `Current project` 為 specrun-app 一列、標示落後；`Other projects` 為一行 `5 projects`，下面寫 `3 behind CLI`，預設收起；點開後列出 5 列：3 列落後、1 列已是最新、1 列未設定

#### Scenario: 每次開啟預設收起

- **WHEN** 使用者點開「Other projects」後關閉 Settings，再次開啟
- **THEN** 「Other projects」為收起狀態

#### Scenario: 目前專案不在清單

- **WHEN** 沒有目前專案，或目前專案是暫時加入、不在專案清單中
- **THEN** `Current project` 以一句說明取代目前專案那一列，「Other projects」列出清單中的全部專案

#### Scenario: Other projects 的落後數只算其餘專案

- **WHEN** 目前專案與其餘專案中都有落後的
- **THEN** 「Other projects」那一行的落後數只計算其餘專案，不含目前專案；都沒有落後時寫 `None behind CLI`

#### Scenario: 沒有其餘專案

- **WHEN** 專案清單中只有目前專案一個
- **THEN** 不顯示 `Other projects` 標題與那一行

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

- **WHEN** 使用者在 `openspec` 改用其他執行檔或切回自動偵測
- **THEN** 此區重新讀取並以新的 CLI 版本比較

#### Scenario: 讀取中、讀取失敗與沒有專案

- **WHEN** 此區尚未讀完、整份讀取失敗，或專案清單沒有任何專案
- **THEN** 此區分別就地顯示讀取中、`Can't read project workflow files` 加錯誤色的圖示與原因、`No projects added yet`

#### Scenario: 專案名稱

- **WHEN** 此區列出一個專案
- **THEN** 專案名稱取路徑最後一段，滑鼠停在名稱上可看到完整路徑；沒有版本時右邊不顯示任何東西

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

Settings 的 `Projects` 中，流程檔沒有版本號的專案（openspec 2.0 起），SHALL 不顯示版本，狀態 SHALL 取自 openspec-gateway「流程檔沒有版本號時向 CLI 詢問」的回報：落後或已是最新。落後時 SHALL 照常有 Update 按鈕。通道回報無比較結果時，該列 SHALL 只顯示專案名稱，MUST NOT 呈現狀態與 Update 按鈕。

#### Scenario: 已是最新與落後

- **WHEN** CLI 為 2.1.1，某專案的流程檔沒有版本號，通道回報它已是最新；另一個同樣沒有版本號的專案，通道回報落後
- **THEN** 兩列都不顯示版本；前者標示已是最新、沒有 Update 按鈕，後者標示落後、有 Update 按鈕

#### Scenario: 判斷不出狀態

- **WHEN** 某專案的流程檔沒有版本號，而目前的 CLI 答不出它是否落後
- **THEN** 該列只顯示專案名稱，不顯示狀態，也不顯示 Update 按鈕

#### Scenario: 更新後流程檔沒有版本號

- **WHEN** 使用者按下某個 1.14.1 專案的 Update，CLI 為 2.1.1，更新後的流程檔不再寫版本號
- **THEN** 更新完成後該列改為已是最新、不顯示版本，按鈕消失

### Requirement: Specrun 區塊

Settings 的 `About` SHALL 在最上方呈現 `Specrun` 區塊：名稱下面寫更新狀態（見 app-update），右邊寫執行中的 App 版本與按鈕；更新失敗時原因 SHALL 接在下面，`Download manually` 與 `Retry` SHALL 在右邊。App 版本 SHALL 與該次發佈產物對外標示的版本相同。更新狀態 SHALL 就地呈現，MUST NOT 以自動消失的 toast 呈現，且 SHALL 與側欄更新卡片同步。不檢查新版的執行形態 SHALL 只列版本。版本還沒取得時 SHALL 以 `—` 代替。下載中 SHALL 寫成 `Downloading 0.8.0…`，後面接已下載的大小，知道總大小時再加百分比；大小以 MB 表示到小數一位，1 MB 為 1,000,000 bytes。

#### Scenario: 版本與下載到的產物一致

- **WHEN** 使用者下載某個版本的發佈產物、安裝後開啟 Settings
- **THEN** `Specrun` 區塊的 App 版本與該產物對外標示的版本相同

#### Scenario: 檢查中與已是最新版

- **WHEN** 使用者開啟 Settings，目前已是最新版
- **THEN** 區塊先顯示 `Checking for updates…`，取得結果後顯示 `Up to date`

#### Scenario: 有新版

- **WHEN** 查到新版 0.8.0
- **THEN** 區塊顯示 `0.8.0 available`、`What's new` 與 `Update`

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
- **THEN** 區塊顯示 `Can't check for updates right now`，Settings 其他功能照常

#### Scenario: 瀏覽器形態

- **WHEN** 使用者在瀏覽器中開啟 Settings
- **THEN** 區塊只列 App 版本，沒有更新狀態與按鈕

### Requirement: 看這版改了什麼與手動下載

有新版時 `What's new` SHALL 以系統預設瀏覽器開啟該版本的發佈頁面。更新失敗時區塊 SHALL 顯示原因、`Retry` 與 `Download manually`，後者 SHALL 開啟最新版的發佈頁面；目前仍是哪一版看右邊的 App 版本，MUST NOT 另外寫一句。失敗原因 SHALL 直接呈現更新過程回報的原始訊息。頁面打不開時 SHALL 以非阻斷提示告知。

#### Scenario: 查看這版改了什麼

- **WHEN** 區塊顯示 0.8.0 可用，使用者按下 `What's new`
- **THEN** 瀏覽器開啟 0.8.0 的發佈頁面，App 不開始下載

#### Scenario: 更新失敗後手動下載

- **WHEN** 由 0.7.1 更新失敗，使用者開啟 Settings 並按下 `Download manually`
- **THEN** 區塊寫出失敗原因，右邊的 App 版本仍是 0.7.1，瀏覽器開啟最新版的發佈頁面

### Requirement: Settings 的分類

Settings SHALL 在左邊由上到下列出 `openspec`、`Projects`、`AI tools` 與 `About` 四個分類，各有圖示與名稱，右邊一次只顯示一類的內容，最上面寫出分類的名稱；改 openspec 路徑時寫 `Location`，左邊仍選著 `openspec`。`openspec` SHALL 呈現版本與新版檢查、路徑設定、能不能用。`Projects` SHALL 呈現各專案流程檔的版本與更新。`AI tools` SHALL 呈現 App 可以使用的 AI 工具與登入狀態。`About` SHALL 依序呈現 Specrun 的版本與更新、唯讀診斷資訊。

#### Scenario: 第一眼的內容

- **WHEN** openspec 2.2.0 可用且有新版 2.4.2，使用者從側欄打開 Settings
- **THEN** 左邊四個分類，`openspec` 是選中的樣子；右邊由上到下為 `Version`（`2.4.2 available`、`2.2.0`、升級指令與複製按鈕）、`Location`（路徑、`Change`）、`Status`（`Working`）；看不到流程檔、Live refresh 與設定檔位置

#### Scenario: Projects 的內容

- **WHEN** 流程檔已是最新的 `project-1` 為目前專案，另有 7 個專案其中 3 個落後，使用者換到 `Projects`
- **THEN** 畫面由上到下為流程檔的說明、`Current project` 與 `project-1`、`Other projects` 與 `7 projects`、`3 behind CLI`

#### Scenario: AI tools 的內容

- **WHEN** 使用者換到 `AI tools`
- **THEN** 畫面有 `Claude` 與 `OpenAI` 各自的狀態，以及 `Check again`；沒有版本更新、流程檔與 openspec 的路徑設定

#### Scenario: About 的內容

- **WHEN** 使用者換到 `About`
- **THEN** 畫面有 Specrun 的版本與更新狀態，以及 Live refresh、目前專案路徑、設定檔位置；沒有 openspec 的版本與流程檔

### Requirement: 打開 Settings 時停在 openspec

使用者從任何入口打開 Settings 時 SHALL 停在 `openspec`，MUST NOT 沿用上次停留的分類。打開之後，系統 MUST NOT 自行切換分類。

#### Scenario: 不記住上次的分類

- **WHEN** 使用者換到 `About` 後關閉 Settings，再從側欄打開
- **THEN** 停在 `openspec`

#### Scenario: 已知 openspec 跑不動

- **WHEN** Changes 頁正顯示 openspec 無法執行的提示，使用者從側欄打開 Settings
- **THEN** 停在 `openspec`，看得到失敗原因與路徑設定

#### Scenario: 打開之後才發現跑不動

- **WHEN** 使用者打開 Settings 並換到 `Projects`，隨後取得的結果為 openspec 無法執行
- **THEN** 畫面仍停在 `Projects`，左邊的 `openspec` 出現警示圖示

### Requirement: 切換 Settings 的分類

分類 SHALL 可以用滑鼠點選，也可以用上下方向鍵切換；已在最上或最下的分類時再往外按 SHALL 停在原處，左右方向鍵 MUST NOT 切換。目前的分類 SHALL 有底色且文字最亮。切換分類時 Settings 視窗的大小與左邊清單的位置 SHALL 不變，內容放不下時只有右邊的內容捲動，並從頂端開始顯示。切換分類 MUST NOT 清掉還沒套用的路徑，也 MUST NOT 中斷進行中的檢查、偵測、更新或登入。

#### Scenario: 視窗不跳動

- **WHEN** 使用者在四個分類之間來回切換，各頁內容的高度不同
- **THEN** 視窗大小與四個分類的位置都不變

#### Scenario: 用鍵盤切換

- **WHEN** 焦點在 `openspec` 分類上，使用者按下方向鍵
- **THEN** 換到 `Projects`，焦點在 `Projects` 分類上

#### Scenario: 已在最邊緣的分類

- **WHEN** 焦點在 `About` 分類上，使用者按下方向鍵
- **THEN** 仍停在 `About`，不會繞回 `openspec`

#### Scenario: 還沒套用的路徑

- **WHEN** 使用者按 `Change` 輸入一段路徑但還沒套用，換到 `Projects` 再換回來
- **THEN** 仍停在改路徑的那一頁，輸入的路徑仍在

#### Scenario: 更新流程檔途中切換

- **WHEN** 使用者按下某專案的 Update，更新途中換到 `openspec` 再換回來
- **THEN** 該列仍顯示更新中，或已完成的結果

#### Scenario: 焦點留在 Settings 內

- **WHEN** 使用者在任一分類連續按 Tab
- **THEN** 焦點一直留在 Settings 內，不會移到背後的畫面

### Requirement: 分類的警示圖示

目前生效的 openspec 無法執行時，左邊的 `openspec` SHALL 顯示錯誤色的警示圖示；有目前專案但即時刷新沒接上時，左邊的 `About` SHALL 顯示。輔助工具 SHALL 讀得出這一類需要處理。結果尚未取得時 MUST NOT 顯示。使用者輸入的路徑驗證失敗，但原本生效的 openspec 仍可用時，MUST NOT 顯示。

#### Scenario: 即時刷新沒接上

- **WHEN** 有目前專案，openspec 可用，但即時刷新沒接上
- **THEN** 只有 `About` 有警示圖示；換過去後 Live refresh 那一項寫著 `Not connected` 並附警示圖示

#### Scenario: 沒有目前專案

- **WHEN** 沒有選定專案，openspec 可用
- **THEN** 四個分類都沒有警示圖示

#### Scenario: 修好之後消失

- **WHEN** 因 openspec 無法執行而有警示圖示，使用者套用一個可用的路徑
- **THEN** 警示圖示消失，畫面仍停在 `openspec`

#### Scenario: 輸入的路徑驗證失敗

- **WHEN** openspec 可用，使用者手動輸入一個無法執行的路徑並驗證
- **THEN** 輸入欄下面就地顯示失敗原因，`openspec` 沒有警示圖示

### Requirement: openspec 跑不動時的呈現

目前生效的 openspec 無法執行時，`openspec` 的 `Status` SHALL 移到最上面，顯示 `Not working` 與完整的失敗原因，接著是 `Location`、`Version`。版本 SHALL 顯示 `—`。手動指定的路徑失效時，`Location` SHALL 仍寫 `Set by you` 與那個路徑。

#### Scenario: 找不到 openspec

- **WHEN** 自動偵測找不到 openspec，使用者打開 Settings
- **THEN** 由上到下為 `Status`（`Not working` 與原因）、`Location`（`Not found`、`Detect again`、`Change`）、`Version`（`—`）

#### Scenario: 指定的路徑失效

- **WHEN** 先前手動指定的執行檔已被移除，使用者打開 Settings
- **THEN** `Status` 寫出原因，`Location` 寫 `Set by you`、那個路徑與 `Change`

#### Scenario: 修好

- **WHEN** 使用者按 `Detect again` 而且找到可用的執行檔
- **THEN** 順序恢復成 `Version`、`Location`、`Status`，`Status` 為 `Working`

### Requirement: Settings 每一項的排法

Settings 的每一項 SHALL 把名稱與說明放在左邊，目前的值與按鈕放在右邊。名稱 SHALL 比說明亮。相關的幾項 SHALL 放在同一塊比背景亮的底色上，彼此以細線隔開。名稱下面 SHALL 只寫狀態或說明；失敗的原因、下一步的提示與終端機指令 SHALL 接在下面，並跟狀態隔開一段。同一件事 MUST NOT 重複寫。除了終端機指令，字體 SHALL 都相同。`openspec` 的 `Status` 把狀態寫在右邊，原因 SHALL 寫在名稱下面。

#### Scenario: 掃過一頁

- **WHEN** 使用者在 `About` 沿著右邊往下看
- **THEN** 依序看到 Specrun 的版本、Live refresh 有沒有接上、目前專案與設定檔的路徑

#### Scenario: 某一項失敗

- **WHEN** 更新一個落後的專案失敗
- **THEN** 名稱下面仍寫 `Behind CLI`，右邊是版本與 `Update`；隔開一段後寫錯誤色圖示、`Update failed.` 與原因

#### Scenario: 右邊的值很長

- **WHEN** 目前專案的資料夾名稱很長，右邊放不下
- **THEN** 左邊的 `Current project` 完整看得到，右邊的路徑換行；名稱下面有說明時，說明可以換行

### Requirement: Settings 裡路徑的寫法

Settings 顯示的執行檔、目前專案與設定檔路徑，位於使用者的個人資料夾時 SHALL 以 `~` 代替那一段。放不下時 SHALL 省略中間，保留開頭與最後的檔名或資料夾名稱，MUST NOT 省略最後面。沒有中間可以省略，或省略後仍放不下時，SHALL 換行，MUST NOT 截掉。滑鼠停在上面時 SHALL 顯示完整路徑，輔助工具 SHALL 讀得到完整路徑。輸入欄裡的路徑 MUST NOT 縮短。

#### Scenario: 放得下

- **WHEN** 目前專案為 `/Users/demo/Desktop/project-1`，個人資料夾為 `/Users/demo`
- **THEN** 顯示 `~/Desktop/project-1`

#### Scenario: 放不下

- **WHEN** 設定檔為 `/Users/demo/Library/Application Support/specrun-app/config.json`
- **THEN** 顯示的文字以 `~/Library/` 開頭、`config.json` 結尾，中間為 `…`；滑鼠停在上面看得到完整路徑

#### Scenario: 不在個人資料夾

- **WHEN** 執行檔為 `/opt/homebrew/bin/openspec`
- **THEN** 照原樣顯示

#### Scenario: 沒有中間可以省略

- **WHEN** 目前專案為 `/Users/demo/Desktop/` 底下一個名稱很長的資料夾
- **THEN** 顯示 `~/Desktop/` 與完整的資料夾名稱，放不下時換行

### Requirement: 視窗很窄時的 Settings

視窗窄到放不下左邊的名稱時，左邊 SHALL 只留圖示，滑鼠停在圖示上 SHALL 顯示名稱，輔助工具 SHALL 照常讀得到名稱與警示。右邊的按鈕 MUST NOT 超出視窗。

#### Scenario: 640px 寬的視窗

- **WHEN** 視窗寬 640px，openspec 無法執行，使用者打開 Settings
- **THEN** 左邊只有四個圖示，`openspec` 的圖示旁有警示圖示；右邊的內容完整看得到，沒有左右捲動
