// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import StatusIcon from './StatusIcon.vue'

enableAutoUnmount(afterEach)

type Props = InstanceType<typeof StatusIcon>['$props']

async function draw(props: Props) {
  const wrapper = mount(StatusIcon, { props: props as never, attachTo: document.body })
  const svg = wrapper.element as SVGElement
  const css = await generate(classesIn(svg))
  const color = (el: Element) => resolve(css, el).color?.match(/--sr-([\w-]+)/)?.[1]
  const pie = svg.querySelector('[data-pie]')
  return {
    wrapper,
    svg,
    shape: svg.getAttribute('data-shape'),
    color: color(svg),
    tick: svg.querySelector('path') && color(svg.querySelector('path')!),
    dashed: svg.querySelector('circle')!.hasAttribute('stroke-dasharray'),
    filled: () => {
      const [slice, whole] = pie!.getAttribute('stroke-dasharray')!.split(' ').map(Number)
      return slice! / whole!
    },
  }
}

describe('statusIcon', () => {
  it.each<[string, Props, string, string]>([
    ['做到一半', { completed: 2, total: 4 }, 'part', 'progress'],
    ['做完', { completed: 4, total: 4 }, 'done', 'done'],
    ['還沒開始', { completed: 0, total: 4 }, 'todo', 'ring'],
    ['沒有任務', { completed: 0, total: 0 }, 'empty', 'ring'],
    ['Parked 做到一半', { kind: 'parked', completed: 2, total: 4 }, 'part', 'ring-muted'],
    ['Parked 做完', { kind: 'parked', completed: 4, total: 4 }, 'done', 'ring-done-old'],
    ['Parked 還沒開始', { kind: 'parked', completed: 0, total: 4 }, 'todo', 'ring'],
    ['Parked 沒有任務', { kind: 'parked', completed: 0, total: 0 }, 'empty', 'ring'],
    ['封存沒有任務', { kind: 'archived', completed: 0, total: 0 }, 'empty', 'ring'],
    ['封存未完成', { kind: 'archived', completed: 7, total: 8 }, 'part', 'attention'],
    ['封存一項都沒做', { kind: 'archived', completed: 0, total: 8 }, 'todo', 'attention'],
    ['封存做完', { kind: 'archived', completed: 8, total: 8 }, 'done', 'ring-done-old'],
    ['還沒推的封存 8/8', { kind: 'unpushed', completed: 8, total: 8 }, 'done', 'done'],
    ['還沒推的封存 7/8', { kind: 'unpushed', completed: 7, total: 8 }, 'part', 'attention'],
    ['還沒推的封存沒有任務', { kind: 'unpushed', completed: 0, total: 0 }, 'empty', 'ring'],
    ['Blocked', { kind: 'blocked' }, 'blocked', 'attention'],
  ])('%s', async (_, props, shape, color) => {
    const icon = await draw(props)
    expect(icon.shape).toBe(shape)
    expect(icon.color).toBe(color)
  })

  it('不靠顏色：做到一半、做完、還沒開始、沒有任務、Blocked 畫出來的圖形各不相同', async () => {
    const drawings = await Promise.all(([
      { completed: 2, total: 4 },
      { completed: 4, total: 4 },
      { completed: 0, total: 4 },
      { completed: 0, total: 0 },
      { kind: 'blocked' },
    ] satisfies Props[]).map(async props => (await draw(props)).svg.innerHTML))
    expect(new Set(drawings).size).toBe(5)
  })

  it('圖形本身：做完是實心圓加勾，Blocked 是實心圓加一條橫線，其餘是空心的外圈', async () => {
    const done = (await draw({ completed: 4, total: 4 })).svg
    expect(done.querySelector('circle')!.getAttribute('fill')).toBe('currentColor')
    expect(done.querySelector('path')!.getAttribute('stroke')).toBe('currentColor')

    const blocked = await draw({ kind: 'blocked' })
    const bar = blocked.svg.querySelector('rect')!
    expect(blocked.svg.querySelector('circle')!.getAttribute('fill')).toBe('currentColor')
    expect(Number(bar.getAttribute('width'))).toBeGreaterThan(Number(bar.getAttribute('height')))
    expect(resolve(await generate(classesIn(blocked.svg)), bar).color).toContain('--sr-ring-bar)')

    for (const props of [{ completed: 2, total: 4 }, { completed: 0, total: 4 }, { completed: 0, total: 0 }] satisfies Props[]) {
      const { svg } = await draw(props)
      expect(svg.getAttribute('fill')).toBe('none')
      expect([...svg.querySelectorAll('circle')].map(circle => circle.getAttribute('fill'))).toEqual([null, null])
      expect(svg.querySelector('path, rect')).toBeNull()
    }
  })

  it('外圈是實線，沒有任務時才是虛線；還沒開始的圓圈裡沒有扇形', async () => {
    expect((await draw({ completed: 0, total: 0 })).dashed).toBe(true)
    const todo = await draw({ completed: 0, total: 4 })
    expect(todo.dashed).toBe(false)
    expect(todo.filled()).toBe(0)
  })

  it('扇形的大小等於完成的比例', async () => {
    expect((await draw({ completed: 1, total: 8 })).filled()).toBeCloseTo(1 / 8)
    expect((await draw({ completed: 7, total: 8 })).filled()).toBeCloseTo(7 / 8)
  })

  it('任務數改變時沿用同一個扇形，補間才接得上', async () => {
    const icon = await draw({ completed: 0, total: 8 })
    const pie = icon.svg.querySelector('[data-pie]')
    for (const completed of [3, 4]) {
      await icon.wrapper.setProps({ completed } as never)
      expect(icon.svg.querySelector('[data-pie]')).toBe(pie)
      expect(icon.filled()).toBeCloseTo(completed / 8)
    }
    expect(resolve(await generate(classesIn(icon.svg)), pie!)['transition-property']).toBe('stroke-dasharray')
  })

  it('打勾的顏色：綠底用深色，灰底用淺色', async () => {
    expect((await draw({ completed: 1, total: 1 })).tick).toBe('ring-tick')
    expect((await draw({ kind: 'parked', completed: 1, total: 1 })).tick).toBe('ring-tick-old')
    expect((await draw({ kind: 'archived', completed: 1, total: 1 })).tick).toBe('ring-tick-old')
  })

  it('blocked 有可讀的名稱，其餘對讀屏隱藏', async () => {
    const blocked = await draw({ kind: 'blocked' })
    expect(blocked.svg.getAttribute('role')).toBe('img')
    expect(blocked.svg.getAttribute('aria-label')).toBe('Blocked')
    expect(blocked.svg.hasAttribute('aria-hidden')).toBe(false)
    expect(blocked.svg.querySelector('title')!.textContent).toBe('Blocked')
    expect((await draw({ completed: 1, total: 2 })).svg.getAttribute('aria-hidden')).toBe('true')
  })
})
