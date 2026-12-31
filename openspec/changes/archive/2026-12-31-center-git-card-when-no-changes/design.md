# Design

## Context

- `ChangesPage.vue` 打開 change 與 `No active changes` 共用同一層左右兩欄。左邊是內容或 `NoActiveChanges.vue`，右邊是 `ChangeDetails.vue`，git 卡片（`GitSection.vue`）是它的最後一塊。
- 兩種畫面互換時，`GitSection` 是同一個元件，沒有重建。commit、合併、推送的彈窗與焦點都靠這一點留著，`ChangesPage.test.ts` 有測試守著。
- `view.asideVisible` 現在有兩個用途：決定要不要畫 `ChangeDetails`，以及底部的提示要不要讓開右欄。
- 第一次顯示 `No active changes` 之前會先等 git 讀完，最多 3 秒（`ARCHIVED_WAIT_MS`），所以平常看不到卡片寫 `Loading…`。

## Goals / Non-Goals

**Goals:** 卡片換位置時仍是同一個元件、同一個 DOM 節點，彈窗、打到一半的內容與焦點都留著。

**Non-Goals:** 不改 git 的讀取與寫入。不改 `GitSection` 的內容與彈窗。不做換位置的動畫。

## 決策清單

### 使用者決定的

prototype 在 `~/Desktop/specrun-改版對比/沒有-change-的畫面/`，`定案紀錄.md` 有完整的尺寸。

| # | 決策點 | 結論 | 理由 |
|---|---|---|---|
| 1 | git 卡片放哪裡 | 移到中間，跟文字排成一組 | 原本中間和角落各一個重點，視線發散。另一個方案是卡片留在右上角、左邊補上最近封存的 change，但那份清單跟側欄的 Archived 重複，新專案也沒有東西可列 |
| 2 | 文字留多少 | 拿掉圖示，留標題和說明 | 圖示沒有多說什麼；說明是唯一告訴人 change 從哪裡建立的地方 |
| 3 | 有 Parked 時怎麼排 | 清單維持現在的寬度，比卡片寬 | 使用者看過 prototype 三種排法後選的。摘要看得到，名稱不容易被截斷 |
| 4 | `Not live` 放哪裡 | 留在右上角 | 少見的故障提示，不該搶在標題前面；跟打開 change 時的位置接近 |

### 看現有規格與程式就能定的

| 決策點 | 結論 | 依據 |
|---|---|---|
| 底部的提示 | 對整個主區置中 | `changes-page`：沒有右欄時依整個主區置中 |
| git 還沒讀完 | 照舊先顯示載入中的畫面，超過 3 秒才看到卡片寫 `Loading…` | 現有做法 |
| 換到這個畫面 | 直接換，沒有動畫 | 現有做法 |
| 換位置時開著的彈窗 | 不關掉，內容留著 | 現有測試要求卡片不重建 |
| 收起過 `Details` | 這個畫面照樣有卡片 | 現有規格 |
| 專案沒有用 git | 維持現在的樣子，圖示也留著 | 使用者確認過範圍；整頁只剩這段文字 |

### 我填的預設，待使用者審閱

1. 標題的高度用視窗高度的 26%，最少 44px。使用者看過 prototype，沒有另外提出意見。
2. 等超過 3 秒才讀到「專案不是 git repo」時，卡片消失，文字換到主區中間並出現圖示，標題會移動一次。這種情況很少，不另外處理。

## Decisions

### D1 只換外層的排法，卡片在畫面結構裡的位置不變

`ChangesPage.vue` 放內容與 `ChangeDetails` 的那一層，依畫面換 class：

```
打開 change              No active changes
外層：左右兩欄            外層：由上往下排，自己捲動
  內容                     標題與說明
  ChangeDetails            ChangeDetails（只有 git 卡片）
                           Parked 清單
```

`ChangeDetails` 在兩種畫面都是同一個位置、同一個 `v-if`，Vue 不會重建它。`NoActiveChanges.vue` 因此拆成兩塊：標題與說明在 `ChangeDetails` 前面，Parked 清單在後面。畫面順序跟 DOM 順序一致，鍵盤的 Tab 順序也對。

沒有採用的做法：
- **兩個地方各放一個 `GitSection`：** 換畫面時會重建，彈窗關掉、訊息不見、焦點掉到 `body`。
- **用 `Teleport` 搬卡片：** 元件會留著，但搬動 DOM 節點會讓焦點掉到 `body`，要另外補回來；目的地跟卡片在同一次更新裡消失或出現時也容易出錯。

拆出來的 Parked 清單要保留 Restore 途中不移走那一筆的處理（現在 `NoActiveChanges.vue` 裡的 `restoring()`）。

### D2 `view.ts` 分成兩個值

- `asideVisible`：只在打開 change 而且右欄沒收起時為真。`ToastStack.vue` 照舊用它，不用改判斷。
- `gitCentered`（新的）：`No active changes`，而且不是「不是 git repo」或「沒有安裝 git」時為真。git 還沒讀到時也為真。

`ChangesPage` 在兩者任一為真時畫 `ChangeDetails`。`ChangeDetails` 與 `GitSection` 讀 `gitCentered` 決定樣式。

### D3 尺寸

| 項目 | 值 |
|---|---|
| 標題上方的留白 | `max(44px, 26vh)` |
| 說明到卡片 | 24px |
| 卡片寬 | `min(320px, 100% - 32px)`，不隨 1180px 的斷點變窄 |
| 卡片到 Parked | 35px |
| Parked 寬 | 照現在：`min(620px, 70vw, 100% - 32px)` |
| 最下面的留白 | 44px |
| `Not live` | 主區右緣 16px、上緣 14px，不隨內容捲動 |

`GitSection` 裡 `max-[1180px]:` 開頭的樣式只在右欄套用。卡片在中間而三顆按鈕有一個進行中時，左右內距縮成 8px，不看視窗寬度。卡片在中間時 `ChangeDetails` 自己不捲動，由外層捲。

沒有卡片時（專案沒有用 git）外層維持現在的垂直置中，用現有的 `StateNotice`。有卡片時不用 `StateNotice` 的圖示，標題與說明的字級、顏色、間距跟它相同。

## 對照 prototype

用瀏覽器直接打開 `index.html#text=a&layout=wide-list&live=ok&git=work&parked=none`，把裡面 iframe 的寬高改成要比的大小，在 iframe 裡量。先截好基準圖放在 `.claude/debug/no-change-reference/`（不進版本控制），之後 prototype 被改過時以基準圖為準。

| # | 畫面 | 網址要改的地方 |
|---|---|---|
| 1 | 有東西要 commit | 無 |
| 2 | 全部推完 | `git=clean` |
| 3 | 推送失敗 | `git=error` |
| 4 | 2 筆 Parked | `parked=few` |
| 5 | 8 筆 Parked，捲到最下面 | `parked=many` |
| 6 | 沒有安裝 git，2 筆 Parked | `git=none&parked=few` |
| 7 | `Not live` | `live=corner` |

每一種比 1280×800 與 900×600。測試專案用跟 prototype 相同的名稱、數字與摘要。位置、寬高、間距相差 2px 以內，字級、字重、顏色相同。

**跟 prototype 刻意不同的地方**

| 地方 | prototype | App | 原因 |
|---|---|---|---|
| 放不下的長名稱 | 從尾巴截斷 | 省略中間，保留最後一段 | 規格要求，prototype 沒做 |
| 視窗左上角的三顆按鈕 | 有 | 網頁版沒有，側欄整體高 32px | 只有桌面版有 |
| 側欄其他專案的名稱與圖示 | 假資料 | 照測試專案 | 不在這次範圍 |
| 側欄專案名稱能用的寬度 | 到右緣 | 少 30px | 右邊留了移除鈕的位置。使用者同意保留（2026-12-31） |
| Parked 超過 14 天的時間 | `15d ago` | `2w ago`、`1mo ago` | 整個 App 的時間寫法。使用者同意保留（2026-12-31） |
| `21 uncommitted` 的圓角 | 沒有 | 8px | 鍵盤焦點框用的，平常看不出來。使用者同意保留（2026-12-31） |

這張表以外的差異都要修到對齊。覺得還有別的地方應該不同時，先問使用者。

## Risks / Trade-offs

- [推完最後一筆 change 時，卡片從右上角跳到中間] → 使用者已知道並接受。那時整頁內容本來就會換掉，焦點也留在卡片上。
- [`ChangeDetails` 在兩種畫面有兩套外觀，之後改右欄時可能改壞中間的] → 兩種位置的寬度、捲動與按鈕圖示都有測試。
- [外層在兩種畫面共用，捲動的位置可能從一種帶到另一種] → 測試：在這個畫面捲到底，打開一筆 Parked 再回來，標題列看得到，畫面從最上面開始。
