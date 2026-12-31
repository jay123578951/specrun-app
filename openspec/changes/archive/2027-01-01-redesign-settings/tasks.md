# Tasks

**交付條件**：第 5 段沒有全部通過之前，不能回報完成，也不能封存。做法與標準見 design「對照 prototype」。

## 1. 外框與共用的排版

- [x] 1.1 `tokens.css`、`uno.config.ts` 加上 design D6 的三個顏色。案例：三個顏色的值；`text-3`、`done`、`attention`、`error` 在每組的底色上不低於 4.5:1；`text` 在 `settings-selected`、`text-3` 在 `row-hover` 上不低於 4.5:1。驗證：`tokens.test.ts` 通過
- [x] 1.2 新增 `SettingsGroup.vue`、`SettingsRow.vue`，尺寸照 design D1、D6。案例：名稱與說明在左、值與按鈕在右；沒有說明時名稱上下置中；名稱太長時截斷，不推走右邊；下面可以接內容；第一項上面沒有線。驗證：`SettingsRow.test.ts` 通過
- [x] 1.3 新增 `utils/short-path.ts`，照 design D4。案例：個人資料夾換成 `~`；剛好等於與超過上限；中間省略後最後的檔名完整；只有一段很長的檔名；推算不出個人資料夾；不在個人資料夾；路徑剛好是個人資料夾；開頭相似但不是個人資料夾（`/Users/demo2`）。驗證：`short-path.test.ts` 通過
- [x] 1.4 `SettingsModal.vue` 改成左邊的分類，照 design D3；`SettingsTab` 換成四類，`open()` 不收參數，四個開啟 Settings 的地方一起改。案例：從側欄與三頁的提示打開都停在 `openspec`；換到 `About` 後關掉再打開也是；↑↓ 切換、兩端不繞回、←→ 與帶修飾鍵時不切換；換分類後從頂端開始；連續按 Tab 留在 Settings 內；兩種警示各在哪一類、輔助工具讀得到；688px 與 689px 寬的樣子。驗證：`SettingsModal.test.ts`、`settings.test.ts` 通過

## 2. 四類的內容

- [x] 2.1 `stores/settings.ts` 的路徑狀態照 design D2。案例：按 `Change` 帶入生效的路徑；`Cancel`、套用成功、偵測完成、重新打開 Settings 後收起；換分類時留著；驗證失敗時 `status` 仍是原本的結果；改動輸入後訊息消失；晚到的舊回應不蓋掉新的。驗證：`settings.test.ts` 通過
- [x] 2.2 新增 `SettingsOpenspec.vue`，照規格「CLI 路徑的兩種模式」「驗證結果就地呈現」「更新檢查結果的呈現」「openspec 跑不動時的呈現」與 design D7。案例：規格的每個情境；還沒取得結果時三項都是 `—`；不能用時的順序；手動指定的路徑失效；進行中按鈕不能按；收起後焦點在 `Change`；`Copy command` 的提示框、複製成功與被拒絕。驗證：`SettingsOpenspec.test.ts` 通過
- [x] 2.3 新增 `SettingsProjects.vue`，`WorkflowFileRow.vue` 改用新的排法。案例：規格「各專案流程檔版本一覽」「逐一更新專案流程檔」「沒有版本號的流程檔的呈現」的每個情境；1 個其他專案時寫 `1 project`；都沒有落後時寫 `None behind CLI`；openspec 不能用時不寫落後的數量。驗證：`SettingsProjects.test.ts` 通過
- [x] 2.4 新增 `SettingsAbout.vue`。案例：規格「Specrun 區塊」「看這版改了什麼與手動下載」「唯讀診斷資訊」「開啟所在位置不可用時的呈現」的每個情境；路徑用短的寫法，輔助工具讀得到完整的。驗證：`SettingsAbout.test.ts` 通過
- [x] 2.5 拿掉 `SettingsUpdates.vue`、`SettingsConnection.vue`、`SettingsAppUpdate.vue`，更新 `README.md` 三處（兩處說明與檔案位置）。案例：原本 `SettingsModal.test.ts` 的每一條都搬到新的測試，或註明對應到哪一條移除的規格。驗證：對照清單沒有遺漏；`src` 與 `README.md` 搜尋不到 `Fix connection`、`Updates` 分頁與 `Connection` 分頁

## 3. AI 工具

- [x] 3.1 `AI_TOOLS` 改名稱並加上 `product`，照 design D5。案例：工具清單、Ask 的查詢過程與失敗、commit 彈窗、專案介紹的失敗原因寫 `Claude`、`OpenAI`；以前問過的題目也是；安裝說明與終端機裡的文字寫 `Claude Code`、`Codex`。驗證：`ai-tools.test.ts`、`terminals.test.ts`、`AskTurn.test.ts`、`GitCommitDialog.test.ts`、`ProjectIntrosDialog.test.ts` 通過，並逐一看過 `src` 裡 `Claude Code` 與 `Codex` 的搜尋結果
- [x] 3.2 `AiToolList.vue`、`SettingsAiTools.vue` 改用新的排法，`Check again` 移到標題右邊。案例：五種狀態的文字與顏色；不能選的圓點比較淡，選定的那家登出後圓點仍選著；等待登入、取消中；登入失敗與沒安裝的指令；檢查中再按沒有反應、焦點不掉；四個使用的地方行為都不變。驗證：`AiToolList.test.ts`、`AskComposer.test.ts`、`GitCommitDialog.test.ts`、`ProjectIntrosDialog.test.ts` 通過

## 4. 文件與整合檢查

- [x] 4.1 更新 `docs/ui-structure-decisions.md` 的 Settings、AI 工具與色票，以及 `openspec/config.yaml` 的詞彙墓碑（Settings 左邊的分類 ← Updates、Connection 分頁）。驗證：兩份的內容與規格一致
- [x] 4.2 用暫存的測試專案在瀏覽器走一遍，開發伺服器照 `openspec/config.yaml` 的起法：打開 Settings、逐一換分類、改路徑、驗證失敗、取消、重新偵測、更新一個落後的專案、開著詳情按 Esc、只用鍵盤走完。驗證：都符合規格（由 gate 覆蓋：操作流程驗證）
- [x] 4.3 `pnpm test`、`pnpm lint`、`pnpm typecheck` 都沒有錯誤。驗證：三個指令的輸出（由 gate 覆蓋：全部測試）

## 5. 對照 prototype 最終版本

- [x] 5.1 截 prototype 的基準圖，再照 design「對照 prototype」把每一種畫面截兩邊的圖並排，用程式量位置、寬高、字級與顏色。驗證：沒有跳過任何一種，每種都有數字
- [x] 5.2 逐項處理差異：表內的標明是哪一列，其餘的修到對齊後重新量。驗證：表以外的差異為零
- [x] 5.3 截 Ask、commit、專案介紹三處的工具清單，新舊並排。驗證：不超出彈窗、不蓋住按鈕，兩個工具都有說明文字時也放得下
- [x] 5.5 驗收後的重排，照 design 決策 7–9 與 D6：改路徑換成一頁；失敗與需要動手的項目用同一種排法，`AiToolList` 用到的四個地方一起改；`docs/ui-structure-decisions.md` 跟著更新。案例：規格「CLI 路徑的兩種模式」「驗證結果就地呈現」「Settings 每一項的排法」「看這版改了什麼與手動下載」的每個情境；換分類再回來仍停在改路徑；Esc 關閉整個 Settings。驗證：相關測試通過；design 列出的 10 種畫面照新的比較圖量過，表以外的差異為零
- [x] 5.6 openspec 的升級指令直接寫在 `Version` 下面，跟 AI 工具清單用同一種指令框，拿掉 `Copy command` 與提示框；`docs/ui-structure-decisions.md` 跟著更新。案例：規格「更新檢查結果的呈現」的每個情境；指令很長時換行；`openspec` 不能用時不顯示。驗證：相關測試通過；1-2、2-3 照 `一堆文字的重排.html` 量過，表以外的差異為零
- [x] 5.4 把並排圖打開給使用者看，並請使用者在桌面版看過圓點與上緣淡出。驗證：使用者看過並明確說可以，同意保留的寫進 design 的表

## Workflow follow-up

- `rename-ask-to-ask-ai` 也會改 `docs/ui-structure-decisions.md` 與詞彙墓碑，一次只做一筆，後做的從最新的 `main` 開分支。
- 拿到 Anthropic 與 OpenAI 的同意之後，才另外談要不要放標誌。
