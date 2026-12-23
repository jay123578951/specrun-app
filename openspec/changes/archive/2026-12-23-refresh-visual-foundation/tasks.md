# Tasks

## 1. 色票與共用樣式

- [x] 1.1 新增 `src/styles/tokens.test.ts`，讀 `src/styles/tokens.css` 檢查：`bg`、`panel`、`surface`、`surface-hover`、`selected` 由深到淺；`text`、`text-2`、`text-3` 由亮到暗，且在 `panel`、`surface`、`surface-hover`、`selected` 上都不低於 4.5:1；`progress`、`done`、`attention` 在這四種底色上不低於 4.5:1；`error` 在 `bg`、`panel`、`surface` 上不低於 4.5:1；沒有 `--sr-parked`。驗證：改色票之前先跑，因為缺少新 token 而失敗
- [x] 1.2 照 design D1 改 `src/styles/tokens.css`：換掉底色、文字與狀態顏色，新增 `panel`、`selected`、`progress`、`attention`、`control` 三階與 `--sr-shadow-control`，改寫檔頭的陰影規定與各值的註解；`uno.config.ts` 的 `colors` 接上新的名稱。這一步先保留 `parked`，等 3.1 改完使用處再刪。`bg`、`surface`、`accent-bright` 維持 `#rrggbb` 格式。驗證：1.1 除了「沒有 `--sr-parked`」以外都通過，`scripts/build-app-icon.test.ts` 仍通過
- [x] 1.3 照 design D6 改 `uno.config.ts` 的圓角，以及 `src/styles/markdown.css` 寫死的 5px 與 3px。驗證：`grep -n "border-radius" src/styles/markdown.css` 除了連結的鍵盤選取框（2px、3px），只剩 8px、5px、0 與圓形
- [x] 1.4 照 design D3 改 `uno.config.ts` 的 `btn`、`btn-sm`、`icon-btn`、`btn-danger`，並拿掉 `list-row` 的外框，更新相關註解。驗證：起 dev server，Refresh、Try again、詳情右上角的圖示鈕、Settings 的關閉鈕、移除專案的 Remove 與 Cancel 都有灰底與淡邊；移上去、按下、停用、鍵盤選取四種狀態分得出來，尺寸不變；Remove 是紅字
- [x] 1.5 `ChangeCard.vue`、`RoadmapView.vue` 卡片上的按鈕改用 26px，刪掉蓋過 `icon-btn` 的 `hover:bg-line/70`、`active:bg-line` 與對應註解。驗證：在一般的卡片與選中的卡片上，按鈕靜止、移上去、按下都看得出範圍；非 git 專案的 Park 按鈕維持停用的樣子，移上去仍有說明；`ChangeCard.test.ts` 通過

## 2. 主區圓角面板

- [x] 2.1 照 design D4 在 `src/App.vue` 替主區容器加上 `panel` 底色、12px 圓角與上、右、下 8px 外距。驗證：四頁切換時面板的位置與大小不變，清單捲動時圓角與留白不動
- [x] 2.2 `src/components/PanelShell.vue` 左側兩個角改 12px 圓角，保留左緣線與標題列下方的線，更新註解。驗證：四種詳情面板滑入停住後，上、下、右緣與主區面板切齊；滑動途中 8px 留白上看不到面板

## 3. 狀態顏色、選中狀態與線條

- [x] 3.1 照 design D2 的表改 `ChangeCard.vue`、`ArtifactPanel.vue`、`RoadmapView.vue`、`RoadmapPanel.vue`、`ArchivedView.vue`、`WorkflowFileRow.vue` 與 `markdown.css` 的狀態圖示，然後刪掉 `--sr-parked` 與 `uno.config.ts` 的 `parked`。先替 `ChangeCard.test.ts` 補上「Parked 且做到一半時不使用進行中的顏色」。驗證：`grep -rnE "sr-parked|(text|bg|border)-parked" src uno.config.ts --exclude=tokens.test.ts` 沒有結果，1.1 全部通過，相關元件測試通過
- [x] 3.2 `AppSidebar.vue` 與 `ProjectSwitcher.vue`：底色改 `bg`，拿掉右緣與各段之間的線；項目移上去用 `panel`，目前的專案用 `surface-hover` 底加 `text` 字色，數量徽章改灰底；移除確認框的底改 `panel`。Add project 的虛線框與確認框的外框保留。驗證：側欄沒有任何分隔線，目前的專案是灰底且比移上去的明顯，拖曳排序時樣子正常，`ProjectSwitcher.test.ts` 通過
- [x] 3.3 `BrandMark.vue` 照 design D8 改讀 `--sr-bg`，更新 `src/utils/orb-color.ts` 的註解；`orb-color.test.ts` 的色碼與說明改成新的底色。驗證：`orb-color.test.ts` 通過，畫面上記號最暗的點與側欄底色融在一起
- [x] 3.4 `ChangeCard.vue`、`ChangeCardSkeleton.vue`、`SpecsView.vue`、`ArchivedView.vue`、`RoadmapView.vue`：拿掉卡片與骨架的外框；詳情開啟中的那一筆改 `selected` 底，滑鼠移上去時不變色。拖曳時留在原位的虛線凹槽保留。驗證：四頁各開一筆詳情，該筆比滑鼠所在的那一筆明顯；`ChangeCard.test.ts`、`ArchivedView.test.ts`、`RoadmapView.test.ts` 通過
- [x] 3.5 `ChangeList.vue` 的群組標示、`StateNotice.vue`、`ParkedDropZone.vue`：落點的藍綠底改灰底，保留虛線框。驗證：把一筆 change 拖往空的 Parked 群組與非空的 Active 群組，兩種落點都是灰色標示
- [x] 3.6 `PageHeader.vue` 的選單與 `ArtifactTabs.vue` 的底線：目前項目改灰底或亮灰底線，不用藍綠色。驗證：`PageHeader.test.ts` 通過，切換 tab 時底線照舊滑動
- [x] 3.7 `SettingsModal.vue`：拿掉區段之間的橫線，改用留白分開；單選鈕改灰色；保留外框與標題列下方的線。`RoadmapView.vue` 的 `part of` 標籤與 `RoadmapPanel.vue` 的 `Other` 標籤拿掉外框，改用 `control` 底。驗證：Settings 三個區段仍分得清楚，`SettingsModal.test.ts`、`RoadmapPanel.test.ts` 通過

## 4. 字體與文件內容

- [x] 4.1 照 design D7 把名稱與數量改成一般字體：`ChangeCard`、`ProjectSwitcher`（含移除確認的句子）、`PageHeader`、`SpecsView`、`ArchivedView` 的清單，以及 `ArtifactPanel`、`SpecPanel`、`ArchivedPanel`、`RoadmapPanel` 的標題與時刻。名稱用 `font-medium`，數字保留 `tabular-nums`。驗證：`grep -rn "font-mono" src/components` 剩下的每一處都是路徑、指令、版本號、程式碼或錯誤訊息原文
- [x] 4.2 `src/styles/markdown.css`：勾選框照 design D2 換底色，勾從寫死的 `%2311151a` 改成白色；確認程式碼區塊與關係欄框在新底色上看得清楚；更新提到 accent 底色的註解。驗證：開一份有程式碼、表格、勾選清單的 change，三者都看得清楚；`src/markdown/` 的測試通過
- [x] 4.3 改寫 `docs/ui-structure-decisions.md` 的「風格層決策」：色票表、狀態顏色的意思、按鈕外觀、陰影的例外、圓角、線條、字體的界線都換成這次的值；在該段開頭列出被推翻的舊決定（冷藍底色、4 到 6px 圓角、名稱用等寬字體、選中用藍綠底、按鈕不用陰影、Parked 用橘色）與理由；註明 `docs/style-preview.html` 是舊版打樣；註明重跑 `pnpm build:icon` 會讓圖示底色變成中性灰。驗證：文件的色碼與 `tokens.css` 逐一相同

## 5. 整合檢查

- [x] 5.1 搜尋 `src` 內剩下的 `accent` 與 `border-line`，逐一對照規格「強調色的用途」與 design D5。驗證：每一處都在允許的清單內，沒有列外的使用（由 gate 覆蓋：Reviewer）
- [x] 5.2 起 dev server 走一遍：四頁、四種詳情、Settings、加入與移除專案、拖曳 park、沒有專案時的空狀態、讀取失敗、toast，並把視窗縮到 900px 寬再看一次。資料要同時有進行中、做完、還沒開始、沒有任務、Parked、Blocked 與封存時沒做完的項目。驗證：以上都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋：操作流程驗證與全部測試）
- [x] 5.3 截下四頁、一種詳情與 Settings 的畫面交給使用者看。使用者要調整顏色時，改 `tokens.css`、design D1 的表與 `docs/ui-structure-decisions.md`。驗證：使用者明確說可以，且 1.1 的測試仍通過
