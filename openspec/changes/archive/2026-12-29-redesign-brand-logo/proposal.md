# Proposal

## Why

現在的 logo 是一圈細刻度加上 `>_`，沒有記憶點。`>_` 代表終端機，iTerm、Ghostty、Herdr 都在用，而 specrun 是看規格與進度的工具。刻度太細，縮到 Finder 清單的大小只剩一塊深色方塊。圖示的底色也還是改版前偏藍的那一種。

名字也一起調整。看過的 21 個同類產品裡，只有 2 個用全小寫。新的 logo 外形是大寫的 S，名字改成 `Specrun` 才對得上。

## What Changes

**換成一隻往前衝的企鵝**

- 身體是 S 形：嘴在右上，肚子往右凸，尾巴在左下。左邊有一片橫的翅膀。沒有眼睛。
- 顏色從尾巴的藍，過渡到嘴的橘。

**App 圖示**（Dock、Finder、Cmd-Tab、Spotlight）

- 玻璃質感的企鵝，底色由藍綠漸變到深藍。
- 所有尺寸仍然是同一張圖。

**側欄左上角**

- 平面的企鵝，不帶底色。大小從 50px 改為 38px，旁邊的名字往左 4px。那一列的高度不變，專案清單的位置也不變。
- 外形不動，身上的顏色 10 秒一輪慢慢來回。嘴一直是橘，尾巴一直是藍。
- 視窗看不見時停止、系統開啟「減少動態效果」時不動，這兩條照舊。

**名字改成 `Specrun`**

- 側欄、視窗標題、App 裡提到自己的訊息、Settings、Dock、Finder 與選單列都改。
- 下載的檔案也改：`Specrun_x.x.x_aarch64.dmg` 與 `Specrun.app.tar.gz`。
- 不改的：GitHub 專案名稱、設定檔與 Parked 的資料夾、系統識別 App 用的字串、行程清單裡的名稱。使用者的專案清單與設定不受影響。
- 用自動更新的人，「應用程式」資料夾裡的檔名會維持小寫 `specrun.app`，因為更新是把新版換進原本的位置。更新本身不受影響。

**拿掉的東西**

- 刻度環與 `>_`，以及畫它們的程式。

**不在這次範圍**

- App 其他地方的顏色。連結、鍵盤選取框與提示圖示仍然是藍綠色。
- 名字的字體。
- 官網。
- 圖示跟著系統切換深色、淺色。

定案的原始檔在 `assets/`：`app-icon.svg`、`brand-mark.svg`，以及可以直接打開看動態的 `motion-demo.html`。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `brand-mark`：記號的外形、顏色、動態、大小與圖示的樣子；移除只跟舊畫法有關的三條規定
- `desktop-shell`：App 的名稱定為 `Specrun`，以及 App 內提到自己時的寫法
- `app-settings`、`change-list`：畫面上的 `specrun` 改為 `Specrun`
- `visual-language`：品牌記號不再使用藍綠強調色，改用自己的顏色

## Impact

- **畫面**：`src/components/BrandMark.vue`、`src/components/AppSidebar.vue`、`src/styles/tokens.css`
- **圖示**：`src-tauri/icons/` 的 16 個檔案重新產生。README 最上面的圖取自其中一個，會跟著換
- **刪除**：`src/utils/orb-engine.ts`、`src/utils/orb-color.ts` 的染色、`scripts/build-app-icon.ts`，以及它們的測試
- **相依套件**：不變
- **名字**：`src-tauri/tauri.conf.json`、`index.html`、`scripts/release.ts`，以及 `src/`、`server/` 裡提到自己的英文訊息
- **文件**：`README.md`、`docs/ui-structure-decisions.md`、`openspec/config.yaml` 的詞彙表
- **進行中的 change**：
  - 要排在 `connect-ai-tools` 後面。兩邊都會改 Settings 分頁那條規格
  - `fix-first-install` 的安裝指令寫了 `specrun.app.tar.gz` 與 `specrun.app`，檔名改了要跟著改
  - `add-commit-button`、`refresh-on-git-actions` 沒有重疊
