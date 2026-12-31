# Spec Delta

## MODIFIED Requirements

### Requirement: Specrun 區塊

Settings 的 `Updates` SHALL 在最上方呈現 `Specrun` 區塊，以一行寫出名稱、執行中的 App 版本與更新狀態（見 app-update）；更新失敗時的原因與按鈕 SHALL 接在這一行下面。App 版本 SHALL 與該次發佈產物對外標示的版本相同。更新狀態 SHALL 就地呈現，MUST NOT 以自動消失的 toast 呈現，且 SHALL 與側欄更新卡片同步。不檢查新版的執行形態 SHALL 只列版本。版本 SHALL 接在名稱後面，寫成 `Specrun 0.7.1`，還沒取得時以 `—` 代替版本號。下載中 SHALL 寫成 `Downloading 0.8.0…`，後面接已下載的大小，知道總大小時再加百分比；大小以 MB 表示到小數一位，1 MB 為 1,000,000 bytes。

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
