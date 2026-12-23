# Spec Delta

## MODIFIED Requirements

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
