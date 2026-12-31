import { describe, expect, it } from 'vitest'
import { homeFromConfigPath, shortPath } from './short-path'

const HOME = '/Users/demo'
const CONFIG = '/Users/demo/Library/Application Support/specrun-app/config.json'

describe('homeFromConfigPath', () => {
  it('取 /Library/Application Support/ 前面那一段', () => {
    expect(homeFromConfigPath(CONFIG)).toBe(HOME)
  })

  it.each([null, undefined, '/config.json', '/Library/Application Support/specrun-app/config.json'])('%s 推算不出來', (path) => {
    expect(homeFromConfigPath(path)).toBeNull()
  })
})

describe('shortPath', () => {
  it('個人資料夾換成 ~', () => {
    expect(shortPath('/Users/demo/Desktop/project-1', HOME, 40)).toBe('~/Desktop/project-1')
  })

  it('剛好等於上限時不省略，超過一個字就省略', () => {
    const path = '/opt/aaaa/bbbb/cccc/dddd'
    expect(shortPath(path, HOME, path.length)).toBe(path)
    expect(shortPath(path, HOME, path.length - 1)).toBe('/opt/…/cccc/dddd')
  })

  it('中間省略後最後的檔名完整', () => {
    expect(shortPath(CONFIG, HOME, 35)).toBe('~/Library/…/specrun-app/config.json')
    expect(shortPath(CONFIG, HOME, 34)).toBe('~/Library/…/config.json')
  })

  it('只有一段很長的檔名照原樣', () => {
    const name = `/${'a'.repeat(50)}`
    expect(shortPath(name, HOME, 20)).toBe(name)
  })

  it('沒有中間可省略時照原樣', () => {
    expect(shortPath('/Users/demo/Desktop/a-very-long-folder-name', HOME, 10)).toBe('~/Desktop/a-very-long-folder-name')
  })

  it('推算不出個人資料夾時不換成 ~', () => {
    expect(shortPath('/Users/demo/project-1', null, 40)).toBe('/Users/demo/project-1')
  })

  it('不在個人資料夾照原樣', () => {
    expect(shortPath('/opt/homebrew/bin/openspec', HOME, 40)).toBe('/opt/homebrew/bin/openspec')
  })

  it('路徑剛好是個人資料夾', () => {
    expect(shortPath(HOME, HOME, 40)).toBe('~')
  })

  it('開頭相似但不是個人資料夾', () => {
    expect(shortPath('/Users/demo2/project-1', HOME, 40)).toBe('/Users/demo2/project-1')
  })
})
