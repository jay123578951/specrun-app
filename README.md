<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="128" alt="Specrun icon">
</p>

# Specrun

OpenSpec 相容的桌面 spec 管理 App。引擎完全外包 [openspec CLI](https://github.com/Fission-AI/OpenSpec)，本專案負責畫面，以及把它包成一個 macOS App。

## 安裝

**需要 Apple 晶片（M 系列）的 Mac。** 目前只發行這一種版本。在 Intel Mac 上，安裝指令會說明原因後停下，用安裝檔裝好的 App 打不開。

安裝有兩種方式。建議用安裝指令，裝完不用到系統設定放行。

### 用安裝指令

打開「終端機」，貼上這一行後按 Enter：

```sh
curl -fsSL https://raw.githubusercontent.com/jay123578951/specrun-app/main/install.sh | sh
```

想先看它會做什麼，可以打開 [install.sh](install.sh) 讀完再執行。

它會做這些事：

- 把最新版的 Specrun 裝進「應用程式」資料夾，然後打開它
- 電腦上沒有 [openspec CLI](https://github.com/Fission-AI/OpenSpec) 的話，一起裝好。Specrun 要靠它才讀得到 change 清單。已經有的話不會更動它
- openspec CLI 要用 npm 安裝。沒有 Node、版本太舊或安裝失敗時，Specrun 照樣裝好，畫面會說明原因，並列出之後要自己執行的指令

已經裝過 Specrun 也可以執行，它會換成最新版，你的設定與已加入的專案不受影響。Specrun 開著時它不會關掉視窗，裝完後要自己關掉再打開才是新版。

你的帳號不能寫入「應用程式」資料夾時，系統會跳出視窗要求輸入管理者密碼。

### 用安裝檔

1. 到 [Releases](https://github.com/jay123578951/specrun-app/releases) 頁面下載最新的 `Specrun_x.x.x_aarch64.dmg`
2. 開啟 dmg，把 `Specrun.app` 拖進「應用程式」資料夾。0.8.0 與更早的安裝檔裡，名稱是小寫的 `specrun.app`
3. 另外安裝 [openspec CLI](https://github.com/Fission-AI/OpenSpec)：`npm install -g --engine-strict @fission-ai/openspec@latest`（也支援 pnpm、yarn、bun、nix，見該專案的安裝說明）。Node 版本太舊時，這行指令會停下並說明原因，更新 Node 後再執行一次。Specrun 本身不含這個 CLI，開啟後要靠它才讀得到 change 清單
4. 從「應用程式」資料夾點開 `Specrun.app`。第一次會被 macOS 擋下
5. 照你下載的版本放行。版本號寫在 dmg 的檔名裡

#### 比 0.8.0 新的版本

下面引號裡的文字是 macOS 15 繁體中文版顯示的。

1. 跳出「未打開「Specrun」」時，按「完成」。比較醒目的按鈕是「丟到垃圾桶」，不要按
2. 打開「系統設定 → 隱私權與安全性」，往下捲，按「強制打開」
3. 跳出「要打開「Specrun」嗎？」時，按「強制打開」。這裡比較醒目的按鈕也是「丟到垃圾桶」，不要按
4. 放行過程中系統會要求輸入密碼，照著輸入

App 打開就完成了。之後再點開不會被擋。

#### 0.8.0 與更早的版本

macOS 會顯示「已損毀，應將其丟到垃圾桶」。檔案沒有壞，不要丟掉。原因是這幾版的 App 只有一部分有簽名，macOS 檢查時對不起來。這種情況下「隱私權與安全性」裡不會出現「強制打開」。

0.8.0 與更早的版本要開終端機執行這一行，把 macOS 替下載檔案加上的標記拿掉：

```sh
xattr -d com.apple.quarantine /Applications/Specrun.app
```

**執行成功時，畫面上不會出現任何訊息。** 游標直接跳回下一行就是做完了。接著回到「應用程式」資料夾再點一次 `Specrun.app`，這次就會正常開啟。

用 0.8.0 與更早的版本執行 `xattr` 時，如果看到 `No such xattr`，代表那份 App 身上沒有這個標記。多半是拖進「應用程式」時跳出「已有同名項目」的提示，實際沒有換成新下載的那份。把舊的丟到垃圾桶，重新拖一次再試。

## 更新

0.8.0 起，Specrun 會自己檢查有沒有新版，在 App 裡就能更新：

1. 有新版時，側欄下方、`Add project` 的上面會出現一張寫著 `New version` 的卡片。按卡片上的 `Update` 開始下載，按鈕會換成進度條，下載時 App 照常能用
2. 下載完，卡片會寫 `Update ready`。按 `Restart`，App 會關閉並以新版重新打開。不想馬上重開也可以，下次打開就是新版

想先看這版改了什麼，打開 Settings，在 `Updates` 分頁最上面的 Specrun 那一行按 `What's new`。

在 App 裡更新不會被 macOS 擋下，不用再放行一次。你的設定與已加入的專案不受影響。

舊版的 App 名稱是小寫的 `specrun`。用上面的方式更新，「應用程式」資料夾裡的檔名會維持小寫的 `specrun.app`，因為更新是把新版換進原本的位置。App 本身是新版，畫面與選單列顯示的是 `Specrun`。

**每次更新後，macOS 會再問一次資料夾權限。** App 第一次讀取「桌面」「文件」這類資料夾時會跳出詢問，按「允許」就好。

更新失敗時，側欄會顯示 `Update failed` 與 `Retry`，原本的版本照常能用。按 `Retry` 會重新檢查並下載。一直失敗的話，打開 Settings，在 `Updates` 分頁最上面的 Specrun 那一行按 `Download manually`，再照下面的步驟手動更新。

### 手動更新

0.7.1 與更早的版本沒有更新功能，要照這裡手動換成新版。

最快的做法是執行「[用安裝指令](#用安裝指令)」那一行，它會換成最新版，不用再到系統設定放行。想用安裝檔的話，照下面的步驟：

1. 關掉 Specrun
2. 到 [Releases](https://github.com/jay123578951/specrun-app/releases) 頁面下載新版的 dmg
3. 開啟 dmg，把 `Specrun.app` 拖進「應用程式」資料夾。系統詢問時選「取代」。選「保留兩者」的話，舊版不會被換掉，還會多出一份 `Specrun 2.app`
4. 從「應用程式」資料夾點開 `Specrun.app`。新下載的這份一樣會被 macOS 擋下，照「[用安裝檔](#用安裝檔)」第 5 步放行
5. 退出 dmg，把下載資料夾裡的 dmg 丟到垃圾桶。macOS 不會自動刪安裝檔，不丟的話每更新一次就多留一份

你的設定與已加入的專案不受影響，新版會接著用。

## 開發

```sh
pnpm install
pnpm dev        # web 形態：nitro (3210) + vite (5173) 併跑
pnpm dev:app    # 桌面形態：Tauri 視窗，內部自動帶起 pnpm dev
pnpm tauri build  # 打包出 .app 與 .dmg，產物在 src-tauri/target/release/bundle/
```

- `pnpm dev` 純前端工作流，不需 Rust。
- `pnpm dev:app`、`pnpm tauri build` 需要 Rust 工具鏈：`rustup` 安裝 stable 即可（https://rustup.rs）。
- `pnpm tauri build` 不需要簽名金鑰，打包出來的是給自己用的版本。要發佈給別人，照下面的步驟。

### 發佈新版

在 Apple 晶片的 Mac 上執行。需要 [GitHub CLI](https://cli.github.com)（先用 `gh auth login` 登入，帳號要能在這個專案發佈）、簽名金鑰與它的密碼（見下一節）。

1. 把三個檔案的版本號改成同一個：
   - `package.json` 的 `version`
   - `src-tauri/Cargo.toml` 的 `version`
   - `src-tauri/Cargo.lock` 裡 `specrun` 的版本：改完 `Cargo.toml` 後執行 `cargo update --manifest-path src-tauri/Cargo.toml --offline -p specrun`，會自動改好
2. 寫一份 Markdown 更新說明，它會成為 Releases 頁面的內文。檔案放在 `docs/`（git 會忽略這個資料夾）或專案外面。放在專案的其他位置，會被當成未提交的修改而擋下
3. 先只打包、不上傳，確認打包得起來。這一步還沒提交也能執行：

   ```sh
   pnpm release --package-only docs/release-notes.md
   ```

4. 提交版本號的修改，併進 `main` 並推上 GitHub
5. 正式發佈：

   ```sh
   pnpm release docs/release-notes.md
   ```

   指令會依序檢查、打包並簽名、把檔案上傳到草稿、公開，最後確認 App 查得到新版。看到「發佈完成」就是做完了

中途失敗時，照畫面上的說明做。還沒公開之前，使用者查到的都是前一版，修好原因後重跑同一行即可，上次留下的草稿會自動刪掉。如果訊息說「已經公開」，就不要重跑。

發錯版時不要刪掉那個 Release，改發一個更高的版本號。已經更新的人不會退回舊版。

### 簽名金鑰

App 只安裝用這把金鑰簽名的更新檔。對應的公開金鑰寫在 `src-tauri/tauri.conf.json`，所以不能隨意換一把新的。

| 東西 | 放在哪裡 |
|---|---|
| 金鑰檔 | `~/.tauri/specrun.key` |
| 金鑰的密碼 | macOS 鑰匙圈，項目名稱 `specrun-updater` |

換電腦時，把備份的金鑰檔放回上面的位置，再執行這一行，照提示輸入密碼：

```sh
security add-generic-password -a "$USER" -s specrun-updater -w
```

**金鑰檔和密碼都要另外備份，也不要放進 git。** 任何一個遺失，就再也發不出已安裝的 App 會接受的更新。只能換一把新金鑰，並請所有使用者手動重裝一次。

### 這個 GitHub 專案改名或搬家之前

先確認舊網址仍會轉到新網址。App 查新版的網址寫死在每一份已安裝的 App 裡，舊網址失效的話，已安裝的人就收不到更新。

安裝指令的網址也要確認。別人可能早就把那一行抄走了。

改名或搬家時要一起改這幾處網址：

- `src-tauri/tauri.conf.json` 的查詢網址
- `src/components/SettingsAppUpdate.vue` 的發佈頁網址，`What's new` 與 `Download manually` 開的就是它
- `install.sh` 的下載網址
- 這份 README 裡安裝指令的網址
- [specrun](https://github.com/jay123578951/specrun) 那個 repo 的 README 裡安裝指令的網址

## 檢查

```sh
pnpm lint
pnpm typecheck
pnpm test
```
