# Proposal

## Why

第一次安裝 specrun 的人，點開 App 會看到「已損毀，應將其丟到垃圾桶」，要到終端機執行一行 `xattr` 才能用。這句話會讓人以為檔案壞了而放棄。接下來要做官網，會有更多不認識這個 App 的人下載。

實測發現這句話跟付不付 Apple 年費無關。現在的打包只簽了執行檔，沒有簽整包 App，macOS 檢查時對不起來，才判定損毀。補上免費的簽名就能消除。

## What Changes

- 打包時替整包 App 補上免費的簽名。下載安裝檔的人不再看到「已損毀」，改成可以在「系統設定 → 隱私權與安全性」放行
- 發版指令在公開前檢查安裝檔與更新檔裡的 App 簽名完整，不完整就中止
- 新增一行安裝指令。貼到終端機執行後，specrun 會裝進「應用程式」並打開，不會被 macOS 擋下
- 安裝指令發現電腦上沒有 OpenSpec 時會一起裝，已經有就略過
- 安裝指令的文字依電腦語言顯示繁體中文或英文
- README 的安裝說明改寫：以安裝指令為主，安裝檔為輔。刪除「為什麼找不到強制打開」那一段，它的解釋是錯的
- `specrun` 工作流那個 repo 的 README 同步改寫安裝段落

不在這次範圍：

- 不買 Apple 簽章，不送公證。用安裝檔的人仍會被擋一次
- 不上 Homebrew。官方清單不收過不了 macOS 檢查的 App
- 官網本身
- App 內「openspec CLI not available」的提示補上安裝指令，另開 change
- 不出 Intel 版與 Windows 版

## Capabilities

### New Capabilities

- `first-install`：第一次把 specrun 裝進電腦的過程。包含用安裝檔安裝時 macOS 的反應，以及安裝指令在各種情況下怎麼做

### Modified Capabilities

- `app-update`：「發佈的新版要能直接更新」加上一個中止條件：App 的簽名不完整時不公開

`desktop-shell` 的「打包產物的身分」已檢查過，不需要改：版本與名稱的來源不變。

## Impact

- `src-tauri/tauri.conf.json`：加上簽名設定
- `scripts/release.ts` 與測試：加上簽名檢查
- 新增 `install.sh` 與它的測試
- `README.md`、`ROADMAP.md`
- `~/Desktop/specrun` 的 `README.md`（另一個 repo，另外提交）
- 發佈的檔案種類不變。安裝指令下載的是現有的 `Specrun.app.tar.gz`
- 已安裝的人不受影響，照常在 App 內更新
