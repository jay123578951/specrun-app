# Tasks

## 1. 分頁狀態與入口

- [x] 1.1 照 design D2、D3 在 `src/stores/settings.ts` 新增 `tab`、`cliBroken`、`connectionAlert`，`open()` 改為接受要停在哪一頁。先在 `settings.test.ts` 寫案例：不傳時停在 `updates`；上次停在 `connection` 再打開仍是 `updates`；三個清單 store 任一個 `cliUnavailable` 時停在 `connection`；有指定時照指定；打開後才得知跑不動時 `tab` 不變；輸入的路徑驗證失敗但原本的可用時 `connectionAlert` 為 false；沒有目前專案且沒接上時為 false；結果還沒取得時為 false。驗證：`settings.test.ts` 通過
- [x] 1.2 `ChangeList.vue`、`SpecsView.vue`、`ArchivedView.vue` 的 openspec 跑不動提示改傳 `'connection'`，`ArchivedView.vue` 的版本太舊提示改傳 `'updates'`，側欄維持不傳。驗證：`ArchivedView.test.ts` 兩種提示各自停在對的分頁，`AppSidebar.test.ts` 通過

## 2. 視窗與兩頁內容

- [x] 2.1 照 design D1、D4 把 `SettingsModal.vue` 的內容搬到 `SettingsUpdates.vue` 與 `SettingsConnection.vue`，加上分頁列。這一步只搬位置，文字先不改。`SettingsModal.test.ts` 的案例依內容所在的分頁先切過去再查，不刪案例。新增案例：左右方向鍵切換且焦點跟著走；`Updates` 沒有路徑、偵測模式與診斷資訊；換頁再回來輸入中的路徑仍在；沒有任何動作按鈕時 Tab 仍留在視窗內；分頁列沒有 `data-tauri-drag-region`。驗證：`SettingsModal.test.ts` 通過
- [x] 2.2 照 design D5 把視窗改成固定高度，切換分頁時捲回頂端。驗證：起 dev server，在 1280×800 與 900×600 兩種視窗大小來回切換分頁，視窗與分頁按鈕的位置不動，內容放不下時只有內容區捲動
- [x] 2.3 照 design D3 在 `Connection` 分頁按鈕與 Live refresh 那一項加上警示圖示與輔助工具讀得到的文字。驗證：`SettingsModal.test.ts` 新增「跑不動」「有專案但沒接上」「沒有專案」「修好後消失」四個案例並通過

## 3. Updates 的三個區塊

- [x] 3.1 `SettingsAppUpdate.vue` 照規格「specrun 區塊」改成一行：`specrun 0.8.0` 接狀態與按鈕，失敗的原因與按鈕接在下面。更新測試中的文字。驗證：檢查中、最新、有新版、下載中、等待重新開啟、失敗、無法檢查、瀏覽器形態八種狀態的案例都通過
- [x] 3.2 openspec 那一行照規格「更新檢查結果的呈現」與「openspec 跑不動時 Updates 的呈現」改寫，版本接在名稱後面，並加上 `Fix connection`。驗證：還沒取得、檢查中、有新版、最新、低於 1.14、無法檢查、跑不動各有案例；按 `Fix connection` 後停在 `Connection` 且焦點在該分頁按鈕上
- [x] 3.3 照 design D6 做 `Copy command` 與顯示完整指令的浮層。驗證：案例確認複製的內容是完整指令、成功與逾時復原、沒有指令時不出現按鈕、`aria-describedby` 指向完整指令；畫面上用滑鼠與鍵盤各看一次，最長的指令沒有被裁掉
- [x] 3.4 `WorkflowFileRow.vue` 沒有版本時不顯示 `-`，刪除流程檔區的灰色說明；openspec 路徑設定的灰色說明留在 `Connection`。驗證：`SettingsModal.test.ts` 中沒有版本號的案例改為不出現 `-` 並通過
- [x] 3.5 `README.md` 提到 Settings 的 `What's new` 與 `Download manually` 兩處，改成說明在 `Updates` 分頁最上面的 specrun 那一行。驗證：照 README 的步驟在畫面上找得到

## 4. 整合檢查

- [x] 4.1 起 dev server 走一遍：從側欄打開、從 openspec 跑不動的提示打開、從版本太舊的提示打開、手動指定路徑並套用、更新一個落後的流程檔途中切換分頁、Esc 與點遮罩關閉。驗證：都符合規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋：操作流程驗證與全部測試）
- [x] 4.2 截下 `Updates`（有新版與全部正常各一張）、`Connection`（自動、手動、跑不動各一張）交給使用者看。驗證：使用者明確說可以，要調整高度時同步改 design D5
