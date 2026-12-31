// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { classesIn, generate, resolve } from '../styles/uno-styles'
import AiToolList from './AiToolList.vue'
import SettingsAiTools from './SettingsAiTools.vue'

const gateway = vi.hoisted(() => ({ checkAiTools: vi.fn() }))

vi.mock('../api', () => ({ gateway }))

let wrapper: ReturnType<typeof mount>

const checkAgain = () => wrapper.findAll('button').find(each => each.text() === 'Check again')

describe('settingsAiTools', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    gateway.checkAiTools.mockResolvedValue({ ok: true, statuses: { claude: { state: 'logged-in' }, codex: { state: 'logged-out' } }, selected: 'claude' })
  })
  afterEach(() => wrapper.unmount())

  it('check again 跟清單的標題同一列，不在單選清單裡', async () => {
    wrapper = mount(SettingsAiTools, { attachTo: document.body })
    await flushPromises()

    const header = wrapper.get('h4').element.parentElement!
    expect(wrapper.get('h4').text()).toBe('Tool to use')
    expect(header.contains(checkAgain()!.element)).toBe(true)
    expect(wrapper.get('[role="radiogroup"]').element.contains(checkAgain()!.element)).toBe(false)
  })

  it('check again 靜止時只有文字，移上去才有底色', async () => {
    wrapper = mount(SettingsAiTools, { attachTo: document.body })
    await flushPromises()
    const button = checkAgain()!.element
    const css = await generate(classesIn(document.body))

    expect(resolve(css, button)['background-color']).toBe('transparent')
    expect(resolve(css, button, ['hover'])['background-color']).not.toBe('transparent')
  })

  it('其他地方的工具清單沒有標題，也沒有 Check again', async () => {
    wrapper = mount(AiToolList, { slots: { action: '<button>Check again</button>' } })

    expect(wrapper.find('h4').exists()).toBe(false)
    expect(checkAgain()).toBeUndefined()
  })
})
