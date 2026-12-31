# Design

## Context

動機見 proposal.md。影響做法的現況與 2026-12-28 的實測：

- 0.8.0 的 App：`codesign -dvv` 顯示 `adhoc,linker-signed`、`Sealed Resources=none`。`codesign --verify --deep --strict` 回報 `code has no resources but signature indicates they must be present`
- 同一份 App 複製後執行 `codesign --force --deep -s -`，完整性檢查通過。`syspolicy_check distribution` 只剩「沒有公證」一項，原本的 Codesign Error 消失
- Tauri 官方文件說明，沒有 Apple 憑證時設定 ad-hoc 簽名，可以避免下載的 App 被當成損毀
- 用 `curl` 下載 0.8.0 的 `specrun.app.tar.gz` 並解開，檔案與 App 都沒有 `com.apple.quarantine`。macOS 只檢查有這個標記的 App
- `Specrun.app.tar.gz` 每次發佈都有，檔名固定，`releases/latest/download/` 永遠指向最新版。0.8.0 的檔名是小寫的 `specrun.app.tar.gz`，解開後是 `specrun.app`。GitHub 的下載網址不分大小寫（2026-12-29 實測），用大寫的檔名也下載得到 0.8.0
- `npm install -g --engine-strict` 在 Node 版本不符時以失敗結束、不安裝。不加這個選項只會警告，仍會裝上不能用的版本

2026-12-31 在 macOS 15.7.7（系統語言是繁體中文）實測補簽名後的 0.8.0 複製品，加上瀏覽器下載的標記：

- 第一次點開被擋下，沒有出現「已損毀」。標題是「未打開「Specrun Sign Test」」，內文是「Apple 無法驗證「Specrun Sign Test」是否為惡意軟體，它可能會損害你的 Mac 或危害你的隱私權。」，按鈕是「完成」與「丟到垃圾桶」，醒目的那顆是「丟到垃圾桶」
- 到「系統設定 → 隱私權與安全性」放行後，再跳出一個視窗。標題是「要打開「Specrun Sign Test」嗎？」，內文是「Apple 無法驗證它是否存在可能損害你的 Mac 或危害你的隱私權的惡意軟體。除非你確定它來自可靠的來源，否則請勿打開。」，按鈕依序是「丟到垃圾桶」「強制打開」「完成」，醒目的那顆是「丟到垃圾桶」。按「強制打開」後 App 打開
- 第二次點開直接打開，沒有再被擋
- 放行過程中系統要求輸入密碼
- 「隱私權與安全性」的「安全性」那一區顯示「已阻擋「Specrun」以保護你的 Mac。」，旁邊的按鈕是「強制打開」（任務 4.3 的截圖）

同一天也實測了安裝指令：裝好 GitHub 上的 0.8.0 後直接打開，沒有被擋；開著時再執行一次，原本的程式沒有關掉。

## Goals / Non-Goals

**Goals:**

- 安裝指令不依賴下一次發佈，現有的 0.8.0 也裝得起來
- 安裝指令做到一半停下，電腦維持原狀

**Non-Goals:**

- 安裝指令不能指定版本，也不提供移除功能
- 不驗證下載內容的作者。見 Risks

## Decisions

### D1 先不付 Apple 年費

用免費簽名加安裝指令。會裝 specrun 的人本來就要用終端機裝 OpenSpec，多貼一行不難。這次做的東西在之後付費簽章時都還用得到。

**替代方案：** 付年費並公證（99 美元，來自 `ROADMAP.md`，這次沒有重新查價）。安裝檔點兩下就能開。有人反映卡在安裝、或要給不寫程式的人用時再改。

### D2 簽名交給 Tauri 打包時做

`bundle.macOS.signingIdentity` 設為 `"-"`。`pnpm tauri build` 與發版指令都會用到，不必在 `release.ts` 另外呼叫 `codesign`。Tauri 先簽名再壓縮，更新用的檔案內容也會是簽好的。

同時設定 `bundle.macOS.hardenedRuntime: false`。Tauri 預設會打開它，而它會限制 App 用 `osascript` 控制 Ghostty 與 iTerm（Ask 的「帶到終端機」），除非另外加上權限設定。只有送公證才需要它，之後付費簽章時再一起處理。關掉後的簽法與 1.1 實測用的相同。這項限制依 Apple 的說明判斷，沒有實測。

### D3 發版時檢查實際要上傳的檔案

這次的問題存在好幾版都沒被發現，因為 App 內更新不受影響。因此打包後把 dmg 掛載、把更新檔解開，對兩份 App 各執行 `codesign --verify --deep --strict`。只檢查打包資料夾裡的 App 不夠，dmg 與更新檔是分兩次打包的。

`--package-only` 也要檢查，才能在發佈前發現。

### D4 安裝指令用 POSIX shell，放在 repo 根目錄

檔名 `install.sh`，指令是：

```sh
curl -fsSL https://raw.githubusercontent.com/jay123578951/specrun-app/main/install.sh | sh
```

macOS 內建 `curl` 與 `sh`，不需要先裝任何東西。官網上線後可以改用短網址，內容不變。

所有步驟寫在函式裡，最後一行才呼叫。`sh` 邊下載邊執行，這樣寫才不會執行到只下載一半的內容。會讀取輸入的子指令（npm）要接 `/dev/null`，否則會吃掉還沒執行的程式內容。

### D5 換掉舊版的順序

1. 下載與解開都在暫存資料夾進行
2. 確認裡面有 `Specrun.app`，且 bundle identifier 是 `dev.specrun.app`
3. 放進 `/Applications` 底下的隱藏暫存資料夾，確認放得下、寫得進去
4. 舊版移進同一個暫存資料夾，新版移到正式位置。失敗時把舊版移回
5. 刪掉暫存資料夾。中途被中斷也要清理，舊版還沒歸位時先歸位

第 4 步在同一個磁碟上只是改名，幾乎不會停在中間。

不檢查 `codesign`：0.8.0 會被擋下，安裝指令就要等新版發佈才能用。

### D6 開著也照樣換

App 內更新已經是開著直接換，換好後由使用者決定何時重開（`app-update`「由使用者決定何時重新開啟」）。安裝指令照同一套。

### D7 OpenSpec 沒有就裝，有就不動

使用者決定。先裝 specrun 再裝 OpenSpec，後者失敗不影響前者，最後才打開 App，避免一打開就顯示找不到 OpenSpec。

- 用 `command -v openspec` 判斷。安裝指令從使用者的終端機執行，會沿用它的 PATH
- 用 `npm install -g --engine-strict @fission-ai/openspec@latest` 安裝。Node 的最低版本由 OpenSpec 自己宣告，不寫死在這裡
- 裝完再執行一次 `openspec --version`，跑不起來就視為沒裝好
- 沒有寫入權限時不用 `sudo` 硬裝，那會讓使用者之後更新時也需要管理者權限

**替代方案：** 只提醒不安裝。使用者要多一步，而沒有 OpenSpec 時 specrun 讀不到任何東西。

### D8 語言

用 `defaults read -g AppleLanguages` 的第一項判斷，不看 `LANG`，它在很多人的終端機裡固定是英文。只有十幾句，維護兩份的成本低。npm 自己輸出的訊息照原樣顯示。

### D9 測試

`scripts/install.test.ts` 用 vitest 執行真正的 `install.sh`，把 `curl`、`sysctl`、`defaults`、`pgrep`、`open`、`npm` 換成測試用的假指令，放在 PATH 最前面。安裝位置以環境變數 `SPECRUN_APPLICATIONS_DIR` 換到暫存資料夾，這個變數只給測試用，不寫進 README。

## Risks / Trade-offs

- [使用者不放心直接執行網路上的指令] → 安裝檔保留為另一種方式，README 附上 `install.sh` 的連結讓人先看內容
- [GitHub 帳號被盜時，安裝指令會裝到別人的檔案] → 跟下載 dmg 的風險相同。App 內更新另有金鑰檢查，不受影響
- [用 nvm 切換 Node 的人，OpenSpec 裝在另一個版本底下時查不到] → 會多裝一份，不影響使用
- [補簽名後 App 的識別資訊改變，可能多問一次資料夾權限] → 現在每次更新後本來就會再問
- [Tauri 之後改變簽名行為] → D3 的檢查會讓發版中止

## Migration Plan

1. 合併進 `main`，安裝指令立刻可用，裝到的是 0.8.0
2. 接著發佈新版，安裝檔才不再顯示「已損毀」。README 對 0.8.0 與更早的安裝檔保留一句 `xattr` 的說明
3. 要退回時，把 README 改回原本的說明即可。簽名設定留著沒有壞處
