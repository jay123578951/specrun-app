# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: 複製給 Claude`
- TO: `### Requirement: 複製錯誤內容`

## MODIFIED Requirements

### Requirement: 複製錯誤內容

完整原因的彈窗 SHALL 有 `Copy`，按下 SHALL 複製一段英文文字，內容包含目前專案的路徑、提示的文字、完整的錯誤原因，以及先說明原因與修法、等使用者確認再動手的要求。按鈕與複製的文字 MUST NOT 指定要貼給哪一個工具。複製成功 SHALL 在按鈕上顯示打勾與 `Copied`，MUST NOT 另外跳提示；複製失敗 MUST NOT 顯示成功。系統 MUST NOT 自行把內容傳到任何地方。

#### Scenario: 複製成功

- **WHEN** 使用者在 ds 專案重新整理失敗的彈窗裡按下 `Copy`
- **THEN** 剪貼簿內有 ds 的路徑、`Refresh failed.`、完整原因，以及先說明再等確認的要求；按鈕顯示 `Copied`，2.5 秒後恢復

#### Scenario: 剪貼簿不能用

- **WHEN** 系統拒絕寫入剪貼簿
- **THEN** 按鈕不顯示 `Copied`

#### Scenario: 沒有目前專案

- **WHEN** App 打開時專案清單讀取失敗，使用者在該則提示的彈窗裡按下 `Copy`
- **THEN** 複製的文字沒有專案路徑那一行，其餘內容照常
