# Proposal

## Why

使用者會把 App 和終端機並排看。現在在終端機或 Claude Code 做 commit、合併、推送之後，App 的畫面會停在舊的狀態，要點一下 App 才更新。原因是 App 只留意 `openspec/` 裡的檔案，不知道 git 變了。

## What Changes

**git 動作後自己更新**

- 在別的工具 commit、合併、推送、切換分支、刪分支或抓取遠端之後，App 不用切回來，一秒左右就更新。
- 跟著更新的有：Git 區、正在看的封存推上遠端後換到下一筆、切換選單、打開著的 History。
- 短時間內連續好幾個 git 動作，畫面只更新一次。

**不變的**

- 只改程式碼、還沒 commit 時，Git 區 `3 uncommitted` 這一行不會馬上變。等下一次 git 動作、openspec 檔案有變動或切回 App 才更新，跟現在一樣。
- 只看目前打開的專案。側欄其他專案的狀態圖示照舊，切回 App 才更新。
- 換走時的提示照舊 6 秒後消失，App 被別的視窗蓋住時也一樣。
- 切回 App 時照舊重新讀取。App 收不到 git 的變動時，就靠這個更新，不出現錯誤訊息，也不出現 `Not live`。

**不在這次範圍**

- 每隔幾秒自動讀一次 git。
- `git worktree` 建出來的資料夾，以及專案只是 git repo 底下一個子資料夾的情況：照舊切回 App 才更新。

## Capabilities

### New Capabilities

無。

### Modified Capabilities

- `openspec-gateway`：新增「git 變動通知」
- `git-panel`：新增「git 動作後自動更新」
- `changes-page`：「推上遠端後換走」加上不用切回視窗的情況
- `branch-history`：「面板的更新與讀取失敗」加上 git 動作後更新

## Impact

- `server/utils/change-watcher.ts`、`server/api/watch.get.ts`：網頁版多留意 `.git`，並送出另一種通知
- `src/api/desktop/watch.ts`：桌面版多留意 `.git`
- `src/api/types.ts`、`src/api/web-gateway.ts`、`src/api/desktop-gateway.ts`：多一個訂閱的方法
- `src/App.vue`：收到通知時重讀 git
- `docs/ui-structure-decisions.md`（只在本機，不在 repo 裡）
- 推翻 `finish-change-from-git-panel` 與 `leave-change-once-pushed` 的「不監看 `.git`」
- 不新增套件，不改 Rust，不增加連到遠端的時機
