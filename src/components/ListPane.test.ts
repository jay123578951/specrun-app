// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { useProjectsStore } from '../stores/projects'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import ListHeading from './ListHeading.vue'
import ListPane from './ListPane.vue'
import ListRow from './ListRow.vue'
import ListSkeleton from './ListSkeleton.vue'
import StateNotice from './StateNotice.vue'

vi.mock('../api', () => ({ gateway: {} }))

enableAutoUnmount(afterEach)
beforeEach(() => setActivePinia(createPinia()))

const pane = { title: 'Specs', busy: false, narrow: false }
const row = { name: 'add-tauri-gateway-watch', current: false }

function rowSlots() {
  return {
    icon: () => h('i', { id: 'icon' }),
    actions: () => h('button', { id: 'action' }, 'Park'),
    tag: () => 'part of parent',
    number: () => h('b', '2/4'),
    time: () => h('time', '18:38'),
  }
}

async function shown(root: Element) {
  const css = await generate(classesIn(document.body))
  return (el: Element) => {
    for (let node: Element | null = el; node && root.contains(node); node = node.parentElement) {
      if (resolve(css, node).display === 'none')
        return false
    }
    return true
  }
}

async function sheet(root: Element) {
  const css = await generate(classesIn(root))
  const wideWindow = css.replace(/@media \(max-width: 960px\)\{[\s\S]*?\n\}/g, '')
  return {
    css,
    of: (el: Element) => resolve(wideWindow, el),
    narrowWindow: (el: Element) => resolve(css, el),
    size: (el: Element) => {
      const name = resolve(wideWindow, el)['font-size']!.match(/var\((--[\w-]+)\)/)![1]
      return css.match(new RegExp(`${name}:\\s*([\\d.]+px)`))![1]
    },
  }
}

describe('listPane', () => {
  it('頁首裡只有排版用的兩層能拖動視窗，頁名、總數與 Refresh 不能', () => {
    const wrapper = mount(ListPane, { props: { ...pane, count: 12 } })
    const header = wrapper.get('header').element
    const dragged = [header, ...header.querySelectorAll('*')].filter(el => el.hasAttribute('data-tauri-drag-region'))
    expect(dragged).toEqual([header, header.firstElementChild])
    expect(header.firstElementChild!.textContent).toContain('12')
  })

  it('往下捲時頁首留在原位：只有下方清單那一塊會捲', async () => {
    const wrapper = mount(ListPane, { props: pane, slots: { default: () => h('i', { id: 'item' }) }, attachTo: document.body })
    const { of } = await sheet(wrapper.element)
    const header = wrapper.get('header').element
    const scroller = wrapper.get('#item').element.parentElement!
    expect(of(scroller)['overflow-y']).toBe('auto')
    expect(scroller.contains(header)).toBe(false)
    expect(of(header)['flex-shrink']).toBe('0')
    expect(of(wrapper.element).overflow).toBe('hidden')
  })

  it('頁首不含專案名稱與切頁控制，只有頁名、總數、Refresh；刷新中清單內容留著', () => {
    const projects = useProjectsStore()
    projects.loaded = true
    projects.currentPath = '/work/demo'
    projects.projects = [{ path: '/work/demo', name: 'demo', current: true, temporary: false, badge: null }]
    const wrapper = mount(ListPane, { props: { ...pane, count: 12, busy: true }, slots: { default: 'old list' } })
    expect(wrapper.get('header').text()).toBe('Specs12')
    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.text()).toContain('old list')
  })

  it.each([
    ['全寬', false, ['38px', '44px', '32px'], ['26px', '32px', '20px']],
    ['縮窄', true, ['18px', '24px', '12px'], ['14px', '20px', '8px']],
  ])('%s的左右內距：一般視窗與窄視窗', async (_, narrow, wide, small) => {
    const wrapper = mount(ListPane, { props: { ...pane, narrow }, slots: { default: () => h('i', { id: 'item' }) }, attachTo: document.body })
    const { of, narrowWindow } = await sheet(wrapper.element)
    const header = wrapper.get('header').element
    const list = wrapper.get('#item').element.parentElement!
    const sides = (read: typeof of) => [read(header)['padding-left'], read(header)['padding-right'], read(list)['padding-inline']]
    expect(sides(of)).toEqual(wide)
    expect(sides(narrowWindow)).toEqual(small)
  })
  it('頁名與總數；沒有給總數就只有頁名', async () => {
    const wrapper = mount(ListPane, { props: { ...pane, count: 12 }, slots: { default: 'list' } })
    expect(wrapper.get('h1').text()).toBe('Specs')
    expect(wrapper.get('header').text()).toContain('12')
    expect(wrapper.text()).toContain('list')

    await wrapper.setProps({ count: 0 })
    expect(wrapper.get('header').text()).toContain('0')
    await wrapper.setProps({ title: 'Changes', count: undefined })
    expect(wrapper.get('header').text()).toBe('Changes')
  })

  it('refresh：按下送出事件；進行中只有圖示在轉、不能再按', async () => {
    const wrapper = mount(ListPane, { props: pane })
    const button = wrapper.get('button[aria-label="Refresh"]')
    await button.trigger('click')
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    expect(button.attributes('aria-busy')).toBe('false')
    expect(button.find('.animate-spin').exists()).toBe(false)

    await wrapper.setProps({ busy: true })
    expect(button.attributes('aria-busy')).toBe('true')
    expect(button.find('.animate-spin').exists()).toBe(true)
    await button.trigger('click')
    expect(wrapper.emitted('refresh')).toHaveLength(1)
  })

  it('refresh 轉圈時不變暗，但停用著', async () => {
    const wrapper = mount(ListPane, { props: pane, attachTo: document.body })
    const button = wrapper.get<HTMLButtonElement>('button[aria-label="Refresh"]')
    await wrapper.setProps({ busy: true })
    const { of } = await sheet(wrapper.element)

    expect(button.element.disabled).toBe(true)
    expect(of(button.element).opacity).toBe('100%')
  })

  it('沒有目標專案時不呈現頁首', () => {
    useProjectsStore().loaded = true
    const wrapper = mount(ListPane, { props: pane, slots: { default: 'guide' } })
    expect(wrapper.find('header').exists()).toBe(false)
    expect(wrapper.text()).toBe('guide')
  })

  it('縮窄時標籤、時間、動作按鈕隱藏，圖示、名稱、摘要、數字還在；元件不重新產生', async () => {
    const wrapper = mount(ListPane, {
      props: pane,
      slots: { default: () => h(ListRow, { ...row, summary: 'why' }, rowSlots()) },
      attachTo: document.body,
    })
    const at = (selector: string) => wrapper.get(selector).element
    const kept = ['#icon', 'h3', 'p', 'b'].map(at)
    const hidden = ['#action', 'time'].map(at)
    const tag = [...wrapper.element.querySelectorAll('span')].find(el => el.textContent === 'part of parent')!

    const wide = await shown(wrapper.element)
    expect([...kept, ...hidden, tag].every(wide)).toBe(true)

    await wrapper.setProps({ narrow: true })
    const narrow = await shown(wrapper.element)
    expect(kept.every(narrow)).toBe(true)
    expect([...hidden, tag].some(narrow)).toBe(false)
    expect(wrapper.get('article').element.contains(hidden[1]!)).toBe(true)
  })
})

describe('listRow', () => {
  it('按住拖動不選取文字', async () => {
    const wrapper = mount(ListRow, { props: { ...row, summary: 'why' }, slots: rowSlots(), attachTo: document.body })
    const { of } = await sheet(wrapper.element)
    expect(of(wrapper.element)['user-select']).toBe('none')
  })

  it('名稱與摘要各只有一行：名稱省略前段、最後一段不縮，摘要省略結尾', async () => {
    const wrapper = mount(ListRow, { props: { ...row, summary: 'why' }, slots: rowSlots(), attachTo: document.body })
    const { of } = await sheet(wrapper.element)
    const [head, tail] = wrapper.get('h3').findAll('span').map(part => part.element)
    for (const el of [head!, wrapper.get('p').element]) {
      expect(of(el)['text-overflow']).toBe('ellipsis')
      expect(of(el).overflow).toBe('hidden')
      expect(of(el)['white-space']).toBe('nowrap')
    }
    expect(of(tail!)['flex-shrink']).toBe('0')
    expect(of(wrapper.get('h3').element)['white-space']).toBe('nowrap')
    expect(of(wrapper.get('h3').element)['min-width']).toBeDefined()
  })

  it.each([null, undefined])('摘要為 %s 時只有一行', (summary) => {
    const wrapper = mount(ListRow, { props: { ...row, summary } })
    expect(wrapper.find('p').exists()).toBe(false)
  })

  it('尺寸照 design D1', async () => {
    const wrapper = mount(ListRow, { props: { ...row, summary: 'why' }, slots: rowSlots(), attachTo: document.body })
    const { of, size, css } = await sheet(wrapper.element)
    const root = wrapper.element
    expect([of(root)['padding-block'], of(root)['padding-inline'], of(root).gap]).toEqual(['11px', '12px', '12px'])
    expect(css).toMatch(/--radius-row:\s*10px/)
    expect(of(root)['border-radius']).toBe('var(--radius-row)')

    const icon = wrapper.get('#icon').element.parentElement!
    expect([of(icon).width, of(icon).height]).toEqual(['18px', '24px'])

    const name = wrapper.get('h3').element
    expect(size(name)).toBe('15.5px')
    expect(of(name)['font-weight']).toContain('medium')
    expect([of(name.parentElement!).height, of(name.parentElement!).gap]).toEqual(['24px', '8px'])

    const summary = wrapper.get('p').element
    expect([size(summary), of(summary)['margin-top']]).toEqual(['13.5px', '1px'])

    const time = wrapper.get('time').element.parentElement!
    expect([size(time.parentElement!), of(time.parentElement!).gap]).toEqual(['13px', '18px'])
    expect([of(time)['min-width'], of(time)['text-align']]).toEqual(['62px', 'right'])

    const tag = wrapper.findAll('span').find(el => el.text() === 'part of parent')!.element
    expect([size(tag), of(tag)['padding-block'], of(tag)['padding-inline']]).toEqual(['12px', '1px', '9px'])
    expect(of(wrapper.get('#action').element.parentElement!).gap).toBe('5px')
  })

  it('鍵盤聚焦到動作按鈕時也浮現', async () => {
    const wrapper = mount(ListRow, { props: row, slots: rowSlots(), attachTo: document.body })
    const action = wrapper.get('#action').element as HTMLElement
    action.focus()
    const { of } = await sheet(wrapper.element)
    expect(of(action.parentElement!).opacity).toBe('100%')
  })

  it('各欄位由左到右：圖示、名稱、動作、標籤、摘要、數字、時間', () => {
    const wrapper = mount(ListRow, { props: { ...row, summary: 'why' }, slots: rowSlots() })
    expect(wrapper.find('#icon').exists()).toBe(true)
    expect(wrapper.text()).toMatch(/^add-tauri-gateway-watch\s*Park\s*part of parent\s*why\s*2\/4\s*18:38$/)
  })

  it('沒有給的欄位不留空殼；沒有摘要就沒有第二行', () => {
    const wrapper = mount(ListRow, { props: { ...row, summary: '' } })
    expect(wrapper.text()).toBe(row.name)
    expect(wrapper.find('p').exists()).toBe(false)
    expect(wrapper.element.children).toHaveLength(2)
  })

  it('圖示欄給了但沒有內容時仍佔位，標題才對得齊', () => {
    const blank = mount(ListRow, { props: row, slots: { icon: () => [] } })
    expect(blank.element.children).toHaveLength(3)
  })

  it('名稱：省略中間、保留最後一段，停留時看得到全名；自訂內容時省略結尾', () => {
    const plain = mount(ListRow, { props: row }).get('h3')
    expect(plain.attributes('title')).toBe(row.name)
    expect(plain.findAll('span').map(part => part.text())).toEqual(['add-tauri-gateway', '-watch'])
    expect(plain.element.textContent).toBe(row.name)

    const custom = mount(ListRow, { props: row, slots: { name: () => h('code', 'x') } }).get('h3')
    expect(custom.attributes('title')).toBe(row.name)
    expect(custom.element.textContent).toBe('x')
  })

  it('點擊、Enter、空白鍵送出 toggle；動作按鈕上的操作不會', async () => {
    const wrapper = mount(ListRow, { props: row, slots: rowSlots() })
    await wrapper.trigger('click')
    await wrapper.trigger('keydown', { key: 'Enter' })
    await wrapper.trigger('keydown', { key: ' ' })
    expect(wrapper.emitted('toggle')).toHaveLength(3)

    const action = wrapper.get('#action')
    await action.trigger('click')
    await action.trigger('keydown', { key: 'Enter' })
    await action.trigger('keydown', { key: ' ' })
    expect(wrapper.emitted('toggle')).toHaveLength(3)
  })

  it('讀屏：目前這一筆讀得出來，數字與時間接在名稱後面唸', async () => {
    const wrapper = mount(ListRow, { props: row, slots: rowSlots(), attachTo: document.body })
    expect(wrapper.attributes('aria-label')).toBe(`Open ${row.name}`)
    expect(wrapper.attributes('aria-current')).toBeUndefined()
    const described = wrapper.attributes('aria-describedby')!.split(' ').map(id => document.getElementById(id))
    expect(described.map(el => el?.textContent)).toEqual(['', '2/418:38'])

    await wrapper.setProps({ current: true })
    expect(wrapper.attributes('aria-label')).toBe(`Collapse ${row.name}`)
    expect(wrapper.attributes('aria-current')).toBe('true')
  })

  it('讀屏：沒有圖示欄時只接數字與時間，不指向不存在的元素', () => {
    const wrapper = mount(ListRow, { props: row, slots: { number: () => '3 requirements' }, attachTo: document.body })
    const ids = wrapper.attributes('aria-describedby')!.split(' ')
    expect(ids.map(id => document.getElementById(id)?.textContent)).toEqual(['3 requirements'])
  })

  it('沒有底色與外框，移上去才浮出底色；目前這一筆的底色固定、摘要與時間提亮一階', async () => {
    const wrapper = mount(ListRow, { props: { ...row, summary: 'why' }, slots: rowSlots(), attachTo: document.body })
    const look = async (selector?: string, hover = false) =>
      resolve(await generate(classesIn(wrapper.element)), selector ? wrapper.get(selector).element : wrapper.element, hover ? ['hover'] : [])
    const time = () => `#${wrapper.attributes('aria-describedby')!.split(' ')[1]}`

    expect((await look())['background-color']).toBeUndefined()
    expect((await look())['border-width']).toBeUndefined()
    expect((await look(undefined, true))['background-color']).toContain('--sr-row-hover)')
    expect((await look('p')).color).toContain('--sr-text-3)')
    expect((await look(time())).color).toContain('--sr-text-3)')

    await wrapper.setProps({ current: true })
    expect((await look())['background-color']).toContain('--sr-selected)')
    expect((await look(undefined, true))['background-color']).toContain('--sr-selected)')
    expect((await look('p')).color).toContain('--sr-text-2)')
    expect((await look(time())).color).toContain('--sr-text-2)')
  })

  it('動作按鈕靜止時透明、移上去浮現', async () => {
    const wrapper = mount(ListRow, { props: row, slots: rowSlots(), attachTo: document.body })
    const opacity = async (hover = false) =>
      resolve(await generate(classesIn(wrapper.element)), wrapper.get('#action').element.parentElement!, hover ? ['hover'] : []).opacity
    expect(await opacity()).toBe('0%')
    expect(await opacity(true)).toBe('100%')
  })
})

describe('listHeading', () => {
  it('數字比標題淡；與佔位列之前的留白同高，換成清單時第一筆不會移動', async () => {
    const heading = mount(ListHeading, { props: { label: 'Blocked', count: 2 }, attachTo: document.body })
    const skeleton = mount(ListSkeleton, { props: { grouped: true }, attachTo: document.body })
    const css = await generate(classesIn(document.body))
    const own = resolve(css, heading.element)
    expect(own['font-weight']).toContain('medium')
    expect(resolve(css, heading.get('span').element)['font-weight']).toContain('normal')
    expect(own['line-height']).toBe('1.5')
    expect(resolve(css, skeleton.element.firstElementChild!).height).toBe(`${13 * 1.5 + Number.parseFloat(own['padding-bottom']!)}px`)
  })
})

describe('listSkeleton', () => {
  it('排法與真正的清單列相同：第一個圓點與橫條落在圖示與名稱的位置上', async () => {
    const real = mount(ListRow, { props: row, slots: rowSlots(), attachTo: document.body })
    const skeleton = mount(ListSkeleton, { attachTo: document.body })
    const { of } = await sheet(document.body)
    const first = skeleton.get('[data-skeleton-row]').element
    const [iconBox, bars] = [...first.children]
    const frame = (el: Element) => [of(el)['padding-block'], of(el)['padding-inline'], of(el).gap]
    const box = (el: Element) => [of(el).width, of(el).height]
    expect(frame(first)).toEqual(frame(real.element))
    expect(box(iconBox!)).toEqual(box(real.get('#icon').element.parentElement!))

    const bar = bars!.firstElementChild!
    const barCenter = Number.parseFloat(of(bars!)['padding-block']!) + Number.parseFloat(of(bar).height!) / 2
    const nameCenter = Number.parseFloat(of(real.get('h3').element.parentElement!).height!) / 2
    expect(barCenter).toBe(nameCenter)
  })

  it('6 筆，每筆一個圓點與兩條橫條；沒有圖示的頁省略圓點', async () => {
    const wrapper = mount(ListSkeleton)
    const rows = () => wrapper.findAll('[data-skeleton-row]')
    expect(rows()).toHaveLength(6)
    expect(rows().every(item => item.findAll('.animate-pulse').length === 3)).toBe(true)
    const [first, second] = rows()[0]!.findAll('[style]').map(bar => bar.attributes('style'))
    expect(first).not.toBe(second)

    await wrapper.setProps({ icon: false })
    expect(rows()).toHaveLength(6)
    expect(rows().every(item => item.findAll('.animate-pulse').length === 2)).toBe(true)
  })
})

describe('stateNotice', () => {
  const notice = { icon: 'i-lucide-inbox', title: 'Title', body: 'Body' }

  async function frame(props: Record<string, unknown>) {
    const wrapper = mount(StateNotice, { props: { ...notice, ...props }, attachTo: document.body })
    const root = wrapper.get('div').element
    const own = resolve(await generate(classesIn(root)), root)
    return { outline: own['outline-style'], border: own['border-width'], background: own['background-color'] }
  }

  it('沒有外框與底色，讀取失敗也一樣', async () => {
    for (const tone of ['neutral', 'error'])
      expect(await frame({ tone })).toEqual({ outline: undefined, border: undefined, background: undefined })
  })

  it('尺寸照 design D1：圖示 22、標題 15／600、說明 13 最寬 46 字元、上下留白 44', async () => {
    const wrapper = mount(StateNotice, { props: notice, attachTo: document.body })
    const root = wrapper.get('div').element
    const { of, size } = await sheet(root)
    const [icon, title, body] = [...root.children]
    expect([of(icon!).width, of(icon!).height]).toEqual(['22px', '22px'])
    expect(size(title!)).toBe('15px')
    expect(of(title!)['font-weight']).toContain('semibold')
    expect([size(body!), of(body!)['max-width']]).toEqual(['13px', '46ch'])
    expect(of(root)['padding-block']).toBe('44px')
  })
})
