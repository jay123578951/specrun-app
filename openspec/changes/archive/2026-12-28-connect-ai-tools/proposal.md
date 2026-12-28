# Proposal

## Why

下一筆 `Commit` 會請 AI 寫 commit message，但原本只考慮電腦上已經登入 Claude Code 的人。沒登入的人不知道要先登入，想改用 Codex 的人也沒有地方可以換。這筆先讓使用者能在 App 裡登入，並選擇要用哪一家。

## What Changes

**Settings 多一頁 `AI tools`**

```
+-- Settings ----------------------------------------+
|  Updates    Connection    AI tools                 |
|                                                    |
|  (o) Claude Code    Logged in                      |
|  ( ) Codex          Not logged in      [ Log in ]  |
|                                                    |
|  [ Check again ]                                   |
+----------------------------------------------------+
```

- 列出 Claude Code 與 Codex，各自寫出有沒有安裝、有沒有登入。
- 左邊的圓點是 App 目前使用的那一家，點另一家就換過去。重開 App 後仍然記得，所有專案共用。
- 只有一家登入時直接使用那一家，不用選。兩家都登入又沒選過時，圓點都是空的，等使用者選。
- 選定的那家登入過期時，App 不會自己改用另一家。

**從 App 登入**

- 按 `Log in`，瀏覽器會打開官方的登入頁。登入完成後這一列變成 `Logged in`，App 也改用這一家。
- 等待時按鈕變成 `Waiting for browser…`，旁邊有 `Cancel`。最多等 10 分鐘。關掉 Settings 不會中斷。
- 登入失敗時寫出原因，並附上可以複製到終端機執行的登入指令。
- 還沒安裝時，顯示官方的安裝指令與複製按鈕。

**跟終端機一致**

- 在終端機用 API key 或 Amazon Bedrock 使用 Claude Code 的人，App 裡也顯示 `Logged in`，不用另外登入。
- App 不保管帳號、密碼或 API key。

**不在這次範圍**

- 用到 AI 時跳出的登入提示。目前還沒有功能會用到，跟 `Commit` 一起做，沿用這次的工具清單。
- 寫 commit message。
- Claude Code 與 Codex 以外的工具。
- 登出。App 和終端機共用同一個登入，在 App 登出會連終端機一起登出。
- 選擇模型。之後使用 AI 時，跟著使用者在那個工具裡的設定。
- 手動填寫工具的位置。
- App 代為安裝工具。

## Capabilities

### New Capabilities

- `ai-tools`：App 使用的 AI 工具。包含檢查安裝與登入的狀態、從 App 登入，以及選擇使用哪一家

### Modified Capabilities

- `app-settings`：Settings 從兩個分頁變成三個
- `desktop-shell`：執行中的外部指令可以取消。現在只能等它結束或逾時

## Impact

- 新增 `src/api/ai-tools.ts`、`src/api/desktop/ai-tools.ts`、`server/utils/ai-tools.ts` 與對應的 API、`src/stores/ai-tools.ts`、工具清單與 `AI tools` 分頁的元件
- `src/api/app-config.ts`：設定檔多一個欄位，記住選了哪一家。舊的設定檔不用轉換
- `src/api/types.ts`、`web-gateway.ts`、`desktop-gateway.ts`：多出檢查、選擇、登入、取消登入四個動作
- `src/components/SettingsModal.vue`、`src/stores/settings.ts`：多一個分頁
- `src-tauri/src/lib.rs`：外部指令可以取消
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 網頁版與桌面版都支援
- 不新增套件，不讀寫使用者的專案。App 自己不連線，只有按下 `Log in` 後，官方工具會連到它的服務
- openspec 與 git 的執行方式不變
