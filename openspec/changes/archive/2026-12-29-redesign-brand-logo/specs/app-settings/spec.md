# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: specrun 區塊`
- TO: `### Requirement: Specrun 區塊`

## MODIFIED Requirements

### Requirement: Specrun 區塊

Settings 的 `Updates` SHALL 在最上方呈現 `Specrun` 區塊，以一行寫出名稱、執行中的 App 版本與更新狀態（見 app-update）；更新失敗時的原因與按鈕 SHALL 接在這一行下面。App 版本 SHALL 與該次發佈產物對外標示的版本相同。更新狀態 SHALL 就地呈現，MUST NOT 以自動消失的 toast 呈現，且 SHALL 與側欄更新列同步。不檢查新版的執行形態 SHALL 只列版本。版本 SHALL 接在名稱後面，寫成 `Specrun 0.7.1`，還沒取得時以 `—` 代替版本號。下載中 SHALL 寫成 `Downloading 0.8.0…`，後面接已下載的大小，知道總大小時再加百分比；大小以 MB 表示到小數一位，1 MB 為 1,000,000 bytes。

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
- **THEN** 區塊顯示 `Can't check for updates right now.`，Settings 其他功能照常

#### Scenario: 瀏覽器形態

- **WHEN** 使用者在瀏覽器中開啟 Settings
- **THEN** 區塊只列 App 版本，沒有更新狀態與按鈕

### Requirement: Settings 的分頁

Settings SHALL 依序分成 `Updates`、`Connection` 與 `AI tools` 三個分頁，一次只顯示一頁的內容。`Updates` SHALL 依序呈現 Specrun、openspec 與各專案流程檔的版本和更新狀態。`Connection` SHALL 依序呈現 openspec 的路徑設定與驗證結果、唯讀診斷資訊。`AI tools` SHALL 呈現 App 可以使用的 AI 工具與登入狀態。`Updates` MUST NOT 呈現執行檔路徑、偵測模式與診斷資訊。

#### Scenario: 第一眼的內容

- **WHEN** openspec 2.2.0 可用且有新版 2.4.2，流程檔已是最新的 ds 為目前專案，另有 7 個專案其中 3 個落後，使用者從側欄打開 Settings
- **THEN** 畫面由上到下為 `Specrun` 一行、`openspec` 一行、`Project workflow files` 標題、`ds` 一行、`Other projects (7) · 3 behind`；看不到執行檔路徑、Auto-detect、Live refresh 與設定檔位置

#### Scenario: Connection 的內容

- **WHEN** 使用者換到 `Connection`
- **THEN** 畫面有 openspec 的偵測模式、路徑、驗證結果，以及 Live refresh、目前專案路徑、設定檔位置；沒有版本更新與流程檔

#### Scenario: AI tools 的內容

- **WHEN** 使用者換到 `AI tools`
- **THEN** 畫面有 Claude Code 與 Codex 各自的狀態，以及 `Check again`；沒有版本更新、流程檔與 openspec 的路徑設定

### Requirement: 唯讀診斷資訊

Settings 的 `Connection` SHALL 呈現一組唯讀診斷資訊，涵蓋：應用程式設定檔位置、目前專案路徑、檔案變動通知（即時刷新）是否已接上。此區 MUST NOT 提供任何修改這些值的操作——它回答「App 連到什麼」，不是設定項。App 版本 SHALL 呈現於「Specrun 區塊」，MUST NOT 在此區重複列出。

即時刷新一項 SHALL 在任何執行形態都呈現明確的已接上或未接上，MUST NOT 呈現為未知或佔位符——每個形態都問得到自己的監看有沒有建立起來。有目前專案而即時刷新未接上時，該項 SHALL 附上警示圖示。

#### Scenario: 診斷資訊呈現

- **WHEN** 使用者打開 `Connection`
- **THEN** 診斷區列出設定檔位置、目前專案路徑與即時刷新是否已接上，不列 App 版本

#### Scenario: 即時刷新不呈現未知

- **WHEN** 使用者以桌面形態打開 `Connection`，且診斷結果已取得
- **THEN** 即時刷新一項呈現為已接上或未接上，MUST NOT 呈現為佔位符

#### Scenario: 無目前專案

- **WHEN** 目前沒有選定的專案
- **THEN** 診斷區的目前專案項明確標示為無，MUST NOT 顯示空白或誤導的路徑

#### Scenario: 診斷區的版本與下載到的產物一致

- **WHEN** 使用者下載某個版本的發佈產物、安裝後開啟 Settings 查看版本
- **THEN** 版本只出現在 `Specrun` 區塊，與該產物對外標示的版本相同，診斷區不重複列出
