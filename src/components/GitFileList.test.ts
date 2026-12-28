// @vitest-environment jsdom
import type { GitUncommittedFile } from '../api/git/types'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import GitFileList from './GitFileList.vue'

function show(files: GitUncommittedFile[], total = files.length) {
  const wrapper = mount(GitFileList, { props: { files, total } })
  return { wrapper, rows: wrapper.findAll('[data-test="file"]') }
}

describe('檔案清單', () => {
  it('依序寫記號、檔名與資料夾，沒有行數，也沒有可以按的東西', () => {
    const { wrapper, rows } = show([
      { path: 'a.ts', status: 'M' },
      { path: 'src/中 文/b.ts', status: 'D' },
    ])

    expect(rows.map(row => row.findAll('span span, [role="img"]').map(each => each.text()))).toEqual([['M', 'a.ts', ''], ['D', 'b.ts', 'src/中 文']])
    expect(rows.map(row => row.attributes('title'))).toEqual(['a.ts', 'src/中 文/b.ts'])
    expect(wrapper.text()).not.toMatch(/[+−]/)
    expect(wrapper.find('button, a').exists()).toBe(false)
  })

  it('改了名稱的寫新名稱，提示寫原本與現在的路徑，記號跟 M 同色', async () => {
    const { wrapper, rows } = show([
      { path: 'src/a.ts', status: 'M' },
      { path: 'src/new.ts', status: 'R', from: 'src/old.ts' },
    ])
    const css = await generate(classesIn(wrapper.element))
    const [modified, renamed] = rows.map(row => row.get('[role="img"]'))

    expect(rows[1]!.text()).toContain('new.ts')
    expect(rows[1]!.text()).not.toContain('old.ts')
    expect(rows[1]!.attributes('title')).toBe('src/old.ts → src/new.ts')
    expect(renamed!.text()).toBe('R')
    expect(renamed!.attributes('aria-label')).toBe('Renamed')
    expect(resolve(css, renamed!.element).color).toBe(resolve(css, modified!.element).color)
  })

  // git 把資料夾裡另一個 repo（含 worktree）回報成結尾帶 `/` 的一筆
  it('另一個 repo 的資料夾也寫得出名稱', () => {
    const { rows } = show([{ path: 'vendor/nested/', status: 'A' }])

    expect(rows[0]!.get('span.block').text()).toContain('nested')
  })

  it('同一個路徑出現兩次時兩筆都列', () => {
    const { rows } = show([{ path: 'a.ts', status: 'D' }, { path: 'a.ts', status: 'A' }])

    expect(rows.map(row => row.get('[role="img"]').text())).toEqual(['D', 'A'])
  })

  it('總數比列出來的多時寫出還有幾個，剛好列完就不寫', () => {
    const files = Array.from({ length: 300 }, (_, n) => ({ path: `f${n}`, status: 'A' as const }))

    expect(show(files, 312).wrapper.get('[data-test="more-files"]').text()).toBe('and 12 more')
    expect(show(files).wrapper.find('[data-test="more-files"]').exists()).toBe(false)
  })
})
