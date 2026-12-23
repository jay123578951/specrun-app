import { describe, expect, it } from 'vitest'
import { splitName } from './split-name'

describe('splitName', () => {
  it.each([
    ['同一系列的名稱', 'add-tauri-gateway-watch', 'add-tauri-gateway', '-watch'],
    ['同一系列的另一筆', 'add-tauri-gateway-reads', 'add-tauri-gateway', '-reads'],
    ['結尾是數字', 'adopt-openspec-1-14', 'adopt-openspec-1', '-14'],
    ['沒有連字號', 'roadmap', 'roadmap', ''],
    ['最後一段剛好 15 個字元', 'use-abcdefghijklmn', 'use', '-abcdefghijklmn'],
    ['最後一段超過 15 個字元', 'use-abcdefghijklmno', 'use-abcdefghijklmno', ''],
    ['含中文', '讓桌面版偵測 openspec-watch', '讓桌面版偵測 openspec-watch', ''],
    ['中文接連字號', '規劃檔-watch', '規劃檔-watch', ''],
    ['含底線或點', 'v1.2_next-watch', 'v1.2_next-watch', ''],
    ['連字號在結尾', 'add-thing-', 'add-thing-', ''],
    ['連字號在開頭', '-watch', '-watch', ''],
    ['空字串', '', '', ''],
  ])('%s：%s', (_, name, head, tail) => {
    expect(splitName(name)).toEqual({ head, tail })
    expect(head + tail).toBe(name)
  })
})
