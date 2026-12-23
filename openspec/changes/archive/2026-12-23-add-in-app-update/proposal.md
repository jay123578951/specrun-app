# Proposal

## Why

specrun 現在不會告訴使用者有新版。使用者要自己去 GitHub Releases 看，下載 dmg、覆蓋舊的 App，再到終端機執行一次 `xattr`。開始有其他人使用之後，每發一版，每個人都要重做一次這五個步驟，多數人會停在舊版。

`ROADMAP.md` 先前判斷「沒有 Apple 簽章就不能做自動更新」，理由是下載的新版會被系統擋掉。這次查到的情況不同：macOS 擋的是帶有下載標記的未簽章 App，標記由瀏覽器加上，App 自己下載的檔案不會有。因此不付費簽章也能做，但要先實測（見 design.md）。

## What Changes

- App 會自己查新版：打開 App 時、打開 Settings 時，以及開著時每 6 小時
- 有新版時，側欄 Settings 上方出現一行 `Update to x.x.x`。沒有新版時不顯示這一行
- 使用者按下後，App 下載新版、確認是我們發的、換掉舊版。進度顯示在同一行
- 換好之後顯示 `Restart to update`，由使用者決定何時重新開啟。沒按就關掉 App 的話，下次打開也是新版
- Settings 最上面新增 `specrun` 區塊，放目前版本、更新狀態與 `What's new`。更新失敗時可以重試，或改到下載頁手動下載
- Settings 的 Environment 區不再列 App version，移到 `specrun` 區塊
- 新增一行發版指令：打包、產生更新用的檔案、上傳到 GitHub Releases
- README 的更新說明改寫

不在這次範圍：

- 不買 Apple 簽章。第一次安裝仍要執行一次 `xattr`
- 不做自動下載，也不做自動重新開啟
- 不出 Intel 版與 Windows 版
- 0.7.1 以前的版本沒有這個功能，這些使用者要最後一次手動更新

## Capabilities

### New Capabilities

- `app-update`：App 怎麼得知自己有新版、怎麼下載與換掉舊版、側欄怎麼呈現，以及發佈的新版要符合什麼條件

### Modified Capabilities

- `app-settings`：新增「specrun 區塊」；「唯讀診斷資訊」不再包含 App 版本，情境「診斷區的版本與下載到的產物一致」保留名稱、內容改寫；「開啟 Settings 時檢查 openspec 新版」寫明不在 Settings 以外提示的是 openspec 的新版，不含 specrun 自己的

`desktop-shell` 的「打包產物的身分」已檢查過，不需要改：版本只有一個來源、App 內與發佈產物的版本相同，這兩條仍然成立。

## Impact

- `src-tauri/`：新增 `tauri-plugin-updater`，`tauri` 由 2.11 升到 2.13 以上（該套件最低要求 2.12，實測通過的組合是 2.13.1），`rust-version` 隨之提高；`tauri.conf.json` 加上公開金鑰與查詢網址；`capabilities/default.json` 加上更新權限；`lib.rs` 新增重新開啟的指令
- `src/api/`：`OpenSpecGateway` 新增查新版、安裝新版、重新開啟三個方法，兩種執行形態各自實作
- `src/stores/`：新增管理更新狀態的 store
- `src/components/`：`AppSidebar.vue`、`SettingsModal.vue`，以及新增側欄更新列與 Settings 區塊兩個元件
- `scripts/release.ts` 與 `package.json` 的 `release` 指令
- `README.md`、`ROADMAP.md`（後者不在 git 內）
- 發版的電腦上：`~/.tauri/specrun.key` 與鑰匙圈裡的密碼，都不進 git
