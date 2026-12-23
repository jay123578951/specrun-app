# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
