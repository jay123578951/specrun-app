# Tasks

## 1. 還沒開始時沒有目前這段

- [x] 1.1 `currentSection()` 在一項都沒勾時回傳 `null`（design D1）。案例：全部沒勾、只有一段且沒勾、先勾了後面的分段時為第 1 段、一次勾完第 1 段時為第 2 段。驗證：`task-sections.test.ts` 通過
- [x] 1.2 `ChangeDetails.vue` 的 `Progress` 右上角在還沒開始時寫 `3 sections`／`1 section`，全部做完時照舊不寫（design D2）。案例：橫條沒有黃色、每段灰圈與一般字重、沒有 `aria-current`、勾第一項與取消後立即切換、Parked 與封存相同。原本「還沒勾任何一項：第 1 格也是黃的」改成新的規則。驗證：`ChangeDetails.test.ts` 通過
- [x] 1.3 切換選單的第二行照新的規則，不改 `ChangeSwitcher.vue`。案例：進行中 0/8 只寫 `Not started`、Parked 0/5 沒有第二行、做到一半的 Parked 仍寫分段。驗證：`ChangeSwitcher.test.ts`、`normalize-parked.test.ts`、`detail.test.ts` 通過
- [x] 1.4 `docs/ui-structure-decisions.md` 的切換選單與右欄兩段補上還沒開始時的樣子。驗證：兩段的內容與規格一致

## 2. 分段全部列出，放不下時底部淡出

- [x] 2.1 把 `ProjectSwitcher.vue` 判斷要不要淡出的程式移到 `src/utils/` 的共用檔案，清單出現時開始量、消失時停止（design D3）。左側清單的樣子不變。驗證：新檔案的測試通過，`ProjectSwitcher.test.ts` 不修改就通過
- [x] 2.2 `ChangeDetails.vue` 拿掉 `3 more sections`，目前這段與後面的分段全部列出，做完的照舊收成一行。案例：後面有 4、5、8 段時都全部列出、展開與收起做完的分段、換到另一筆恢復收起並回到最上面、Restore 後維持展開。原本測試收合與展開後焦點的案例改成新的規則。驗證：`ChangeDetails.test.ts` 通過
- [x] 2.3 分段清單接上 2.1 的淡出，不顯示捲軸，放不下時 Tab 可以停在清單上；`Progress` 的最少高度改為 174px（design D3、D4）。案例：放得下不淡出、放不下才淡出、捲到底不淡出、剩不到 1px 視為捲到底、展開做完的分段後重新判斷、從沒有任務的 change 換到有任務的也會判斷、放得下時 Tab 不會停在清單上。驗證：`ChangeDetails.test.ts` 通過
- [x] 2.4 `docs/ui-structure-decisions.md` 右欄那段的「最多 4 段」改成全部列出，補上底部淡出與最少高度。驗證：內容與規格一致

## 3. 整合檢查

- [x] 3.1 用暫存的測試專案在瀏覽器走一遍：打開還沒勾的 change、展開切換選單、勾第一項、取消、勾完第 1 段，再打開還沒勾的 Parked 與封存。驗證：都符合規格，並截圖給使用者看（由操作流程驗證覆蓋，已通過）
- [x] 3.2 用有 11 段的 change 走一遍：一般高度、矮到清單放不下、矮到整個右欄要捲動，各截一張圖，並用滑鼠與鍵盤把清單捲到底。驗證：都符合規格，最矮時有兩行看得清楚，Git 區的按鈕都按得到，並截圖給使用者看（由操作流程驗證覆蓋，已通過）
- [x] 3.3 `pnpm test`、`pnpm lint`、`pnpm typecheck` 都沒有錯誤。驗證：三個指令的輸出（由全部測試覆蓋，已通過）
