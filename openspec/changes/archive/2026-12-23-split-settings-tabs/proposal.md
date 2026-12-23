# Proposal

## Why

Settings 一打開就有 13 行左右的內容，「一切正常」和「需要處理」寫得一樣重。真正要處理的事（openspec 有新版、其他專案的流程檔落後）混在路徑、偵測模式與環境資訊之間，不容易看到，升級指令還會被截斷。這些次要資訊平常用不到，卻每次都佔住第一眼。

## What Changes

- **Settings 分成兩個分頁**：`Updates` 放 specrun 版本、openspec 版本與各專案流程檔；`Connection` 放 openspec 路徑設定、Live refresh、目前專案路徑與設定檔位置。
- **平常打開先看到 `Updates`**，不記住上次停在哪一頁。openspec 跑不動時改停在 `Connection`。
- **specrun 與 openspec 各佔一行**：名稱、版本、狀態與按鈕寫在同一行，例如 `openspec 2.2.0`、`2.4.2 available`、`Copy command`。
- **升級指令改成一顆 `Copy command` 按鈕**：滑鼠停留或鍵盤移到按鈕上時顯示完整指令，不再是被截斷的一行。
- **openspec 跑不動時**，`Updates` 的 openspec 那一行顯示 `Not working` 與 `Fix connection`，按下換到 `Connection`。
- **`Connection` 分頁按鈕上的警示圖示**：openspec 跑不動，或有目前專案但 Live refresh 沒接上時出現。
- **Archived 頁說明 openspec 版本太舊時，`Open settings` 停在 `Updates`**，那裡寫著需要的版本。
- **流程檔沒有版本號時不再顯示 `-`**，流程檔區的灰色說明文字刪除。

不在這次範圍：

- 檢查更新、偵測路徑、更新流程檔的做法
- 側欄的更新列
- 在 App 內執行 openspec 的升級指令
- 新增其他設定項

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `app-settings`：新增兩個分頁、打開時停在哪一頁、切換分頁、`Connection` 的警示圖示，以及 openspec 跑不動時 `Updates` 的呈現；修改開啟入口、CLI 路徑模式、診斷資訊、更新檢查結果、流程檔一覽、沒有版本號的流程檔與 `specrun` 區塊的呈現。

## Impact

- `src/components/SettingsModal.vue`：拆成分頁列與兩頁內容
- `src/components/SettingsAppUpdate.vue`、`src/components/WorkflowFileRow.vue`：改成單行、不顯示 `-`
- `src/components/ChangeList.vue`、`SpecsView.vue`、`ArchivedView.vue`：`Open settings` 指定要停在哪一頁
- `src/stores/settings.ts`：記錄目前的分頁，以及要不要顯示警示圖示
- 不影響資料讀寫、gateway、Tauri 設定與設定檔格式，也不新增套件
