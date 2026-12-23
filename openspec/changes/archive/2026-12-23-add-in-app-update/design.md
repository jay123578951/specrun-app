# Design

## Context

動機見 proposal.md。影響做法的現況：

- 發版目前全手動：在開發者的電腦執行 `pnpm tauri build`，再把 dmg 上傳到公開的 GitHub Releases。沒有 GitHub Actions，也沒有發版腳本
- App 沒有 Apple 簽章，`codesign` 回報 `adhoc, linker-signed`。目前安裝在 `/Applications` 的 0.7.1 沒有下載標記（`com.apple.quarantine`），能正常執行
- `tauri` 鎖在 2.11.5。`tauri-plugin-updater` 2.14.1 需要 `tauri` 2.12 以上與 Rust 1.90 以上，`tauri` 2.13.1 需要 Rust 1.92 以上，本機 Rust 為 1.97.1
- 桌面形態呼叫 Tauri 外掛時一律直接 `invoke`，不裝外掛的 JS 套件（`src/api/desktop/shell.ts` 檔頭）
- 畫面已用可操作的 prototype 比較過三個方案並選定。畫面細節以 specs 為準，prototype 不留存

## Goals / Non-Goals

**Goals:**

- 動工第一步就驗證 macOS 放不放行，不放行時損失最小
- 發版只需一行指令，做錯時不影響已安裝的使用者
- 沒有金鑰的人仍能照常執行 `pnpm tauri build`

**Non-Goals:**

- 不支援多個發佈管道（測試版、正式版）與分批發佈
- 不支援退回舊版。發錯版時以更高的版本號修正
- 不做差異下載，每次都下載完整的 App（約 18 MB）

## Decisions

### D1 不買 Apple 簽章，用 Tauri 官方更新套件

套件自己下載檔案、解開、換掉已安裝的 App。讀過它的 macOS 安裝程式碼（`updater.rs` 的 `install_inner`），沒有加下載標記的步驟；`specrun.app` 的 `Info.plist` 也沒有 `LSFileQuarantineEnabled`，系統不會替它加。這推翻 `ROADMAP.md`「自動更新與簽章綁定」的判斷，要一併改寫該處。

`latest.json` 本身沒有簽名，因此 `tauri.conf.json` 打開 `requireSignedVersion`：簽名裡沒有版本，或和 `latest.json` 宣稱的版本不同時，套件拒絕安裝。

`tauri-plugin-updater` 的版本至少要 2.13.2。這一版起安裝失敗時不會刪掉原本的 App，更早的版本會。

**替代方案：**
- 買 Apple 簽章（每年 99 美元）：可以連首次安裝的 `xattr` 都省掉，但與這次要解決的更新無關，之後仍可再加
- 只提示有新版、開啟下載頁：不需要金鑰與套件，但使用者仍要手動覆蓋與執行 `xattr`，沒有解決問題

### D2 側欄一行，不放 Settings 裡面也不跳視窗

使用者看過 prototype 後選定。只放 Settings 的話，不開 Settings 的人會一直停在舊版。跳視窗會擋住正在看進度的人，而目前每一到三週就發一版。代價是這一行放不下更新內容，要到 Settings 按 `What's new`。

### D3 下載完立刻換掉舊版

使用者按下更新就表示要換，之後不管是按 Restart 還是自己關掉再開，都該是新版。換的時候失敗也能當場告知，不會等到重新開啟時才發現。

**替代方案：** 按下 Restart 才換。下載內容只存在記憶體，使用者直接關掉 App 就要重新下載。1.2 實測不通過時改用這個做法，並先回頭修改 specs。

### D4 在開發者電腦上打包，不用 GitHub Actions

只有一個人發版，現有電腦已能打包。金鑰不必交給 GitHub，出錯時直接在終端機看到。之後有其他人要發版時再搬，使用者不受影響。

### D5 金鑰檔放 `~/.tauri/specrun.key`，密碼放鑰匙圈

專案是公開的，金鑰 MUST NOT 進 git。發版腳本以 `security find-generic-password -s specrun-updater -w` 讀密碼，經環境變數交給 Tauri，不印出、不寫進檔案。公開金鑰寫在 `tauri.conf.json`。

每次手動輸入密碼多出來的保護有限：能用到這台電腦的人就算簽得了名，還要能登入 GitHub 換掉檔案。

**金鑰檔與密碼由使用者自己產生、存入與備份。** 執行實作的 agent MUST NOT 經手密碼。

### D6 產生更新檔的設定只在發版時打開

`bundle.createUpdaterArtifacts` 不寫進 `tauri.conf.json`，由發版腳本以 `--config` 帶入。寫進設定檔的話，沒有金鑰的人執行 `pnpm tauri build` 會失敗。

腳本分三步執行：`tauri build --no-bundle` 只編譯；`tauri bundle --bundles dmg` 打包 dmg；`tauri bundle --bundles app --config` 產生更新檔並簽名，只有這一步拿到密碼。合成一個 `tauri build` 的話，密碼會跟著環境變數傳給 vite 與每個套件的編譯程式；dmg 與更新檔合成一次打包的話，密碼會傳給 dmg 打包工具。

### D7 先建草稿，檔案齊了才公開

App 查詢的網址是 `https://github.com/jay123578951/specrun-app/releases/latest/download/latest.json`，GitHub 會導向最新的公開版本，草稿不算在內。腳本順序：

```
檢查 --> 打包並簽名 --> 產生 latest.json --> 建立草稿並上傳全部檔案
     --> 公開 --> 讀回 latest.json 確認版本號
```

任何一步失敗，使用者查到的仍是前一版。

檢查的項目：`package.json` 與 `Cargo.toml` 版本相同、git 沒有未提交的修改、目前 commit 已推上 `main`、該版本尚未發佈、金鑰與密碼讀得到、`gh` 已登入。

用法為 `pnpm release <更新說明.md>`。更新說明是 Releases 頁面的內文，一定要給。`latest.json` 只列 `darwin-aarch64`，下載網址指向該版本，不用 `latest`。

查詢網址寫死在每一份已安裝的 App 裡。**這個 GitHub 專案改名或搬家前，要先確認舊網址仍會轉址。**

### D8 更新狀態集中在一個 store

新增 `src/stores/app-update.ts`，側欄與 Settings 都讀它，兩邊因此一定同步：

```
             查到新版           按下更新            換好
  (沒有新版) --------> 有新版 ----------> 下載中 --------> 等待重新開啟
                        ^                   |
                        |                   | 任一步失敗
                        |   Retry 重查      v
                        +---------------- 失敗
```

`OpenSpecGateway` 新增三個方法：查新版（有新版／已是最新／無法檢查／此形態不支援）、安裝新版（回報進度）、重新開啟。瀏覽器形態固定回「不支援」；桌面形態在 `import.meta.env.DEV` 時也回「不支援」。

重新開啟用自己的 Rust 指令包 `AppHandle::restart()`，不為了這一行多裝 process 外掛。

### D9 以時鐘時間判斷是否滿 6 小時

記下上次查到結果的時刻，以短間隔的計時器與視窗重新可見時比對。只設一個 6 小時的計時器的話，電腦睡眠期間不會前進。沒查成時改以 30 分鐘計。6 小時沒有精確依據：隔太久，一直開著 App 的人會晚一天才知道；隔太短，幾乎每次都是白查。每次只下載 1～2 KB。

## 刻意留待實測

這兩項不是遺漏，要實際打包兩個版本才測得出來，因此排在 tasks 第一組：

1. **macOS 會不會擋下 App 換掉「應用程式」裡的自己**，或跳出「App 管理」的權限提示
2. **換掉之後，還開著的舊版能不能繼續正常使用**

| 結果 | 接下來 |
|---|---|
| 兩項都通過 | 照本設計繼續 |
| 第 1 項跳出提示，允許後能更新 | 停下來問使用者能不能接受，README 要寫明 |
| 第 1 項完全被擋 | 停下來，回到規格討論 |
| 只有第 2 項不通過 | 改成按 Restart 才換（D3 的替代方案），先改 specs |

### 實測結果（2026-12-23，macOS 15.7.7，Apple Silicon）

**結論：兩項都通過，照本設計繼續。**

測試 App 與正式版同為沒有 Apple 簽章（`adhoc, linker-signed`），用 `tauri` 2.13.1 與 `tauri-plugin-updater` 2.14.1，由 0.0.1 更新到 0.0.2，共做三次。

| 要記錄的項目 | 結果 |
|---|---|
| 換掉「應用程式」裡的自己時，系統有沒有跳提示 | 沒有。系統權限紀錄裡也沒有「App 管理」的詢問 |
| 換掉後還開著的 0.0.1 能不能繼續用 | 能。切換畫面、載入內附檔、啟動外部程式都正常，讀到的仍是 0.0.1 的內容 |
| 按重新開啟後是不是 0.0.2 | 是 |
| 直接關掉再打開是不是 0.0.2 | 是，沒有出現「已損毀」 |
| 更新後有沒有再次詢問資料夾權限 | **有**。每次更新後第一次讀取桌面都會再問一次，按允許後正常。要寫進 README（5.3） |

測試 App 是在本機打包後直接放進「應用程式」，下載標記是事後加上再移除，不是真的由瀏覽器下載 dmg 安裝。正式版在 6.2 再驗一次。

### 正式版實測結果（2026-12-23）

用正式的 identifier 與正式金鑰，由 0.7.2 更新到 0.7.3，查詢網址暫時指向本機。測完已裝回 0.7.1。

| 情況 | 結果 |
|---|---|
| 更新檔內容被改過 | `Update failed`，已安裝的 App 沒有變動，關掉再打開正常 |
| 下載到一半斷線 | `Update failed`，已安裝的 App 沒有變動 |
| 斷線後按 Retry | 重新檢查後下載完成並換成 0.7.3 |
| 按 `Restart to update` | 以 0.7.3 重新打開，沒有出現「已損毀」 |
| 專案清單、順序與 CLI 路徑 | 與更新前相同 |

## Risks / Trade-offs

- [金鑰或密碼遺失，已安裝的使用者再也收不到更新，只能手動重裝] → 使用者把金鑰檔與密碼另外備份一份，tasks 要求確認備份後才繼續
- [`tauri` 升級帶來其他行為改變] → 升級獨立成一項，先跑完既有測試並走查桌面視窗，再接更新功能
- [0.8.0 本身的更新功能有錯，使用者卡在 0.8.0] → 發佈前以完整的打包版本走一次更新；`Download manually` 是固定的退路
- [沒有 Apple 簽章的 App 每版的識別不同，更新後 macOS 可能再次詢問資料夾存取權限] → 現在手動更新也有相同成因。1.2 實測時記錄，有發生就寫進 README
- [App 不在可寫入的位置，例如直接從 dmg 執行] → 視為更新失敗，由 `Download manually` 接手

## Migration Plan

1. 使用者產生金鑰、存入鑰匙圈並備份
2. 發佈 0.8.0。這一版的更新說明寫明「這是最後一次需要手動更新」
3. 之後的版本用 `pnpm release` 發佈

發錯版時不刪除 Release，改發更高的版本號。已更新的使用者不會退回舊版。
