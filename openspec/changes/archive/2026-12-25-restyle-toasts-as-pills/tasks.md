# Tasks

**交付條件**：提示與彈窗要對齊 prototype 的最終版本，做法與標準見 design「對照 prototype」。第 5 段沒有全部通過之前，不能回報完成，也不能封存。

## 0. 對照的基準

- [x] 0.1 照 design「對照 prototype」打開 prototype，把 8 種畫面在兩個大小各截一張，放在 `.claude/debug/toasts-reference/`，並記下 `src/`、`public/`、`data/` 各檔案的 `shasum`。之後指紋變了，以基準圖為準。驗證：16 張圖都在、右欄都是收起的，`git status` 看不到這些檔案

## 1. 提示的規則

- [x] 1.1 照 design D2 在 `src/stores/changes.ts` 改計時：只有沒附原因的才計時，加上 `holdToasts()`、`releaseToasts()`。先在 `changes.test.ts` 用假時鐘寫案例：一句話的 6 秒後消失；有附原因的 60 秒後仍在；暫停 10 秒不消失、放開後再過 6 秒才消失；暫停期間新出現的也不消失；手動關閉只影響那一則。驗證：`changes.test.ts` 通過
- [x] 1.2 照 design D1 加上 `source`、取代、上限三則與 `resolveToasts()`，接上重新整理與 Park／Restore。案例：重新整理連續失敗兩次只有一則且原因是第二次的；第四則擠掉最舊的；`load()` 或 `loadSilently()` 成功後 `Refresh failed.` 消失；`add-login` Park 失敗後 `fix-header` 成功，前者仍在；同一筆 Restore 成功後消失。驗證：`changes.test.ts` 通過
- [x] 1.3 照 design D1 在 `src/stores/detail.ts` 接上勾選任務的 `source`，單顆與批次都要。案例：寫入失敗後再試一次成功，提示消失；別的 change 勾選成功不影響。驗證：`detail.test.ts` 通過
- [x] 1.4 照 design D1 加上 `clearToasts()`，在 `src/stores/projects.ts` 的 `adopt()` 確定換了專案後呼叫。案例：換專案後舊提示消失；切換失敗時舊提示保留並多一則失敗；重複加入專案的告知沒有被清掉。驗證：`projects.test.ts` 通過
- [x] 1.5 照 design D5 改 `load()`：清單是空的就不發提示。案例：第一次載入失敗時 `blockingError` 有值且沒有提示；清單有內容時重新整理失敗，清單保留且有一則提示。驗證：`changes.test.ts` 通過

## 2. 完整原因的彈窗

- [x] 2.1 照 design D6 寫組出複製文字的函式與測試。案例：有專案時含路徑、提示文字與完整原因；沒有專案時沒有路徑；原因有多行時換行保留。驗證：新的測試檔通過
- [x] 2.2 照 design D3 新增 `ToastDetails.vue`，內容為提示文字、專案名稱、完整原因、`Close` 與 `Copy for Claude`。測試補上 `showModal()` 的替身。案例：四種關閉方式中的 `Close`、關閉鈕、點外面會關；點內容不會關；彈窗內的 `keydown` 不會傳到 `window`；打開期間原本的提示被收掉，彈窗內容仍在；複製成功顯示 `Copied` 並復原，剪貼簿被拒時不顯示。驗證：`ToastDetails.test.ts` 通過，並對照基準圖 7、8

## 3. 膠囊的外觀

- [x] 3.1 照 design D4 在 `tokens.css` 新增 `--sr-toast`，在 `uno.config.ts` 新增對應的顏色與圓角。`tokens.test.ts` 加上：三階文字在這個底色上不低於 4.5:1，`error` 不低於 3:1。驗證：`tokens.test.ts` 通過
- [x] 3.2 照 design D2、D4 改寫 `ToastStack.vue` 的外觀、位置、圖示、`Show details` 與暫停的判斷。新增 `ToastStack.test.ts`，案例：有附原因的才有 `Show details`；失敗為 `alert`、告知為 `status`；滑鼠移入與焦點移入都會暫停，兩者都離開才放開；用鍵盤關掉一則後，其餘一句話的提示仍會在 6 秒後消失。`typography.test.ts` 的錯誤原文改從彈窗檢查。驗證：兩個測試檔通過，並對照基準圖 1 到 6
- [x] 3.3 更新 `docs/ui-structure-decisions.md` 提到 toast 的段落（錯誤呈現、色票表、不畫按鈕底的例外、點擊面積、圓角、線條），以及 `tokens.css` 開頭與 `--sr-surface` 的註解。驗證：搜尋 `toast`，每一處都跟實際畫面一致

## 4. 整合檢查

- [x] 4.1 起 dev server 在瀏覽器走一遍：連結打不開、重複加入專案、重新整理失敗後再成功、勾選任務失敗、換專案、三則同時出現、Settings 開著時出現提示；用鍵盤打開彈窗，確認 Tab 留在裡面、Esc 只關彈窗、焦點回到 `Show details`；視窗 1280×800 與 900×600 各看一次。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由操作流程驗證與全部測試覆蓋）

## 5. 對齊 prototype 才能交付

- [x] 5.1 把 App 的 8 種畫面在兩個大小各截一張，跟基準圖並排。用程式量兩邊膠囊、圖示、文字、`Show details`、關閉鈕、彈窗、標題、原因區與按鈕的寬高、間距、離底部的距離、字級與顏色，列出所有差異。驗證：8 種畫面、兩個大小都有並排圖與量到的數字，沒有跳過任何一種
- [x] 5.2 逐項處理 5.1 的差異：在 design「跟 prototype 刻意不同的地方」裡的標明是哪一列，其餘的改程式後重新截圖、重新量。驗證：表以外的差異為零，寬高與間距相差都在 2px 以內
- [x] 5.3 兩邊實際操作一遍並比對：出現、6 秒後消失、滑鼠停留與移開、三則一起、打開與關閉彈窗。驗證：行為與時間相同，不同的已照 5.2 處理
- [x] 5.4 把並排圖與刻意不同的清單交給使用者看，並請使用者在桌面版確認一次彈窗的 Esc 與複製。驗證：使用者明確說可以。使用者指出的差異改完後，從 5.1 重跑受影響的畫面
