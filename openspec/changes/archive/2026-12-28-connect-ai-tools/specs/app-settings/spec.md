# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Settings 的兩個分頁`
- TO: `### Requirement: Settings 的分頁`

## MODIFIED Requirements

### Requirement: Settings 的分頁

Settings SHALL 依序分成 `Updates`、`Connection` 與 `AI tools` 三個分頁，一次只顯示一頁的內容。`Updates` SHALL 依序呈現 specrun、openspec 與各專案流程檔的版本和更新狀態。`Connection` SHALL 依序呈現 openspec 的路徑設定與驗證結果、唯讀診斷資訊。`AI tools` SHALL 呈現 App 可以使用的 AI 工具與登入狀態。`Updates` MUST NOT 呈現執行檔路徑、偵測模式與診斷資訊。

#### Scenario: 第一眼的內容

- **WHEN** openspec 2.2.0 可用且有新版 2.4.2，流程檔已是最新的 ds 為目前專案，另有 7 個專案其中 3 個落後，使用者從側欄打開 Settings
- **THEN** 畫面由上到下為 `specrun` 一行、`openspec` 一行、`Project workflow files` 標題、`ds` 一行、`Other projects (7) · 3 behind`；看不到執行檔路徑、Auto-detect、Live refresh 與設定檔位置

#### Scenario: Connection 的內容

- **WHEN** 使用者換到 `Connection`
- **THEN** 畫面有 openspec 的偵測模式、路徑、驗證結果，以及 Live refresh、目前專案路徑、設定檔位置；沒有版本更新與流程檔

#### Scenario: AI tools 的內容

- **WHEN** 使用者換到 `AI tools`
- **THEN** 畫面有 Claude Code 與 Codex 各自的狀態，以及 `Check again`；沒有版本更新、流程檔與 openspec 的路徑設定

### Requirement: 切換 Settings 的分頁

分頁 SHALL 沿用詳情分頁的外觀與鍵盤操作：兩端半圓的按鈕，目前的那一個最亮，左右方向鍵可以切換，已在最左或最右的分頁時再往外按 SHALL 停在原處。切換分頁時 Settings 視窗的大小與分頁按鈕的位置 SHALL 不變，內容放不下時只有內容區捲動，並從頂端開始顯示。切換分頁 MUST NOT 清掉還沒套用的路徑，也 MUST NOT 中斷進行中的檢查、偵測或更新。

#### Scenario: 視窗不跳動

- **WHEN** 使用者在三個分頁之間來回切換，各頁內容的高度不同
- **THEN** 視窗大小與三個分頁按鈕的位置都不變

#### Scenario: 用鍵盤切換

- **WHEN** 焦點在 `Updates` 分頁按鈕上，使用者按右方向鍵
- **THEN** 換到 `Connection`，焦點在 `Connection` 分頁按鈕上

#### Scenario: 已在最邊緣的分頁

- **WHEN** 焦點在 `AI tools` 分頁按鈕上，使用者按右方向鍵
- **THEN** 仍停在 `AI tools`，不會繞回 `Updates`

#### Scenario: 還沒套用的路徑

- **WHEN** 使用者在 `Connection` 手動輸入一段路徑但還沒套用，換到 `Updates` 再換回來
- **THEN** 輸入的路徑仍在

#### Scenario: 更新流程檔途中切換

- **WHEN** 使用者按下某專案的 Update，更新途中換到 `Connection` 再換回來
- **THEN** 該列仍顯示更新中，或已完成的結果

#### Scenario: 焦點留在 Settings 內

- **WHEN** 使用者在任一分頁連續按 Tab
- **THEN** 焦點一直留在 Settings 內，不會移到背後的畫面
