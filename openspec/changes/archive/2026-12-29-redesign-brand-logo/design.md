# Design

## Context

- 側欄的記號是 `BrandMark.vue`：用 `<canvas>` 逐幀畫點，幾何來自搬入的 `orb-engine.ts`，染色在 `orb-color.ts`。看不見就停、減少動態、恢復時接上當下時刻這幾條行為也在這個元件裡。
- `orb-color.ts` 的 `parseHexColor` 與 `RgbColor` 另外被 `src/styles/uno-styles.ts`、`src/styles/tokens.test.ts`、圖示腳本使用。
- App 圖示由 `scripts/build-app-icon.ts` 自己畫像素、輸出 PNG，再手動執行 `tauri icon`。
- 元件不得寫死色值，顏色一律放在 `tokens.css`。

已經實測：`tauri icon`（2.13.1）可以直接讀 `assets/app-icon.svg`，模糊、遮罩與半透明都畫得出來，肉眼看跟瀏覽器一致。這是 D1 的前提。

## Goals / Non-Goals

**Goals:** 圖示與側欄都直接取用 `assets/` 的定案檔，不重新推導外形；不新增相依套件。

**Non-Goals:** 不做成可以調參數的產生器；不檢視 Windows 的圖示，跟現況相同，只發行 macOS。

## 決策清單

### 使用者決定的

| # | 決策點 | 結論 |
|---|---|---|
| 1 | 外形 | S 形的企鵝，頭小肚子大（比較圖的「比例 3」），沒有眼睛 |
| 2 | 翅膀 | 橫的平行四邊形，四角圓角，在後腦與腰的中間（「位置 2」） |
| 3 | 轉角 | 嘴的下緣、尾巴的上緣不可以突然凹進去 |
| 4 | 顏色 | 身體是藍到橘的兩色漸層，圖示用藍綠到深藍的底 |
| 5 | 圖示質感 | 玻璃，參考 Rex 的亮邊做法。亮邊用最淡的強度並調細，翅膀比身體更細 |
| 6 | 陰影 | 翅膀落在身體上的陰影減到約四成，肚子右下的暗面加深一點點 |
| 7 | 名字 | 全部改成 `Specrun`，包含 Dock 與 Finder。更新測試沒過就先不改 Dock 的名字 |
| 8 | 側欄 | 平面版，顏色慢慢流動，10 秒一輪，幅度在「適中」與「明顯」之間 |

### 討論時提出、使用者沒有反對的

1. 側欄的企鵝不帶底色。帶底色的版本像貼了一個 App 圖示，會搶過專案清單。
2. 流動時嘴與尾巴的顏色固定。整條漸層一起移動時，嘴會變成藍色，看起來像換了一隻。

### 我填的預設，待使用者審閱

1. 側欄的企鵝是 38px，在 50px 的高度裡置中，旁邊的名字往左 8px，跟企鵝相距 8px。大小是放進真的 App 畫面比對時用的；間距原本是 12px，2026-12-29 使用者看過桌面版後要求再近一點。
2. 刪掉舊記號的程式與圖示產生器，不保留備用。需要時從 git 找回。

## Decisions

### D1 圖示來源改成一份 SVG，拿掉產生器

`assets/app-icon.svg` 複製到 `src-tauri/app-icon.svg` 並進版本控制。`build:icon` 改成執行 `tauri icon src-tauri/app-icon.svg`，後面接著刪掉多產生的 `64x64.png`、`android/`、`ios/`，讓 `src-tauri/icons/` 維持原本的 16 個檔案。

- 原本的產生器自己算抗鋸齒，畫不出模糊與半透明。為了玻璃質感重寫等於自己做一個繪圖引擎。
- 不提交 1024px 的 PNG 當來源：SVG 本身就是定案檔，看得出改了什麼。
- `.gitignore` 的 `src-tauri/app-icon.png` 一起拿掉，不再有這個檔案。

`scripts/build-app-icon.ts` 與測試刪除。改用一個小測試檢查 `src-tauri/icons/icon.png`：四個角落透明、正中央與底的邊緣內側不透明、圖形四周有留白。它擋的是「換了 SVG 忘記重新產生」以外的錯誤，例如底變成透明或佔滿畫布。

### D2 側欄改用行內 SVG

`BrandMark.vue` 的 template 直接放 `assets/brand-mark.svg` 的內容，不用 `<canvas>`，也不用 `<img>`。`<img>` 裡的 SVG 改不到顏色。除了 D3、D4 講的顏色之外，唯一的差別是翅膀：外形（`fill` 加 `stroke`）放進 `mark-wing-mask`，被遮罩的內容是只畫一層的矩形。原因是 WebKit 會把半透明遮罩分別套在同一個 path 的 `fill` 與 `stroke` 上，重疊處疊加變亮。

- `id` 維持 `mark-` 開頭。頁面上只有一個記號，不需要每次產生不同的 `id`。
- 保留 `aria-hidden="true"`。
- 外層是高 50px、寬 38px 的容器，SVG 38×38 置中。容器左邊多留 2px，讓尾巴的左緣對齊下面的 `Projects`。

### D3 顏色流動

身體的漸層用 13 個色停點，逐幀只改 `stop-color`。停點 `x`（0 是尾巴、1 是嘴）在時間 `t` 秒取的顏色位置是：

```
w = 2π × t / 10
u = x + 0.23 × ( sin(πx)·sin(w) + 0.3·sin(2πx)·sin(2w) )
```

`u` 限制在 0 到 1，再從藍 → 藍紫 → 橘三個顏色線性取色。

- `x` 為 0 或 1 時，兩個 `sin` 都是 0，所以兩端永遠不動。
- `t = 0` 時 `u = x`，就是定格那一張，符合「定格呈現的是起始那一幀」。
- 計算放在 `src/utils/brand-gradient.ts`，是不碰 DOM 的純函式，可以直接測。
- 考慮過 CSS 動畫改 `stop-color`。13 個停點各要一組 keyframes，而且「恢復時接上當下時刻」不好控制，所以沿用現有的 `requestAnimationFrame` 迴圈。
- 迴圈每秒最多更新 20 次。10 秒一輪的變化很慢，更密看不出差別，只會多耗電。

既有的 `syncRunState`、`visibilitychange`、`prefers-reduced-motion` 處理照搬，只把 `drawAt` 換掉。template 本身就帶著 `t = 0` 的顏色，所以程式還沒執行時也有完整畫面。

### D4 顏色進 tokens

`tokens.css` 新增一組，只給 `BrandMark.vue` 用：

| 名稱 | 值 | 用在哪裡 |
|---|---|---|
| `--sr-brand-tail` | `#2374f5` | 尾巴 |
| `--sr-brand-mid` | `#8f9df0` | 中間 |
| `--sr-brand-beak` | `#ffa673` | 嘴 |
| `--sr-brand-wing` | `#a9c8f2` | 翅膀左端 |

白色沿用 `--sr-bright`。遮罩裡的黑、灰、白是透明度，不是顏色，留在 SVG 裡。圖示的 SVG 是獨立的圖檔，讀不到 tokens，色值寫在檔案裡。

### D5 清掉舊程式

`parseHexColor` 與 `RgbColor` 搬到 `src/utils/hex-color.ts`，三個引用處跟著改。`orb-engine.ts`、`orb-color.ts` 與測試刪除。`orb-engine.ts` 開頭的 MIT 授權聲明是為了那份搬入的程式，程式不在了就一起移除。

`states.test.ts` 的「品牌記號的點染色讀 --sr-bg」改成檢查記號的顏色來自 `--sr-brand-*`，沒有用到 `--sr-accent*`。

### D6 名字改成 `Specrun`

改 `tauri.conf.json` 的 `productName` 與視窗的 `title`。前者決定 `.app`、dmg 與更新檔的檔名，以及 Dock 和選單列的名稱。

不改的三個名稱：

- `identifier`（`dev.specrun.app`）：系統用它認出這是同一個 App。
- `Cargo.toml` 的 `name`：它是執行檔的名稱，也是 `release.ts` 讀版本號時比對的字。
- `specrun-app` 資料夾：設定檔與 Parked 都放在裡面。

`release.ts` 改 dmg 與 `.app.tar.gz` 兩個路徑，公開時的發佈頁標題改成 `Specrun v<版本>`。git tag 維持 `v<版本>`，上傳中草稿的標題不改。金鑰檔與鑰匙圈的項目名稱不動，那是開發者電腦上已經存在的東西。

自動更新不受檔名影響：`tauri-plugin-updater` 2.14.1 解開壓縮檔時會略過最外層的資料夾名稱，再把內容換進目前 App 所在的位置，下載網址則由 `latest.json` 提供。因此更新後檔名維持原本的 `specrun.app`，內容是新版。macOS 預設的磁碟不分大小寫，手動把 `Specrun.app` 拖進「應用程式」時會問要不要取代舊的，不會變成兩份。

這兩點是讀原始碼與檔案系統設定得出的，4.3 要實際測過。測不過時只把 `productName` 改回 `specrun`，其餘照改，並回報使用者。檔名由 `productName` 決定，所以這幾處的檔名要一起退回小寫，否則發佈或安裝會找不到檔案：`release.ts` 的 dmg 與 `.app.tar.gz` 兩個路徑（`release.test.ts` 的預期檔名跟著改）、`README.md` 的檔名與指令、`fix-first-install` 的檔名。

2026-12-29 的實測結果（測試用的金鑰、identifier 與本機下載位置，資料夾都在暫存位置）：

- 從 0.8.0 的 `specrun.app` 在 App 裡更新到新版：檔名仍是 `specrun.app`，資料夾裡只有一份。重新開啟後，選單列與視窗名稱是 `Specrun`，先前加入的專案都還在。
- 用 Finder 從 dmg 複製 `Specrun.app` 到有舊版的資料夾：Finder 回報已有相同名稱的項目。選擇取代後只有一份 `Specrun.app`。

兩種方式都通過，不需要走退路。

`fix-first-install` 的安裝指令用到更新檔的檔名。它還沒封存就改它的文件，已經封存就改實際的安裝指令。

## Risks / Trade-offs

- [桌面版用的是 WebKit，討論時的截圖都是 Chromium] → 在桌面視窗實際看過：漸層、遮罩、翅膀半透明與 `skewX` 都要對。2026-12-29 實測，翅膀在 WebKit 裡多了一圈亮框，已照 D2 的寫法修正，修正後與瀏覽器一致。
- [逐幀更新會重畫遮罩，可能比 canvas 耗電] → 限制每秒 20 次，並在桌面版量 CPU，跟改之前比。明顯較高時先降更新次數，再回報。2026-12-29 實測，視窗在前景、沒有操作時，App 與它的 WebKit 程序合計：改前約 31%，改後約 14%（以一個 CPU 核心為 100%）。
- [記號比原本亮，可能搶過專案清單] → 使用者看過真的 App 畫面的截圖。實作後再看一次桌面版。
- [`tauri icon` 不同版本畫出來可能不同] → 產生的圖檔進版本控制，升級套件不會自己改變圖示。
- [自動更新的人在 Finder 看到的仍是小寫檔名] → 接受。App 不自己改檔名，因為執行中搬動自己可能讓 Dock 的捷徑失效。
- [外部連結指到舊的檔名] → 舊版的發佈頁不變，舊連結照常有效。README 一起更新。
- [換圖示後 Dock 可能還顯示舊的] → 這是 macOS 的快取，重新啟動 Dock 就會更新，不是圖示做錯。
- [最接近的對手 Spectra 也是 S] → 使用者知道並接受。外形與顏色差異大。

## Migration Plan

沒有資料要轉換。要退回時還原這個 commit 即可。
