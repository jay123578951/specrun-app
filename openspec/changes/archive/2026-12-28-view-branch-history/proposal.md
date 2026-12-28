# Proposal

## Why

想知道自己還有哪些分支沒刪、合併到哪裡、別人的分支有沒有新進度，現在要離開 specrun 去開 Sourcetree。這些只是看一眼，所以從 Git 區拉出一塊面板就能看到，不占一整頁。

## What Changes

**從 Git 區打開**

- Git 區多一顆 `History` 按鈕，按下從右邊滑出面板，再按一次、按關閉鈕或 Esc 收起。

**分支的樹狀圖**

- 一格一條分支，寫出名稱、最後一筆 commit、誰做的、多久前。中間的 commit 收成 `81 commits`，按了才展開。
- `My branches` 只看自己的分支，一打開就是這個；`All` 連同所有遠端的分支。
- 滑鼠移到分支名稱上會出現複製圖示，commit 編號也能複製。

**看一筆 commit**

- 點一筆 commit，面板右側顯示完整訊息、作者、時間與改了哪些檔案。

**拿最新的**

- 上方寫出上次 fetch 是多久前，旁邊有 `Fetch` 按鈕。
- 打開面板時，距離上次 fetch 超過 10 分鐘才自動拿一次。Sourcetree 等其他程式拿過的也算。
- Fetch 只更新電腦上記錄的遠端狀況，不會改動自己的分支與檔案。

**不在這次範圍**

- 分支名稱的清單（prototype 的 `Branches`）：樹狀圖已經一格一條分支，內容重複。之後做比較完整的 Git 功能時再加回來。
- 在樹狀圖上合併、切換、刪除分支：這次只能看。合併到任意分支（`Merge into another branch`）之後做在這裡。
- 平常在背景定時 fetch、把遠端的新 commit 拿進自己的分支：不做。
- 每個檔案改了哪幾行：不做。

## 前置條件

`finish-change-from-git-panel` 要先封存。這一筆用到它的 Git 區與讀取 git 的程式。

## 交付條件

畫面以 prototype 為準：`/Users/zhouchengru/Desktop/specrun-ask-prototype`，網址 `changes.html#v=l6&l=f&r=2&m=b&n=1&q=a&k=real`，按 `History`。除了 design「跟 prototype 刻意不同的地方」，其餘都要對齊。做完要比對樣式，不一樣的地方逐項跟使用者確認，還沒確認之前不算完成，也不能封存。

## Capabilities

### New Capabilities

- `branch-history`：History 面板怎麼打開、樹狀圖畫什麼、看一筆 commit 的內容、什麼時候 fetch。

### Modified Capabilities

- `visual-language`：「狀態顏色的意思」加上例外，樹狀圖的線與檔案增減行數可以用接近狀態顏色的顏色。
- `visual-language`：「等寬字體只用於程式文字」改變分法。檔名、檔案路徑與版本號改用一般字體，等寬字體只留給程式碼、指令、commit 編號與錯誤訊息原文。Settings 與文件上方的檔案路徑也會跟著變。

## Impact

- 新的資料通道：讀取所有分支與 commit、讀取一筆 commit、fetch，桌面版與 web 版各一份執行方式
- 新元件：History 面板、樹狀圖、commit 內容；`GitSection.vue` 多一顆按鈕
- 這是 App 第一次在使用者沒有按按鈕時連到 git 的遠端，只在打開面板時發生
- 不新增套件，不改 Tauri 權限
