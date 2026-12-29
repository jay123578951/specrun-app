// @vitest-environment jsdom
import type { CommitFile } from '../utils/commit-form'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import GitFilePicker from './GitFilePicker.vue'

const file = (path: string, extra: Partial<CommitFile> = {}): CommitFile => ({ path, status: 'M', id: path, otherRepo: false, leftOut: null, partlyRead: false, ...extra })
const many = (count: number) => Array.from({ length: count }, (_, n) => file(`src/f${n}.ts`))

function show(files: CommitFile[], checked = files.map(each => each.path), disabled = false) {
  return mount(GitFilePicker, { props: { title: 'In this commit', files, checked: new Set(checked), disabled } })
}

describe('gitFilePicker', () => {
  it('每個檔案有勾選框、記號、檔名與資料夾，勾選框的名稱說得出是哪個檔案', () => {
    const row = show([file('src/中文 夾/a[1].ts', { status: 'A' })]).get('[data-test="pick"]')
    expect(row.get('[role="img"]').attributes('aria-label')).toBe('Added')
    expect(row.text()).toBe('Aa[1].tssrc/中文 夾')
    expect(row.get('label').element.contains(row.get('input[type="checkbox"]').element)).toBe(true)
  })

  it('改名的停留看得到原本與現在的路徑', () => {
    expect(show([file('new.ts', { status: 'R', from: 'old.ts' })]).get('label').attributes('title')).toBe('old.ts → new.ts')
  })

  it.each([
    [{ kind: 'secret' }, 'Not sent to AI. The name looks like a password or key file.'],
    [{ kind: 'other-repo' }, 'This folder is another git repo.'],
    [{ kind: 'new' }, 'Added after the message was written.'],
    [{ kind: 'unrelated', reason: '另一件事' }, '另一件事'],
  ] as const)('沒有放進來的原因：%o', (leftOut, text) => {
    expect(show([file('a/b', { leftOut })]).get('[data-test="reason"]').text()).toBe(text)
  })

  it('預設展開並寫數量，可以收起，狀態寫在 aria-expanded', async () => {
    const wrapper = show(many(3))
    const group = wrapper.get('[data-test="group"]')
    const list = wrapper.get(`[id="${group.attributes('aria-controls')}"]`)
    expect([group.attributes('aria-expanded'), wrapper.get('[data-test="group-count"]').text()]).toEqual(['true', '3'])
    expect(list.attributes('style')).toBeUndefined()

    await group.trigger('click')
    expect(group.attributes('aria-expanded')).toBe('false')
    expect(list.attributes('style')).toContain('display: none')
  })

  it('勾選送出那個檔案，寫的期間不能改', async () => {
    const wrapper = show([file('a'), file('b')], ['a'])
    const boxes = wrapper.findAll<HTMLInputElement>('input')
    expect(boxes.map(box => box.element.checked)).toEqual([true, false])
    await boxes[1]!.setValue(true)
    expect(wrapper.emitted('check')).toEqual([[['b'], true]])
    await wrapper.setProps({ disabled: true })
    expect(boxes.every(box => box.element.disabled)).toBe(true)
  })

  it('剛好 300 個：沒有合成的那一行', () => {
    const wrapper = show(many(300))
    expect(wrapper.findAll('[data-test="pick"]')).toHaveLength(300)
    expect(wrapper.find('[data-test="pick-rest"]').exists()).toBe(false)
  })

  it('超過 300 個：其餘合成一行，一起勾選或取消', async () => {
    const files = many(451)
    const wrapper = show(files)
    const rest = wrapper.get('[data-test="pick-rest"]')
    const box = rest.get<HTMLInputElement>('input')
    expect(wrapper.findAll('[data-test="pick"]')).toHaveLength(300)
    expect(rest.text()).toBe('and 151 more')
    expect(box.element.checked).toBe(true)

    await box.setValue(false)
    expect(wrapper.emitted('check')).toEqual([[files.slice(300).map(each => each.path), false]])

    await wrapper.setProps({ checked: new Set(files.slice(0, 310).map(each => each.path)) })
    expect([box.element.checked, box.element.indeterminate]).toEqual([false, true])
  })
})
