// @vitest-environment jsdom
import type { ProjectEntry } from '../api'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useViewStore } from '../stores/view'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ProjectSwitcher from './ProjectSwitcher.vue'

enableAutoUnmount(afterEach)

function entry(name: string, extra: Partial<ProjectEntry> = {}): ProjectEntry {
  return { path: `/p/${name}`, name, current: name === 'A', badge: null, ...extra } as ProjectEntry
}

function setup(entries: ProjectEntry[]) {
  setActivePinia(createPinia())
  const store = useProjectsStore()
  store.projects = entries
  store.loaded = true
  const reorder = vi.spyOn(store, 'reorder').mockResolvedValue()
  const switchTo = vi.spyOn(store, 'switchTo').mockResolvedValue()
  const wrapper = mount(ProjectSwitcher, { attachTo: document.body })
  return { store, reorder, switchTo, wrapper }
}

const paths = (...names: string[]) => names.map(each => `/p/${each}`)

function key(wrapper: ReturnType<typeof setup>['wrapper'], name: string, k: string) {
  return wrapper.get(`button[data-project-path="/p/${name}"]`).trigger('keydown', { key: k, altKey: true })
}

describe('projectSwitcher 的 Git 失敗記號', () => {
  const failed = (action: 'push' | 'delete-branch') => ({ state: null, running: null, failure: { action, reason: 'r', output: 'o', branch: 'dev', seenAt: null } })
  const badge = [{ completedTasks: 1, totalTasks: 2 }] as ProjectEntry['badge']

  it('只標非目前專案，跟狀態圖示並存，說明寫出哪一種失敗', async () => {
    const { wrapper } = setup([entry('A'), entry('B', { badge }), entry('C')])
    const git = useGitStore()
    git.entries['/p/A'] = failed('push')
    git.entries['/p/B'] = failed('delete-branch')
    await nextTick()
    const marks = wrapper.findAll('[data-test="git-failure"]')
    expect(marks.map(mark => mark.attributes('title'))).toEqual(['Branch not deleted'])
    const row = wrapper.get('button[data-project-path="/p/B"]')
    expect(row.text()).toContain('Branch not deleted')
    expect(row.text()).toContain('1 active change')

    git.dismiss('/p/B')
    await nextTick()
    expect(wrapper.find('[data-test="git-failure"]').exists()).toBe(false)
  })
})

describe('projectSwitcher 的 Git 失敗記號位置', () => {
  it('每個失敗的非目前專案各有紅色記號，排在右側最左邊（temp 與狀態圖示之前）', async () => {
    const badge = [{ completedTasks: 1, totalTasks: 2 }] as ProjectEntry['badge']
    const { wrapper } = setup([entry('A'), entry('B', { badge, temporary: true }), entry('C', { badge })])
    const git = useGitStore()
    for (const [path, action] of [['/p/B', 'merge'], ['/p/C', 'push']] as const)
      git.entries[path] = { state: null, running: null, failure: { action, reason: 'r', output: 'o', branch: 'dev', seenAt: null } }
    await nextTick()

    const right = (name: string) => [...wrapper.get(`button[data-project-path="/p/${name}"]`).element.children].slice(2)
    for (const [name, title] of [['B', 'Merge failed'], ['C', 'Push failed']] as const) {
      const [first, ...rest] = right(name)
      expect(first!.getAttribute('title')).toBe(title)
      expect(first!.classList).toContain('text-error')
      expect(first!.querySelector('.i-lucide-triangle-alert')).not.toBeNull()
      expect(rest.some(each => each.querySelector('svg'))).toBe(true)
    }
    expect(right('B')[1]!.textContent!.trim()).toBe('temp')
  })
})

describe('projectSwitcher 專案列右側的空間', () => {
  const badge = [{ completedTasks: 1, totalTasks: 2 }] as ProjectEntry['badge']
  const failure = { state: null, running: null, failure: { action: 'push' as const, reason: 'r', output: 'o', branch: 'dev', seenAt: null } }

  async function rows(entries: ProjectEntry[], failed: string[]) {
    const { wrapper } = setup(entries)
    const git = useGitStore()
    for (const name of failed)
      git.entries[`/p/${name}`] = failure
    await nextTick()
    const css = await generate(classesIn(wrapper.element))
    const button = (name: string) => wrapper.get(`button[data-project-path="/p/${name}"]`).element
    const reserved = (name: string) => [...button(name).querySelectorAll(':scope > span[aria-hidden="true"]:not([data-side-icon])')]
      .map(each => resolve(css, each).width)
    return { css, button, reserved }
  }

  it('目前的專案一直空著 ✕ 的 20px，沒有圖示的其他專案也是；只有紅色警示時空 8px', async () => {
    const { reserved } = await rows([entry('A', { badge }), entry('B'), entry('C'), entry('D'), entry('E'), entry('F', { badge })], ['A', 'D', 'E', 'F'])
    expect(['A', 'B', 'C'].map(reserved)).toEqual([['20px'], ['20px'], ['20px']])
    expect(['D', 'E'].map(reserved)).toEqual([['8px'], ['8px']])
    expect(reserved('F')).toEqual([])
  })

  it('紅色警示與狀態圖示之間只有列本身的 12px 間隔', async () => {
    const { css, button } = await rows([entry('A'), entry('B', { badge }), entry('C', { badge })], ['B', 'C'])
    for (const name of ['B', 'C']) {
      const mark = button(name).querySelector('[data-test="git-failure"]')!
      const icons = mark.nextElementSibling!
      expect(icons.querySelector('svg'), name).not.toBeNull()
      expect(resolve(css, button(name)).gap, name).toBe('12px')
      for (const each of [mark, icons])
        expect(Object.entries(resolve(css, each)).filter(([property, value]) => property.startsWith('margin') && !/^0(?:px)?$/.test(value)), name).toEqual([])
    }
  })
})

describe('projectSwitcher 鍵盤排序', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('alt+↓ 把專案往下移一格，focus 留在同一個專案', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B'), entry('C')])
    wrapper.get<HTMLElement>('button[data-project-path="/p/A"]').element.focus()
    await key(wrapper, 'A', 'ArrowDown')
    expect(reorder).toHaveBeenCalledWith(paths('B', 'A', 'C'))
    await nextTick()
    expect((document.activeElement as HTMLElement).dataset.projectPath).toBe('/p/A')
  })

  it('頂端按 alt+↑ 不呼叫', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B')])
    await key(wrapper, 'A', 'ArrowUp')
    expect(reorder).not.toHaveBeenCalled()
  })

  it('暫時項下方的第一個專案按 alt+↑ 不呼叫；暫時項本身不能移', async () => {
    const { reorder, wrapper } = setup([entry('T', { temporary: true }), entry('A'), entry('B')])
    await key(wrapper, 'A', 'ArrowUp')
    await key(wrapper, 'T', 'ArrowDown')
    expect(reorder).not.toHaveBeenCalled()
    await key(wrapper, 'A', 'ArrowDown')
    expect(reorder).toHaveBeenCalledWith(paths('B', 'A'))
  })

  it('busy 時不呼叫', async () => {
    const { store, reorder, wrapper } = setup([entry('A'), entry('B')])
    store.busy = true
    await key(wrapper, 'A', 'ArrowDown')
    expect(reorder).not.toHaveBeenCalled()
  })

  it('清單收合時不呼叫，展開後可以', async () => {
    const names = Array.from({ length: 13 }, (_, i) => String.fromCharCode(65 + i))
    const { reorder, wrapper } = setup(names.map(each => entry(each)))
    await key(wrapper, 'A', 'ArrowDown')
    expect(reorder).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(each => each.text().startsWith('Show'))!.trigger('click')
    await key(wrapper, 'A', 'ArrowDown')
    expect(reorder).toHaveBeenCalledTimes(1)
  })

  it('alt+↑ 把中間的專案往上移一格；底端按 alt+↓ 不呼叫', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B'), entry('C')])
    await key(wrapper, 'B', 'ArrowUp')
    expect(reorder).toHaveBeenCalledWith(paths('B', 'A', 'C'))
    reorder.mockClear()
    await key(wrapper, 'C', 'ArrowDown')
    expect(reorder).not.toHaveBeenCalled()
  })

  it('沒按 alt 的方向鍵不排序', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B')])
    await wrapper.get('button[data-project-path="/p/A"]').trigger('keydown', { key: 'ArrowDown' })
    expect(reorder).not.toHaveBeenCalled()
  })

  it('可排序的專案提示文字有按鍵說明，暫時項沒有', () => {
    const { wrapper } = setup([entry('T', { temporary: true }), entry('A')])
    expect(wrapper.get('button[data-project-path="/p/A"]').attributes('title')).toContain('Alt+↑ / Alt+↓')
    expect(wrapper.get('button[data-project-path="/p/T"]').attributes('title')).not.toContain('Alt')
  })
})

describe('projectSwitcher 切換途中', () => {
  async function switching() {
    const context = setup([entry('A'), entry('B'), entry('C')])
    const button = (name: string) => context.wrapper.get<HTMLButtonElement>(`button[data-project-path="/p/${name}"]`)
    button('B').element.focus()
    await button('B').trigger('click')
    context.store.busy = true
    await nextTick()
    context.switchTo.mockClear()
    return { ...context, button }
  }

  it('按下的專案焦點不掉；其他專案用 aria-disabled 標示，按下不換頁也不切換', async () => {
    const { button, switchTo } = await switching()
    const view = useViewStore()
    view.currentView = 'specs'
    for (const name of ['B', 'C']) {
      expect(button(name).attributes('aria-disabled')).toBe('true')
      expect(button(name).element.disabled).toBe(false)
    }
    await button('C').trigger('click')
    expect(switchTo).not.toHaveBeenCalled()
    expect(view.currentView).toBe('specs')
    expect(document.activeElement).toBe(button('B').element)
  })

  it('完成後焦點仍在該專案上，可以接著按 Alt+↓', async () => {
    const { store, reorder, button } = await switching()
    store.projects = [entry('A', { current: false }), entry('B', { current: true }), entry('C')]
    store.busy = false
    await nextTick()
    expect(document.activeElement).toBe(button('B').element)
    expect(button('C').attributes('aria-disabled')).toBeUndefined()
    await button('B').trigger('keydown', { key: 'ArrowDown', altKey: true })
    expect(reorder).toHaveBeenCalledExactlyOnceWith(paths('A', 'C', 'B'))
  })
})

describe('projectSwitcher 滑鼠拖曳', () => {
  /** jsdom 沒有版面；每列高 30、間距 4，從 y=0 往下排 */
  function layout(wrapper: ReturnType<typeof setup>['wrapper']) {
    wrapper.findAll('li').forEach((li, index) => {
      li.element.getBoundingClientRect = () => ({ top: index * 34, height: 30, bottom: index * 34 + 30 }) as DOMRect
      li.element.setPointerCapture = vi.fn()
      li.element.releasePointerCapture = vi.fn()
    })
  }

  /** jsdom 沒有 PointerEvent：用 MouseEvent 補上 pointerId */
  function fire(el: Element, type: string, y: number) {
    const event = new MouseEvent(type, { bubbles: true, clientY: y })
    Object.defineProperty(event, 'pointerId', { value: 1 })
    el.dispatchEvent(event)
    return nextTick()
  }

  function pointer(li: { element: Element }, type: string, y: number) {
    return fire(li.element, type, y)
  }

  it('移動不到 5px 放開是點擊，會切換專案', async () => {
    const { reorder, switchTo, wrapper } = setup([entry('A'), entry('B')])
    layout(wrapper)
    const li = wrapper.findAll('li')[1]
    await pointer(li, 'pointerdown', 50)
    await pointer(li, 'pointermove', 53)
    await pointer(li, 'pointerup', 53)
    await li.get('button').trigger('click')
    expect(reorder).not.toHaveBeenCalled()
    expect(switchTo).toHaveBeenCalledWith('/p/B')
  })

  it('拖過門檻放開後 reorder 收到新順序，click 被吞掉不切換', async () => {
    const { reorder, switchTo, wrapper } = setup([entry('A'), entry('B'), entry('C')])
    layout(wrapper)
    const li = wrapper.findAll('li')[2]
    await pointer(li, 'pointerdown', 80)
    await pointer(li, 'pointermove', 5)
    expect(wrapper.find('[data-remove]').exists()).toBe(false)
    await pointer(li, 'pointerup', 5)
    await li.get('button').trigger('click')
    expect(reorder).toHaveBeenCalledWith(paths('C', 'A', 'B'))
    expect(switchTo).not.toHaveBeenCalled()
  })

  it('按在 ✕ 上拖動不起拖', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B')])
    layout(wrapper)
    const li = wrapper.findAll('li')[1]
    await fire(li.get('[data-remove]').element, 'pointerdown', 50)
    await pointer(li, 'pointermove', 0)
    await pointer(li, 'pointerup', 0)
    expect(reorder).not.toHaveBeenCalled()
  })

  it('pointercancel 後不呼叫 reorder，✕ 回來', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B')])
    layout(wrapper)
    const li = wrapper.findAll('li')[1]
    await pointer(li, 'pointerdown', 50)
    await pointer(li, 'pointermove', 0)
    await pointer(li, 'pointercancel', 0)
    expect(reorder).not.toHaveBeenCalled()
    expect(wrapper.find('[data-remove]').exists()).toBe(true)
  })

  it('其他列讓位：被拖到最上面時，上方的列往下位移一列', async () => {
    const { wrapper } = setup([entry('A'), entry('B')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[1], 'pointerdown', 50)
    await pointer(lis[1], 'pointermove', 0)
    expect(lis[0].attributes('style')).toContain('translateY(34px)')
    expect(lis[1].attributes('style')).toContain('translateY(-34px)')
  })

  it('四個專案把 A 拖到中間：越過 B 的中線但沒越過 C 的，落在第二格', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B'), entry('C'), entry('D')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[0], 'pointerdown', 10)
    await pointer(lis[0], 'pointermove', 50)
    await pointer(lis[0], 'pointerup', 50)
    expect(reorder).toHaveBeenCalledWith(paths('B', 'A', 'C', 'D'))
  })

  it('往下拖到最底，且不會超出清單範圍', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B'), entry('C')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[0], 'pointerdown', 10)
    await pointer(lis[0], 'pointermove', 500)
    expect(lis[0].attributes('style')).toContain('translateY(68px)')
    await pointer(lis[0], 'pointerup', 500)
    expect(reorder).toHaveBeenCalledWith(paths('B', 'C', 'A'))
  })

  it('拖過門檻但沒越過鄰居中線，順序沒變就不呼叫，click 仍被吞掉', async () => {
    const { reorder, switchTo, wrapper } = setup([entry('A'), entry('B')])
    layout(wrapper)
    const li = wrapper.findAll('li')[1]
    await pointer(li, 'pointerdown', 50)
    await pointer(li, 'pointermove', 40)
    await pointer(li, 'pointerup', 40)
    await li.get('button').trigger('click')
    expect(reorder).not.toHaveBeenCalled()
    expect(switchTo).not.toHaveBeenCalled()
  })

  it('拖曳結束後樣式清掉，下一次點擊正常切換', async () => {
    const { switchTo, wrapper } = setup([entry('A'), entry('B'), entry('C')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[2], 'pointerdown', 80)
    await pointer(lis[2], 'pointermove', 5)
    await pointer(lis[2], 'pointerup', 5)
    expect(lis.every(each => each.attributes('style') === undefined)).toBe(true)
    await pointer(lis[1], 'pointerdown', 40)
    await pointer(lis[1], 'pointerup', 40)
    await lis[1].get('button').trigger('click')
    expect(switchTo).toHaveBeenCalledWith('/p/B')
  })

  it('暫時項不能被拖；往上拖其他專案最多停在暫時項正下方', async () => {
    const { reorder, wrapper } = setup([entry('T', { temporary: true }), entry('A'), entry('B')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[0], 'pointerdown', 10)
    await pointer(lis[0], 'pointermove', 100)
    await pointer(lis[0], 'pointerup', 100)
    expect(reorder).not.toHaveBeenCalled()

    await pointer(lis[2], 'pointerdown', 80)
    await pointer(lis[2], 'pointermove', -200)
    expect(lis[2].attributes('style')).toContain('translateY(-34px)')
    await pointer(lis[2], 'pointerup', -200)
    expect(reorder).toHaveBeenCalledWith(paths('B', 'A'))
  })

  it('收合時不能拖，放開照常切換', async () => {
    const names = Array.from({ length: 13 }, (_, i) => String.fromCharCode(65 + i))
    const { reorder, switchTo, wrapper } = setup(names.map(each => entry(each)))
    layout(wrapper)
    const li = wrapper.findAll('li')[2]
    await pointer(li, 'pointerdown', 80)
    await pointer(li, 'pointermove', 0)
    await pointer(li, 'pointerup', 0)
    await li.get('button').trigger('click')
    expect(reorder).not.toHaveBeenCalled()
    expect(switchTo).toHaveBeenCalledWith('/p/C')
  })

  it('按住 B 往下拖，越過門檻時指標已在 C 上，被搬的仍是 B', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B'), entry('C')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[1], 'pointerdown', 50)
    await pointer(lis[2], 'pointermove', 90)
    await pointer(lis[2], 'pointerup', 90)
    expect(reorder).toHaveBeenCalledWith(paths('A', 'C', 'B'))
    expect(lis[1].element.setPointerCapture).toHaveBeenCalled()
    expect(lis[2].element.setPointerCapture).not.toHaveBeenCalled()
  })

  /** Pointer Events 的 pointerleave 不冒泡，只發在清單本身 */
  function leaveList(wrapper: ReturnType<typeof setup>['wrapper']) {
    wrapper.get('ul').element.dispatchEvent(new MouseEvent('pointerleave', { bubbles: false }))
    return nextTick()
  }

  it('門檻內滑出清單後，沒按鍵移回清單不會進入拖曳', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B'), entry('C')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[0], 'pointerdown', 10)
    await leaveList(wrapper)
    await pointer(lis[0], 'pointermove', 80)
    expect(wrapper.find('[data-remove]').exists()).toBe(true)
    expect(lis[0].attributes('style')).toBeUndefined()
    await pointer(lis[0], 'pointerup', 80)
    expect(reorder).not.toHaveBeenCalled()
  })

  it('門檻內在列與列的空隙放開，之後移動不會進入拖曳', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B'), entry('C')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[0], 'pointerdown', 10)
    await fire(wrapper.get('ul').element, 'pointerup', 32)
    await pointer(lis[0], 'pointermove', 80)
    expect(wrapper.find('[data-remove]').exists()).toBe(true)
    expect(lis[0].attributes('style')).toBeUndefined()
    await pointer(lis[0], 'pointerup', 80)
    expect(reorder).not.toHaveBeenCalled()
  })

  it('拖曳開始後指標滑出清單不中斷，放開照樣排序', async () => {
    const { reorder, wrapper } = setup([entry('A'), entry('B')])
    layout(wrapper)
    const lis = wrapper.findAll('li')
    await pointer(lis[1], 'pointerdown', 50)
    await pointer(lis[1], 'pointermove', 0)
    await leaveList(wrapper)
    expect(lis[1].attributes('style')).toContain('translateY(-34px)')
    await pointer(lis[1], 'pointerup', 0)
    expect(reorder).toHaveBeenCalledWith(paths('B', 'A'))
  })

  describe('拖曳專案時四頁跟著走', () => {
    function tallLayout(wrapper: ReturnType<typeof setup>['wrapper']) {
      let top = 0
      for (const li of wrapper.findAll('li')) {
        const box = { top, height: li.find('[data-pages]').exists() ? 190 : 36 }
        li.element.getBoundingClientRect = () => ({ ...box, bottom: box.top + box.height }) as DOMRect
        li.element.setPointerCapture = vi.fn()
        li.element.releasePointerCapture = vi.fn()
        top += box.height + 2
      }
    }

    it('把目前專案拖到最下面：四頁在同一個搬動的項目裡，順序變成 B、C、A', async () => {
      const { reorder, wrapper } = setup([entry('A'), entry('B'), entry('C')])
      tallLayout(wrapper)
      const lis = wrapper.findAll('li')
      expect(lis[0].find('[data-pages]').exists()).toBe(true)
      await pointer(lis[0], 'pointerdown', 10)
      await pointer(lis[0], 'pointermove', 500)
      expect(lis[0].attributes('style')).toContain('translateY(76px)')
      expect(lis[1].attributes('style')).toContain('translateY(-192px)')
      await pointer(lis[0], 'pointerup', 500)
      expect(reorder).toHaveBeenCalledWith(paths('B', 'C', 'A'))
    })

    it('目前專案往下移過一個鄰居，落在第二格；從最下面拖到最上面也可以', async () => {
      const down = setup([entry('A'), entry('B'), entry('C')])
      tallLayout(down.wrapper)
      const first = down.wrapper.findAll('li')[0]
      await pointer(first, 'pointerdown', 10)
      await pointer(first, 'pointermove', 50)
      await pointer(first, 'pointerup', 50)
      expect(down.reorder).toHaveBeenCalledWith(paths('B', 'A', 'C'))
      down.wrapper.unmount()

      const up = setup([entry('B'), entry('C'), entry('A')])
      tallLayout(up.wrapper)
      const last = up.wrapper.findAll('li')[2]
      await pointer(last, 'pointerdown', 90)
      await pointer(last, 'pointermove', -200)
      await pointer(last, 'pointerup', -200)
      expect(up.reorder).toHaveBeenCalledWith(paths('A', 'B', 'C'))
    })

    it('別的專案拖到目前專案上方：目前專案整組讓位，四頁仍在它裡面', async () => {
      const { reorder, wrapper } = setup([entry('A'), entry('B')])
      tallLayout(wrapper)
      const lis = wrapper.findAll('li')
      await pointer(lis[1], 'pointerdown', 200)
      await pointer(lis[1], 'pointermove', 60)
      expect(lis[0].attributes('style')).toContain('translateY(38px)')
      await pointer(lis[1], 'pointerup', 60)
      expect(reorder).toHaveBeenCalledWith(paths('B', 'A'))
    })

    it('別的專案由上往下越過目前專案：不會落在目前專案與四頁之間，要越過整組', async () => {
      const short = setup([entry('B'), entry('A'), entry('C')])
      tallLayout(short.wrapper)
      const b = short.wrapper.findAll('li')[0]
      await pointer(b, 'pointerdown', 10)
      await pointer(b, 'pointermove', 100)
      expect(short.wrapper.findAll('li')[1].attributes('style')).toBeUndefined()
      await pointer(b, 'pointerup', 100)
      expect(short.reorder).not.toHaveBeenCalled()
      short.wrapper.unmount()

      const past = setup([entry('B'), entry('A'), entry('C')])
      tallLayout(past.wrapper)
      const dragged = past.wrapper.findAll('li')[0]
      await pointer(dragged, 'pointerdown', 10)
      await pointer(dragged, 'pointermove', 202)
      expect(past.wrapper.findAll('li')[1].attributes('style')).toContain('translateY(-38px)')
      await pointer(dragged, 'pointerup', 202)
      expect(past.reorder).toHaveBeenCalledWith(paths('A', 'B', 'C'))
    })

    it('從四頁按住上下移動不會拖曳，放開後那一頁照常打開', async () => {
      const { reorder, wrapper } = setup([entry('A'), entry('B')])
      tallLayout(wrapper)
      const li = wrapper.findAll('li')[0]
      const specs = li.findAll('[data-pages] button')[1]
      await fire(specs.element, 'pointerdown', 80)
      await fire(specs.element, 'pointermove', 200)
      expect(li.attributes('style')).toBeUndefined()
      await fire(specs.element, 'pointerup', 200)
      expect(reorder).not.toHaveBeenCalled()
      await specs.trigger('click')
      expect(useViewStore().currentView).toBe('specs')
    })

    it('alt+↓ 移動目前專案時四頁跟著，移除確認展開時四頁照常顯示', async () => {
      const { store, reorder, wrapper } = setup([entry('A'), entry('B')])
      reorder.mockImplementation(async (order) => {
        store.projects = order.map(path => store.projects.find(each => each.path === path)!)
      })
      await key(wrapper, 'A', 'ArrowDown')
      await nextTick()
      const lis = wrapper.findAll('li')
      expect(lis.map(li => li.attributes('data-project-path'))).toEqual(paths('B', 'A'))
      expect(lis.map(li => li.find('[data-pages]').exists())).toEqual([false, true])

      await lis[1].get('[data-remove]').trigger('click')
      expect(lis[1].text()).toContain('Nothing on disk is deleted')
      expect(lis[1].findAll('[data-pages] button')).toHaveLength(4)
    })
  })

  it('busy 時不能拖', async () => {
    const { store, reorder, wrapper } = setup([entry('A'), entry('B')])
    store.busy = true
    layout(wrapper)
    const li = wrapper.findAll('li')[1]
    await pointer(li, 'pointerdown', 50)
    await pointer(li, 'pointermove', 0)
    await pointer(li, 'pointerup', 0)
    expect(reorder).not.toHaveBeenCalled()
  })
})

describe('projectSwitcher 狀態圖示', () => {
  const change = (completedTasks: number, totalTasks: number) => ({ completedTasks, totalTasks })
  const row = (wrapper: ReturnType<typeof setup>['wrapper'], name: string) => wrapper.get(`button[data-project-path="/p/${name}"]`)
  const icons = (wrapper: ReturnType<typeof setup>['wrapper'], name: string) => row(wrapper, name).findAll('svg')
  const shapes = (wrapper: ReturnType<typeof setup>['wrapper'], name: string) => icons(wrapper, name).map(svg => svg.attributes('data-shape'))
  const filled = (icon: ReturnType<typeof icons>[number]) => {
    const [arc, whole] = icon.get('[data-pie]').attributes('stroke-dasharray')!.split(' ').map(Number)
    return arc! / whole!
  }

  it('兩筆照順序畫兩個，說明寫 2 筆', () => {
    const { wrapper } = setup([entry('A'), entry('B', { badge: [change(3, 8), change(8, 8)] })])
    expect(shapes(wrapper, 'B')).toEqual(['part', 'done'])
    expect(row(wrapper, 'B').get('.sr-only').text()).toBe('2 active changes')
  })

  it('超過三筆取最前面的三筆，不加 +2 之類的字，說明寫全部筆數', () => {
    const badge = [change(8, 8), change(0, 8), change(0, 0), change(1, 8), change(2, 8)]
    const { wrapper } = setup([entry('A'), entry('B', { badge })])
    expect(shapes(wrapper, 'B')).toEqual(['done', 'todo', 'empty'])
    expect(row(wrapper, 'B').text()).toBe('B5 active changes')
    expect(row(wrapper, 'B').get('.sr-only').text()).toBe('5 active changes')
    expect(row(wrapper, 'B').attributes('title')).toContain('5 active changes')
  })

  it('零筆、null、目前專案都沒有圖示與筆數說明', () => {
    const { wrapper } = setup([entry('A', { badge: [change(1, 8)] }), entry('B', { badge: [] }), entry('C')])
    for (const name of ['A', 'B', 'C']) {
      expect(shapes(wrapper, name)).toEqual([])
      expect(row(wrapper, name).text()).toBe(name)
      expect(row(wrapper, name).attributes('title')).not.toContain('active')
    }
  })

  it('暫時項的 temp 與圖示並存', () => {
    const { wrapper } = setup([entry('T', { temporary: true, badge: [change(1, 8)] }), entry('A')])
    expect(row(wrapper, 'T').text()).toContain('temp')
    expect(shapes(wrapper, 'T')).toEqual(['part'])
    expect(row(wrapper, 'T').get('.sr-only').text()).toBe('1 active change')
  })

  it('每個專案各畫自己的扇形大小與顏色', () => {
    const { wrapper } = setup([
      entry('A'),
      entry('B', { badge: [change(3, 8), change(8, 8)] }),
      entry('C', { badge: [change(7, 8), change(0, 8), change(0, 0)] }),
    ])
    const [b1, b2] = icons(wrapper, 'B')
    const [c1, c2, c3] = icons(wrapper, 'C')
    expect(filled(b1!)).toBeCloseTo(3 / 8)
    expect(filled(c1!)).toBeCloseTo(7 / 8)
    expect([b1, b2, c1, c2, c3].map(each => each!.classes().find(name => name.startsWith('text-'))))
      .toEqual(['text-progress', 'text-done', 'text-progress', 'text-ring', 'text-ring'])
  })

  it('圖示對輔助工具隱藏，筆數文字不在隱藏範圍裡', () => {
    const { wrapper } = setup([entry('A'), entry('B', { badge: [change(3, 8), change(8, 8)] })])
    expect(icons(wrapper, 'B').map(each => each.attributes('aria-hidden'))).toEqual(['true', 'true'])
    expect(row(wrapper, 'B').get('.sr-only').element.closest('[aria-hidden="true"]')).toBeNull()
  })

  it('資料更新後圖示與說明跟著換，清空後整組消失', async () => {
    const { store, wrapper } = setup([entry('A'), entry('B', { badge: [change(3, 8)] })])
    store.projects = [store.projects[0]!, { ...store.projects[1]!, badge: [change(8, 8), change(0, 4)] }]
    await nextTick()
    expect(icons(wrapper, 'B').map(each => each.attributes('data-shape'))).toEqual(['done', 'todo'])
    expect(row(wrapper, 'B').attributes('title')).toContain('2 active changes')
    store.projects = [store.projects[0]!, { ...store.projects[1]!, badge: [] }]
    await nextTick()
    expect(icons(wrapper, 'B')).toEqual([])
    expect(row(wrapper, 'B').text()).toBe('B')
  })
})

describe('projectSwitcher 的清單淡出', () => {
  let resized: () => void
  const observed: Element[] = []

  beforeEach(() => {
    observed.length = 0
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized = callback }
      observe(el: Element) { observed.push(el) }
      disconnect() {}
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  function list() {
    const { wrapper } = setup([entry('A'), entry('B')])
    const nav = wrapper.get('nav')
    const size = { scrollHeight: 300, clientHeight: 300, scrollTop: 0 }
    for (const name of Object.keys(size) as (keyof typeof size)[])
      Object.defineProperty(nav.element, name, { get: () => size[name] })
    const faded = () => nav.classes().some(each => each.startsWith('[mask:'))
    return { nav, size, faded }
  }

  it('放得下沒有淡出；放不下才有；捲到底沒有', async () => {
    const { nav, size, faded } = list()
    resized()
    await nextTick()
    expect(faded()).toBe(false)

    size.scrollHeight = 500
    resized()
    await nextTick()
    expect(faded()).toBe(true)

    size.scrollTop = 200
    await nav.trigger('scroll')
    expect(faded()).toBe(false)

    size.scrollTop = 100
    await nav.trigger('scroll')
    expect(faded()).toBe(true)
  })

  it('捲到底時高度有小數、差不到 1px 不淡出；下面還多於 1px 才淡出', async () => {
    const { nav, size, faded } = list()
    size.scrollHeight = 500
    for (const [scrollTop, expected] of [[198.5, true], [199, false], [198, true], [199.5, false]] as const) {
      size.scrollTop = scrollTop
      await nav.trigger('scroll')
      expect(faded(), `${scrollTop}`).toBe(expected)
    }
  })

  it('清單不顯示捲軸', async () => {
    const { nav } = list()
    expect(resolve(await generate(classesIn(nav.element)), nav.element)['scrollbar-width']).toBe('none')
  })

  it('淡出的高度是 40px，鍵盤選到的項目捲動時避開同樣的高度', async () => {
    const { nav, size } = list()
    size.scrollHeight = 500
    resized()
    await nextTick()
    const style = resolve(await generate(classesIn(nav.element)), nav.element)
    for (const property of ['mask', '-webkit-mask'])
      expect(style[property], property).toBe('linear-gradient(#000 calc(100% - 40px),transparent)')
    expect(style['scroll-padding-bottom']).toBe('40px')
  })

  it('清單本身與內容的大小改變都會重新判斷', () => {
    const { nav } = list()
    expect(observed).toEqual([nav.element, nav.element.firstElementChild])
  })
})
