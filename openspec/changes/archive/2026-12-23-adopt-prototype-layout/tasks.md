# Tasks

每一項的尺寸與顏色都照 design D1，跟 `docs/ui-prototype/` 的 E 組（`index.html#v=e&c=1`）比對。

## 1. 共用零件

- [x] 1.1 `src/styles/tokens.css` 與 `uno.config.ts` 加上 design D1 新增的底色。`src/styles/tokens.test.ts` 補上：三階文字在 `row-hover`、`side-selected`、`tab` 上不低於 4.5:1，`progress`、`done`、`attention` 在 `row-hover` 上不低於 4.5:1。驗證：`pnpm vitest run src/styles/tokens.test.ts` 通過
- [x] 1.2 新增 `src/components/StatusIcon.vue`（design D2）與測試。驗證：測試涵蓋做到一半、做完、還沒開始、沒有任務、Parked、封存未完成、封存做完、Blocked 八種，各自的形狀與顏色符合規格「狀態圖示」；1/8 與 7/8 的扇形大小不同；Blocked 有可讀的名稱
- [x] 1.3 新增名稱省略的工具函式與測試：把名稱切成前段與最後一段，規則照規格「名稱太長時的省略方式」。驗證：測試涵蓋 `add-tauri-gateway-watch`、沒有連字號的名稱、最後一段超過 15 個字元、含中文的標題
- [x] 1.4 新增 `ListPane.vue`、`ListRow.vue`、`ListSkeleton.vue`（design D3），`StateNotice.vue` 改成沒有外框的樣式。這一步先不接到頁面。驗證：元件測試涵蓋頁名與總數、Refresh 的進行中狀態、一筆的各欄位、縮窄標記下時間與動作按鈕隱藏但名稱與數字還在、`StateNotice` 當落點時才有虛線框；`pnpm typecheck` 通過
- [x] 1.5 `src/markdown/render.ts` 支援略過重複的標題（design D6）。驗證：`src/markdown/render.test.ts` 補上規格「重複的標題不顯示」四個情境，含勾選第一項任務時行號不變

## 2. 四頁的清單

- [x] 2.1 `ChangeCard.vue` 改名 `ChangeRow.vue`，外觀改用 `ListRow`；`ChangeList.vue` 改用 `ListPane` 與 `ListSkeleton`，群組標題改成 `Active 6` 的寫法。拖曳、鍵盤、搬移、Enter 與空白鍵的行為不變。驗證：原有的行為測試改完找元素的方式後全部通過；新增測試涵蓋沒有摘要時只有一行、做完的 n/m 為綠色、Parked 全灰
- [x] 2.2 搬移進行中，其他各筆的按鈕停用並說明原因，也不能拖曳（design D11）。驗證：測試涵蓋規格「搬移進行中不能再搬另一筆」三個情境
- [x] 2.3 `SpecsView.vue`、`ArchivedView.vue` 改用同一套零件。驗證：`ArchivedView.test.ts` 通過，並涵蓋 7/8 為橘色圖示、8/8 為灰色打勾、CLI 過舊時的說明仍在；Specs 每一筆顯示 `n requirements` 且沒有圖示
- [x] 2.4 `RoadmapView.vue` 改用同一套零件：In progress 與 Blocked 有圖示，其餘留空對齊。驗證：`RoadmapView.test.ts` 通過，含 Next、Needs、`part of`、缺件不佔位
- [x] 2.5 刪除 `ChangeCardSkeleton.vue`、`PageHeader.vue` 的刷新插槽與不再使用的樣式（`list-row`、`.card-lift` 等）。頁面切換的下拉先保留在頁首，等 4.2 才刪。驗證：`pnpm lint`、`pnpm typecheck` 通過，搜尋不到被刪名稱

## 3. 詳情與清單並排

- [x] 3.1 `PanelShell.vue` 改名 `DetailPane.vue`，照 design D5 換成新的版面。驗證：元件測試涵蓋按鈕順序為收合、分頁、複製；名稱與狀態列在捲動區內；換內容時回到頂端；連續切換不播放淡入
- [x] 3.2 `ArtifactTabs.vue` 改成按鈕，刪掉指示線與量測的程式。驗證：測試涵蓋目前的分頁、還沒建立的分頁只有外框、鍵盤左右鍵切換、讀屏屬性
- [x] 3.3 四種詳情（`ArtifactPanel`、`SpecPanel`、`ArchivedPanel`、`RoadmapPanel`）接上 `DetailPane`，加上各自的狀態列，拿掉自己的 Refresh，傳入名稱以略過重複的標題。`Check all` 放在複製鈕左邊。驗證：各元件測試涵蓋規格中狀態列的內容、取不到的項目不顯示、Parked 與 Archived 沒有 `Check all`；`RoadmapPanel.test.ts` 通過
- [x] 3.4 `App.vue` 改成並排（design D4），刪除覆蓋用的常數與 `interactions.css` 對應的樣式；減少動態效果時只留淡入。驗證：`App.test.ts` 更新並通過，涵蓋打開後清單與詳情都在、Esc 與再點一次會收合、↑↓ 切換、收合後捲動位置不變
- [x] 3.5 四頁的 Refresh 一起更新清單與詳情，過程不清空（design D10）。驗證：store 測試涵蓋 `specs`、`archived`、`detail` 刷新時舊內容還在、有差異才換、項目消失時收合、失敗時內容留著
- [x] 3.6 打開一份超過 1000 行的 spec，量開合時的畫面更新。驗證：在瀏覽器錄效能，開合期間沒有單格超過 50ms；超過時照 design 的 Risks 處理並回報（由 gate 覆蓋）

## 4. 側欄與頁首

- [x] 4.1 新增 `src/stores/page-counts.ts`（design D7）與測試。驗證：測試涵蓋啟動後依序取得、取不到時為空、change 名稱集合有變才重取、只改任務不重取、切換專案後晚到的結果被丟棄、進入某頁後用該頁的結果
- [x] 4.2 新增 `PageNav.vue`，放進 `ProjectSwitcher.vue` 目前專案的 `li`；目前專案改用字重標示、不顯示數字；刪除 `PageHeader.vue`、`menuOpen`、`focusPageMenu`、`crumb-page`、`menu-item`。驗證：測試涵蓋規格「四頁列在目前專案底下」六個情境；搜尋不到被刪名稱
- [x] 4.3 拖曳與 Alt+↑↓ 時四頁跟著目前專案走，從四頁按下不會開始拖曳。驗證：`ProjectSwitcher.test.ts` 補上規格「拖曳專案時四頁跟著走」三個情境，原有案例全過
- [x] 4.4 `AppSidebar.vue` 照 design D1 重排，Add project 拿掉虛線框並與 Settings 放在底部；刪除 `side-item`。驗證：專案很多時只有清單捲動；沒有專案時不列出四頁；搜尋不到 `side-item`

## 5. 桌面版視窗

- [x] 5.1 照 design D9 改 `tauri.conf.json` 與 `capabilities/default.json`，側欄在 macOS 桌面版保留視窗按鈕的位置，三處容器加上拖動屬性。驗證：測試涵蓋在瀏覽器中不保留位置、在 macOS 的 Tauri 中保留；`cargo check` 通過
- [x] 5.2 用 `pnpm dev:app` 開桌面版檢查。驗證：三顆按鈕可按、不與記號重疊；側欄頂端、頁首、詳情按鈕那一排的空白處可以拖動視窗；連按兩下會放大；按鈕、分頁與拖曳 change 不受影響（使用者 2026-12-23 驗收通過）

## 6. Settings、狀態畫面與文件

- [x] 6.1 `SettingsModal.vue`、`WorkflowFileRow.vue` 照 design D1 重排：專案名稱旁直接是有顏色的狀態文字，Update 改成亮底深字。所有功能保留。驗證：`SettingsModal.test.ts` 的行為案例全過，新增 Update 的外觀與五種狀態的文字顏色
- [x] 6.2 `src/styles/markdown.css`：唯讀的勾選框降低不透明度，內文標題、任務每一項、勾選框與表格的間距照 prototype。驗證：`src/markdown/` 與 `src/styles/` 的測試通過
- [x] 6.3 更新文件：`docs/ui-structure-decisions.md` 的結構層與風格層；`openspec/config.yaml` 的詞彙墓碑加上「詳情與清單並排 ← slideover」「側欄的四頁入口 ← 麵包屑頁切換」；`CLAUDE.md` 若提到被改名的元件一併更新。驗證：兩份文件搜尋不到把麵包屑、slideover、卡片描述成現況的句子

## 7. 整合檢查

- [x] 7.1 搜尋 `src` 內是否還有不再使用的樣式、元件與 store 狀態。驗證：`panel-reveal`、`card-lift`、`REVEAL_WIDTH`、`menuOpen`、`focusPageMenu`、`PanelShell`、`PageHeader`、`ChangeCard` 都沒有結果（由 gate 覆蓋）
- [x] 7.2 在瀏覽器逐頁跟 prototype E 組比對：四頁的一般、載入中、沒有資料、讀取失敗，四種詳情，Parked 的詳情，Settings，900px 寬，名稱很長。同一情境兩邊各截一張放在一起。驗證：版面、尺寸與顏色一致，不同之處都在 design「跟 prototype 不同的地方」裡（由 gate 覆蓋）
- [x] 7.3 走一遍操作：打開與切換詳情、勾選任務、`Check all`、Park 與 Restore（按鈕與拖曳）、四頁切換、切換與拖曳專案、加入與移除專案、Refresh、Roadmap 的引用連結。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋）
- [x] 7.4 把 7.2 的對照圖交給使用者看。驗證：使用者明確說可以（使用者 2026-12-23 驗收通過）

## Workflow follow-up

- 合併規格時，手動改寫 `page-navigation`、`change-list`、`artifact-view`、`archived-view`、`specs-view`、`roadmap-view` 主規格的 Purpose：它們仍寫著麵包屑、卡片與覆蓋面板。
