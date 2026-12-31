# Tasks

## 1. 打包時簽整包

- [x] 1.1 **需要使用者在電腦前**：在專案外的暫存位置，把 0.8.0 的複製品改成不同的名稱與 identifier，補上 ad-hoc 簽名，加上瀏覽器下載的標記後點開，再到「隱私權與安全性」放行。不動到已安裝的 specrun。驗證：把系統實際顯示的文字與放行步驟寫進 design.md 的 Context；沒有出現「已損毀」且放行後打得開。結果不同時停下來回報，不往下做
- [x] 1.2 `src-tauri/tauri.conf.json` 加上 `bundle.macOS.signingIdentity: "-"`（design D2）。驗證：`pnpm tauri build` 後，產出的 App 通過 `codesign --verify --deep --strict`，`codesign -dvv` 的 `Sealed Resources` 不是 none，identifier 是 `dev.specrun.app`
- [x] 1.3 `scripts/release.ts` 在打包後、上傳前檢查 dmg 與更新檔裡的 App（design D3），`--package-only` 也檢查，dmg 不論成功失敗都要卸載。驗證：`scripts/release.test.ts` 補案例並通過，涵蓋兩份都完整、只有其中一份不完整時說出是哪個檔案；以 `--package-only` 實際執行一次通過，暫時拿掉 1.2 的設定再執行會中止

## 2. 安裝指令

- [x] 2.1 `install.sh` 的安裝部分：檢查電腦、下載、確認內容、換掉舊版、失敗復原、管理者密碼、清理暫存檔（design D4、D5、D6），以及兩種語言的文字（design D8）。驗證：`scripts/install.test.ts` 通過，涵蓋全新安裝、取代舊版、Intel Mac、下載失敗、內容不是 specrun、放進正式位置失敗時舊版歸位、程式只下載一半時沒有任何變動、中文與英文與日文的顯示結果
- [x] 2.2 `install.sh` 的 OpenSpec 部分與打開 App（design D7）。驗證：`scripts/install.test.ts` 補案例並通過，涵蓋已有 OpenSpec 時沒有呼叫 npm、沒有時會安裝、沒有 npm、npm 失敗、裝完仍跑不起來、後三種情況都以成功結束且照常打開 App、App 開著時不打開也不關閉並提醒重開、打開在安裝 OpenSpec 之後

## 3. 說明文件

- [x] 3.1 `README.md` 改寫「安裝」：先放安裝指令與 `install.sh` 的連結，寫明會一起裝 OpenSpec；再放安裝檔的步驟，放行步驟照 1.1 的實際文字。刪除「為什麼『隱私權與安全性』裡找不到『強制打開』」。`xattr` 只留給 0.8.0 與更早的安裝檔。「手動更新」與「更新」裡提到 `xattr` 的地方一併調整，「專案改名或搬家之前」補上安裝指令的網址。驗證：README 裡每一處 `xattr` 都註明只適用於 0.8.0 與更早的版本；照著寫的步驟能完成安裝
- [x] 3.2 `ROADMAP.md`：「發佈——免費路線」與觀察項「macOS 簽章公證」改寫成這次查到的情況。驗證：不再說省掉 `xattr` 需要付費簽章
- [x] 3.3 `~/Desktop/specrun` 的 `README.md`：安裝桌面 App 的段落改成安裝指令，另外提交在那個 repo，不推送。驗證：該檔案不再出現 `xattr`；那個 repo 只多出這一個檔案的修改

## 4. 整體檢查

- [x] 4.1 `pnpm test`、`pnpm lint`、`pnpm typecheck` 全部通過，`sh -n install.sh` 沒有錯誤
- [x] 4.2 **先徵得使用者同意，會換掉已安裝的 specrun**：在真的終端機執行這個分支的 `install.sh`，裝的是 GitHub 上的 0.8.0。驗證：App 打開且沒有被 macOS 擋下；「應用程式」裡只有一份 specrun；專案清單不變；App 開著時再執行一次，視窗沒有關掉且出現提醒；沒有詢問密碼
- [x] 4.3 用 1.3 打包出的 dmg 走一次安裝檔的流程，加上瀏覽器下載的標記，步驟照 3.1 的 README。執行前先徵得使用者同意。驗證：看到的文字與 README 相同，放行後打得開

## Workflow follow-up

- 合併進 `main` 後，用公開的網址執行一次安裝指令，確認下載得到
- 發佈新版，讓安裝檔不再顯示「已損毀」。從 0.8.0 在 App 內更新到新版，確認能完成
- `~/Desktop/specrun` 的提交由使用者決定何時推送
