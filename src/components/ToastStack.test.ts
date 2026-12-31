// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useAskStore } from '../stores/ask'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { useGitStore } from '../stores/git'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useViewStore } from '../stores/view'
import { classesIn, element, generate, resolve } from '../styles/uno-styles'
import { askRecord } from './ask-fixture'
import AskComposer from './AskComposer.vue'
import ToastStack from './ToastStack.vue'

vi.mock('../api', () => ({ gateway: {} }))

enableAutoUnmount(afterEach)

// jsdom 沒有實作 showModal()／close()
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
})

afterEach(() => vi.useRealTimers())

// VTU 預設把 TransitionGroup 換成 stub；要讓退場中的元素留在 DOM 裡就得關掉
function open({ realTransition = false } = {}) {
  const store = useChangesStore()
  mount(ToastStack, {
    attachTo: document.body,
    global: realTransition ? { stubs: { 'transition-group': false } } : {},
  })
  const stack = () => document.body.querySelector<HTMLElement>('[data-test="toast-stack"]')!
  const toasts = () => [...stack().querySelectorAll<HTMLElement>('[data-toast-id]')]
  const dismiss = (index: number) => toasts()[index]!.querySelector<HTMLButtonElement>('[aria-label="Dismiss"]')!
  return { store, stack, toasts, dismiss }
}

function fire(el: Element, type: string): void {
  el.dispatchEvent(new Event(type, { bubbles: type === 'pointerover' }))
}

describe('toastStack', () => {
  it('有附原因的才有 Show details，按下開啟彈窗', async () => {
    const { store, toasts } = open()
    store.notify('Could not open this link.')
    store.notify('Refresh failed.', 'why', 'refresh')
    await nextTick()

    expect(toasts()[0]!.querySelector('[data-test="details"]')).toBeNull()
    toasts()[1]!.querySelector<HTMLButtonElement>('[data-test="details"]')!.click()
    await nextTick()

    expect(document.body.querySelector('dialog')!.open).toBe(true)
    expect(document.body.querySelector('pre')!.textContent).toBe('why')
  })

  it('失敗是 alert，告知與成功是 status，出現時焦點留在原本的元素上', async () => {
    const { store, toasts } = open()
    const checkbox = document.body.appendChild(document.createElement('input'))
    checkbox.type = 'checkbox'
    checkbox.focus()

    store.notify('Could not open this link.', 'why')
    await nextTick()
    expect(document.activeElement).toBe(checkbox)

    store.notifyInfo('Already in the list.')
    store.notifySuccess('Pushed to origin/main', 'push')
    await nextTick()

    expect(toasts().map(el => [el.getAttribute('role'), el.getAttribute('aria-live')])).toEqual([['alert', null], ['status', null], ['status', null]])
    expect(document.activeElement).toBe(checkbox)
    checkbox.remove()
  })

  it('成功是綠色打勾、role 為 status，滑鼠停著時換掉文字也不消失', async () => {
    const { store, toasts } = open()
    store.notifySuccess('Pushed to origin/main', 'push')
    await nextTick()
    const [toast] = toasts()

    expect(toast!.getAttribute('role')).toBe('status')
    expect(toast!.children[0]!.classList).toContain('i-lucide-circle-check')
    expect(toast!.children[0]!.classList).toContain('text-done')

    fire(toast!, 'pointerover')
    store.notifySuccess('add-report pushed', 'push')
    await nextTick()
    vi.advanceTimersByTime(10_000)
    expect(toasts()).toEqual([toast])
    expect(toast!.textContent).toContain('add-report pushed')
  })

  it('滑鼠與焦點任一個在就暫停，兩者都離開才重新計時', async () => {
    const { store, stack, toasts, dismiss } = open()
    store.notify('a')
    await nextTick()

    fire(toasts()[0]!, 'pointerover')
    dismiss(0).focus()
    vi.advanceTimersByTime(10_000)
    expect(store.toasts).toHaveLength(1)

    fire(stack(), 'pointerleave')
    vi.advanceTimersByTime(10_000)
    expect(store.toasts).toHaveLength(1)

    fire(toasts()[0]!, 'pointerover')
    dismiss(0).blur()
    vi.advanceTimersByTime(10_000)
    expect(store.toasts).toHaveLength(1)

    fire(stack(), 'pointerleave')
    vi.advanceTimersByTime(5999)
    expect(store.toasts).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(store.toasts).toHaveLength(0)
  })

  it('用鍵盤關掉一則後，其餘一句話的提示仍會在 6 秒後消失', async () => {
    const { store, dismiss } = open()
    store.notify('a')
    store.notify('b')
    await nextTick()

    dismiss(0).focus()
    dismiss(0).click()
    await nextTick()
    expect(store.toasts.map(toast => toast.message)).toEqual(['b'])

    vi.advanceTimersByTime(6000)
    expect(store.toasts).toHaveLength(0)
  })

  it('停著的那一則被同一則取代、數量不變時，新的照樣計時', async () => {
    const { store, dismiss } = open()
    store.notify('a')
    await nextTick()

    dismiss(0).focus()
    store.notify('a')
    await nextTick()

    vi.advanceTimersByTime(6000)
    expect(store.toasts).toHaveLength(0)
  })
})

const HOLDS = ['滑鼠', '焦點'] as const

type Harness = ReturnType<typeof open>

function hold(kind: typeof HOLDS[number], { toasts, dismiss }: Harness, index: number): void {
  if (kind === '滑鼠')
    fire(toasts()[index]!, 'pointerover')
  else
    dismiss(index).focus()
}

const REMOVALS: [string, (store: Harness['store']) => void, string[]][] = [
  ['自動收掉', store => store.resolveToasts('move:x'), ['b', 'c']],
  ['換專案', store => store.clearToasts(), []],
  ['被同一則取代', store => store.notify('a', undefined, 'move:x'), ['b', 'c', 'a']],
  ['被第四則擠掉', store => store.notify('d'), ['b', 'c', 'd']],
]

describe('停著的那一則不經關閉鈕就消失', () => {
  const cases = HOLDS.flatMap(kind => REMOVALS.map(([path, remove, rest]) => ({ kind, path, remove, rest })))

  it.each(cases)('$kind 停在上面時$path：剩下與之後新出現的一句話提示仍會計時', async ({ kind, remove, rest }) => {
    const harness = open({ realTransition: true })
    const { store } = harness
    store.notify('a', undefined, 'move:x')
    store.notify('b')
    store.notify('c')
    await nextTick()

    hold(kind, harness, 0)
    remove(store)
    await nextTick()
    expect(store.toasts.map(toast => toast.message)).toEqual(rest)

    vi.advanceTimersByTime(5999)
    expect(store.toasts).toHaveLength(rest.length)
    vi.advanceTimersByTime(1)
    expect(store.toasts).toHaveLength(0)

    store.notify('later')
    await nextTick()
    vi.advanceTimersByTime(6000)
    expect(store.toasts).toHaveLength(0)
  })

  it.each(HOLDS)('%s 停在留下來的那一則時，別則被收掉不會讓它開始計時', async (kind) => {
    const harness = open({ realTransition: true })
    const { store, toasts } = harness
    store.notify('a', undefined, 'move:x')
    store.notify('b')
    await nextTick()

    hold(kind, harness, 1)
    // jsdom 沒有指標位置，:hover 一律不成立
    if (kind === '滑鼠') {
      const survivor = toasts()[1]!
      const matches = survivor.matches.bind(survivor)
      vi.spyOn(survivor, 'matches').mockImplementation(selector => selector === ':hover' || matches(selector))
    }
    store.resolveToasts('move:x')
    await nextTick()
    store.notify('later')
    await nextTick()

    vi.advanceTimersByTime(10_000)
    expect(store.toasts.map(toast => toast.message)).toEqual(['b', 'later'])
  })

  it('焦點在兩則提示之間移動時維持暫停，移到提示外才重新計時', async () => {
    const { store, dismiss } = open()
    const outside = element('')
    store.notify('a')
    store.notify('b')
    await nextTick()

    dismiss(0).focus()
    vi.advanceTimersByTime(3000)
    dismiss(1).focus()
    vi.advanceTimersByTime(10_000)
    expect(store.toasts).toHaveLength(2)

    outside.focus()
    vi.advanceTimersByTime(6000)
    expect(store.toasts).toHaveLength(0)
    outside.remove()
  })
})

describe('膠囊的內容', () => {
  it('每一則由左到右是圖示、文字、Show details（有原因才有）、關閉鈕，新的在最下面', async () => {
    const { store, toasts } = open()
    store.notify('Could not open this link.')
    store.notifyInfo('Already in the list.')
    store.notify('Refresh failed.', 'why')
    await nextTick()

    const parts = toasts().map(el => [...el.children].map((child) => {
      if (child.tagName === 'BUTTON')
        return child.getAttribute('aria-label') ?? child.textContent!.trim()
      return [...child.classList].find(name => name.startsWith('i-')) ?? child.textContent
    }))
    expect(parts).toEqual([
      ['i-lucide-triangle-alert', 'Could not open this link.', 'Dismiss'],
      ['i-lucide-info', 'Already in the list.', 'Dismiss'],
      ['i-lucide-triangle-alert', 'Refresh failed.', 'Show details', 'Dismiss'],
    ])
  })

  it('彈窗呈現按下的那一則的原因，關掉彈窗後提示仍在', async () => {
    const { store, toasts } = open()
    store.notify('Park failed.', 'first reason')
    store.notify('Refresh failed.', 'second reason')
    await nextTick()

    for (const [index, reason] of ['first reason', 'second reason'].entries()) {
      toasts()[index]!.querySelector<HTMLButtonElement>('[data-test="details"]')!.click()
      await nextTick()
      expect(document.body.querySelector('pre')!.textContent).toBe(reason)

      document.body.querySelector<HTMLButtonElement>('dialog [data-test="close"]')!.click()
      await nextTick()
      expect(document.body.querySelector('dialog')).toBeNull()
      expect(store.toasts).toHaveLength(2)
    }
  })
})

describe('膠囊的外觀與位置（實際產生的 CSS 宣告）', () => {
  async function rendered() {
    const harness = open()
    harness.store.notify('Refresh failed.', 'why')
    harness.store.notifyInfo('Already in the list.')
    await nextTick()
    const css = await generate([...classesIn(harness.stack()), 'z-modal'])
    const styles = (el: Element, pseudo?: 'before') => resolve(css, el, [], pseudo)
    return { ...harness, css, styles }
  }

  it('在 body 底下、主區底部水平置中、疊在 Settings 之上，空白處不擋滑鼠', async () => {
    const { stack, toasts, styles } = await rendered()
    const outer = styles(stack())

    expect(stack().parentElement).toBe(document.body)
    expect(outer).toMatchObject({
      'position': 'fixed',
      'left': '224px',
      'right': '8px',
      'bottom': '28px',
      'flex-direction': 'column',
      'align-items': 'center',
      'pointer-events': 'none',
    })
    const modal = element('z-modal', 'div')
    expect(Number(outer['z-index'])).toBeGreaterThan(Number(styles(modal)['z-index']))
    modal.remove()
    for (const toast of toasts())
      expect(styles(toast)['pointer-events']).toBe('auto')
  })

  describe('右界', () => {
    beforeEach(() => {
      localStorage.clear()
      useDetailStore().changeName = 'a'
    })

    async function rights() {
      const { stack, css } = await rendered()
      const wide = css.replace(/@media \(max-width: 1180px\)\{[\s\S]*?\n\}/g, '')
      return [resolve(wide, stack()).right, resolve(css, stack()).right]
    }

    it('changes 頁的右欄看得到時讓開它，視窗窄時右欄也窄', async () => {
      expect(await rights()).toEqual(['340px', '290px'])
    })

    it('沒有進行中的 change、git 卡片在中間：依整個主區', async () => {
      useDetailStore().changeName = null
      useChangesStore().firstLoadPending = false
      useProjectsStore().currentPath = '/p'
      expect(useViewStore().gitCentered).toBe(true)
      expect(await rights()).toEqual(['8px', '8px'])
    })

    it.each(['not-a-repo', 'not-installed'] as const)('沒有進行中的 change 且 git 是 %s、沒有卡片：依整個主區', async (kind) => {
      useDetailStore().changeName = null
      useChangesStore().firstLoadPending = false
      useProjectsStore().currentPath = '/p'
      useGitStore().entries['/p'] = { state: { kind }, running: null, failure: null }
      expect(await rights()).toEqual(['8px', '8px'])
    })

    it.each([
      ['右欄收起', () => useViewStore().toggleDetails()],
      ['沒有打開任何一筆', () => useDetailStore().changeName = null],
      ['停在別頁', () => useViewStore().currentView = 'specs'],
      ['settings 開著', () => useSettingsStore().isOpen = true],
      ['不是 openspec 專案', () => useChangesStore().blockingError = { kind: 'not-openspec-project', message: 'x' }],
    ])('%s：依整個主區', async (_, arrange) => {
      arrange()
      expect(await rights()).toEqual(['8px', '8px'])
    })
  })

  it('失敗與告知同一個底色與尺寸，長文字換行而不截斷', async () => {
    const { toasts, styles } = await rendered()

    for (const toast of toasts()) {
      const capsule = styles(toast)
      expect(capsule['background-color']).toContain('var(--sr-toast)')
      expect(capsule['border-radius']).toBe('var(--radius-toast)')
      expect(capsule['min-height']).toBe('42px')
      expect(capsule['max-width']).toBe('560px')
      expect(capsule.height).toBeUndefined()

      const message = styles(toast.children[1]!)
      expect(message['overflow-wrap']).toBe('anywhere')
      expect(message['white-space']).toBeUndefined()
      expect(message['text-overflow']).toBeUndefined()
    }
    expect(styles(toasts()[0]!.children[0]!).color).toContain('var(--sr-error)')
    expect(styles(toasts()[1]!.children[0]!).color).toContain('var(--sr-text-3)')
  })

  it('show details 是加底線的文字沒有按鈕底色，它與關閉鈕的點擊範圍撐到 44px', async () => {
    const { toasts, styles } = await rendered()
    const details = toasts()[0]!.querySelector('[data-test="details"]')!
    const dismiss = toasts()[0]!.querySelector('[aria-label="Dismiss"]')!

    expect(styles(details)['text-decoration-line']).toBe('underline')
    expect(styles(details)['background-color']).toBe('transparent')
    expect(styles(dismiss)['background-color']).toBe('transparent')

    const lineHeight = Number.parseFloat(styles(toasts()[0]!)['line-height']!) * 14
    expect(lineHeight - 2 * Number.parseFloat(styles(details, 'before')['inset-block']!)).toBeGreaterThanOrEqual(44)
    expect(Number.parseFloat(styles(dismiss).height!) - 2 * Number.parseFloat(styles(dismiss, 'before').inset!)).toBe(44)
  })

  it('出現時由下方 8px 淡入 200ms，消失時只淡出 150ms', async () => {
    const { store, toasts, dismiss } = open({ realTransition: true })
    store.notify('a')
    await nextTick()
    const entering = [...toasts()[0]!.classList]
    const toast = toasts()[0]!
    const enter = resolve(await generate(entering), toast)

    expect(enter).toMatchObject({ 'opacity': '0%', '--un-translate-y': '8px', 'transition-duration': '200ms' })

    vi.advanceTimersByTime(1000)
    dismiss(0).click()
    await nextTick()
    const leave = resolve(await generate([...toast.classList]), toast)

    expect(toast.isConnected).toBe(true)
    expect(leave['transition-duration']).toBe('150ms')
    expect(leave['transition-property']).toBe('opacity')
    expect(leave['--un-translate-y']).toBeUndefined()
    expect(leave['pointer-events']).toBe('none')
  })
})

describe('ask 頁打開一題時', () => {
  async function onAsk() {
    const harness = open()
    const ask = useAskStore()
    useViewStore().currentView = 'ask'
    ask.openId = 'a'
    ask.composerHeight = 120
    await nextTick()
    return { ...harness, ask, bottom: () => harness.stack().style.bottom }
  }

  it('提示移到輸入框上方，跟著輸入框的高度', async () => {
    const { ask, bottom } = await onAsk()
    expect(bottom()).toBe('136px')
    ask.composerHeight = 260
    await nextTick()
    expect(bottom()).toBe('276px')
  })

  it.each([
    ['Settings 開著', () => useSettingsStore().isOpen = true],
    ['停在別頁', () => useViewStore().currentView = 'specs'],
    ['還沒打開任何一題', () => useAskStore().openId = null],
  ])('%s：位置不變', async (_, arrange) => {
    const { bottom } = await onAsk()
    arrange()
    await nextTick()
    expect(bottom()).toBe('')
  })
})

describe('ask 頁看原文時', () => {
  const source = { project: { path: '/ds', name: 'ds' }, path: 'a.ts', name: 'a.ts', notes: [] }

  it('看原文用一般的位置，切回 Answer 回到輸入框上方，收掉原文也是', async () => {
    const { stack } = open()
    const ask = useAskStore()
    useViewStore().currentView = 'ask'
    ask.openId = 'a'
    ask.composerHeight = 120
    const show = async (tab: 'answer' | 'source') => {
      ask.showTab(tab)
      await nextTick()
      return stack().style.bottom
    }
    const reading = () => ask.source = { source, note: undefined, answeredAt: 0, tab: 'source', content: { kind: 'loading' } }

    reading()
    await nextTick()
    expect(stack().style.bottom).toBe('')
    const css = await generate([...stack().classList])
    expect(resolve(css, stack()).bottom).toBe('28px')

    expect(await show('answer')).toBe('136px')
    expect(await show('source')).toBe('')

    ask.closeSource()
    await nextTick()
    expect(stack().style.bottom).toBe('136px')
  })
})

describe('輸入框的高度傳到提示', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('輸入框變高時提示跟著往上；輸入框拿掉後不再量', async () => {
    const observers: { target?: Element, resize: () => void, disconnected: boolean }[] = []
    // jsdom 沒有 ResizeObserver
    vi.stubGlobal('ResizeObserver', class {
      entry: typeof observers[number]
      constructor(resize: () => void) {
        this.entry = { resize, disconnected: false }
        observers.push(this.entry)
      }

      observe(target: Element) {
        this.entry.target = target
      }

      disconnect() {
        this.entry.disconnected = true
      }
    })
    let height = 120
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height)
    const ask = useAskStore()
    useViewStore().currentView = 'ask'
    ask.records = [askRecord('a', 'done')]
    ask.open('a')
    const composer = mount(AskComposer, { props: { followUp: true }, attachTo: document.body })
    const { stack } = open()

    expect(observers).toHaveLength(1)
    const [observer] = observers
    expect(observer!.target).toBe(composer.element)
    expect(observer!.target!.querySelector('textarea')).not.toBeNull()
    expect(observer!.target!.querySelector('[data-test="tools"]')).not.toBeNull()

    for (const next of [120, 290]) {
      height = next
      observer!.resize()
      await nextTick()
      expect(stack().style.bottom).toBe(`${next + 16}px`)
    }

    composer.unmount()
    expect(observer!.disconnected).toBe(true)
  })
})

describe('提示開出的彈窗帶著目前專案', () => {
  async function details() {
    const { store, toasts } = open()
    store.notify('Refresh failed.', 'why', 'refresh')
    await nextTick()
    toasts()[0]!.querySelector<HTMLButtonElement>('[data-test="details"]')!.click()
    await nextTick()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    document.body.querySelector<HTMLButtonElement>('dialog [data-test="copy"]')!.click()
    return { header: document.body.querySelector('dialog header')!, copied: writeText.mock.calls[0]![0] as string }
  }

  it('有多個專案時，名稱與複製的路徑取目前那一個', async () => {
    useProjectsStore().projects = [
      { path: '/Users/me/code/ui', name: 'ui', current: false, temporary: false, badge: null },
      { path: '/Users/me/code/ds', name: 'ds', current: true, temporary: false, badge: null },
    ]

    const { header, copied } = await details()

    expect(header.querySelector('span:not([aria-hidden])')!.textContent).toBe('ds')
    expect(copied).toMatch(/^In the project at \/Users\/me\/code\/ds, Specrun showed this error:\n\nRefresh failed\.\n\nDetails:\nwhy\n/)
  })

  it('沒有目前專案時不顯示名稱，複製的文字沒有路徑那一句', async () => {
    const { header, copied } = await details()

    expect(header.querySelector('span:not([aria-hidden])')).toBeNull()
    expect(copied).toMatch(/^Specrun showed this error:\n\nRefresh failed\./)
  })
})
