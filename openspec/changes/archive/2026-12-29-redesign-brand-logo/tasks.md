# Tasks

**定案的樣子**：以 `assets/app-icon.svg`、`assets/brand-mark.svg`、`assets/motion-demo.html` 為準。外形與顏色不要自行調整，覺得不對時停下來問使用者。

**前置條件**：`connect-ai-tools` 已經封存。還沒封存就不要開始。

**交付條件**：第 4 段沒有全部通過之前，不能回報完成，也不能封存。

## 1. App 圖示

- [x] 1.1 照 design D1 把 `assets/app-icon.svg` 複製到 `src-tauri/app-icon.svg`，改 `build:icon`，移除 `.gitignore` 的 `src-tauri/app-icon.png`。驗證：執行 `pnpm build:icon` 後，`src-tauri/icons/` 仍是原本的 16 個檔名，沒有 `64x64.png`、`android/`、`ios/`
- [x] 1.2 刪除 `scripts/build-app-icon.ts` 與測試，清掉 `vitest.config.ts` 裡提到它的地方，新增 D1 說的圖示檢查。驗證：新測試通過；把 `icon.png` 暫時換成沒有透明角落的圖時會失敗
- [x] 1.3 把 `icon.png`、`128x128.png`、`32x32.png` 與 `assets/app-icon.svg` 並排截圖。驗證：同一個構圖，玻璃的模糊與亮邊都在（由 gate 覆蓋：操作流程驗證）

## 2. 側欄的企鵝

- [x] 2.1 照 design D5 把 `parseHexColor` 與 `RgbColor` 搬到 `src/utils/hex-color.ts` 並改引用處。驗證：既有測試不改斷言就通過，`pnpm typecheck` 沒有錯誤
- [x] 2.2 照 design D4 在 `tokens.css` 新增四個顏色，並更新 `docs/ui-structure-decisions.md`：色票表、強調色的用途（兩處）、最後那段品牌記號與圖示腳本的說明。驗證：`tokens.test.ts` 通過，文件中不再寫品牌記號使用強調色
- [x] 2.3 照 design D3 新增 `src/utils/brand-gradient.ts`。案例：`t = 0` 等於定案的漸層；任何時間兩端的顏色都不變；`t` 與 `t + 10` 相同；一輪之內顏色位置由尾到嘴不會倒退。驗證：新的測試檔通過
- [x] 2.4 照 design D2、D3 改寫 `BrandMark.vue`。案例：掛上時就有完整的顏色、減少動態時不啟動、執行中切換減少動態、看不見時停止、恢復時接上當下時刻、卸下時移除監聽、`aria-hidden`、每秒最多更新 20 次。驗證：元件測試通過
- [x] 2.5 調整 `AppSidebar.vue` 的間距並改 `states.test.ts` 的品牌記號案例。驗證：在瀏覽器量到品牌列高 70px、記號 38×38、`Projects` 的位置跟改之前相同
- [x] 2.6 刪除 `orb-engine.ts`、`orb-color.ts` 與測試，清掉 `eslint.config.js` 裡為它們開的例外。驗證：全專案搜尋不到 `orb-engine` 與 `orb-color`（`openspec/changes/` 與不進版本控制的本機打樣 `docs/ui-prototype/` 除外），`pnpm lint` 沒有錯誤
- [x] 2.7 在 `openspec/config.yaml` 的詞彙表加一行：企鵝記號 ← 刻度環、終端機提示符號。驗證：`openspec context --json` 沒有錯誤

## 3. 名字改成 Specrun

- [x] 3.1 `connect-ai-tools` 封存後，把「Settings 的分頁」整條加進這個 change 的 `app-settings` 規格，只把 `specrun` 改成 `Specrun`。驗證：`openspec validate redesign-brand-logo --strict` 通過
- [x] 3.2 改 App 裡提到自己的文字：側欄、Settings、各頁的說明、`ask-claude.ts`、`web-gateway.ts` 的兩則錯誤訊息、`index.html`。驗證：相關測試的預期文字更新後通過；搜尋 `src/`、`server/` 剩下的 `specrun` 都是路徑、資料夾、專案名稱、網址、註解或程式內部的識別字串
- [x] 3.3 照 design D6 改 `tauri.conf.json` 與 `release.ts`。驗證：`release.test.ts` 通過；`identifier`、`Cargo.toml` 與設定檔的資料夾沒有變動
- [x] 3.4 更新 `README.md` 的 App 名稱、檔名與指令，以及 `docs/ui-structure-decisions.md` 的示意圖與名字。README 說明用自動更新的人檔名會維持小寫。驗證：README 的每一條指令都用新檔名，GitHub 網址不變
- [x] 3.5 照 design D6 對齊 `fix-first-install` 的檔名。驗證：安裝指令下載的檔名與 `release.ts` 產出的相同

## 4. 整合檢查

- [x] 4.1 起 dev server，在 1280×800 與 900×600 截圖，跟 `assets/motion-demo.html` 的 38px 版本比對。驗證：符合這個 change 的規格，`pnpm test`、`pnpm lint`、`pnpm typecheck` 沒有錯誤（由 gate 覆蓋：操作流程驗證、全部測試）
- [x] 4.2 產出桌面版的 `.app`，在桌面視窗確認漸層、遮罩、翅膀的半透明與流動都正確，並量側欄在改前、改後的 CPU 用量。驗證：畫面與瀏覽器一致，兩個數字寫進 design 的 Risks
- [x] 4.3 測試更新。用測試用的金鑰與本機的下載位置，從名稱是小寫的版本更新到新版；另外測一次手動拖曳取代。只在暫存資料夾操作，不動使用者 `/Applications` 裡的 App，也不發佈到 GitHub。驗證：符合「從名稱是小寫的舊版更新」，兩種方式都沒有多出第二份；結果寫進 design D6
- [x] 4.4 請使用者看桌面版的側欄，以及 Dock、Finder 清單、Cmd-Tab 裡的圖示與名字。驗證：使用者明確說可以

## Workflow follow-up

- 同步規格時，一併改寫 `openspec/specs/brand-mark/spec.md` 的 Purpose。現在的內容在描述刻度環與終端機提示符號。
