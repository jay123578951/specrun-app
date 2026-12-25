# Proposal

## Why

一筆 change 封存並 commit 之後，還要把分支合併回主線、再推上去，現在得離開 specrun 去別的工具做。這兩步是每筆 change 固定的收尾，所以放進 Changes 頁的右欄。

## What Changes

**右欄多一塊 Git**

- 右欄拆成兩張卡片：上面是這筆 change 的狀態與進度，下面是 Git，標題是專案名稱。Git 說的是專案目前分支的下一步，不是這筆 change 的狀態。
- 寫出目前在哪條分支、有幾個檔案還沒 commit、有幾個 commit 還沒合併或還沒推。
- 一次只有一個主要按鈕，跟著流程換：在開發分支是 `Merge`，合併後停在目標分支，換成 `Push`。其他能做的收進「⋯」。
- 沒有進行中的 change 時，右欄留著，只放 Git。封存之後才合併，那時已經沒有進行中的 change。

**Merge**

- 每次按下都打開彈窗，選合併到哪條分支、合併後要不要刪掉目前分支，再按一次才執行。
- 預設是最近一次選的分支，每個專案各自記住。分支名稱不寫死，任何分支都能合併。
- 主線沒有其他新 commit 時直接接上這條分支，不留合併紀錄，也不改動任何檔案。
- 主線有這條分支沒有的 commit 時，先檢查會不會有衝突。沒有衝突就合併，多一筆 `Merge branch 'x' into y`；有衝突就列出檔案，改給一段可以複製的文字。
- 還沒 commit 的修改都留在原處。

**Push**

- 按下就推目前分支，不再問一次。App 只推目前這一條，永遠不強制推送。

**失敗時**

- 訊息寫在 Git 區裡，留到關掉或問題解決，附完整原因與 `Copy`。提示的彈窗也一起改成 `Copy`，不指定要貼給誰。成功不跳訊息。
- 別的專案失敗時，側欄那個專案旁有記號。右欄收起時，右欄的開關上有記號。

**不在這次範圍**

- Commit：下一筆 change，已確定要做。這次只顯示還有幾個檔案沒 commit。
- History（各分支的狀況、commit 紀錄）與 Fetch：另開一筆 change `view-branch-history`。`History` 按鈕會一直都在，Fetch 放在它裡面。把遠端的新 commit 拿進自己的分支（Pull）也留到那一筆談。
- 可以直接接上去、卻想留合併紀錄的合併（`--no-ff`），例如 `dev` 進 `main`：照舊在 App 外做。在樹狀圖上直接合併之後放進 History。
- 解衝突、切換分支：不做。
- 側欄狀態圖示：`show-project-status-icons`。

## 交付條件

畫面以 prototype 為準：`/Users/zhouchengru/Desktop/specrun-ask-prototype`，網址 `changes.html#v=l6&l=f&r=2&m=b&n=1&q=a&k=real`（`q=a` 是右欄拆成兩張卡片的版本）。除了 design「跟 prototype 刻意不同的地方」，其餘都要對齊。做完要比對樣式，不一樣的地方逐項跟使用者確認，還沒確認之前不算完成，也不能封存。

## Capabilities

### New Capabilities

- `git-panel`：右欄的 Git 區顯示什麼、什麼時候能合併與推送、怎麼執行、失敗時怎麼呈現。

### Modified Capabilities

- `changes-page`：沒有進行中的 change 時右欄留著只放 Git；提示與 `Not live` 讓開這塊右欄；右欄的開關能標示 Git 失敗。
- `toast-notices`：彈窗的 `Copy for Claude` 改成 `Copy`。
- `visual-language`：實心按鈕除了 Settings 的 Update，Git 區的主要按鈕也用。

## Impact

- 這是 App 第一次改動使用者的 git 分支，也是第一次連到遠端。會執行的寫入指令只有建立一筆合併紀錄、移動一條分支、切換分支、刪除分支、推送一條分支
- 新的資料通道：讀取 git 狀態、檢查合併會不會有衝突、合併、推送，桌面版與 web 版各一份執行方式，判斷規則共用
- 新元件：右欄的 Git 區、合併彈窗；`ToastDetails.vue` 改成提示與 Git 共用的錯誤彈窗
- `src/components/ChangesPage.vue`、`ChangeDetails.vue`、`ToastStack.vue`、`ProjectSwitcher.vue`、`src/stores/view.ts`、`src/App.vue`
- 不新增套件，不改 Tauri 權限
