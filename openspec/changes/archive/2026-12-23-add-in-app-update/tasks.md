# Tasks

## 1. 先確認 macOS 放不放行

這一組不改專案的檔案，測試用的副本放在專案外的暫存位置。需要人在電腦前看系統提示。

- [x] 1.1 在專案外的副本做出兩個版本的測試 App（例如 0.0.1 與 0.0.2），名稱與 identifier 都跟正式版不同，不動到已安裝的 specrun。使用臨時金鑰與本機網址，只含「查新版、下載並換掉、重新開啟」三個按鈕，並能切換幾個畫面。驗證：0.0.1 裝進 `/Applications` 後打得開，且查得到 0.0.2
- [x] 1.2 模擬真實使用者：替 0.0.1 加上下載標記再以 `xattr -d` 移除，打開後更新到 0.0.2。驗證：記錄以下五項的實際結果，寫進 design.md「刻意留待實測」：系統有沒有跳提示、換掉後還開著的 0.0.1 能不能繼續切換畫面、按重新開啟後是不是 0.0.2、直接關掉再開是不是 0.0.2 且沒有出現「已損毀」、更新後有沒有再次詢問資料夾權限
- [x] 1.3 依 design.md 的結果對照表決定是否繼續。不是「兩項都通過」時停下來回報，不往下做。驗證：design.md 寫有結論；測試 App 已從 `/Applications` 移除

## 2. 準備金鑰與套件

- [x] 2.1 **由使用者執行**：產生金鑰（`pnpm tauri signer generate -w ~/.tauri/specrun.key`）、把密碼存進鑰匙圈（`security add-generic-password -a "$USER" -s specrun-updater -w`）、把金鑰檔與密碼另外備份。agent 不經手密碼。驗證：使用者確認已備份；`~/.tauri/specrun.key.pub` 存在；`security find-generic-password -s specrun-updater` 找得到項目（不加 `-w`，不印出密碼）
- [x] 2.2 `tauri` 升到 2.13 以上，`tauri-build`、`@tauri-apps/api`、`@tauri-apps/cli` 一併對齊，`rust-version` 改為套件要求的版本。驗證：`cargo test`、`pnpm test`、`pnpm typecheck` 通過；桌面視窗能打開，清單、詳情、勾選、park 拖曳、加入專案、拖動視窗照常
- [x] 2.3 加入 `tauri-plugin-updater`（2.13.2 以上）：在 `lib.rs` 註冊，`tauri.conf.json` 填入公開金鑰與查詢網址（design D7），`capabilities/default.json` 加上查詢、下載、安裝所需的權限並更新說明文字；新增重新開啟的 Rust 指令。驗證：`cargo test` 通過；沒有設定金鑰環境變數時 `pnpm tauri build` 仍能完成（design D6）

## 3. 查新版與安裝

- [x] 3.1 `src/api/types.ts` 新增型別與 `OpenSpecGateway` 的三個方法；桌面形態直接 `invoke` 更新套件的指令，瀏覽器形態與開發模式回「不支援」（design D8）。驗證：新增的測試涵蓋有新版、沒有新版、逾時或錯誤、下載進度的累加、沒有總大小、下載失敗、安裝失敗、兩種「不支援」都沒有發出請求；`pnpm vitest run src/api` 通過
- [x] 3.2 新增 `src/stores/app-update.ts`：狀態轉換（design D8）與檢查時機（design D9）。驗證：以假計時器測試並通過：打開時查一次、滿 6 小時再查、睡眠 8 小時後視窗可見即查、沒查成時 30 分鐘後再查、沒查成時保留已知的新版、下載中與等待重新開啟時不查、下載中重複觸發只下載一次、失敗後 Retry 會重查並下載較新的版本
- [x] 3.3 `App.vue` 啟動時開始檢查，`settings.open()` 時觸發檢查。驗證：`src/App.test.ts` 與 `src/stores/settings.test.ts` 補案例並通過：啟動時查一次且不影響 change 清單載入、每次打開 Settings 各查一次、App 卸載後計時器清除

## 4. 畫面

- [x] 4.1 側欄更新列元件，放在 `AppSidebar.vue` 的 Settings 上方，沿用 `side-action` 的外觀。四種狀態與文案照 `app-update`「側欄的更新列」「下載新版」「更新失敗」。驗證：元件測試通過：沒有新版時不輸出任何元素、四種狀態的文案、下載中不能再觸發、狀態改變讀得出來、Enter 可觸發
- [x] 4.2 Settings 的 `specrun` 區塊，放在最上方；Environment 區移除 App version。`What's new` 與 `Download manually` 走既有的開啟網址通道，打不開時沿用既有的提示。驗證：`src/components/SettingsModal.test.ts` 補案例並通過，逐條對應 `app-settings`「specrun 區塊」與「看這版改了什麼與手動下載」的情境；既有的樣式檢查測試仍通過
- [x] 4.3 在瀏覽器以假資料走查各狀態的畫面。驗證：寬窗與 960px 以下兩種寬度各截一張側欄與 Settings，文字沒有截斷或重疊；開啟系統的「減少動態效果」後沒有持續轉動的圖示

## 5. 發版指令

- [x] 5.1 `scripts/release.ts` 與 `package.json` 的 `release` 指令，順序與檢查項目照 design D7。檢查、產生 `latest.json` 寫成可單獨測試的函式，另提供只打包不上傳的選項。驗證：`scripts/release.test.ts` 通過，涵蓋版本號不同、有未提交的修改、該版本已發佈、缺金鑰、缺更新說明時各自中止並說明原因，以及 `latest.json` 的內容；輸出中不含密碼
- [x] 5.2 以只打包不上傳的選項實際執行一次。驗證：產出 dmg、更新用的壓縮檔、簽名與 `latest.json`；`latest.json` 的簽名與簽名檔內容相同
- [x] 5.3 README：「更新」改寫為在 App 內更新，保留手動更新的步驟給 0.7.1 以前的版本與更新失敗時使用；「開發」補上發版步驟、金鑰位置，以及金鑰遺失的後果。`ROADMAP.md` 觀察項「簽章公證＋自動更新」改寫為兩者不綁定。驗證：README 不再出現「specrun 不會自己更新」；照發版步驟能完成 5.2

## 6. 整體檢查

- [x] 6.1 `pnpm test`、`pnpm lint`、`pnpm typecheck`、`cargo test` 全部通過
- [x] 6.2 用真正的金鑰打包兩個版本，查詢網址暫時指向本機，走完整的更新。這是正式版的 identifier，會換掉已安裝的 specrun，執行前先徵得使用者同意，結束後裝回正式版。驗證：更新後打得開且版本正確、專案清單與 CLI 路徑不變、換掉更新檔的內容後會顯示 `Update failed` 且原本的 App 仍打得開、下載途中關掉本機伺服器會顯示 `Update failed` 且 Retry 能成功

## Workflow follow-up

- 驗收通過後依序同步規格、歸檔。程式碼、規格同步與歸檔放在同一個 commit
- 發佈 0.8.0，更新說明寫明這是最後一次需要手動更新
- 發佈下一版時，確認已安裝的 0.8.0 能從 GitHub 完成更新
