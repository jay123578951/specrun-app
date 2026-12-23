# Proposal

## Why

上一個 change（`2026-12-23-refresh-visual-foundation`）只換了顏色、按鈕、線條與字體，排法沒有動。使用者看過後指出，畫面仍然是在原版上修補，成品要跟選定的 prototype E 組完全一樣。

差別不只是外觀。現在打開詳情會蓋住清單的數字與時間；要換頁得先打開頁首的下拉；每筆 change 是一張約 100px 高的卡片，一個畫面只看得到六筆左右。

prototype 在本機的 `docs/ui-prototype/`，用瀏覽器開 `index.html#v=e&p=changes&s=normal&t=proposal&c=1`。

## What Changes

- **清單**：卡片改成沒有框的清單列。每一筆左側有狀態圖示，接著是名稱、一行摘要、進度數字與時間。長進度條拿掉。
- **狀態圖示**：進行中是圓圈裡有一塊扇形，做越多填越滿；完成是實心圓打勾；還沒開始是空心圓；沒有任務是虛線圓；Blocked 是橘色圓加橫線。
- **名稱太長**：清單省略中間、保留最後一段；詳情完整換行。
- **詳情**：點開後清單縮窄成左邊一塊面板，詳情是右邊另一塊，不再蓋住清單。
- **詳情的版面**：最上面一排全是按鈕（收合、分頁、複製）。下面依序是大字名稱、一行狀態、內文，一起捲動。
- **詳情的分頁**：底線改成兩端半圓的按鈕，還沒建立的檔案只有外框。
- **詳情的 Refresh 拿掉**：清單的 Refresh 會一起更新兩邊，更新時不再清空內容。
- **重複的標題**：內文第一行如果只是名稱加上 proposal、design 這類字，就不顯示。檔案不改。
- **四頁切換**：移進側欄，列在目前專案底下，附圖示與數量。頁首的下拉選單拿掉。
- **頁首**：只有頁名與圓形 Refresh，捲動時留在原位。
- **側欄**：Add project 拿掉虛線框，跟 Settings 一起放在最底部。
- **桌面版視窗**：關閉、縮小、放大三顆按鈕併進側欄最上方，沒有獨立的標題列；視窗頂端的空白處可以拖動視窗。
- **Settings、空狀態、讀取失敗、載入中**：照 E 組的樣子重排，功能不減少。
- **搬移中的提示**：一筆 change 還在 Park 或 Restore 時，其他筆的按鈕會呈現停用並說明原因。現在是按了沒反應。

不在這次範圍：

- 亮色主題
- App 在 Dock 的圖示
- 清單的搜尋、篩選與排序切換

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `visual-language`：新增狀態圖示與名稱省略方式；主區在詳情開啟時分成兩塊面板；目前的專案改用字重標示；分頁與 Settings 的 Update 納入按鈕規則。
- `change-list`：每一筆的內容、摘要行數、佔位列、動作按鈕、手動刷新的範圍、側欄的組成；新增搬移進行中的限制提示。
- `artifact-view`：詳情由覆蓋改成並排；版面、狀態列、分頁、開合動畫、重複標題、刷新方式。
- `archived-view`、`specs-view`、`roadmap-view`：清單每一筆的內容與詳情，跟著 change 的規則走。
- `page-navigation`：麵包屑與下拉換成側欄的四頁入口與新的頁首；新增各頁數量的取得與更新時機。
- `project-management`：目前專案的數字改由 Changes 那一項顯示；拖曳專案時四頁跟著走。
- `desktop-shell`：視窗按鈕併進側欄、拖動視窗。
- `brand-mark`：品牌列的高度。
- `app-settings`：流程檔每一列的狀態文字與版本號的位置。

## Impact

- `src/App.vue`、`src/components/` 的清單、詳情、側欄、頁首與 Settings 元件；`PageHeader.vue`、`PanelShell.vue`、`ArtifactTabs.vue`、`ChangeCard.vue` 會大改或換掉
- `src/stores/`：頁面切換的狀態簡化，新增各頁數量；`specs`、`archived` 的刷新一起更新詳情
- `src/markdown/render.ts`：略過重複的標題
- `src/styles/`、`uno.config.ts`：新的底色與共用樣式，刪掉不再使用的
- `src-tauri/tauri.conf.json`、`src-tauri/capabilities/default.json`：標題列樣式與拖動視窗的權限
- 不新增套件，不改讀寫檔案的方式與 gateway 介面
